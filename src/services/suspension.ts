import { supabase } from './supabase';

/**
 * Reconcilia o acesso dos alunos do professor logado (reativa suspensos ao
 * subir de plano, suspende excedente ao cair). No-op quando o caller não é
 * professor. Idempotente com o sync disparado pelo webhook — serve pra não
 * depender do timing dele (ex.: logo após uma compra na sessão atual).
 */
export async function syncMyCoachAccess(coachId: string): Promise<void> {
  const { error } = await supabase.rpc('sync_coach_student_access', {
    p_coach_id: coachId,
  });
  if (error) throw error;
}
