import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { decidirPedido, listarPedidos } from '@/services/desafioPedidos';
import { notificarAprovacao } from '@/services/desafioPush';
import { queryKeys } from '@/lib/queryKeys';
import { useAuth } from './useAuth';
import { invalidarChaves, invalidarParticipantes } from './desafioCache';
import { invalidarMeusDesafios } from './useMeusDesafios';

/** Pedidos de entrada do desafio (tela do organizador). */
export function usePedidosDesafio(challengeId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.desafioPedidos(challengeId ?? 'none'),
    queryFn: () => listarPedidos(challengeId as string),
    enabled: !!challengeId,
    retry: false,
  });
}

/** Aprovar/recusar. Aprovado: avisa o aluno (push). Atualiza lista, selo e contagens. */
export function useDecidirPedido(challengeId: string | undefined) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const id = challengeId ?? '';
  const m = useMutation({
    mutationFn: (v: { userId: string; aprovar: boolean }) =>
      decidirPedido(id, v.userId, v.aprovar),
    onSuccess: (_status, v) => {
      if (v.aprovar) notificarAprovacao(id, v.userId);
      const userId = user?.id ?? 'none';
      // Aprovar muda quem participa (detalhe, ranking, membros dos Ajustes, selo): tudo junto.
      // Recusar só mexe nos pedidos e no selo; os membros seguem os mesmos.
      void (v.aprovar
        ? invalidarParticipantes(qc, id, userId)
        : Promise.all([
            invalidarChaves(qc, [queryKeys.desafioPedidos(id)]),
            invalidarMeusDesafios(qc, userId),
          ]));
    },
  });
  return { decidir: m.mutateAsync, decidindo: m.isPending };
}
