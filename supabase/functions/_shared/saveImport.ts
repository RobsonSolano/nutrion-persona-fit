/**
 * Regras puras do `coach-save-imported-workout`: validação do corpo, junção
 * dos exercícios novos repetidos e montagem das linhas. Sem Deno nem rede.
 */

import { exerciseNameKey, toSentenceCaseExerciseName } from './exerciseName.ts';
import type { Modality } from './plan-generator.ts';
import { sanitizePairs, type PairRole } from './supersetPairs.ts';

export type SavedExerciseRef =
  | { kind: 'existing'; exercise_id: string }
  | {
      kind: 'new';
      name: string;
      group_slug: string;
      modality: Modality;
      equipment?: string | null;
      public_request?: boolean;
    };

export type SavedExercise = {
  ref: SavedExerciseRef;
  exercise_name: string;
  equipment: string | null;
  sets: number | null;
  reps_min: number | null;
  reps_max: number | null;
  duration_min: number | null;
  notes: string | null;
  pair_key?: string | null;
  pair_role?: PairRole | null;
};

export type SavedWorkout = {
  name: string;
  modality: Modality;
  group_slug: string | null;
  description?: string | null;
  exercises: SavedExercise[];
};

export type SaveBody = {
  destination: 'aluno' | 'template';
  student_id?: string;
  workouts: SavedWorkout[];
};

export type NewExercise = {
  name: string;
  group_slug: string;
  modality: Modality;
  equipment: string | null;
  public_request: boolean;
};

const MAX_WORKOUTS = 60;
const MAX_EXERCISES = 200;
const MAX_NAME = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isName = (v: unknown) => typeof v === 'string' && v.trim().length > 0 && v.length <= MAX_NAME;
const isUuid = (v: unknown) => typeof v === 'string' && UUID.test(v);
const isOptText = (v: unknown) => v == null || typeof v === 'string';
const isOptNumber = (v: unknown) => v == null || Number.isFinite(v);

function isRef(ref: unknown): boolean {
  if (!isObj(ref)) return false;
  if (ref.kind === 'existing') return isUuid(ref.exercise_id);
  return (
    ref.kind === 'new' &&
    isName(ref.name) &&
    isName(ref.group_slug) &&
    isName(ref.modality) &&
    isOptText(ref.equipment) &&
    (ref.public_request === undefined || typeof ref.public_request === 'boolean')
  );
}

function isExercise(ex: unknown): boolean {
  return (
    isObj(ex) &&
    isRef(ex.ref) &&
    isName(ex.exercise_name) &&
    isOptText(ex.equipment) &&
    isOptText(ex.notes) &&
    [ex.sets, ex.reps_min, ex.reps_max, ex.duration_min].every(isOptNumber)
  );
}

function isWorkout(w: unknown): boolean {
  return (
    isObj(w) &&
    isName(w.name) &&
    isName(w.modality) &&
    isOptText(w.group_slug) &&
    isOptText(w.description) &&
    Array.isArray(w.exercises) &&
    w.exercises.length <= MAX_EXERCISES &&
    w.exercises.every(isExercise)
  );
}

/** Devolve o corpo quando o formato é válido; senão, null. */
export function parseSaveBody(raw: unknown): SaveBody | null {
  if (!isObj(raw)) return null;
  const { destination, student_id, workouts } = raw;
  if (destination !== 'aluno' && destination !== 'template') return null;
  if (destination === 'aluno' && !isUuid(student_id)) return null;
  if (!Array.isArray(workouts) || workouts.length === 0 || workouts.length > MAX_WORKOUTS) {
    return null;
  }
  return workouts.every(isWorkout) ? (raw as SaveBody) : null;
}

/** Chave que junta o mesmo exercício novo repetido na importação (CA-13). */
export function newExerciseKey(ref: { group_slug: string; name: string }): string {
  return `${ref.group_slug}::${exerciseNameKey(ref.name)}`;
}

export function collectNewExercises(workouts: SavedWorkout[]): Map<string, NewExercise> {
  const novos = new Map<string, NewExercise>();
  for (const { ref } of workouts.flatMap((w) => w.exercises)) {
    if (ref.kind !== 'new') continue;
    const key = newExerciseKey(ref);
    const atual = novos.get(key);
    if (atual) {
      atual.public_request ||= ref.public_request === true;
      continue;
    }
    novos.set(key, {
      name: toSentenceCaseExerciseName(ref.name),
      group_slug: ref.group_slug,
      modality: ref.modality,
      equipment: ref.equipment ?? null,
      public_request: ref.public_request === true,
    });
  }
  return novos;
}

export function collectExistingIds(workouts: SavedWorkout[]): string[] {
  const ids = workouts
    .flatMap((w) => w.exercises)
    .flatMap(({ ref }) => (ref.kind === 'existing' ? [ref.exercise_id.toLowerCase()] : []));
  return [...new Set(ids)];
}

/**
 * Linha do catálogo para um exercício novo: sempre do professor e exclusivo.
 * `requires_lower_limbs` fica null de propósito (ninguém classificou; sai dos
 * planos de quem declara restrição).
 */
export function buildExerciseInsert(novo: NewExercise, groupId: string, coachId: string) {
  return {
    group_id: groupId,
    name: novo.name,
    equipment: novo.equipment,
    modality: novo.modality,
    owner_id: coachId,
    created_by: coachId,
    visibility: 'exclusivo' as const,
    ...(novo.public_request ? { public_request_status: 'pendente' as const } : {}),
  };
}

/** Linhas filhas de UM treino (sem o id do pai). */
export function buildExerciseRows(exercises: SavedExercise[], idByNewKey: Map<string, string>) {
  return sanitizePairs(exercises).map((ex, index) => ({
    exercise_id:
      ex.ref.kind === 'existing'
        ? ex.ref.exercise_id
        : (idByNewKey.get(newExerciseKey(ex.ref)) ?? null),
    exercise_name:
      ex.ref.kind === 'new' ? toSentenceCaseExerciseName(ex.exercise_name) : ex.exercise_name,
    equipment: ex.equipment,
    sort_order: index,
    sets: ex.sets,
    reps_min: ex.reps_min,
    reps_max: ex.reps_max,
    duration_min: ex.duration_min,
    notes: ex.notes,
    pair_key: ex.pair_key,
    pair_role: ex.pair_role,
  }));
}
