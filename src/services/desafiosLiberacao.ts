import { supabase } from './supabase';

/**
 * Desafios liberados para o usuário logado (RPC desafios_liberado). A lista de
 * ids nunca chega ao app: só o booleano. Erro sobe; o hook trata como não liberado.
 */
export async function fetchDesafiosLiberado(): Promise<boolean> {
  const { data, error } = await supabase.rpc('desafios_liberado');
  if (error) throw error;
  return data === true;
}
