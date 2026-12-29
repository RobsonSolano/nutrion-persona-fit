// Estado local da prévia da importação de treino e a conversão para o payload
// de salvar. Puro: a tela só guarda o estado e chama estas funções.

import type {
  ImportResult,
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
  confidence: 'high' | 'medium' | 'low';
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
      name: ex.name,
      equipment: ex.equipment,
      sets: ex.sets,
      reps_min: ex.reps_min,
      reps_max: ex.reps_max,
      duration_min: ex.duration_min,
      notes: ex.notes,
      group_slug: ex.suggested_group_slug ?? 'full_body',
      matched_exercise_id: ex.matched_exercise_id,
      confidence: ex.match_confidence,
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
    confidence: 'low',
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
