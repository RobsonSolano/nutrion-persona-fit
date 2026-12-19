// "Gerar novo treino" (spec 2026-12-18-gerar-novo-treino): chama a edge
// function generate-workout e grava o resultado com os mesmos helpers do
// onboarding. fetch direto (como onboarding/chat) para ler o status do erro.
import { supabase } from './supabase';
import {
  archiveActiveRoutines,
  insertPlanRoutines,
  type PlanRoutine,
} from './onboarding';
import { generateWorkoutError, type GenerateWorkoutMode } from '@/lib/generateWorkout';
import type { WorkoutTarget } from '@/lib/workoutTargets';
import type { WorkoutRoutine } from '@/types/database';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;
const FN_URL = `${SUPABASE_URL}/functions/v1/generate-workout`;

export type GenerateWorkoutRequest =
  | { mode: 'full' }
  | { mode: 'target'; target: WorkoutTarget };

export type GeneratedWorkout = {
  routines: PlanRoutine[];
  /** Só no completo: nova explicação "Por que esse plano". */
  rationale: string | null;
};

export async function generateWorkout(req: GenerateWorkoutRequest): Promise<GeneratedWorkout> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) throw new Error('Sessão expirada. Faça login de novo.');

  const res = await fetch(FN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      apikey: ANON_KEY,
    },
    body: JSON.stringify(req),
  });
  if (!res.ok) throw generateWorkoutError(res.status, await res.text());

  const data = (await res.json()) as Partial<GeneratedWorkout>;
  if (!Array.isArray(data?.routines) || data.routines.length === 0) {
    throw new Error('A IA não devolveu nenhum treino. Tenta de novo daqui a pouco.');
  }
  return { routines: data.routines, rationale: data.rationale ?? null };
}

/**
 * GN-03/GN-04: o completo grava os treinos novos e SÓ DEPOIS arquiva os
 * anteriores (histórico preservado) — uma falha no meio nunca deixa a lista
 * vazia. A explicação do plano vai junto. O alvo só adiciona a rotina.
 */
export async function saveGeneratedWorkout(
  userId: string,
  mode: GenerateWorkoutMode,
  generated: GeneratedWorkout,
): Promise<WorkoutRoutine[]> {
  const created = await insertPlanRoutines(userId, generated.routines);
  if (mode === 'full') {
    await Promise.all([
      archiveActiveRoutines(
        userId,
        created.map((r) => r.id),
      ),
      supabase
        .from('profiles')
        .update({
          plan_rationale: generated.rationale?.trim() || null,
          plan_rationale_at: new Date().toISOString(),
        })
        .eq('id', userId)
        .then(({ error }) => {
          if (error) throw error;
        }),
    ]);
  }
  return created;
}
