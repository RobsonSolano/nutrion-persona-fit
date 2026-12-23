import { supabase } from './supabase';
import type { DesafioResumo } from '@/types/desafios';

export async function listarMeusDesafios(): Promise<DesafioResumo[]> {
  const { data, error } = await supabase.rpc('my_challenges');
  if (error) throw error;
  return (data ?? []) as unknown as DesafioResumo[];
}

/** Pedidos pendentes somados nos desafios não encerrados que eu organizo. */
export async function contarPendenciasDesafios(): Promise<number> {
  const { data, error } = await supabase.rpc('challenge_pending_badge');
  if (error) throw error;
  return typeof data === 'number' ? data : 0;
}
