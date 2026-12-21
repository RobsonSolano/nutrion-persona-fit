import { useQuery } from '@tanstack/react-query';
import { listarCatalogoAtividades } from '@/services/desafioCatalogo';
import { queryKeys } from '@/lib/queryKeys';

/** Catálogo muda raramente: cache longo. */
export function useCatalogoAtividades() {
  return useQuery({
    queryKey: queryKeys.desafiosCatalogo(),
    queryFn: listarCatalogoAtividades,
    staleTime: 60 * 60_000,
  });
}
