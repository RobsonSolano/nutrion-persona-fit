import { useQuery } from '@tanstack/react-query';
import { fetchDesafiosLiberado } from '@/services/desafiosLiberacao';
import { queryKeys } from '@/lib/queryKeys';
import { useAuth } from './useAuth';

/**
 * Flag dos Desafios (DS-01). `undefined` enquanto a RPC não respondeu;
 * falha de rede = false (não liberado) até a próxima consulta.
 */
export function useDesafiosLiberado(): boolean | undefined {
  const { user } = useAuth();
  const userId = user?.id;
  const q = useQuery({
    queryKey: queryKeys.desafiosLiberado(userId ?? 'none'),
    queryFn: fetchDesafiosLiberado,
    enabled: !!userId,
    staleTime: 60_000,
    retry: 1,
  });
  return q.isError ? false : q.data;
}
