import { supabase } from './supabase';
import { needsUpgradeFromRpcError } from '@/lib/needsUpgrade';
import type { PayloadDesafio } from '@/types/desafios';

export type DesafioCriado = { id: string; invite_code: string };

/**
 * Cria o desafio no servidor (valida tudo de novo, cria o organizador como
 * `owner` ativo e gera o código). PT402 `needs_upgrade:challenge_multi` vira
 * NeedsUpgradeError para a tela abrir o paywall.
 */
export async function criarDesafio(payload: PayloadDesafio): Promise<DesafioCriado> {
  const { data, error } = await supabase.rpc('create_challenge', { p: payload });
  if (error) throw needsUpgradeFromRpcError(error, 'challenge_multi') ?? error;
  const r = data as { id?: unknown; invite_code?: unknown } | null;
  if (!r || typeof r.id !== 'string') throw new Error('Resposta inválida ao criar o desafio.');
  return { id: r.id, invite_code: typeof r.invite_code === 'string' ? r.invite_code : '' };
}
