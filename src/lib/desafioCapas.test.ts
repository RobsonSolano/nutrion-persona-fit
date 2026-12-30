import { describe, expect, it } from 'vitest';
import { CAPAS, CAPA_PADRAO, capaValida, rotuloCapa } from './desafioCapas';

describe('desafioCapas', () => {
  it('tem as 3 capas prontas, neon como padrão', () => {
    expect([...CAPAS]).toEqual(['neon', 'violeta', 'pista']);
    expect(CAPA_PADRAO).toBe('neon');
  });

  it('capaValida mantém valores conhecidos', () => {
    for (const c of CAPAS) expect(capaValida(c)).toBe(c);
  });

  it('capaValida cai no padrão para desconhecido ou vazio', () => {
    expect(capaValida('foto')).toBe('neon');
    expect(capaValida('')).toBe('neon');
    expect(capaValida(null)).toBe('neon');
    expect(capaValida(undefined)).toBe('neon');
    expect(capaValida(3)).toBe('neon');
  });

  it('rótulos acessíveis', () => {
    expect(rotuloCapa('neon')).toBe('Capa neon');
    expect(rotuloCapa('violeta')).toBe('Capa violeta');
    expect(rotuloCapa('pista')).toBe('Capa pista');
    expect(rotuloCapa('xyz')).toBe('Capa neon');
    expect(rotuloCapa('neon', true)).toBe('Capa do desafio (foto)');
  });
});
