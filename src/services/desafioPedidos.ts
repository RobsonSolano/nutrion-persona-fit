import { supabase } from './supabase';
import type { PedidoEntrada } from '@/types/desafios';

/** Pedidos de entrada pendentes (só o organizador; o servidor recusa os demais). */
export async function listarPedidos(challengeId: string): Promise<PedidoEntrada[]> {
  const { data, error } = await supabase.rpc('list_join_requests', {
    p_challenge_id: challengeId,
  });
  if (error) throw error;
  return (data ?? []) as PedidoEntrada[];
}

/** Aprova (`active`) ou recusa (`rejected`) o pedido. Devolve o status final. */
export async function decidirPedido(
  challengeId: string,
  userId: string,
  aprovar: boolean,
): Promise<string> {
  const { data, error } = await supabase.rpc('decide_join_request', {
    p_challenge_id: challengeId,
    p_user_id: userId,
    p_approve: aprovar,
  });
  if (error) throw error;
  return String((data as { status?: string } | null)?.status ?? '');
}
