import { supabase } from './supabase';
import type { PayloadCardioGps, PayloadCardioManual } from '@/lib/cardioActivity';
import type { CardioActivity } from '@/types/database';

export type PayloadCardio = PayloadCardioManual | PayloadCardioGps;

export type ResultadoLogCardio = {
  cardio_id: string;
  session_id: string;
  created: boolean;
};

/**
 * Grava a sessão de treino e o cárdio na mesma transação (RPC idempotente
 * por `client_id`). O dono vem de `auth.uid()` no servidor.
 */
export async function logCardioActivity(
  payload: PayloadCardio,
): Promise<ResultadoLogCardio> {
  const { data, error } = await supabase.rpc('log_cardio_activity', {
    p: payload,
  });
  if (error) throw error;
  return data as ResultadoLogCardio;
}

export async function fetchLastCardio(
  userId: string,
): Promise<CardioActivity | null> {
  const { data, error } = await supabase
    .from('cardio_activities')
    .select('*')
    .eq('user_id', userId)
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data ?? null) as CardioActivity | null;
}

export async function listCardio(
  userId: string,
  limit = 100,
): Promise<CardioActivity[]> {
  const { data, error } = await supabase
    .from('cardio_activities')
    .select('*')
    .eq('user_id', userId)
    .order('started_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as CardioActivity[];
}

export async function fetchCardio(id: string): Promise<CardioActivity | null> {
  const { data, error } = await supabase
    .from('cardio_activities')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return (data ?? null) as CardioActivity | null;
}

/** Apaga a `workout_sessions`; a cascata remove o cárdio. */
export async function deleteCardio(sessionId: string): Promise<void> {
  const { error } = await supabase
    .from('workout_sessions')
    .delete()
    .eq('id', sessionId);
  if (error) throw error;
}
