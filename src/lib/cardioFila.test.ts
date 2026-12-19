import { describe, expect, it } from 'vitest';
import { ehErroDeRede } from './cardioFila';

describe('ehErroDeRede', () => {
  it('objeto simples do supabase-js sem código é erro de rede', () => {
    expect(
      ehErroDeRede({
        message: 'TypeError: Network request failed',
        details: 'TypeError: Network request failed',
        hint: '',
        code: '',
      }),
    ).toBe(true);
  });

  it('erro da RPC com código do Postgres não é de rede', () => {
    expect(
      ehErroDeRede({ message: 'cardio_rota_invalida', details: null, hint: null, code: '22023' }),
    ).toBe(false);
  });

  it('código do PostgREST decide mesmo com mensagem de rede', () => {
    expect(ehErroDeRede({ message: 'Network request failed', code: 'PGRST301' })).toBe(false);
  });

  it('mensagem com cardio_ nunca é de rede', () => {
    expect(ehErroDeRede({ message: 'cardio_timeout' })).toBe(false);
  });

  it('Error e TypeError', () => {
    expect(ehErroDeRede(new Error('Network request failed'))).toBe(true);
    expect(ehErroDeRede(new TypeError('Failed to fetch'))).toBe(true);
    expect(ehErroDeRede(new Error('fetch failed'))).toBe(true);
  });

  it('string e demais marcadores', () => {
    expect(ehErroDeRede('timeout')).toBe(true);
    expect(ehErroDeRede('Request timed out')).toBe(true);
    expect(ehErroDeRede('Network Error')).toBe(true);
    expect(ehErroDeRede('The operation was aborted')).toBe(true);
  });

  it('entradas vazias ou desconhecidas', () => {
    expect(ehErroDeRede(null)).toBe(false);
    expect(ehErroDeRede(undefined)).toBe(false);
    expect(ehErroDeRede({})).toBe(false);
    expect(ehErroDeRede(42)).toBe(false);
    expect(ehErroDeRede('erro qualquer')).toBe(false);
  });
});
