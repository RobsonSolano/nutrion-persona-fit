import { useQuery } from '@tanstack/react-query';
import { urlAssinada } from '@/services/desafioMidia';
import { queryKeys } from '@/lib/queryKeys';
import { VALIDADE_URL_S } from '@/lib/desafioMidia';

/** URL assinada da capa por foto. Sem caminho, não consulta nada. */
export function useCapaUrl(coverPath: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.desafioCapaUrl(coverPath ?? 'none'),
    queryFn: () => urlAssinada(coverPath as string),
    enabled: !!coverPath,
    // Renova 10 min antes de vencer e guarda a URL mesmo com a capa desmontada:
    // token novo faria o Image baixar a foto de novo.
    staleTime: (VALIDADE_URL_S - 10 * 60) * 1000,
    gcTime: (VALIDADE_URL_S - 5 * 60) * 1000,
    retry: 1,
  });
}
