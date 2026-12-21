import { useQuery, type QueryClient } from '@tanstack/react-query';
import { contarPendenciasDesafios, listarMeusDesafios } from '@/services/desafiosLista';
import { queryKeys } from '@/lib/queryKeys';
import { useAuth } from './useAuth';
import { useDesafiosLiberado } from './useDesafiosLiberado';

/** O que atualizar quando a lista de desafios muda: "Meus desafios" e o selo da aba. */
export function invalidarMeusDesafios(qc: QueryClient, userId: string) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: queryKeys.meusDesafios(userId) }),
    qc.invalidateQueries({ queryKey: queryKeys.desafiosBadge(userId) }),
  ]);
}

function useDesafiosQueryBase() {
  const { user } = useAuth();
  const userId = user?.id;
  const liberado = useDesafiosLiberado();
  return { userId: userId ?? 'none', enabled: !!userId && liberado === true };
}

/** Lista "Meus desafios"; só consulta com usuário logado e Desafios liberado. */
export function useMeusDesafios() {
  const { userId, enabled } = useDesafiosQueryBase();
  return useQuery({
    queryKey: queryKeys.meusDesafios(userId),
    queryFn: listarMeusDesafios,
    enabled,
    staleTime: 30_000,
  });
}

/** Selo da aba: pedidos pendentes nos desafios que eu organizo (0 enquanto não responde). */
export function useDesafiosBadge(): number {
  const { userId, enabled } = useDesafiosQueryBase();
  const q = useQuery({
    queryKey: queryKeys.desafiosBadge(userId),
    queryFn: contarPendenciasDesafios,
    enabled,
    staleTime: 30_000,
  });
  return q.data ?? 0;
}
