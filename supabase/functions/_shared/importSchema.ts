/**
 * Importação de treino: o JSON Schema que a IA tem de obedecer
 * (`response_format`, modo strict) e o validador que confere e conserta o que
 * ela devolveu.
 *
 * Módulo puro, sem import Deno nem URL: roda no Deno e no vitest.
 */

import type { Modality } from './plan-generator.ts';
import type { GroupSlug } from './planSkeleton.ts';
import { parsePrescription, type Technique } from './prescription.ts';

export const GROUP_SLUGS = [
  'chest',
  'back',
  'legs',
  'shoulders',
  'biceps',
  'triceps',
  'core',
  'full_body',
  'cardio',
] as const satisfies readonly GroupSlug[];
export const MODALITIES = [
  'musculacao',
  'calistenia',
  'crossfit',
  'corrida',
  'generico',
] as const satisfies readonly Modality[];
export const TECHNIQUES = [
  'normal',
  'bi_set',
  'tri_set',
  'circuito',
  'drop_set',
  'rest_pause',
  'piramide',
  'isometria',
  'falha',
  'outro',
] as const satisfies readonly Technique[];
/** Da maior para a menor: rebaixar é andar uma posição. */
export const CONFIDENCES = ['alta', 'media', 'baixa'] as const;

export type ImportGroupSlug = (typeof GROUP_SLUGS)[number];
export type ImportModality = (typeof MODALITIES)[number];
export type ImportConfidence = (typeof CONFIDENCES)[number];

export type ImportExercise = {
  name_raw: string;
  name: string;
  group_slug: ImportGroupSlug | null;
  equipment: string | null;
  sets: number | null;
  reps_min: number | null;
  reps_max: number | null;
  reps_text: string | null;
  duration_sec: number | null;
  rest_sec: number | null;
  load_text: string | null;
  technique: Technique | null;
  superset_group: string | null;
  cadence: string | null;
  is_warmup: boolean;
  is_cardio: boolean;
  notes: string | null;
  confidence: ImportConfidence;
  source_text: string | null;
};

export type ImportWorkout = {
  name: string;
  day_label: string | null;
  modality: ImportModality;
  group_slug: ImportGroupSlug | null;
  notes: string | null;
  source_pages: number[];
  exercises: ImportExercise[];
};

export type UnparsedSegment = { text: string; page: number | null; reason: string };

export type ImportOutput = {
  workouts: ImportWorkout[];
  general_notes: string | null;
  unparsed_segments: UnparsedSegment[];
};

// ---------------------------------------------------------------------------
// Schema. No modo strict todo objeto é fechado, toda propriedade é obrigatória
// e o opcional é "tipo ou null".

const STRING = { type: 'string' };
const BOOLEAN = { type: 'boolean' };
const NULLABLE_STRING = { type: ['string', 'null'] };
const NULLABLE_INTEGER = { type: ['integer', 'null'] };

const oneOf = (values: readonly string[]) => ({ type: 'string', enum: [...values] });
const oneOfOrNull = (values: readonly string[]) => ({
  type: ['string', 'null'],
  enum: [...values, null],
});
const arrayOf = (items: object) => ({ type: 'array', items });
const object = (properties: Record<string, object>) => ({
  type: 'object',
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});

const EXERCISE_SCHEMA = object({
  name_raw: STRING,
  name: STRING,
  group_slug: oneOfOrNull(GROUP_SLUGS),
  equipment: NULLABLE_STRING,
  sets: NULLABLE_INTEGER,
  reps_min: NULLABLE_INTEGER,
  reps_max: NULLABLE_INTEGER,
  reps_text: NULLABLE_STRING,
  duration_sec: NULLABLE_INTEGER,
  rest_sec: NULLABLE_INTEGER,
  load_text: NULLABLE_STRING,
  technique: oneOfOrNull(TECHNIQUES),
  superset_group: NULLABLE_STRING,
  cadence: NULLABLE_STRING,
  is_warmup: BOOLEAN,
  is_cardio: BOOLEAN,
  notes: NULLABLE_STRING,
  confidence: oneOf(CONFIDENCES),
  source_text: NULLABLE_STRING,
});

export const IMPORT_RESPONSE_FORMAT = {
  type: 'json_schema' as const,
  json_schema: {
    name: 'treinos_importados',
    strict: true,
    schema: object({
      workouts: arrayOf(
        object({
          name: STRING,
          day_label: NULLABLE_STRING,
          modality: oneOf(MODALITIES),
          group_slug: oneOfOrNull(GROUP_SLUGS),
          notes: NULLABLE_STRING,
          source_pages: arrayOf({ type: 'integer' }),
          exercises: arrayOf(EXERCISE_SCHEMA),
        }),
      ),
      general_notes: NULLABLE_STRING,
      unparsed_segments: arrayOf(
        object({ text: STRING, page: NULLABLE_INTEGER, reason: STRING }),
      ),
    }),
  },
};

// ---------------------------------------------------------------------------
// Validação. A saída da IA é entrada não confiável: nada aqui lança, e todo
// campo é reconstruído (chave que não está no schema não passa).

type Raw = Record<string, unknown>;

const LIMITS = {
  sets: 20,
  reps_min: 100,
  reps_max: 100,
  duration_sec: 180 * 60,
  rest_sec: 15 * 60,
} as const;
type NumberField = keyof typeof LIMITS;

/** Em duração e descanso, zero quer dizer "não tem", não leitura errada. */
const ZERO_IS_ABSENT: NumberField[] = ['duration_sec', 'rest_sec'];

const isObject = (value: unknown): value is Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const objects = (value: unknown): Raw[] => (Array.isArray(value) ? value.filter(isObject) : []);

const text = (value: unknown): string | null =>
  typeof value === 'string' ? value.trim() || null : null;

const member = <T extends string>(list: readonly T[], value: unknown): T | null =>
  list.includes(value as T) ? (value as T) : null;

const isPage = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1;

const inRange = (value: number, field: NumberField) =>
  Number.isInteger(value) && value >= 1 && value <= LIMITS[field];

function validateExercise(raw: Raw): ImportExercise | null {
  const name = text(raw.name) ?? text(raw.name_raw);
  if (!name) return null;

  let penalties = 0;
  const number = (field: NumberField): number | null => {
    const value = raw[field];
    if (value === null || value === undefined) return null;
    if (value === 0 && ZERO_IS_ABSENT.includes(field)) return null;
    if (typeof value === 'number' && inRange(value, field)) return value;
    penalties += 1;
    return null;
  };

  const out: ImportExercise = {
    name_raw: text(raw.name_raw) ?? name,
    name,
    group_slug: member(GROUP_SLUGS, raw.group_slug),
    equipment: text(raw.equipment),
    sets: number('sets'),
    reps_min: number('reps_min'),
    reps_max: number('reps_max'),
    reps_text: text(raw.reps_text),
    duration_sec: number('duration_sec'),
    rest_sec: number('rest_sec'),
    load_text: text(raw.load_text),
    technique: text(raw.technique) ? (member(TECHNIQUES, raw.technique) ?? 'outro') : null,
    superset_group: text(raw.superset_group),
    cadence: text(raw.cadence),
    is_warmup: raw.is_warmup === true,
    is_cardio: raw.is_cardio === true,
    notes: text(raw.notes),
    confidence: member(CONFIDENCES, raw.confidence) ?? 'media',
    source_text: text(raw.source_text),
  };
  sortReps(out);

  if (out.reps_text) {
    // `superset_label` e `pyramid_text` do parser ficam de fora de propósito:
    // o rótulo do bi-set é só o que a IA mandou.
    const read = parsePrescription(out.reps_text);

    // Preenche o que está null; se os dois têm valor e discordam, vale o da IA.
    for (const field of Object.keys(LIMITS) as NumberField[]) {
      const value = read[field];
      if (value === null) continue;
      if (!inRange(value, field)) penalties += 1;
      else if (out[field] === null) out[field] = value;
      else if (out[field] !== value) penalties += 1;
    }

    if (read.cadence !== null) {
      if (out.cadence === null) out.cadence = read.cadence;
      else if (out.cadence.replace(/\D/g, '') !== read.cadence) penalties += 1;
    }
    if (read.technique !== null) {
      if (out.technique === null) out.technique = read.technique;
      else if (out.technique !== read.technique) penalties += 1;
    }
    if (read.is_cardio) {
      if (typeof raw.is_cardio !== 'boolean') out.is_cardio = true;
      else if (!out.is_cardio) penalties += 1;
    }
    sortReps(out);
  }

  const level = CONFIDENCES.indexOf(out.confidence) + penalties;
  out.confidence = CONFIDENCES[Math.min(level, CONFIDENCES.length - 1)];
  return out;
}

function sortReps(exercise: ImportExercise): void {
  const { reps_min: min, reps_max: max } = exercise;
  if (min !== null && max !== null && min > max) {
    exercise.reps_min = max;
    exercise.reps_max = min;
  }
}

function validateWorkout(raw: Raw): ImportWorkout | null {
  const name = text(raw.name) ?? '';
  const exercises = objects(raw.exercises)
    .map(validateExercise)
    .filter((e): e is ImportExercise => e !== null);
  if (!name && !exercises.length) return null;

  return {
    name,
    day_label: text(raw.day_label),
    modality: member(MODALITIES, raw.modality) ?? 'generico',
    group_slug: member(GROUP_SLUGS, raw.group_slug),
    notes: text(raw.notes),
    source_pages: Array.isArray(raw.source_pages) ? raw.source_pages.filter(isPage) : [],
    exercises,
  };
}

/** Nunca lança: o que não dá para aproveitar é descartado. */
export function validateImportOutput(raw: unknown): ImportOutput {
  const source: Raw = isObject(raw) ? raw : {};
  return {
    workouts: objects(source.workouts)
      .map(validateWorkout)
      .filter((w): w is ImportWorkout => w !== null),
    general_notes: text(source.general_notes),
    unparsed_segments: objects(source.unparsed_segments).flatMap((segment) => {
      const content = text(segment.text);
      if (!content) return [];
      return [
        {
          text: content,
          page: isPage(segment.page) ? segment.page : null,
          reason: text(segment.reason) ?? '',
        },
      ];
    }),
  };
}
