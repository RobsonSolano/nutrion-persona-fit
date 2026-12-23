import { supabase } from './supabase';

/** O aceite fica no servidor (idempotente) e não é pedido de novo. */
export async function fetchTermosAceitos(): Promise<boolean> {
  const { data, error } = await supabase.rpc('challenge_terms_accepted');
  if (error) throw error;
  return data === true;
}

export async function aceitarTermos(): Promise<void> {
  const { error } = await supabase.rpc('accept_challenge_terms');
  if (error) throw error;
}
