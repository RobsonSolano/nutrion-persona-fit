import { supabase } from './supabase';

export type AiFeature =
  | 'sanity_check'
  | 'onboarding_plan'
  | 'workout_generate'
  | 'coach_import_workout';

// 2 = onboarding inicial + 1 refazer no mesmo dia. Limite acumulado por dia.
export const DAILY_ONBOARDING_LIMIT = 2;

/** `successOnly`: conta só o que foi entregue (status success) — o critério
 *  de cota do generate-workout. Sem ele conta toda linha do dia. */
export async function countTodayAiUsage(
  userId: string,
  feature: AiFeature,
  { successOnly = false }: { successOnly?: boolean } = {},
): Promise<number> {
  const today = new Date().toISOString().slice(0, 10);
  let query = supabase
    .from('ai_usage_log')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('day', today)
    .eq('feature', feature);
  if (successOnly) query = query.eq('status', 'success');
  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

