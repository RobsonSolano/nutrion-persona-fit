import { supabase } from './supabase';
import type { PayloadEdicao } from '@/lib/desafioAjustes';
import type { MembroBanido, MembroDesafio } from '@/types/desafios';

/** O tipo gerado do RPC para o jsonb é `Json`; o payload já vem validado por `PayloadEdicao`. */
const comoJson = (payload: PayloadEdicao) => payload as unknown as Record<string, never>;

/** Só o organizador; o servidor recusa chave de regra depois do início (`desafio_regras_travadas`). */
export async function salvarEdicao(id: string, payload: PayloadEdicao): Promise<void> {
  const { error } = await supabase.rpc('update_challenge', {
    p_challenge_id: id,
    p: comoJson(payload),
  });
  if (error) throw error;
}

/**
 * Só o organizador; a edge function apaga as fotos do storage e depois o desafio em cascata.
 * O código do servidor (`desafio_*`) vira a mensagem do `Error`, para o `desafiosErro` traduzir.
 */
export async function excluirDesafio(id: string): Promise<void> {
  const { error } = await supabase.functions.invoke('challenge-delete', {
    body: { challenge_id: id },
  });
  if (!error) return;
  // O invoke engole o corpo de erro: lê pela resposta em `context`.
  const contexto: unknown = (error as { context?: unknown }).context;
  const corpo: { error?: unknown } | null =
    contexto instanceof Response ? await contexto.json().catch(() => null) : null;
  const codigo = corpo?.error;
  if (typeof codigo === 'string' && codigo.startsWith('desafio_')) throw new Error(codigo);
  throw error;
}

/** Participante sai (`left`); o organizador recebe `desafio_dono_nao_sai`. */
export async function sairDoDesafio(id: string): Promise<void> {
  const { error } = await supabase.rpc('leave_challenge', { p_challenge_id: id });
  if (error) throw error;
}

export async function listarMembros(id: string): Promise<MembroDesafio[]> {
  const { data, error } = await supabase.rpc('list_challenge_members', { p_challenge_id: id });
  if (error) throw error;
  return (data ?? []) as MembroDesafio[];
}

/** Só o organizador. */
export async function listarBanidos(id: string): Promise<MembroBanido[]> {
  const { data, error } = await supabase.rpc('list_banned_members', { p_challenge_id: id });
  if (error) throw error;
  return (data ?? []) as MembroBanido[];
}

export async function removerMembro(id: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_member', { p_challenge_id: id, p_user_id: userId });
  if (error) throw error;
}

export async function banirMembro(id: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc('ban_member', { p_challenge_id: id, p_user_id: userId });
  if (error) throw error;
}

export async function desbanirMembro(id: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc('unban_member', { p_challenge_id: id, p_user_id: userId });
  if (error) throw error;
}
