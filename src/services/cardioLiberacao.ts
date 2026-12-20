import { supabase } from './supabase';

/**
 * Cárdio liberado para o usuário logado (RPC cardio_liberado). A lista de ids
 * nunca chega ao app: só o booleano. Erro sobe; o hook trata como não liberado.
 */
export async function fetchCardioLiberado(): Promise<boolean> {
  const { data, error } = await supabase.rpc('cardio_liberado');
  if (error) throw error;
  return data === true;
}
