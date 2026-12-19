import { supabase } from './supabase';
import type {
  DisabilityType,
  GoalType,
  MetricType,
  Modality,
  Profile,
  RoutineExerciseInsert,
  Sex,
  WeeklyFrequency,
  WorkoutRoutine,
} from '@/types/database';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;
const FN_URL = `${SUPABASE_URL}/functions/v1/onboarding-plan`;

export type OnboardingInput = {
  full_name: string | null;
  sex: Sex | null;
  birth_year: number | null;
  weight_kg: number | null;
  height_cm: number | null;
  goal_type: GoalType | null;
  goal_weight_kg: number | null;
  goal_target_date: string | null;
  practices_sport: boolean | null;
  sports: string[] | null;
  weekly_frequency: WeeklyFrequency | null;
  water_goal_ml: number | null;
  allergies: string | null;
  physical_limitations: string | null;
  has_disability: boolean | null;
  disability_types: DisabilityType[];
  disability_notes: string | null;
  bio: string | null;
};

export type PlanRoutineExercise = {
  exercise_id: string;
  exercise_name: string;
  equipment?: string | null;
  sets: number;
  reps_min: number;
  reps_max: number;
  weight_min_kg?: number | null;
  weight_max_kg?: number | null;
  duration_min?: number | null;
  notes?: string | null;
  /** Marcado pelo gerador a partir do grupo do exercício. */
  metric_type?: MetricType;
};

export type PlanRoutine = {
  name: string;
  modality: Modality;
  group_slug: string | null;
  description?: string | null;
  exercises: PlanRoutineExercise[];
};

export type OnboardingPlan = {
  calorie_goal: number;
  protein_goal_g: number;
  water_goal_ml: number;
  routines: PlanRoutine[];
  rationale: string;
};

/**
 * Chama a edge function onboarding-plan via fetch direto pra capturar detalhes
 * de erro (429, 502, etc.) — mesma estratégia do chat-ai.
 */
export async function generateOnboardingPlan(
  input: OnboardingInput,
): Promise<OnboardingPlan> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) {
    throw new Error('Sessão expirada. Faça login de novo.');
  }

  const res = await fetch(FN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      apikey: ANON_KEY,
    },
    body: JSON.stringify(input),
  });

  if (!res.ok) {
    const text = await res.text();
    let detail = text;
    try {
      const parsed = JSON.parse(text);
      detail = parsed?.detail ?? parsed?.error ?? text;
    } catch {
      // mantém texto cru
    }
    if (res.status === 429) {
      throw new Error(String(detail));
    }
    throw new Error(`${res.status} · ${detail}`);
  }

  const data = (await res.json()) as { plan?: OnboardingPlan };
  if (!data?.plan) {
    throw new Error('Resposta inválida da função onboarding-plan');
  }
  return data.plan;
}

export async function markOnboardingSkipped(userId: string): Promise<Profile> {
  const { data, error } = await supabase
    .from('profiles')
    .update({ onboarding_skipped_at: new Date().toISOString() })
    .eq('id', userId)
    .select('*')
    .single();
  if (error) throw error;
  return data as Profile;
}

/**
 * Salva o resultado do onboarding em batch:
 *  1. Atualiza o profile com inputs + metas da IA (onboarding_completed_at = now)
 *  2. Cria as rotinas sugeridas (+ exercícios prescritos)
 */
export async function saveOnboardingResult(params: {
  userId: string;
  input: OnboardingInput;
  plan: OnboardingPlan;
}): Promise<{ profile: Profile; routines: WorkoutRoutine[] }> {
  const { userId, input, plan } = params;

  const now = new Date().toISOString();

  // 1) Profile (metas + dados pessoais do onboarding)
  const profilePatch: Partial<Profile> = {
    full_name: input.full_name,
    sex: input.sex,
    birth_year: input.birth_year,
    weight_kg: input.weight_kg,
    height_cm: input.height_cm,
    goal_type: input.goal_type,
    goal_weight_kg: input.goal_weight_kg,
    goal_target_date: input.goal_target_date,
    practices_sport: input.practices_sport,
    sports: input.sports,
    weekly_frequency: input.weekly_frequency,
    allergies: input.allergies,
    physical_limitations: input.physical_limitations,
    has_disability: input.has_disability,
    disability_types: input.disability_types,
    disability_notes: input.disability_notes,
    bio: input.bio,
    daily_calorie_goal: plan.calorie_goal,
    protein_goal_g: plan.protein_goal_g,
    water_goal_ml: plan.water_goal_ml,
    // "Por que esse plano" — antes a explicação só aparecia na tela final e
    // se perdia; agora fica no perfil e aparece em Meus Treinos.
    plan_rationale: plan.rationale?.trim() || null,
    plan_rationale_at: now,
    onboarding_completed_at: now,
    onboarding_skipped_at: null,
  };

  const { data: profile, error: pErr } = await supabase
    .from('profiles')
    .update(profilePatch)
    .eq('id', userId)
    .select('*')
    .single();
  if (pErr) throw pErr;

  // 1.5) Arquiva rotinas existentes do usuário antes de criar as novas.
  // Senão, refazer onboarding empilha rotinas antigas (musculação) com as
  // novas (calistenia/crossfit/etc), poluindo a lista.
  await archiveActiveRoutines(userId);

  // 2) Rotinas sugeridas (+ exercícios prescritos)
  const createdRoutines = await insertPlanRoutines(userId, plan.routines);

  return { profile: profile as Profile, routines: createdRoutines };
}

/**
 * Arquiva as rotinas ativas do usuário. is_archived=true preserva o histórico
 * (sessões antigas continuam funcionando) mas tira da listagem ativa.
 */
export async function archiveActiveRoutines(
  userId: string,
  /** Rotinas que ficam ativas (as recém-criadas, quando arquiva depois). */
  keepIds: string[] = [],
): Promise<void> {
  let query = supabase
    .from('workout_routines')
    .update({ is_archived: true })
    .eq('user_id', userId)
    .eq('is_archived', false);
  if (keepIds.length > 0) query = query.not('id', 'in', `(${keepIds.join(',')})`);
  const { error } = await query;
  if (error) throw error;
}

/**
 * Grava as rotinas de um plano gerado pela IA (onboarding ou "Gerar novo
 * treino") com os exercícios prescritos. Resolve group_slug → group_id.
 */
export async function insertPlanRoutines(
  userId: string,
  routines: PlanRoutine[],
): Promise<WorkoutRoutine[]> {
  const slugs = Array.from(
    new Set(routines.map((r) => r.group_slug).filter((s): s is string => !!s)),
  );
  const groupIdBySlug = new Map<string, string>();
  if (slugs.length > 0) {
    const { data: groups, error: gErr } = await supabase
      .from('exercise_groups')
      .select('id, slug')
      .in('slug', slugs);
    if (gErr) throw gErr;
    for (const g of groups ?? []) {
      groupIdBySlug.set(g.slug, g.id);
    }
  }

  return Promise.all(
    routines.map(async (r) => {
      const { data: routine, error: rErr } = await supabase
        .from('workout_routines')
        .insert({
          user_id: userId,
          name: r.name,
          modality: r.modality,
          group_id: r.group_slug
            ? groupIdBySlug.get(r.group_slug) ?? null
            : null,
          description: r.description ?? null,
        })
        .select('*')
        .single();
      if (rErr) throw rErr;

      if (r.exercises.length > 0) {
        const rows: (RoutineExerciseInsert & { routine_id: string })[] =
          r.exercises.map((ex, i) => ({
            routine_id: routine.id,
            exercise_id: ex.exercise_id,
            exercise_name: ex.exercise_name,
            equipment: ex.equipment ?? null,
            sort_order: i,
            sets: ex.sets,
            reps_min: ex.reps_min,
            reps_max: ex.reps_max,
            weight_min_kg: ex.weight_min_kg ?? null,
            weight_max_kg: ex.weight_max_kg ?? null,
            duration_min: ex.duration_min ?? null,
            // O gerador marca cárdio pelo grupo do exercício; plano antigo
            // (sem o campo) entra como força.
            metric_type: ex.metric_type ?? 'strength',
            distance_min_m: null,
            distance_max_m: null,
            cadence_rpm: null,
            // O plano gerado pela IA não prescreve série conjunta — o
            // professor monta o bi-set depois, no editor.
            pair_key: null,
            pair_role: null,
            notes: ex.notes ?? null,
          }));
        const { error: exErr } = await supabase
          .from('workout_routine_exercises')
          .insert(rows);
        if (exErr) throw exErr;
      }

      return routine as WorkoutRoutine;
    }),
  );
}

export type ResetOnboardingMode = 'merge' | 'discard';

/**
 * Marca o perfil para refazer o onboarding — zera `onboarding_completed_at`
 * para o gate de redirect disparar novamente.
 *
 * mode='merge'  → mantém rotinas existentes; o saveOnboardingResult posterior
 *                 arquivará as ativas e criará as novas (comportamento padrão).
 * mode='discard'→ deleta TODAS as rotinas (ativas + arquivadas) antes de zerar
 *                 o onboarding. workout_sessions referenciam routine_id com
 *                 ON DELETE SET NULL — histórico de sessões é preservado.
 */
export async function resetOnboarding(
  userId: string,
  mode: ResetOnboardingMode = 'merge',
): Promise<Profile> {
  // Update profile primeiro: se o delete falhar depois, o usuário já vê
  // "completar onboarding" no perfil (estado consistente). Sem transação
  // disponível no client; essa ordem minimiza o risco de ficar com rotinas
  // ativas + onboarding marcado como completo.
  const { data, error } = await supabase
    .from('profiles')
    .update({
      onboarding_completed_at: null,
      onboarding_skipped_at: null,
    })
    .eq('id', userId)
    .select('*')
    .single();
  if (error) throw error;

  if (mode === 'discard') {
    const { error: delErr } = await supabase
      .from('workout_routines')
      .delete()
      .eq('user_id', userId);
    if (delErr) throw delErr;
  }

  return data as Profile;
}
