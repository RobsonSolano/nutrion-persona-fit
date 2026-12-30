import { describe, expect, it } from 'vitest';
import {
  TEXTO_DENUNCIADO,
  TEXTO_EM_REVISAO_AUTOR,
  TEXTO_OCULTO,
  TEXTO_REMOVIDO,
} from './desafioModeracao';
import { blocosDoDetalhe, marcasDoItem } from './desafioModeracaoTela';

describe('blocosDoDetalhe', () => {
  it('sem moderação: conteúdo normal', () => {
    expect(blocosDoDetalhe({ moderacao: null })).toEqual({
      mascara: null,
      avisoAutor: null,
      fotoRemovida: false,
    });
  });

  it.each([
    ['denunciado', TEXTO_DENUNCIADO],
    ['oculto', TEXTO_OCULTO],
    ['removido', TEXTO_REMOVIDO],
  ] as const)('%s: mascara o conteúdo, mesmo com a foto removida', (moderacao, texto) => {
    expect(blocosDoDetalhe({ moderacao, foto_removida: true })).toEqual({
      mascara: texto,
      avisoAutor: null,
      fotoRemovida: false,
    });
  });

  it('autor em revisão: aviso e conteúdo normal', () => {
    expect(blocosDoDetalhe({ moderacao: 'em_revisao' })).toEqual({
      mascara: null,
      avisoAutor: TEXTO_EM_REVISAO_AUTOR,
      fotoRemovida: false,
    });
  });

  it('foto removida pela moderação', () => {
    expect(blocosDoDetalhe({ foto_removida: true }).fotoRemovida).toBe(true);
  });
});

describe('marcasDoItem', () => {
  it('sem moderação (ou campo ausente): nada', () => {
    expect(marcasDoItem(undefined)).toEqual({ mascara: null, emRevisao: false });
    expect(marcasDoItem(null)).toEqual({ mascara: null, emRevisao: false });
  });

  it('denunciado e oculto: máscara', () => {
    expect(marcasDoItem('denunciado')).toEqual({ mascara: TEXTO_DENUNCIADO, emRevisao: false });
    expect(marcasDoItem('oculto')).toEqual({ mascara: TEXTO_OCULTO, emRevisao: false });
  });

  it('removido pela moderação: rótulo próprio, sem o selo "Em revisão"', () => {
    expect(marcasDoItem('removido')).toEqual({ mascara: 'Removido pela moderação', emRevisao: false });
  });

  it('em revisão: só o selo', () => {
    expect(marcasDoItem('em_revisao')).toEqual({ mascara: null, emRevisao: true });
  });
});
