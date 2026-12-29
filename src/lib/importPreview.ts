// Estado local da prévia da importação de treino e a conversão para o payload
// de salvar. Puro: a tela só guarda o estado e chama estas funções.

import { foldText } from '@/lib/text';
import type {
  ImportConfidence,
  ImportedExercise,
  ImportResult,
  MatchCandidate,
  SavedExerciseRef,
  SavedWorkout,
} from '@/services/workoutImport';
import type { Modality, PairRole } from '@/types/database';

/** Escolha do exercício novo (CA-01). Público vira pedido para a equipe. */
export type NewExerciseVisibility = 'privado' | 'publico';

export type LocalExercise = {
  id: string; // chave local
  name: string;
  equipment: string | null;
  sets: number | null;
  reps_min: number | null;
  reps_max: number | null;
  duration_min: number | null;
  notes: string | null;
  group_slug: string;
  matched_exercise_id: string | null;
  /** Força do casamento com a base. */
  match_confidence: ImportedExercise['match_confidence'];
  /** Confiança da IA na leitura da linha. */
  confidence?: ImportConfidence | null;
  /** Como está escrito na ficha. */
  name_raw?: string | null;
  /** Nome normalizado pela IA: volta a ele em "manter como novo". */
  ai_name?: string | null;
  match_candidates?: MatchCandidate[];
  /** Só vale para exercício novo. */
  visibility: NewExerciseVisibility;
  pair_key?: string | null;
  pair_role?: PairRole | null;
};

export type LocalWorkout = {
  id: string;
  name: string;
  modality: Modality;
  group_slug: string | null;
  exercises: LocalExercise[];
};

export function toLocalWorkouts(result: ImportResult): LocalWorkout[] {
  return result.workouts.map((w, wi) => ({
    id: `w-${wi}`,
    name: w.name || `Treino ${String.fromCharCode(65 + wi)}`,
    modality: w.modality ?? 'musculacao',
    group_slug: w.group_slug ?? null,
    exercises: (w.exercises ?? []).map((ex, ei) => ({
      id: `w-${wi}-e-${ei}`,
      name: (ex.matched_exercise_id && ex.matched_name) || ex.name,
      equipment: ex.equipment,
      sets: ex.sets,
      reps_min: ex.reps_min,
      reps_max: ex.reps_max,
      duration_min: ex.duration_min,
      notes: ex.notes,
      group_slug: ex.suggested_group_slug ?? 'full_body',
      matched_exercise_id: ex.matched_exercise_id,
      match_confidence: ex.match_confidence,
      confidence: ex.confidence ?? null,
      name_raw: ex.name_raw ?? null,
      ai_name: ex.name,
      match_candidates: ex.match_candidates ?? [],
      visibility: 'privado',
      pair_key: ex.pair_key ?? null,
      pair_role: ex.pair_role ?? null,
    })),
  }));
}

/** Tira exercícios sem nome e treinos que ficaram vazios. */
export function buildSavePayload(workouts: LocalWorkout[]): SavedWorkout[] {
  return workouts
    .map((w) => ({
      name: w.name.trim() || 'Treino',
      modality: w.modality,
      group_slug: w.group_slug,
      exercises: w.exercises
        .filter((e) => e.name.trim().length > 0)
        .map((e) => {
          const ref: SavedExerciseRef = e.matched_exercise_id
            ? { kind: 'existing', exercise_id: e.matched_exercise_id }
            : {
                kind: 'new',
                name: e.name.trim(),
                group_slug: e.group_slug,
                modality: w.modality,
                equipment: e.equipment,
                ...(e.visibility === 'publico' ? { public_request: true } : {}),
              };
          return {
            ref,
            exercise_name: e.name.trim(),
            equipment: e.equipment,
            sets: e.sets,
            reps_min: e.reps_min,
            reps_max: e.reps_max,
            duration_min: e.duration_min,
            notes: e.notes,
            ...(e.pair_key && e.pair_role
              ? { pair_key: e.pair_key, pair_role: e.pair_role }
              : {}),
          };
        }),
    }))
    .filter((w) => w.exercises.length > 0);
}

/** Exercício acrescentado à mão na prévia. */
export function newLocalExercise(id: string, groupSlug: string): LocalExercise {
  return {
    id,
    name: '',
    equipment: null,
    sets: 3,
    reps_min: 8,
    reps_max: 12,
    duration_min: null,
    notes: null,
    group_slug: groupSlug,
    matched_exercise_id: null,
    match_confidence: 'low',
    visibility: 'privado',
  };
}

function newExercises(workouts: LocalWorkout[]): LocalExercise[] {
  return workouts.flatMap((w) => w.exercises).filter((e) => !e.matched_exercise_id);
}

export function countNewExercises(workouts: LocalWorkout[]): number {
  return newExercises(workouts).length;
}

/** A escolha que todos os novos têm em comum; senão, null. */
export function commonNewVisibility(workouts: LocalWorkout[]): NewExerciseVisibility | null {
  const choices = new Set(newExercises(workouts).map((e) => e.visibility));
  return choices.size === 1 ? [...choices][0] : null;
}

export function setAllNewVisibility(
  workouts: LocalWorkout[],
  visibility: NewExerciseVisibility,
): LocalWorkout[] {
  return workouts.map((w) => ({
    ...w,
    exercises: w.exercises.map((e) => (e.matched_exercise_id ? e : { ...e, visibility })),
  }));
}

/** O que a prévia destaca em cada exercício. */
export function exerciseFlags(ex: LocalExercise): {
  confira: boolean;
  revise: boolean;
  naFicha: string | null;
} {
  const raw = ex.name_raw?.trim();
  return {
    confira: !!ex.matched_exercise_id && ex.match_confidence === 'medium',
    revise: ex.confidence === 'baixa',
    naFicha: raw && foldText(raw) !== foldText(ex.name) ? raw : null,
  };
}

/** Escolha do professor: passa a ser um exercício da base, sem "Confira". */
export function swapToExisting(ex: LocalExercise, target: MatchCandidate): LocalExercise {
  return {
    ...ex,
    matched_exercise_id: target.id,
    name: target.name,
    match_confidence: 'high',
  };
}

export function keepAsNew(ex: LocalExercise): LocalExercise {
  return {
    ...ex,
    matched_exercise_id: null,
    name: ex.ai_name || ex.name,
    match_confidence: 'low',
    visibility: 'privado',
  };
}

/** Frase do topo: o destino de cada exercício novo. null = não há novo. */
export function newExercisesSummary(workouts: LocalWorkout[]): string | null {
  const all = newExercises(workouts);
  const publicCount = all.filter((e) => e.visibility === 'publico').length;
  const phrase = (n: number, one: string, many: string) =>
    n === 0 ? null : n === 1 ? `1 exercício novo ${one}` : `${n} exercícios novos ${many}`;
  const parts = [
    phrase(
      all.length - publicCount,
      'fica só com você e seus alunos',
      'ficam só com você e seus alunos',
    ),
    phrase(
      publicCount,
      'vai para análise antes de entrar na base comum',
      'vão para análise antes de entrar na base comum',
    ),
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}
