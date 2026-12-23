import { supabase } from './supabase';
import { apagarFotoLancamento } from './desafioFotoLancamento';
import type { PayloadLancamento, ResultadoLancamento } from '@/types/desafios';

/**
 * `add_challenge_entry`: o servidor valida tudo de novo (membro ativo, período,
 * janela, limite do dia, velocidade) e calcula `points_raw`; o app nunca envia pontos.
 */
export async function lancarAtividade(payload: PayloadLancamento): Promise<ResultadoLancamento> {
  const { data, error } = await supabase.rpc('add_challenge_entry', { p: payload });
  if (error) throw error;
  const r = data as Partial<ResultadoLancamento> | null;
  if (!r || typeof r.entry_id !== 'string' || typeof r.points_raw !== 'number') {
    throw new Error('Resposta inválida ao lançar a atividade.');
  }
  return {
    entry_id: r.entry_id,
    points_raw: r.points_raw,
    // Servidor antigo sem o campo: cai no valor cru.
    points_counted: typeof r.points_counted === 'number' ? r.points_counted : r.points_raw,
    local_day: String(r.local_day ?? ''),
  };
}

/**
 * `delete_challenge_entry`: só o autor, até 24 h (`lancamento_prazo_apagar` depois disso).
 * A foto só é apagada depois que o lançamento saiu.
 */
export async function apagarLancamento(entryId: string, photoPath: string | null): Promise<void> {
  const { error } = await supabase.rpc('delete_challenge_entry', { p_entry_id: entryId });
  if (error) throw error;
  if (photoPath) await apagarFotoLancamento(photoPath);
}

/** `challenge_activity_favorites`: as 3 atividades que eu mais lancei (chaves), em qualquer desafio. */
export async function listarFavoritosAtividades(): Promise<string[]> {
  const { data, error } = await supabase.rpc('challenge_activity_favorites');
  if (error) throw error;
  return ((data ?? []) as { activity_key: string }[]).map((r) => r.activity_key);
}
