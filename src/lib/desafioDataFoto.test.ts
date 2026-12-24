import { describe, expect, it } from 'vitest';
import {
  MSG_AVISO_DATA_FOTO,
  SELO_DATA_FOTO,
  dataFotoDiferente,
  lerDataExif,
  metaDaFoto,
  nomeOriginalDaFoto,
} from './desafioDataFoto';

const SP = 'America/Sao_Paulo';
const HORA = '2026:12:22 21:58:00';
const INSTANTE = '2026-12-23T00:58:00.000Z';

describe('textos', () => {
  it('aviso e selo', () => {
    expect(MSG_AVISO_DATA_FOTO).toBe(
      'A data da foto e o lançamento não batem. Você pode prosseguir, mas poderá não receber pontuação.',
    );
    expect(SELO_DATA_FOTO).toBe('Data da foto diferente');
  });
});

describe('lerDataExif', () => {
  it('usa o offset do EXIF', () => {
    expect(lerDataExif({ DateTimeOriginal: HORA, OffsetTimeOriginal: '-03:00' }, SP)).toBe(INSTANTE);
  });
  it('sem offset, lê a hora no fuso do desafio', () => {
    expect(lerDataExif({ DateTimeOriginal: HORA }, SP)).toBe(INSTANTE);
  });
  it('converte offset de outro fuso, também sem dois-pontos e Z', () => {
    const exif = { DateTimeOriginal: '2026:12:23 01:58:00' };
    expect(lerDataExif({ ...exif, OffsetTimeOriginal: '+01:00' }, SP)).toBe(INSTANTE);
    expect(lerDataExif({ ...exif, OffsetTimeOriginal: '+0100' }, SP)).toBe(INSTANTE);
    expect(lerDataExif({ DateTimeOriginal: '2026:12:23 00:58:00', OffsetTimeOriginal: 'Z' }, SP)).toBe(INSTANTE);
  });
  it('offset inválido é tratado como sem offset', () => {
    for (const offset of ['', '   :  ', '-3', '+25:00', '-03:99', 3]) {
      expect(lerDataExif({ DateTimeOriginal: HORA, OffsetTimeOriginal: offset }, SP)).toBe(INSTANTE);
    }
  });
  it('sem DateTimeOriginal usa DateTime; sem os dois, null', () => {
    expect(lerDataExif({ DateTime: HORA }, SP)).toBe(INSTANTE);
    expect(lerDataExif({ DateTimeOriginal: HORA, DateTime: '2026:01:01 00:00:00' }, SP)).toBe(INSTANTE);
    expect(lerDataExif({ Make: 'Apple' }, SP)).toBeNull();
  });
  it('procura também nos blocos aninhados', () => {
    expect(lerDataExif({ '{Exif}': { DateTimeOriginal: HORA, OffsetTimeOriginal: '-03:00' } }, SP)).toBe(INSTANTE);
    expect(lerDataExif({ '{TIFF}': { DateTime: HORA } }, SP)).toBe(INSTANTE);
  });
  it('texto inválido vira null', () => {
    for (const texto of [
      '2026-12-22 21:58',
      '0000:00:00 00:00:00',
      '2026:13:22 21:58:00',
      '2026:02:30 21:58:00',
      '2026:12:22 25:58:00',
      '2026:12:22 21:60:00',
      '',
      20261222,
      null,
    ]) {
      expect(lerDataExif({ DateTimeOriginal: texto }, SP)).toBeNull();
    }
  });
  it('sem exif, null', () => {
    expect(lerDataExif(null, SP)).toBeNull();
    expect(lerDataExif(undefined, SP)).toBeNull();
  });
});

describe('dataFotoDiferente', () => {
  it('foto de ontem em lançamento de ontem não avisa', () => {
    expect(dataFotoDiferente('2026-12-21T15:00:00Z', '2026-12-21', SP)).toBe(false);
  });
  it('foto de hoje em lançamento de ontem avisa', () => {
    expect(dataFotoDiferente('2026-12-22T15:00:00Z', '2026-12-21', SP)).toBe(true);
  });
  it('sem data ou data ilegível não avisa', () => {
    expect(dataFotoDiferente(null, '2026-12-21', SP)).toBe(false);
    expect(dataFotoDiferente('ontem', '2026-12-21', SP)).toBe(false);
  });
  it('23:50 de Brasília, com e sem offset, é o mesmo dia', () => {
    const hora = '2026:12:22 23:50:00';
    for (const exif of [{ DateTimeOriginal: hora, OffsetTimeOriginal: '-03:00' }, { DateTimeOriginal: hora }]) {
      expect(dataFotoDiferente(lerDataExif(exif, SP), '2026-12-22', SP)).toBe(false);
    }
  });
  it('02:50Z é o dia anterior em Brasília', () => {
    expect(dataFotoDiferente('2026-12-23T02:50:00Z', '2026-12-23', SP)).toBe(true);
    expect(dataFotoDiferente('2026-12-23T02:50:00Z', '2026-12-22', SP)).toBe(false);
  });
});

describe('nomeOriginalDaFoto', () => {
  it('mantém o nome, sem as bordas', () => {
    expect(nomeOriginalDaFoto('IMG_4821.HEIC')).toBe('IMG_4821.HEIC');
    expect(nomeOriginalDaFoto('  foto.jpg ')).toBe('foto.jpg');
  });
  it('vazio vira null', () => {
    for (const nome of ['', '   ', null, undefined]) expect(nomeOriginalDaFoto(nome)).toBeNull();
  });
  it('corta em 255 caracteres sem quebrar o último', () => {
    expect(nomeOriginalDaFoto('a'.repeat(300))).toBe('a'.repeat(255));
    expect(nomeOriginalDaFoto(`${'a'.repeat(254)}😀b`)).toBe(`${'a'.repeat(254)}😀`);
  });
});

describe('metaDaFoto', () => {
  it('devolve só a data e o nome (nunca o EXIF, que tem GPS)', () => {
    const asset = { exif: { DateTimeOriginal: HORA, GPSLatitude: -23.5 }, fileName: 'IMG_4821.HEIC' };
    expect(metaDaFoto(asset, SP)).toEqual({ takenAt: INSTANTE, nomeOriginal: 'IMG_4821.HEIC' });
  });
  it('sem nada', () => {
    expect(metaDaFoto({}, SP)).toEqual({ takenAt: null, nomeOriginal: null });
  });
});
