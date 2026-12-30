import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { buscarDesafio, buscarRanking, listarFeedV2 } from '@/services/desafioDetalhe';
import { cursorDoFeed, type CursorFeed } from '@/lib/desafioFeed';
import { ehDesafioNaoEncontrado } from '@/lib/desafiosErro';
import { queryKeys } from '@/lib/queryKeys';
import type { PeriodoRanking } from '@/types/desafios';
import { useDesafiosLiberado } from './useDesafiosLiberado';

/** Detalhe do desafio (`challenge_detail`). */
export function useDesafio(id: string | undefined) {
  const liberado = useDesafiosLiberado();
  return useQuery({
    queryKey: queryKeys.desafioDetalhe(id ?? 'none'),
    queryFn: () => buscarDesafio(id as string),
    enabled: !!id && liberado === true,
    staleTime: 30_000,
    // Não adianta repetir quando o desafio não existe ou não é meu.
    retry: (n, err) => !ehDesafioNaoEncontrado(err) && n < 2,
  });
}

/** Feed infinito (30 por página); para quando a página vem com menos de 30. */
export function useFeedDesafio(id: string | undefined) {
  const liberado = useDesafiosLiberado();
  return useInfiniteQuery({
    queryKey: queryKeys.desafioFeed(id ?? 'none'),
    queryFn: ({ pageParam }) => listarFeedV2(id as string, pageParam),
    initialPageParam: null as CursorFeed | null,
    getNextPageParam: cursorDoFeed,
    enabled: !!id && liberado === true,
    staleTime: 30_000,
  });
}

export function useRankingDesafio(id: string | undefined, periodo: PeriodoRanking) {
  const liberado = useDesafiosLiberado();
  return useQuery({
    queryKey: queryKeys.desafioRanking(id ?? 'none', periodo),
    queryFn: () => buscarRanking(id as string, periodo),
    enabled: !!id && liberado === true,
    staleTime: 30_000,
  });
}
