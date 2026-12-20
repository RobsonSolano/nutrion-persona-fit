import { describe, expect, it } from 'vitest';
import {
  fraseAguardando,
  seloAguardando,
  seloGravando,
  subtituloGravacao,
  tipoGpsDoParametro,
} from './cardioAoVivo';

describe('tipoGpsDoParametro', () => {
  it('aceita só modalidades com GPS', () => {
    expect(tipoGpsDoParametro('corrida')).toBe('corrida');
    expect(tipoGpsDoParametro('bike')).toBe('bike');
    expect(tipoGpsDoParametro('caminhada')).toBe('caminhada');
  });
  it('recusa esteira, lixo e vazio', () => {
    expect(tipoGpsDoParametro('esteira')).toBeNull();
    expect(tipoGpsDoParametro('xyz')).toBeNull();
    expect(tipoGpsDoParametro(undefined)).toBeNull();
    expect(tipoGpsDoParametro(['corrida'])).toBeNull();
  });
});

describe('seloAguardando', () => {
  it('sem leitura: procurando', () => {
    expect(seloAguardando(null)).toEqual({ texto: 'GPS procurando', pronto: false });
  });
  it('acima de 20 m: procurando com metros', () => {
    expect(seloAguardando(34.2)).toEqual({ texto: 'GPS procurando · 34 m', pronto: false });
  });
  it('até 20 m: pronto', () => {
    expect(seloAguardando(8)).toEqual({ texto: 'GPS pronto · 8 m', pronto: true });
    expect(seloAguardando(20)).toEqual({ texto: 'GPS pronto · 20 m', pronto: true });
  });
});

describe('fraseAguardando', () => {
  it('muda com o sinal', () => {
    expect(fraseAguardando(true)).toBe('Sinal bom. Pode começar.');
    expect(fraseAguardando(false)).toBe('Procurando satélites. Fique em local aberto.');
  });
});

describe('seloGravando', () => {
  it('sem leitura', () => {
    expect(seloGravando(null)).toBe('GPS procurando');
  });
  it('precisão boa', () => {
    expect(seloGravando(6.4, false)).toBe('GPS 6 m');
  });
  it('pior que 25 m: ponto descartado', () => {
    expect(seloGravando(31, true)).toBe('GPS 31 m · ponto descartado');
    expect(seloGravando(31, false)).toBe('GPS 31 m');
  });
});

describe('subtituloGravacao', () => {
  it('estados', () => {
    expect(subtituloGravacao(null)).toBe('Gravando trajeto');
    expect(subtituloGravacao('manual')).toBe('Pausada');
    expect(subtituloGravacao('auto')).toBe('Auto-pausa: parado');
  });
});
