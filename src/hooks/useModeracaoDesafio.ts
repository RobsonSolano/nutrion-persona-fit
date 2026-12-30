import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  bloquearUsuario,
  denunciar,
  desbloquearUsuario,
  listarBloqueados,
  listarDenuncias,
  resolverDenuncia,
} from '@/services/desafioModeracao';
import { esquecerUrlAssinada } from '@/services/desafioMidia';
import { notificarConteudoDenunciado } from '@/services/desafioPush';
import { queryKeys } from '@/lib/queryKeys';
import type { AcaoOrganizador, AlvoDenuncia, MotivoDenuncia } from '@/types/desafios';
import { useAuth } from './useAuth';
import { useDesafiosLiberado } from './useDesafiosLiberado';
import { invalidarChaves, invalidarLancamentos, invalidarParticipantes } from './desafioCache';
import { invalidarMeusDesafios } from './useMeusDesafios';

type Denuncia = {
  alvo: AlvoDenuncia;
  /** Lançamento (`entry`) ou desafio (`cover`). */
  id: string;
  motivo: MotivoDenuncia;
  detalhe: string | null;
  /** Foto denunciada: a URL assinada sai do cache. */
  photoPath?: string | null;
};

export function useDenunciar(challengeId: string) {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: (v: Denuncia) => denunciar(v.alvo, v.id, v.motivo, v.detalhe),
    onSuccess: async (r, v) => {
      // Só a denúncia que ocultou avisa o organizador (nunca capa: o servidor devolve false).
      if (r.avisar_organizador) notificarConteudoDenunciado(challengeId, v.id);
      if (v.photoPath) esquecerUrlAssinada(v.photoPath);
      const chaves: (readonly unknown[])[] = [queryKeys.desafioDetalhe(challengeId)];
      if (v.alvo === 'entry') chaves.push(queryKeys.desafioLancamento(v.id));
      await Promise.all([
        invalidarChaves(qc, chaves),
        invalidarLancamentos(qc, challengeId, user?.id ?? 'none'),
      ]);
    },
  });
}

/** O bloqueio vale em todos os desafios: invalida por prefixo. */
function invalidarBloqueio(qc: QueryClient, userId: string) {
  return Promise.all([
    invalidarChaves(qc, [
      queryKeys.desafioFeedTodos(),
      queryKeys.desafioRankingTodos(),
      queryKeys.desafioLancamentoTodos(),
      queryKeys.desafioDetalheTodos(),
      queryKeys.desafiosBloqueados(userId),
    ]),
    invalidarMeusDesafios(qc, userId),
  ]);
}

export function useBloquear() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: bloquearUsuario,
    onSuccess: () => invalidarBloqueio(qc, user?.id ?? 'none'),
  });
}

export function useDesbloquear() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: desbloquearUsuario,
    onSuccess: () => invalidarBloqueio(qc, user?.id ?? 'none'),
  });
}

/** Pessoas que eu bloqueei; só consulta com usuário logado e Desafios liberado. */
export function useBloqueados() {
  const { user } = useAuth();
  const userId = user?.id;
  const liberado = useDesafiosLiberado();
  return useQuery({
    queryKey: queryKeys.desafiosBloqueados(userId ?? 'none'),
    queryFn: listarBloqueados,
    enabled: !!userId && liberado === true,
  });
}

/** Fila do organizador. Quem não é dono recebe o erro do servidor (sem isso a tela não sairia do carregando). */
export function useDenunciasDesafio(challengeId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.desafioDenuncias(challengeId ?? 'none'),
    queryFn: () => listarDenuncias(challengeId as string),
    enabled: !!challengeId,
    retry: false,
  });
}

export function useResolverDenuncia(challengeId: string | undefined) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const id = challengeId ?? '';
  return useMutation({
    mutationFn: (v: { entryId: string; acao: AcaoOrganizador }) => resolverDenuncia(v.entryId, v.acao),
    onSuccess: async (_r, { entryId }) => {
      await Promise.all([
        invalidarChaves(qc, [queryKeys.desafioDenuncias(id), queryKeys.desafioLancamento(entryId)]),
        invalidarParticipantes(qc, id, user?.id ?? 'none'),
      ]);
    },
  });
}
