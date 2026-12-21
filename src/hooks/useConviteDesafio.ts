import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  buscarPreviaDesafio,
  gerarNovoCodigo,
  pedirEntradaDesafio,
} from '@/services/desafioConvite';
import { notificarPedidoEntrada } from '@/services/desafioPush';
import { codigoCompleto, normalizarCodigo } from '@/lib/challengeCodigo';
import { queryKeys } from '@/lib/queryKeys';
import { useAuth } from './useAuth';
import { useDesafio } from './useDesafioDetalhe';

/** Detalhe do desafio para a tela de convite + mutação "Novo" (gera outro código). */
export function useConviteDesafio(challengeId: string | undefined) {
  const qc = useQueryClient();
  const id = challengeId ?? '';
  const detalhe = useDesafio(challengeId);
  const novo = useMutation({
    mutationFn: () => gerarNovoCodigo(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.desafioDetalhe(id) }),
  });
  return { detalhe, gerarNovo: novo.mutateAsync, gerando: novo.isPending };
}

/** Prévia pelo código: só consulta com 8 caracteres válidos e quando `ativo`. */
export function usePreviaDesafio(codigo: string, ativo: boolean) {
  const { user } = useAuth();
  const c = normalizarCodigo(codigo);
  return useQuery({
    queryKey: queryKeys.desafioPrevia(user?.id ?? 'none', c),
    queryFn: () => buscarPreviaDesafio(c),
    enabled: ativo && !!user?.id && codigoCompleto(c),
    // Cada consulta conta no limite de 10/hora: nada de refetch automático.
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

/** Pede entrada, avisa o organizador (push) e atualiza "Meus desafios". */
export function usePedirEntradaDesafio() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: (codigo: string) => pedirEntradaDesafio(codigo),
    onSuccess: (r) => {
      notificarPedidoEntrada(r.challenge_id);
      void qc.invalidateQueries({ queryKey: queryKeys.meusDesafios(user?.id ?? 'none') });
    },
  });
  return { pedir: m.mutateAsync, pedindo: m.isPending };
}
