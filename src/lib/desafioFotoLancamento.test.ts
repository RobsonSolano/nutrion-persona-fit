import { describe, expect, it } from 'vitest';
import {
  LANCAMENTO_LADO_MAIOR,
  LANCAMENTO_QUALIDADE,
  acoesLancamento,
  caminhoFotoLancamento,
  planoFotos,
} from './desafioFotoLancamento';

describe('constantes da foto do lançamento', () => {
  it('seguem a spec', () => {
    expect(LANCAMENTO_LADO_MAIOR).toBe(1080);
    expect(LANCAMENTO_QUALIDADE).toBe(0.7);
  });
});

describe('acoesLancamento', () => {
  it('foto em pé reduz pela altura (só o lado maior)', () => {
    expect(acoesLancamento(3000, 4000)).toEqual([{ resize: { height: 1080 } }]);
  });

  it('foto deitada reduz pela largura', () => {
    expect(acoesLancamento(4000, 3000)).toEqual([{ resize: { width: 1080 } }]);
  });

  it('foto quadrada reduz pela largura', () => {
    expect(acoesLancamento(2000, 2000)).toEqual([{ resize: { width: 1080 } }]);
  });

  it('nunca amplia: lado maior até 1080 fica como está', () => {
    expect(acoesLancamento(1080, 720)).toEqual([]);
    expect(acoesLancamento(600, 800)).toEqual([]);
    expect(acoesLancamento(1080, 1080)).toEqual([]);
  });
});

describe('caminhoFotoLancamento', () => {
  it('fica na pasta do desafio e da pessoa', () => {
    expect(caminhoFotoLancamento('desafio', 'pessoa', 'lancamento')).toBe(
      'desafio/pessoa/lancamento.webp',
    );
  });
});

describe('planoFotos', () => {
  it('um desafio só: envia e não copia', () => {
    expect(planoFotos('u', [{ challengeId: 'c1', entryId: 'e1' }])).toEqual({
      envio: 'c1/u/e1.webp',
      copias: [],
    });
  });

  it('vários desafios: envia uma vez e copia para cada outro', () => {
    expect(
      planoFotos('u', [
        { challengeId: 'c1', entryId: 'e1' },
        { challengeId: 'c2', entryId: 'e2' },
        { challengeId: 'c3', entryId: 'e3' },
      ]),
    ).toEqual({
      envio: 'c1/u/e1.webp',
      copias: [
        { challengeId: 'c2', de: 'c1/u/e1.webp', para: 'c2/u/e2.webp' },
        { challengeId: 'c3', de: 'c1/u/e1.webp', para: 'c3/u/e3.webp' },
      ],
    });
  });

  it('lista vazia é erro', () => {
    expect(() => planoFotos('u', [])).toThrow();
  });
});
