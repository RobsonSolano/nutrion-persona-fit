import { supabase } from './supabase';
import type { DesafioDetalhe, LancamentoFeed, LinhaRanking, PeriodoRanking } from '@/types/desafios';

/** Itens por página do feed (o servidor limita pelo mesmo valor). */
export const TAMANHO_PAGINA_FEED = 30;

/** Cursor do feed: `occurred_at` e `entry_id` do último item recebido. */
export type CursorFeed = { before: string; beforeId: string };

/** `challenge_detail`: o servidor responde `desafio_nao_encontrado` para quem não é membro ativo. */
export async function buscarDesafio(id: string): Promise<DesafioDetalhe> {
  const { data, error } = await supabase.rpc('challenge_detail', { p_challenge_id: id });
  if (error) throw error;
  if (!data) throw new Error('desafio_nao_encontrado');
  return data as unknown as DesafioDetalhe;
}

export async function listarFeed(id: string, cursor?: CursorFeed | null): Promise<LancamentoFeed[]> {
  const { data, error } = await supabase.rpc('challenge_feed', {
    p_challenge_id: id,
    p_before: cursor?.before ?? undefined,
    p_before_id: cursor?.beforeId ?? undefined,
    p_limit: TAMANHO_PAGINA_FEED,
  });
  if (error) throw error;
  return (data ?? []) as unknown as LancamentoFeed[];
}

export async function buscarRanking(
  id: string,
  periodo: PeriodoRanking,
  ref?: string | null,
): Promise<LinhaRanking[]> {
  const { data, error } = await supabase.rpc('challenge_leaderboard', {
    p_challenge_id: id,
    p_period: periodo,
    p_ref: ref ?? undefined,
  });
  if (error) throw error;
  return (data ?? []) as unknown as LinhaRanking[];
}
