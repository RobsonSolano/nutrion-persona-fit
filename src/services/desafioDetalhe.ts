import { supabase } from './supabase';
import { urlsAssinadas } from './desafioMidia';
import {
  TAMANHO_PAGINA_FEED,
  caminhosDasFotos,
  comUrlsDeFoto,
  type CursorFeed,
} from '@/lib/desafioFeed';
import { captureError } from '@/lib/sentry';
import type { DesafioDetalhe, LancamentoFeedV2, LinhaRanking, PeriodoRanking } from '@/types/desafios';

/** `challenge_detail`: o servidor responde `desafio_nao_encontrado` para quem não é membro ativo. */
export async function buscarDesafio(id: string): Promise<DesafioDetalhe> {
  const { data, error } = await supabase.rpc('challenge_detail', { p_challenge_id: id });
  if (error) throw error;
  if (!data) throw new Error('desafio_nao_encontrado');
  return data as unknown as DesafioDetalhe;
}

/** `challenge_feed_v3` (com a moderação), com as URLs das fotos assinadas numa única chamada por página. */
export async function listarFeedV2(id: string, cursor?: CursorFeed | null): Promise<LancamentoFeedV2[]> {
  const { data, error } = await supabase.rpc('challenge_feed_v3', {
    p_challenge_id: id,
    p_before: cursor?.before ?? undefined,
    p_before_id: cursor?.beforeId ?? undefined,
    p_limit: TAMANHO_PAGINA_FEED,
  });
  if (error) throw error;
  const itens = (data ?? []) as unknown as LancamentoFeedV2[];
  // Falha ao assinar não derruba o feed: ele aparece sem as fotos.
  let urls: Record<string, string> = {};
  try {
    urls = await urlsAssinadas(caminhosDasFotos(itens));
  } catch (e) {
    captureError(e, { acao: 'desafio-fotos-assinar' });
  }
  return comUrlsDeFoto(itens, urls);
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
