import { supabase } from './supabase';
import type { Modality, PairRole } from '@/types/database';
import { needsUpgradeFromInvokeError } from '@/lib/needsUpgrade';
import { dailyLimitFromInvokeError } from '@/lib/dailyLimit';
import { fichaMuitoGrandeFromInvokeError } from '@/lib/importTooLarge';
import { pdfErrorFromInvokeError } from '@/lib/pdfImport';

export type ImportImage = {
  base64: string;
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
};

export type ImportTechnique =
  | 'normal'
  | 'bi_set'
  | 'tri_set'
  | 'circuito'
  | 'drop_set'
  | 'rest_pause'
  | 'piramide'
  | 'isometria'
  | 'falha'
  | 'outro';

/** Confiança da IA na leitura da linha da ficha. */
export type ImportConfidence = 'alta' | 'media' | 'baixa';

export type MatchCandidate = { id: string; name: string };

export type UnparsedSegment = {
  text: string;
  page: number | null;
  reason: string;
  /** Treino de onde o trecho veio (posição em `workouts`). */
  workout_index?: number;
};

/** Os campos opcionais só vêm da função nova. */
export type ImportedExercise = {
  name: string;
  equipment: string | null;
  sets: number | null;
  reps_min: number | null;
  reps_max: number | null;
  duration_min: number | null;
  notes: string | null;
  suggested_group_slug: string;
  matched_exercise_id: string | null;
  match_confidence: 'high' | 'medium' | 'low';
  name_raw?: string;
  matched_name?: string | null;
  match_candidates?: MatchCandidate[];
  reps_text?: string | null;
  duration_sec?: number | null;
  rest_sec?: number | null;
  load_text?: string | null;
  technique?: ImportTechnique;
  superset_group?: string | null;
  cadence?: string | null;
  is_warmup?: boolean;
  is_cardio?: boolean;
  confidence?: ImportConfidence;
  source_text?: string | null;
  /** Bi-set. */
  pair_key?: string | null;
  pair_role?: PairRole | null;
};

export type ImportedWorkout = {
  name: string;
  modality: Modality;
  group_slug: string | null;
  day_label?: string | null;
  notes?: string | null;
  source_pages?: number[];
  exercises: ImportedExercise[];
};

export type ImportResult = {
  workouts: ImportedWorkout[];
  general_notes?: string | null;
  unparsed_segments?: UnparsedSegment[];
};

/** PDF com páginas escaneadas: a edge pede as imagens delas (sem IA e sem cota)
 *  e devolve o texto das outras. */
export type NeedsPageImages = {
  needs_page_images: number[];
  pdf_pages_text: { page: number; text: string }[];
  pdf_total_pages: number;
};

export function isNeedsPageImages(data: ImportResult | NeedsPageImages): data is NeedsPageImages {
  return Array.isArray((data as Partial<NeedsPageImages>).needs_page_images);
}

export async function importWorkoutFromAi(params: {
  images: ImportImage[];
  text: string;
  destination: 'aluno' | 'template';
  studentId?: string;
  /** Só os primeiros N treinos (opção do aviso "Ficha muito grande"). */
  maxWorkouts?: number;
  /** PDF em base64; com ele as imagens não vão (a edge recusa os dois juntos). */
  pdf?: { base64: string; name: string };
  /** 2º envio do PDF escaneado: páginas em imagem, texto das outras e total. */
  pageImages?: { base64: string; mime: 'image/jpeg'; page: number }[];
  pdfPagesText?: NeedsPageImages['pdf_pages_text'];
  pdfTotalPages?: number;
}): Promise<ImportResult | NeedsPageImages> {
  const { data, error } = await supabase.functions.invoke<ImportResult | NeedsPageImages>(
    'coach-import-workout-ai',
    {
      body: {
        images: params.pdf || params.pageImages ? [] : params.images,
        pdf: params.pdf,
        page_images: params.pageImages,
        pdf_pages_text: params.pdfPagesText,
        pdf_total_pages: params.pdfTotalPages,
        text: params.text,
        destination: params.destination,
        student_id: params.studentId,
        max_workouts: params.maxWorkouts,
      },
    },
  );
  if (error) {
    // Gating do billing-core: o invoke engole o body em 402 — lê via context.
    const nu = await needsUpgradeFromInvokeError(error);
    if (nu) throw nu;
    // 429 da cota do plano (o 429 de rate_limit da IA segue como erro comum).
    const dl = await dailyLimitFromInvokeError(error);
    if (dl) throw dl;
    // 413 da ficha que não coube: o app oferece os primeiros treinos ou enviar separado.
    const tooLarge = await fichaMuitoGrandeFromInvokeError(error);
    if (tooLarge) throw tooLarge;
    // 422 do PDF que não abre (com senha ou corrompido).
    const pdfError = await pdfErrorFromInvokeError(error);
    if (pdfError) throw pdfError;
    throw error;
  }
  if (!data) throw new Error('Resposta vazia ao importar treino.');
  return data;
}

// ===== Save =====

export type SavedExerciseRef =
  | { kind: 'existing'; exercise_id: string }
  | {
      kind: 'new';
      name: string;
      group_slug: string;
      modality: Modality;
      equipment?: string | null;
      /** true = professor escolheu Público: vira pedido pendente. */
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

export type SaveImportResult = {
  created_routine_ids: string[];
  created_template_ids: string[];
  created_exercises_count: number;
  /** Ausente enquanto a função antiga estiver no ar. */
  requested_public_count?: number;
};

export async function saveImportedWorkout(params: {
  destination: 'aluno' | 'template';
  studentId?: string;
  workouts: SavedWorkout[];
}): Promise<SaveImportResult> {
  const { data, error } = await supabase.functions.invoke<SaveImportResult>(
    'coach-save-imported-workout',
    {
      body: {
        destination: params.destination,
        student_id: params.studentId,
        workouts: params.workouts,
      },
    },
  );
  if (error) throw error;
  if (!data) throw new Error('Resposta vazia ao salvar treino importado.');
  return data;
}
