import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { aceitarTermos, fetchTermosAceitos } from '@/services/desafioTermos';
import { queryKeys } from '@/lib/queryKeys';
import { useAuth } from './useAuth';

/** `aceitos` é `undefined` enquanto carrega; `aceitar` grava no servidor e atualiza a chave. */
export function useTermosDesafios() {
  const { user } = useAuth();
  const userId = user?.id;
  const qc = useQueryClient();
  const key = queryKeys.desafiosTermos(userId ?? 'none');
  const q = useQuery({
    queryKey: key,
    queryFn: fetchTermosAceitos,
    enabled: !!userId,
    staleTime: 5 * 60_000,
  });
  const m = useMutation({
    mutationFn: aceitarTermos,
    onSuccess: () => qc.setQueryData(key, true),
  });
  return {
    aceitos: q.data,
    aceitar: m.mutateAsync,
    aceitando: m.isPending,
  };
}
