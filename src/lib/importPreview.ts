// Estado local da prévia da importação de treino e a conversão para o payload
// de salvar. Puro: a tela só guarda o estado e chama estas funções.

import { foldText } from '@/lib/text';
import type {
  ImportConfidence,
  ImportedExercise,
  ImportResult,
  MatchCandidate,
  SaveImportResult,
  SavedExerciseRef,
  SavedWorkout,
  UnparsedSegment,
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
  pair_key: string | null;
  pair_role: PairRole | null;
};

export type LocalWorkout = {
  id: string;
  name: string;
  modality: Modality;
  group_slug: string | null;
  /** Descrição do treino salvo (observações da ficha). */
  description: string | null;
  /** Páginas do PDF (ou imagens) de onde o treino saiu. */
  source_pages: number[];
  exercises: LocalExercise[];
};

/** Nome padrão pela posição: Treino A, Treino B… */
function defaultWorkoutName(index: number): string {
  return `Treino ${String.fromCharCode(65 + index)}`;
}

/** Treino vazio criado na prévia; `index` é a posição que ele vai ocupar. */
export function newLocalWorkout(
  id: string,
  index: number,
  description: string | null = null,
): LocalWorkout {
  return {
    id,
    name: defaultWorkoutName(index),
    modality: 'musculacao',
    group_slug: null,
    description,
    source_pages: [],
    exercises: [],
  };
}

export function toLocalWorkouts(result: ImportResult): LocalWorkout[] {
  return (result.workouts ?? []).map((w, wi) => ({
    id: `w-${wi}`,
    name: w.name || defaultWorkoutName(wi),
    modality: w.modality ?? 'musculacao',
    group_slug: w.group_slug ?? null,
    description: w.notes?.trim() || null,
    source_pages: w.source_pages ?? [],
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

/** "página 2", "páginas 2 e 3", "páginas 2 a 4"; null sem página. */
export function sourcePagesLabel(pages: number[]): string | null {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  if (sorted.length === 1) return `página ${sorted[0]}`;
  const last = sorted[sorted.length - 1];
  if (sorted.length > 2 && last - sorted[0] === sorted.length - 1) {
    return `páginas ${sorted[0]} a ${last}`;
  }
  return `páginas ${sorted.slice(0, -1).join(', ')} e ${last}`;
}

/** Chaves com exatamente um principal e um conjunto. */
function completePairKeys(exercises: LocalExercise[]): Set<string> {
  const roles = new Map<string, PairRole[]>();
  for (const { pair_key, pair_role } of exercises) {
    if (pair_key && pair_role) roles.set(pair_key, [...(roles.get(pair_key) ?? []), pair_role]);
  }
  return new Set(
    [...roles]
      .filter(([, r]) => r.length === 2 && r.includes('principal') && r.includes('conjunto'))
      .map(([key]) => key),
  );
}

/** Tira exercícios sem nome e treinos que ficaram vazios. */
export function buildSavePayload(workouts: LocalWorkout[]): SavedWorkout[] {
  return workouts
    .map((w) => {
      const named = w.exercises.filter((e) => e.name.trim().length > 0);
      const pairs = completePairKeys(named);
      return {
        name: w.name.trim() || 'Treino',
        modality: w.modality,
        group_slug: w.group_slug,
        description: w.description?.trim() || null,
        exercises: named.map((e) => {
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
            ...(e.pair_key && pairs.has(e.pair_key)
              ? { pair_key: e.pair_key, pair_role: e.pair_role }
              : {}),
          };
        }),
      };
    })
    .filter((w) => w.exercises.length > 0);
}

/**
 * Liga ou desliga a cópia das observações gerais na descrição de cada treino.
 * Alternar não duplica o texto.
 */
export function applyGeneralNotes(
  workouts: LocalWorkout[],
  generalNotes: string | null | undefined,
  copy: boolean,
): LocalWorkout[] {
  const notes = generalNotes?.trim();
  if (!notes) return workouts;
  return workouts.map((w) => {
    const current = w.description ?? '';
    if (copy) {
      if (current.includes(notes)) return w;
      return { ...w, description: current.trim() ? `${current}\n\n${notes}` : notes };
    }
    if (!current.includes(notes)) return w;
    const rest = current.replace(notes, '').replace(/\n{2,}/g, '\n').trim();
    return { ...w, description: rest || null };
  });
}

/** Trechos com algum texto. */
export function toSegments(result: ImportResult): UnparsedSegment[] {
  return (result.unparsed_segments ?? []).filter((s) => s.text?.trim());
}

/** Há o que mostrar na prévia? Sem treino mas com trechos, abre vazia (CA-15). */
export function hasPreviewContent(result: ImportResult): boolean {
  return (result.workouts?.length ?? 0) > 0 || toSegments(result).length > 0;
}

export function ignoreSegment(segments: UnparsedSegment[], index: number): UnparsedSegment[] {
  return segments.filter((_, i) => i !== index);
}

/** Treino que recebe o trecho: o escolhido, o de origem ou o último. */
export function segmentTargetId(
  workouts: LocalWorkout[],
  segment: UnparsedSegment,
  chosenId?: string,
): string | undefined {
  // `w-<posição>` é o id que `toLocalWorkouts` dá; não muda ao remover treinos.
  const origin = segment.workout_index === undefined ? undefined : `w-${segment.workout_index}`;
  const found = [chosenId, origin]
    .map((id) => workouts.find((w) => w.id === id))
    .find(Boolean);
  return (found ?? workouts[workouts.length - 1])?.id;
}

const SEGMENT_NAME_MAX = 80;

/**
 * Trecho cru vira exercício novo no treino indicado (padrão: o último). Sem
 * treino nenhum, cria o Treino A com `newWorkoutDescription`.
 */
export function addSegmentAsExercise(
  workouts: LocalWorkout[],
  segment: UnparsedSegment,
  {
    exerciseId,
    workoutId,
    newWorkoutDescription,
  }: { exerciseId: string; workoutId?: string; newWorkoutDescription?: string | null },
): LocalWorkout[] {
  const list = workouts.length
    ? workouts
    : [newLocalWorkout('w-trecho', 0, newWorkoutDescription?.trim() || null)];
  const target = list.find((w) => w.id === workoutId) ?? list[list.length - 1];
  const text = segment.text.trim();
  const exercise: LocalExercise = {
    ...newLocalExercise(exerciseId, target.group_slug ?? 'full_body'),
    name: text.slice(0, SEGMENT_NAME_MAX).trim(),
    notes: text,
  };
  return list.map((w) =>
    w.id === target.id ? { ...w, exercises: [...w.exercises, exercise] } : w,
  );
}

/** Desfaz o bi-set: solta os dois exercícios. */
export function unpairExercise(workouts: LocalWorkout[], pairKey: string): LocalWorkout[] {
  return workouts.map((w) => ({
    ...w,
    exercises: w.exercises.map((e) =>
      e.pair_key === pairKey ? { ...e, pair_key: null, pair_role: null } : e,
    ),
  }));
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
    pair_key: null,
    pair_role: null,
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

/** Aviso depois de salvar: quantos treinos e o destino dos exercícios novos. */
export function savedImportMessage(
  createdWorkouts: number,
  saved: Pick<SaveImportResult, 'created_exercises_count' | 'requested_public_count'>,
): string {
  const publicCount = saved.requested_public_count ?? 0;
  const privateCount = Math.max(0, saved.created_exercises_count - publicCount);
  const workouts = createdWorkouts === 1 ? '1 treino criado' : `${createdWorkouts} treinos criados`;

  const parts: string[] = [];
  if (privateCount) {
    parts.push(
      privateCount === 1
        ? '1 exercício novo ficou só com você'
        : `${privateCount} exercícios novos ficaram só com você`,
    );
  }
  if (publicCount) {
    // Depois dos privados, "exercícios novos" já foi dito.
    const noun = parts.length ? '' : publicCount === 1 ? ' exercício novo' : ' exercícios novos';
    const verb = publicCount === 1 ? 'foi' : 'foram';
    parts.push(`${publicCount}${noun} ${verb} para análise antes de entrar na base comum`);
  }
  return parts.length ? `${workouts}. ${parts.join(' e ')}.` : `${workouts}.`;
}
