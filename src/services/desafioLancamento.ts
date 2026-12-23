import { supabase } from './supabase';
import {
  apagarFotoLancamento,
  copiarFotoLancamento,
  enviarFotoLancamento,
} from './desafioFotoLancamento';
import { executarEnvio, type PedidoEnvio, type ResultadoEnvio } from '@/lib/desafioEnvio';
import { captureError } from '@/lib/sentry';
import type { PayloadCheckin, PayloadLancamento, ResultadoLancamento } from '@/types/desafios';

/** Confere a resposta das RPCs de lançar. */
function lerResultado(data: unknown): ResultadoLancamento {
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
 * `add_challenge_entry`: o servidor valida tudo de novo (membro ativo, período,
 * janela, limite do dia, velocidade) e calcula `points_raw`; o app nunca envia pontos.
 */
export async function lancarAtividade(payload: PayloadLancamento): Promise<ResultadoLancamento> {
  const { data, error } = await supabase.rpc('add_challenge_entry', { p: payload });
  if (error) throw error;
  return lerResultado(data);
}

/**
 * `add_challenge_checkin`: lançamento com foto e várias atividades. A foto já tem
 * de estar no storage; o servidor valida tudo e calcula os pontos.
 */
export async function lancarCheckin(payload: PayloadCheckin): Promise<ResultadoLancamento> {
  const { data, error } = await supabase.rpc('add_challenge_checkin', { p: payload });
  if (error) throw error;
  return lerResultado(data);
}

/** Foto no storage (envio e cópias) e o lançamento em cada desafio. */
export function enviarLancamento(p: PedidoEnvio): Promise<ResultadoEnvio> {
  return executarEnvio({
    ...p,
    deps: {
      enviarFoto: enviarFotoLancamento,
      copiarFoto: copiarFotoLancamento,
      apagarFoto: apagarFotoLancamento,
      lancar: lancarCheckin,
      capturar: (e, challengeId) => captureError(e, { tela: 'desafio-lancar-envio', challengeId }),
    },
  });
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
