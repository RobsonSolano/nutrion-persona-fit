import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  apagarLancamento,
  editarLancamento,
  enviarLancamento,
  lancarAtividade,
  listarFavoritosAtividades,
} from '@/services/desafioLancamento';
import { friendlyMessage } from '@/lib/friendlyError';
import { queryKeys } from '@/lib/queryKeys';
import { captureError } from '@/lib/sentry';
import type { ItemLancarEm, ResultadoPorDesafio } from '@/lib/desafioLancarEm';
import { useAuth } from './useAuth';
import { invalidarChaves, invalidarLancamentos } from './desafioCache';
import { invalidarMeusDesafios } from './useMeusDesafios';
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

/**
 * Lança a mesma atividade em vários desafios: uma chamada de `add_challenge_entry`
 * por desafio (em paralelo). Uma falha não derruba as outras; o resultado traz
 * o que entrou e o que falhou em cada um.
 */
export function useLancarEmVarios() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (itens: ItemLancarEm[]): Promise<ResultadoPorDesafio[]> => {
      return Promise.all(
        itens.map(async (it): Promise<ResultadoPorDesafio> => {
          try {
            const r = await lancarAtividade(it.payload);
            return { id: it.id, name: it.name, ok: true, pontos: r.points_counted };
          } catch (e) {
            captureError(e, { tela: 'desafio-lancar-varios', challengeId: it.id });
            return { id: it.id, name: it.name, ok: false, mensagem: friendlyMessage(e) };
          }
        }),
      );
    },
    onSuccess: async (rs) => {
      const userId = user?.id ?? 'none';
      await Promise.all([
        ...rs
          .filter((r) => r.ok)
          .map((r) => invalidarChaves(qc, [queryKeys.desafioFeed(r.id), queryKeys.desafioRankingBase(r.id)])),
        invalidarMeusDesafios(qc, userId),
        qc.invalidateQueries({ queryKey: queryKeys.desafioFavoritos(userId) }),
      ]);
    },
  });
}

/** Lançamento com foto: envia a foto e chama `add_challenge_checkin` em cada desafio. */
export function useLancarCheckin() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: enviarLancamento,
    onSuccess: async ({ resultados, estado }) => {
      const userId = user?.id ?? 'none';
      // Sem resposta também invalida: o lançamento pode ter sido gravado.
      const mudaram = resultados.filter((r) => r.ok || estado.incertos[r.id]);
      await Promise.all([
        ...mudaram.map((r) =>
          invalidarChaves(qc, [queryKeys.desafioFeed(r.id), queryKeys.desafioRankingBase(r.id)]),
        ),
        invalidarMeusDesafios(qc, userId),
        qc.invalidateQueries({ queryKey: queryKeys.desafioFavoritos(userId) }),
      ]);
    },
  });
}

/** Edita o próprio lançamento (até 24 h). */
export function useEditarCheckin(challengeId: string) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const invalidar = useInvalidarLancamentos(challengeId);
  return useMutation({
    mutationFn: editarLancamento,
    // Também no erro: sem resposta, a edição pode ter sido gravada.
    onSettled: async (_r, _e, { entryId }) => {
      await Promise.all([
        invalidar(),
        qc.invalidateQueries({ queryKey: queryKeys.desafioFavoritos(user?.id ?? 'none') }),
        qc.invalidateQueries({ queryKey: queryKeys.desafioLancamento(entryId) }),
      ]);
    },
  });
}

/** Apaga o próprio lançamento (até 24 h). */
export function useApagarLancamento(challengeId: string) {
  const invalidar = useInvalidarLancamentos(challengeId);
  return useMutation({
    mutationFn: ({ entryId, photoPath }: { entryId: string; photoPath: string | null }) =>
      apagarLancamento(entryId, photoPath),
    onSuccess: invalidar,
  });
}
