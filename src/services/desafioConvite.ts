import { supabase } from './supabase';
import { lancarSeErroDesafio } from '@/lib/desafiosErro';
import { needsUpgradeFromRpcError } from '@/lib/needsUpgrade';
import { normalizarCodigo } from '@/lib/challengeCodigo';
import type { DesafioPreview } from '@/types/desafios';

/** Gera outro código; o antigo para de funcionar na hora. Devolve o código novo. */
export async function gerarNovoCodigo(challengeId: string): Promise<string> {
  const { data, error } = await supabase.rpc('rotate_invite_code', {
    p_challenge_id: challengeId,
  });
  if (error) throw error;
  return String(data ?? '');
}

/**
 * Prévia pelo código. Código inválido / muitas tentativas voltam como `{ erro }`
 * (para a tentativa ser contada): `lancarSeErroDesafio` converte em erro.
 */
export async function buscarPreviaDesafio(codigo: string): Promise<DesafioPreview> {
  const { data, error } = await supabase.rpc('challenge_preview', {
    p_code: normalizarCodigo(codigo),
  });
  if (error) throw error;
  return lancarSeErroDesafio(data) as unknown as DesafioPreview;
}

/** Pede entrada (fica `pending`). PT402 vira NeedsUpgradeError (limite do plano). */
export async function pedirEntradaDesafio(
  codigo: string,
): Promise<{ challenge_id: string; status: string }> {
  const { data, error } = await supabase.rpc('request_join_challenge', {
    p_code: normalizarCodigo(codigo),
  });
  if (error) throw needsUpgradeFromRpcError(error, 'challenge_multi') ?? error;
  return lancarSeErroDesafio(data) as unknown as { challenge_id: string; status: string };
}
