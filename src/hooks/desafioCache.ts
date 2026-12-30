import type { QueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryKeys';
import { invalidarMeusDesafios } from './useMeusDesafios';

type Chave = readonly unknown[];

/** Invalida várias chaves de uma vez. */
export const invalidarChaves = (qc: QueryClient, chaves: Chave[]) =>
  Promise.all(chaves.map((queryKey) => qc.invalidateQueries({ queryKey })));

/** Lançamento entrou ou saiu: feed, ranking e a lista "Meus desafios". */
export function invalidarLancamentos(qc: QueryClient, id: string, userId: string) {
  return Promise.all([
    invalidarChaves(qc, [queryKeys.desafioFeed(id), queryKeys.desafioRankingBase(id)]),
    invalidarMeusDesafios(qc, userId),
  ]);
}

/** Mudou a gente do desafio (remover, banir, aprovar): tudo que depende de quem participa. */
export function invalidarParticipantes(qc: QueryClient, id: string, userId: string) {
  return Promise.all([
    invalidarChaves(qc, [
      queryKeys.desafioDetalhe(id),
      queryKeys.desafioMembros(id),
      queryKeys.desafioBanidos(id),
      queryKeys.desafioPedidos(id),
    ]),
    invalidarLancamentos(qc, id, userId),
  ]);
}

/** Desafio que deixou de existir para mim (saí ou foi excluído): tira do cache sem rebuscar. */
export function esquecerDesafio(qc: QueryClient, id: string, userId: string) {
  [
    queryKeys.desafioDetalhe(id),
    queryKeys.desafioMembros(id),
    queryKeys.desafioBanidos(id),
    queryKeys.desafioRankingBase(id),
    queryKeys.desafioFeed(id),
    queryKeys.desafioPedidos(id),
  ].forEach((queryKey) => qc.removeQueries({ queryKey }));
  return invalidarMeusDesafios(qc, userId);
}
