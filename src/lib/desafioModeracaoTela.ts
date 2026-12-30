// O que a lista e o detalhe mostram de um lançamento em moderação. Regra pura.
import { conteudoMascarado, textoModeracao } from './desafioModeracao';
import type { DetalheLancamento, ModeracaoItem } from '@/types/desafios';

/** Lista de Atividades: máscara para quem vê, ou o selo "Em revisão" para o autor. */
export function marcasDoItem(m: ModeracaoItem | null | undefined): {
  mascara: string | null;
  emRevisao: boolean;
} {
  return {
    mascara: conteudoMascarado(m) ? textoModeracao(m) : null,
    emRevisao: m === 'em_revisao',
  };
}

/** Detalhe: a máscara toma o lugar da foto e do título, e vale mais que "foto removida". */
export function blocosDoDetalhe(d: Pick<DetalheLancamento, 'moderacao' | 'foto_removida'>): {
  mascara: string | null;
  avisoAutor: string | null;
  fotoRemovida: boolean;
} {
  const { mascara, emRevisao } = marcasDoItem(d.moderacao);
  return {
    mascara,
    avisoAutor: emRevisao ? textoModeracao(d.moderacao) : null,
    fotoRemovida: !mascara && !!d.foto_removida,
  };
}
