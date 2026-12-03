import { useQuery } from '@tanstack/react-query';
import { gateRoute } from '@/lib/accessGate';
import { fetchMyAccessGate } from '@/services/accessGate';
import { useAuth } from './useAuth';

/**
 * Gate de acesso (bloqueio por pagamento ou suspensão). `kind`/`route` só
 * aparecem quando o servidor confirma: erro, carregamento e falta de rede
 * valem como acesso normal (fail-open), pra nunca travar quem está em dia.
 */
export function useAccessGate() {
  const { user } = useAuth();
  const userId = user?.id;

  const q = useQuery({
    queryKey: ['access-gate', userId ?? 'none'],
    queryFn: fetchMyAccessGate,
    enabled: !!userId,
    staleTime: 60_000,
    retry: 1,
  });

  const kind = q.isSuccess ? q.data : null;
  return {
    kind,
    route: gateRoute(kind),
    isChecking: !!userId && q.isLoading,
    recheck: q.refetch,
    isRechecking: q.isRefetching,
  };
}
