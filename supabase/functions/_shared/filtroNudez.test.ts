import { describe, expect, it } from 'vitest';
import {
  MAX_BASE64,
  MIMES_FILTRO,
  interpretarVeredito,
  montarMensagensFiltro,
  validarEntrada,
  vereditoDaResposta,
} from './filtroNudez.ts';

const corpoGroq = (content: unknown) =>
  JSON.stringify({ choices: [{ message: { content } }] });

const erroGroq = (message: string, code?: string) =>
  JSON.stringify({ error: { message, code } });

describe('validarEntrada', () => {
  it('aceita WebP e JPEG', () => {
    expect(MIMES_FILTRO).toEqual(['image/webp', 'image/jpeg']);
    for (const mime of MIMES_FILTRO) {
      expect(validarEntrada({ image_base64: 'UklGRg==', mime })).toEqual({
        ok: true,
        base64: 'UklGRg==',
        mime,
      });
    }
  });

  it('tira quebras de linha do base64', () => {
    expect(
      validarEntrada({ image_base64: 'UklG\nRg==\n', mime: 'image/webp' }),
    ).toEqual({ ok: true, base64: 'UklGRg==', mime: 'image/webp' });
  });

  it('recusa sem imagem ou corpo inválido', () => {
    for (const body of [
      null,
      undefined,
      'texto',
      {},
      { mime: 'image/webp' },
      { image_base64: '', mime: 'image/webp' },
      { image_base64: 123, mime: 'image/webp' },
    ]) {
      expect(validarEntrada(body)).toEqual({ ok: false });
    }
  });

  it('recusa mime fora da lista', () => {
    for (const mime of ['image/png', 'text/html', undefined]) {
      expect(validarEntrada({ image_base64: 'UklGRg==', mime })).toEqual({
        ok: false,
      });
    }
  });

  it('recusa o que não é base64 (URL, data URL)', () => {
    for (const image_base64 of [
      'https://exemplo.local/foto.webp',
      'data:image/webp;base64,UklGRg==',
    ]) {
      expect(validarEntrada({ image_base64, mime: 'image/webp' })).toEqual({
        ok: false,
      });
    }
  });

  it('limita o tamanho do base64', () => {
    expect(MAX_BASE64).toBe(1_000_000);
    const mime = 'image/webp';
    expect(
      validarEntrada({ image_base64: 'A'.repeat(MAX_BASE64), mime }).ok,
    ).toBe(true);
    expect(
      validarEntrada({ image_base64: 'A'.repeat(MAX_BASE64 + 1), mime }).ok,
    ).toBe(false);
  });
});

describe('montarMensagensFiltro', () => {
  it('manda system e user com texto e image_url em data URL', () => {
    const [system, user] = montarMensagensFiltro('UklGRg==', 'image/webp');
    expect(system.role).toBe('system');
    expect(system.content).toContain('academia');
    expect(system.content).toContain('{"nudez": true|false}');
    expect(user.role).toBe('user');
    expect(user.content).toEqual([
      { type: 'text', text: expect.any(String) },
      {
        type: 'image_url',
        image_url: { url: 'data:image/webp;base64,UklGRg==' },
      },
    ]);
  });
});

describe('interpretarVeredito', () => {
  it('lê o campo nudez', () => {
    expect(interpretarVeredito('{"nudez": false}')).toBe('aprovada');
    expect(interpretarVeredito('{"nudez": true}')).toBe('reprovada');
  });

  it('aceita cercas de código e texto antes do JSON', () => {
    expect(interpretarVeredito('```json\n{"nudez": true}\n```')).toBe(
      'reprovada',
    );
    expect(interpretarVeredito('Resposta: {"nudez": false}')).toBe('aprovada');
  });

  it('é indefinido para vazio, JSON inválido ou campo ausente/não booleano', () => {
    for (const conteudo of [
      null,
      '',
      'não sei',
      '{"nudez": tru',
      '{}',
      '{"nudez": "true"}',
      'null',
    ]) {
      expect(interpretarVeredito(conteudo)).toBe('indefinido');
    }
  });
});

describe('vereditoDaResposta', () => {
  it('200 usa o conteúdo do modelo, sem motivo quando há veredito', () => {
    expect(vereditoDaResposta(200, corpoGroq('{"nudez": false}'))).toEqual({
      veredito: 'aprovada',
    });
    expect(vereditoDaResposta(200, corpoGroq('{"nudez": true}'))).toEqual({
      veredito: 'reprovada',
    });
  });

  it('200 sem veredito legível é indefinido', () => {
    for (const corpo of [corpoGroq('oi'), corpoGroq(null), '{}', '<html>']) {
      expect(vereditoDaResposta(200, corpo)).toEqual({
        veredito: 'indefinido',
        motivo: 'ia_falhou',
      });
    }
  });

  it('400 que fala de imagem ou formato vira formato_recusado', () => {
    for (const mensagem of [
      'invalid image data',
      'Unsupported image format: webp',
      'unsupported MIME type',
    ]) {
      expect(vereditoDaResposta(400, erroGroq(mensagem))).toEqual({
        veredito: 'indefinido',
        motivo: 'formato_recusado',
      });
    }
  });

  it('os demais erros são ia_falhou', () => {
    const casos: [number, string][] = [
      [400, erroGroq('response_format is not supported')],
      [400, erroGroq('Failed to validate JSON', 'json_validate_failed')],
      [400, erroGroq('model decommissioned', 'model_decommissioned')],
      [400, 'não é json'],
      [429, erroGroq('rate limit for image requests')],
      [500, ''],
      [201, corpoGroq('{"nudez": true}')],
    ];
    for (const [status, corpo] of casos) {
      expect(vereditoDaResposta(status, corpo)).toEqual({
        veredito: 'indefinido',
        motivo: 'ia_falhou',
      });
    }
  });
});
