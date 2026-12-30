import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  banirMembro,
  desbanirMembro,
  excluirDesafio,
  listarBanidos,
  listarMembros,
  removerMembro,
  sairDoDesafio,
  salvarEdicao,
} from '@/services/desafioAjustes';
import type { PayloadEdicao } from '@/lib/desafioAjustes';
import { queryKeys } from '@/lib/queryKeys';
import { useAuth } from './useAuth';
import { esquecerDesafio, invalidarChaves, invalidarParticipantes } from './desafioCache';
import { useDesafio } from './useDesafioDetalhe';
import { useDesafiosLiberado } from './useDesafiosLiberado';
import { invalidarMeusDesafios } from './useMeusDesafios';

/** Dados e ações da tela de ajustes do desafio. */
export function useAjustesDesafio(id: string | undefined) {
  const { user } = useAuth();
  const userId = user?.id ?? 'none';
  const liberado = useDesafiosLiberado();
  const qc = useQueryClient();
  const chave = id ?? 'none';
  const ativo = !!id && liberado === true;

  const detalhe = useDesafio(id);
  const souDono = detalhe.data?.my_role === 'owner';

  const membros = useQuery({
    queryKey: queryKeys.desafioMembros(chave),
    queryFn: () => listarMembros(id as string),
    enabled: ativo && souDono,
  });
  const banidos = useQuery({
    queryKey: queryKeys.desafioBanidos(chave),
    queryFn: () => listarBanidos(id as string),
    enabled: ativo && souDono,
  });

  const aoMudarPessoas = () => invalidarParticipantes(qc, chave, userId);
  const aoSumir = () => esquecerDesafio(qc, chave, userId);

  const salvar = useMutation({
    mutationFn: (payload: PayloadEdicao) => salvarEdicao(chave, payload),
    // Editar nome, descrição e regras não mexe em membros, banidos nem feed.
    onSuccess: () =>
      Promise.all([
        invalidarChaves(qc, [queryKeys.desafioDetalhe(chave)]),
        invalidarMeusDesafios(qc, userId),
      ]),
  });
  const excluir = useMutation({ mutationFn: () => excluirDesafio(chave), onSuccess: aoSumir });
  const sair = useMutation({ mutationFn: () => sairDoDesafio(chave), onSuccess: aoSumir });
  const remover = useMutation({
    mutationFn: (uid: string) => removerMembro(chave, uid),
    onSuccess: aoMudarPessoas,
  });
  const banir = useMutation({
    mutationFn: (uid: string) => banirMembro(chave, uid),
    onSuccess: aoMudarPessoas,
  });
  const desbanir = useMutation({
    mutationFn: (uid: string) => desbanirMembro(chave, uid),
    // Desbanir só tira da lista de banidos; a pessoa precisa pedir para entrar de novo.
    onSuccess: () =>
      invalidarChaves(qc, [queryKeys.desafioBanidos(chave), queryKeys.desafioMembros(chave)]),
  });

  return {
    detalhe,
    membros,
    banidos,
    souDono,
    salvar: salvar.mutateAsync,
    salvando: salvar.isPending,
    excluir: excluir.mutateAsync,
    excluindo: excluir.isPending,
    sair: sair.mutateAsync,
    saindo: sair.isPending,
    remover: remover.mutateAsync,
    banir: banir.mutateAsync,
    desbanir: desbanir.mutateAsync,
    /** true enquanto remover/banir/desbanir está em andamento (trava os botões). */
    mexendoEmMembro: remover.isPending || banir.isPending || desbanir.isPending,
  };
}
