/**
 * Importação de treino: o que entra na IA e o que sai dela para o app. A edge
 * `coach-import-workout-ai` só orquestra (auth, cota, rede, banco).
 *
 * Módulo puro, sem import Deno nem URL: roda no Deno e no vitest.
 */

import { buildMatcher, type CatalogItem, type MatchResult } from './exerciseMatch.ts';
import { exerciseNameKey, toSentenceCaseExerciseName } from './exerciseName.ts';
import { isJsonValidateFailed } from './groqRetry.ts';
import { buildImportSystemPrompt } from './importPrompt.ts';
import {
  validateImportOutput,
  type ImportExercise,
  type ImportOutput,
  type ImportWorkout,
  type UnparsedSegment,
} from './importSchema.ts';
import { maskPersonalData } from './piiMask.ts';
import {
  composeNotes,
  isPartialMinute,
  parsePrescription,
  type Technique,
} from './prescription.ts';
import { pairSupersets, type PairRole } from './supersetPairs.ts';

/** Ponto de partida para fichas longas; a verificação com IA real mede. */
export const IMPORT_MAX_TOKENS = 8192;
export const DEFAULT_VISION_MODEL = 'qwen/qwen3.8-27b';

export const IMPORT_LIMITS = {
  images: 3,
  inputText: 4000,
  workouts: 14,
  exercisesPerWorkout: 40,
  workoutName: 80,
  exerciseName: 120,
  shortText: 100,
  notes: 500,
  sourceText: 300,
  generalNotes: 1000,
  unparsedSegments: 50,
} as const;

// ---------------------------------------------------------------------------
// Entrada

const IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export type ImportImage = { base64: string; mime?: (typeof IMAGE_MIMES)[number] };

/** Confere texto, imagens e `max_workouts` (pedido de "só os primeiros
 *  treinos", vindo do aviso de ficha muito grande) do corpo da requisição.
 *  `null` = corpo inválido. */
export function parseImportInput(body: {
  text?: unknown;
  images?: unknown;
  max_workouts?: unknown;
}): { text: string; images: ImportImage[]; maxWorkouts: number | null } | null {
  const text = body.text ?? '';
  const images = body.images ?? [];
  if (typeof text !== 'string' || !Array.isArray(images)) return null;

  const used = images.slice(0, IMPORT_LIMITS.images);
  const valid = used.every(
    (img) =>
      typeof img?.base64 === 'string' &&
      img.base64.length > 0 &&
      (img.mime === undefined || IMAGE_MIMES.includes(img.mime)),
  );
  const max = body.max_workouts;
  const maxWorkouts =
    Number.isInteger(max) && (max as number) >= 1 && (max as number) <= IMPORT_LIMITS.workouts
      ? (max as number)
      : null;
  return valid ? { text: text.trim(), images: used as ImportImage[], maxWorkouts } : null;
}

/** Payload da etapa de texto, sem `model`: quem escolhe é a cadeia de
 *  `groqFetchWithFailover`. Foto chega aqui já transcrita (importVision.ts).
 *  Todo texto passa por aqui antes da IA de estruturação, então a máscara de
 *  dados pessoais mora aqui (e só aqui). */
export function buildImportPayload({
  text,
  maxWorkouts = null,
  responseFormat,
}: {
  text: string;
  maxWorkouts?: number | null;
  responseFormat: object;
}) {
  // Mascara antes de cortar: o corte no meio de um telefone o deixaria passar.
  const material = maskPersonalData(text.slice(0, IMPORT_LIMITS.inputText * 2)).slice(
    0,
    IMPORT_LIMITS.inputText,
  );
  const scope = maxWorkouts
    ? `Extraia apenas os ${maxWorkouts} primeiros treinos, na ordem; ignore os demais (não os ponha em unparsed_segments)`
    : 'Extraia os treinos';

  return {
    messages: [
      { role: 'system', content: buildImportSystemPrompt() },
      { role: 'user', content: `${scope} a partir do material abaixo:\n\n${material}` },
    ],
    temperature: 0.2,
    max_tokens: IMPORT_MAX_TOKENS,
    response_format: responseFormat,
  };
}

/** O modelo não deu conta do schema estrito (ou não o aceita): vale uma nova
 *  chamada em `json_object`, conferida pelo mesmo validador. */
export function shouldFallbackToJsonObject(status: number, bodyText: string): boolean {
  if (isJsonValidateFailed(status, bodyText)) return true;
  if (status !== 400) return false;
  try {
    const message = JSON.parse(bodyText)?.error?.message;
    return /json_schema|response[_ ]format/i.test(String(message ?? ''));
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Catálogo

type CatalogRow = {
  id: string;
  name: string;
  equipment: string | null;
  owner_id: string | null;
  exercise_groups: { slug: string } | { slug: string }[] | null;
};

/** Escopo do professor para consultas com service_role, que não passa pela RLS:
 *  só o público e o dele. Vale no casamento e na gravação. */
export function coachCatalogFilter(coachId: string): string {
  return `visibility.eq.publico,owner_id.eq.${coachId}`;
}

export function toCatalogItem({ exercise_groups, ...row }: CatalogRow): CatalogItem {
  const group = Array.isArray(exercise_groups) ? exercise_groups[0] : exercise_groups;
  return { ...row, group_slug: group?.slug ?? null };
}

// ---------------------------------------------------------------------------
// Saída

export type ResponseExercise = Omit<ImportExercise, 'technique'> &
  Omit<MatchResult, 'score'> & {
    technique: Technique;
    duration_min: number | null;
    suggested_group_slug: string;
    pair_key: string | null;
    pair_role: PairRole | null;
  };

export type ResponseSegment = UnparsedSegment & {
  /** Posição, em `workouts`, do treino de onde o trecho veio. */
  workout_index?: number;
};

export type ImportResponse = Omit<ImportOutput, 'workouts' | 'unparsed_segments'> & {
  unparsed_segments: ResponseSegment[];
  workouts: (Omit<ImportWorkout, 'exercises'> & { exercises: ResponseExercise[] })[];
};

const cut = <T extends string | null>(value: T, max: number): T =>
  (value === null ? null : value.slice(0, max).trim()) as T;

function limitExercise(e: ImportExercise): ImportExercise {
  const { shortText, sourceText, exerciseName, notes } = IMPORT_LIMITS;
  return {
    ...e,
    name_raw: cut(e.name_raw, sourceText),
    name: cut(e.name, exerciseName),
    equipment: cut(e.equipment, shortText),
    reps_text: cut(e.reps_text, shortText),
    load_text: cut(e.load_text, shortText),
    superset_group: cut(e.superset_group, shortText),
    cadence: cut(e.cadence, shortText),
    notes: cut(e.notes, notes),
    source_text: cut(e.source_text, sourceText),
  };
}

/** O que passa do limite não some calado: vira trecho não entendido. */
function overLimit(names: string[], reason: string): UnparsedSegment[] {
  if (!names.length) return [];
  return [{ text: names.join(', ').slice(0, IMPORT_LIMITS.sourceText), page: null, reason }];
}

/** Sem acento, sem caixa e com os espaços juntos, para achar trecho no material. */
const flat = (value: string) =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * De qual treino saiu cada trecho não entendido: o do último exercício escrito
 * antes dele no material. Sem achar o trecho, vale o último treino da mesma página.
 */
function originFinder(material: string, workouts: ImportWorkout[]) {
  const haystack = flat(material);
  const anchors: { at: number; index: number }[] = [];
  let cursor = 0;
  workouts.forEach((w, index) => {
    for (const e of w.exercises) {
      const line = flat(e.source_text ?? e.name_raw);
      const at = line ? haystack.indexOf(line, cursor) : -1;
      if (at < 0) continue;
      anchors.push({ at, index });
      cursor = at + line.length;
    }
  });

  return ({ text, page }: UnparsedSegment): number | undefined => {
    const at = haystack.indexOf(flat(text));
    if (at >= 0 && anchors.length) {
      return (anchors.filter((a) => a.at < at).pop() ?? anchors[0]).index;
    }
    const samePage = page === null ? -1 : workouts.findLastIndex((w) => w.source_pages.includes(page));
    return samePage < 0 ? undefined : samePage;
  };
}

export function processImportOutput(
  content: string,
  catalog: CatalogItem[],
  coachId: string,
  { maxWorkouts = null, material = '' }: { maxWorkouts?: number | null; material?: string } = {},
): { ok: true; body: ImportResponse } | { ok: false; reason: 'parse_failed' } {
  let raw: unknown;
  try {
    raw = JSON.parse(content);
  } catch {
    return { ok: false, reason: 'parse_failed' };
  }

  const validated = validateImportOutput(raw);
  // O professor pediu só os primeiros: o resto some sem aviso.
  const output = maxWorkouts
    ? { ...validated, workouts: validated.workouts.slice(0, maxWorkouts) }
    : validated;
  const matcher = buildMatcher(catalog, { coachId });
  /** Exercícios novos já vistos nesta importação, pela chave normalizada. */
  const newByKey = new Map<string, Pick<ResponseExercise, 'name' | 'group_slug' | 'suggested_group_slug'>>();

  const { workouts: workoutLimit, exercisesPerWorkout: maxExercises } = IMPORT_LIMITS;
  const warnings = overLimit(
    output.workouts.slice(workoutLimit).map((w, i) => w.name || `treino ${workoutLimit + i + 1}`),
    `passou do limite de ${workoutLimit} treinos por importação`,
  );

  const workouts = output.workouts.slice(0, workoutLimit).map((w, index) => {
    const name = cut(w.name, IMPORT_LIMITS.workoutName) || `Treino ${String.fromCharCode(65 + index)}`;
    warnings.push(
      ...overLimit(
        w.exercises.slice(maxExercises).map((e) => e.name),
        `passou do limite de ${maxExercises} exercícios por treino (${name})`,
      ),
    );

    const matched = w.exercises.slice(0, maxExercises).map((source) => {
      const exercise = limitExercise(source);
      const { score: _score, ...match } = matcher.match(exercise);
      const item = {
        ...exercise,
        ...match,
        name: toSentenceCaseExerciseName(exercise.name),
        suggested_group_slug: exercise.group_slug ?? w.group_slug ?? 'full_body',
      };
      if (match.matched_exercise_id) return item;

      const key = exerciseNameKey(item.name);
      const first = newByKey.get(key);
      if (first) return { ...item, ...first };
      const { name: firstName, group_slug, suggested_group_slug } = item;
      newByKey.set(key, { name: firstName, group_slug, suggested_group_slug });
      return item;
    });

    const exercises = pairSupersets(matched).map((e) => ({
      ...e,
      technique: e.technique ?? 'normal',
      // Só minutos inteiros: o resto ("40s") vai nas notas.
      duration_min:
        e.duration_sec != null && !isPartialMinute(e.duration_sec) ? e.duration_sec / 60 : null,
      notes: cut(
        composeNotes({ ...e, pyramid_text: parsePrescription(e.reps_text ?? '').pyramid_text }),
        IMPORT_LIMITS.notes,
      ),
    }));

    return {
      ...w,
      name,
      day_label: cut(w.day_label, IMPORT_LIMITS.shortText),
      notes: cut(w.notes, IMPORT_LIMITS.notes),
      exercises,
    };
  });

  const originOf = originFinder(material, output.workouts.slice(0, workoutLimit));
  const unparsed = output.unparsed_segments.map((s) => {
    const origin = originOf(s);
    return {
      ...s,
      text: cut(s.text, IMPORT_LIMITS.sourceText),
      reason: cut(s.reason, IMPORT_LIMITS.shortText),
      ...(origin === undefined ? {} : { workout_index: origin }),
    };
  });

  return {
    ok: true,
    body: {
      workouts,
      general_notes: cut(output.general_notes, IMPORT_LIMITS.generalNotes),
      unparsed_segments: [...warnings, ...unparsed].slice(0, IMPORT_LIMITS.unparsedSegments),
    },
  };
}

/** A cota conta `status = 'success'`: resposta sem exercício nenhum não conta,
 *  para não gastar a única importação do dia com nada. */
export function usageOutcome(
  body: ImportResponse,
): { status: 'success'; errorCode: null } | { status: 'error'; errorCode: 'empty_result' } {
  return body.workouts.some((w) => w.exercises.length > 0)
    ? { status: 'success', errorCode: null }
    : { status: 'error', errorCode: 'empty_result' };
}
