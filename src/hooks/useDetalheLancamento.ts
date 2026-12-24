import { useQuery } from '@tanstack/react-query';
import { buscarDetalheLancamento } from '@/services/desafioDetalheLancamento';
import { ehDesafioNaoEncontrado } from '@/lib/desafiosErro';
import { queryKeys } from '@/lib/queryKeys';
import { useDesafiosLiberado } from './useDesafiosLiberado';

/** Detalhe de um lançamento (`challenge_entry_detail`). */
export function useDetalheLancamento(entryId: string | undefined) {
  const liberado = useDesafiosLiberado();
  return useQuery({
    queryKey: queryKeys.desafioLancamento(entryId ?? 'none'),
    queryFn: () => buscarDetalheLancamento(entryId as string),
    enabled: !!entryId && liberado === true,
    staleTime: 30_000,
    // Não adianta repetir quando o lançamento não existe ou não é do meu desafio.
    retry: (n, err) => !ehDesafioNaoEncontrado(err) && n < 2,
  });
}
