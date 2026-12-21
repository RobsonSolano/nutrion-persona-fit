import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  apagarLancamento,
  lancarAtividade,
  listarFavoritosAtividades,
} from '@/services/desafioLancamento';
import { queryKeys } from '@/lib/queryKeys';
import type { PayloadLancamento } from '@/types/desafios';
import { useAuth } from './useAuth';
import { invalidarLancamentos } from './desafioCache';
import { useDesafiosLiberado } from './useDesafiosLiberado';

/** Chaves das 3 atividades que mais lancei (aba "Favoritos" do seletor). */
export function useFavoritosAtividades() {
  const { user } = useAuth();
  const liberado = useDesafiosLiberado();
  return useQuery({
    queryKey: queryKeys.desafioFavoritos(user?.id ?? 'none'),
    queryFn: listarFavoritosAtividades,
    enabled: !!user?.id && liberado === true,
    staleTime: 5 * 60_000,
  });
}

/** Atualiza o que muda quando um lançamento entra ou sai. */
function useInvalidarLancamentos(challengeId: string) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id ?? 'none';
  return () => invalidarLancamentos(qc, challengeId, userId);
}

/** Lança no desafio de onde o modal foi aberto. */
export function useLancarDesafio(challengeId: string) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const invalidar = useInvalidarLancamentos(challengeId);
  return useMutation({
    mutationFn: (payload: PayloadLancamento) => lancarAtividade(payload),
    onSuccess: () =>
      Promise.all([
        invalidar(),
        qc.invalidateQueries({ queryKey: queryKeys.desafioFavoritos(user?.id ?? 'none') }),
      ]),
  });
}

/** Apaga o próprio lançamento (até 24 h). */
export function useApagarLancamento(challengeId: string) {
  const invalidar = useInvalidarLancamentos(challengeId);
  return useMutation({
    mutationFn: (entryId: string) => apagarLancamento(entryId),
    onSuccess: invalidar,
  });
}
