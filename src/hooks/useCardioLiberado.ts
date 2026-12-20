import { useQuery } from '@tanstack/react-query';
import { fetchCardioLiberado } from '@/services/cardioLiberacao';
import { queryKeys } from '@/lib/queryKeys';
import { useAuth } from './useAuth';

/**
 * Flag do Cárdio (CA-30). `undefined` enquanto a RPC não respondeu;
 * falha de rede = false (não liberado) até a próxima consulta.
 */
export function useCardioLiberado(): boolean | undefined {
  const { user } = useAuth();
  const userId = user?.id;
  const q = useQuery({
    queryKey: queryKeys.cardioLiberado(userId ?? 'none'),
    queryFn: fetchCardioLiberado,
    enabled: !!userId,
    staleTime: 60_000,
    retry: 1,
  });
  return q.isError ? false : q.data;
}
