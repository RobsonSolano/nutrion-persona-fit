import { supabase } from './supabase';
import { parseAccessGate, type AccessGateKind } from '@/lib/accessGate';

/**
 * Gate de acesso do usuário logado (RPC my_access_gate): bloqueio por falta de
 * pagamento ou suspensão (que o servidor auto-cura antes de responder).
 * Erro sobe pro chamador, que trata como acesso normal (fail-open).
 */
export async function fetchMyAccessGate(): Promise<AccessGateKind | null> {
  const { data, error } = await supabase.rpc('my_access_gate');
  if (error) throw error;
  return parseAccessGate(data);
}
