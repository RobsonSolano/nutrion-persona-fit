// NutriOn — Edge Function coach-import-workout-ai
// Recebe até 3 imagens ou um PDF (base64) + texto livre descrevendo um ou mais
// treinos e devolve JSON estruturado com os treinos extraídos, já casados com
// o catálogo visível ao professor. Foto vai em duas etapas: o modelo de visão
// só transcreve (cabe no limite de saída por minuto dele) e o de texto
// estrutura. A lógica mora em `_shared/importPipeline.ts` e
// `_shared/importVision.ts` (testadas); aqui só a orquestração.
//
// PDF com texto é lido aqui (`_shared/importPdf.ts` + `pdfLayout.ts`) e segue
// pelo caminho de texto. Com página escaneada responde `needs_page_images`, sem
// IA e sem cota. PDF que não abre → 422. No 2º envio (`page_images`) cada página
// é transcrita como foto, junta com o texto das outras e conta uma importação.
//
// Ficha que não cabe → 413 `ficha_muito_grande` (não conta na cota) e o app
// oferece importar só os primeiros treinos (`max_workouts`) ou enviar separado.
//
// NÃO persiste nada. O coach revisa e a edge `coach-save-imported-workout`
// salva depois. Imagens e PDF são consumidos só em memória — nunca vão pra storage.
// Nenhum log leva texto da ficha, resposta da IA ou corpo de erro do Groq.

import { serve } from 'std/http/server.ts';
import { createClient } from '@supabase/supabase-js';
import {
  DEFAULT_TEXT_MODEL,
  groqFetchWithFailover,
  isRequestTooLarge,
  parseRetryAfter,
  textModelChain,
} from '../_shared/groqRetry.ts';
import {
  DEFAULT_VISION_MODEL,
  buildImportPayload,
  coachCatalogFilter,
  parseImportInput,
  processImportOutput,
  shouldFallbackToJsonObject,
  toCatalogItem,
  usageOutcome,
} from '../_shared/importPipeline.ts';
import { IMPORT_RESPONSE_FORMAT } from '../_shared/importSchema.ts';
import {
  fichaMuitoGrandeBody,
  joinTranscriptions,
  prepareMaterial,
  transcribeImages,
  type TooLargeReason,
} from '../_shared/importVision.ts';
import {
  PDF_LIMITS,
  base64ToBytes,
  decodedSize,
  extractPdfPages,
  mergePdfMaterial,
  parsePageImagesInput,
  parsePdfInput,
  planPdfImport,
  type PdfInput,
} from '../_shared/importPdf.ts';
import { layoutPdf } from '../_shared/pdfLayout.ts';
import { getAiCircuitState } from '../_shared/aiCircuit.ts';
import { getEntitlement, needsUpgrade } from '../_shared/entitlement.ts';
import { coachImportQuota } from '../_shared/aiQuota.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const GROQ_API_KEY = Deno.env.get('GROQ_API_KEY')!;
const VISION_MODEL = Deno.env.get('GROQ_VISION_MODEL') ?? DEFAULT_VISION_MODEL;
const TEXT_MODEL = Deno.env.get('GROQ_MODEL') ?? DEFAULT_TEXT_MODEL;
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const CATALOG_PAGE = 1000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type Body = {
  images?: unknown;
  text?: unknown;
  pdf?: unknown;
  page_images?: unknown;
  pdf_pages_text?: unknown;
  pdf_total_pages?: unknown;
  max_workouts?: unknown;
  destination: 'aluno' | 'template';
  student_id?: string;
};

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST')
    return json({ error: 'Method not allowed' }, 405);
  if (!GROQ_API_KEY) return json({ error: 'missing_secret' }, 500);
  if (!SERVICE_ROLE_KEY) return json({ error: 'missing_service_role' }, 500);

  const startedAt = Date.now();

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return json({ error: 'Missing bearer token' }, 401);
    }

    const supabaseAuth = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const supabaseService = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const {
      data: { user: caller },
      error: callerErr,
    } = await supabaseAuth.auth.getUser();
    if (callerErr || !caller) return json({ error: 'Unauthorized' }, 401);

    // Só professores podem importar treino via IA.
    const { data: callerProfile } = await supabaseService
      .from('profiles')
      .select('role')
      .eq('id', caller.id)
      .maybeSingle();
    if (callerProfile?.role !== 'professor') {
      return json({ error: 'forbidden', detail: 'Apenas professores.' }, 403);
    }

    // Gating de IA de coach (billing-core).
    const ent = await getEntitlement(supabaseAuth);
    if (!ent.ai_coach) {
      return needsUpgrade('coach_import_workout', CORS);
    }

    const body = (await req.json().catch(() => null)) as Body | null;
    if (!body) return json({ error: 'invalid_body' }, 400);

    const input = parseImportInput(body);
    if (!input) return json({ error: 'invalid_body' }, 400);
    const { images, text, maxWorkouts } = input;
    const pdfInput = parsePdfInput(body);
    if (!pdfInput.ok) return json({ error: 'invalid_body' }, 400);
    const { pdf } = pdfInput;
    const scanned = parsePageImagesInput(body);
    if (!scanned.ok) return json({ error: 'invalid_body' }, 400);
    if (images.length === 0 && !text && !pdf && !scanned.pages) {
      return json(
        {
          error: 'empty_input',
          detail: 'Envie ao menos uma imagem, um PDF ou uma descrição.',
        },
        400,
      );
    }
    if (body.destination === 'aluno' && !body.student_id) {
      return json(
        { error: 'missing_student', detail: 'student_id obrigatório.' },
        400,
      );
    }
    if (body.destination === 'aluno' && body.student_id) {
      // Valida que o aluno é desse coach.
      const { data: student } = await supabaseService
        .from('profiles')
        .select('id, role, coach_id')
        .eq('id', body.student_id)
        .maybeSingle();
      if (
        !student ||
        student.role !== 'aluno' ||
        student.coach_id !== caller.id
      ) {
        return json({ error: 'forbidden' }, 403);
      }
    }

    // Cota diária por plano do professor (tier do entitlement). Conta só as
    // importações entregues e é conferida antes de chamar a IA.
    const limit = coachImportQuota(ent.tier);
    if (limit === 0) return needsUpgrade('coach_import_workout', CORS);
    const { count, error: usageErr } = await supabaseService
      .from('ai_usage_log')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', caller.id)
      .eq('day', new Date().toISOString().slice(0, 10))
      .eq('feature', 'coach_import_workout')
      .eq('status', 'success');
    if (usageErr) {
      // Sem a contagem não dá para garantir a cota: não chama a IA.
      console.error('[coach-import-workout-ai] usage count error:', usageErr.code);
      return json(
        {
          error: 'quota_check_failed',
          detail: 'Não foi possível conferir sua cota. Tente de novo em instantes.',
        },
        500,
      );
    }
    if ((count ?? 0) >= limit) {
      await logEvent(supabaseService, caller.id, startedAt, {
        status: 'quota_exceeded',
      });
      return json({ error: 'daily_limit', limit, tier: ent.tier }, 429);
    }

    // Fotos ou páginas escaneadas do PDF (nunca as duas).
    const visionImages = scanned.pages ?? images;
    /** `pages` do aviso "Ficha muito grande": imagens enviadas ou páginas do PDF. */
    let pageCount = scanned.pages ? scanned.totalPages : images.length;
    /** Material lido pela visão, com o marcador de imagem ou de página. */
    const visionMaterial = (transcriptions: string[]) =>
      scanned.pages
        ? mergePdfMaterial(
            scanned.pdfPagesText,
            transcriptions.map((t, i) => ({ page: scanned.pages[i].page, text: t })),
          )
        : joinTranscriptions(transcriptions);
    let visionTokens = 0;
    // Não conta na cota (só `success` conta) e o app mostra o aviso com opções.
    const tooLarge = async (
      reason: TooLargeReason,
      material: string,
      { tokens = visionTokens, partial = false } = {},
    ) => {
      console.error('[coach-import-workout-ai] ficha muito grande:', reason);
      await logEvent(supabaseService, caller.id, startedAt, {
        status: 'error',
        errorCode: 'ficha_muito_grande',
        tokens: tokens || null,
      });
      return json(fichaMuitoGrandeBody({ reason, pages: pageCount, material, partial }), 413);
    };
    // PDF: depois da cota e antes do circuit breaker (pedir as páginas
    // escaneadas não usa IA).
    let pdfText = '';
    if (pdf) {
      const size = decodedSize(pdf.base64);
      if (size > PDF_LIMITS.maxBytes) return tooLarge('entrada', '');
      const bytes = pdfBytesFrom(pdf, body);
      if (!bytes) return pdfRejected('pdf_invalido', size);

      const unpdf = await import('npm:unpdf@1.8.1');
      const extracted = await extractPdfPages(bytes, unpdf, {
        maxPages: PDF_LIMITS.maxPages,
        maxWorkouts,
      });
      if (!extracted.ok) {
        if (extracted.error !== 'muitas_paginas') return pdfRejected(extracted.error, size);
        pageCount = extracted.totalPages ?? 0;
        return tooLarge('paginas', '');
      }
      pageCount = extracted.totalPages;

      const plan = planPdfImport(layoutPdf(extracted.pages), {
        totalPages: extracted.totalPages,
        maxWorkouts,
      });
      if (plan.kind === 'muito_grande') return tooLarge(plan.reason, '');
      if (plan.kind === 'paginas') {
        return json({
          needs_page_images: plan.needs_page_images,
          pdf_pages_text: plan.pdf_pages_text,
          pdf_total_pages: extracted.totalPages,
        });
      }
      pdfText = plan.text;
    }

    // Circuit breaker — protege a cota Groq.
    const circuit = await getAiCircuitState(supabaseService);
    if (circuit.open) {
      await logEvent(supabaseService, caller.id, startedAt, {
        status: 'error',
        errorCode: 'circuit_open',
      });
      return new Response(
        JSON.stringify({
          error: 'rate_limit',
          detail:
            'IA temporariamente instável. Aguarda ~1 minuto e tenta de novo.',
          retry_after_seconds: 60,
        }),
        {
          status: 429,
          headers: {
            ...CORS,
            'Content-Type': 'application/json',
            'Retry-After': '60',
          },
        },
      );
    }

    const rateLimited = async (retryAfter: number) => {
      await logEvent(supabaseService, caller.id, startedAt, {
        status: 'error',
        errorCode: 'rate_limit',
      });
      return new Response(
        JSON.stringify({
          error: 'rate_limit',
          detail: `Muitas requisições. Aguarda ~${retryAfter}s.`,
          retry_after_seconds: retryAfter,
        }),
        {
          status: 429,
          headers: {
            ...CORS,
            'Content-Type': 'application/json',
            'Retry-After': String(retryAfter),
          },
        },
      );
    };
    const aiFailed = async (status: number) => {
      await logEvent(supabaseService, caller.id, startedAt, {
        status: 'error',
        errorCode: `groq_${status}`,
        tokens: visionTokens || null,
      });
      return json({ error: 'ai_failed' }, 502);
    };

    // Etapa 1 (foto ou página escaneada): transcrever cada uma no modelo de visão.
    let combined = [text, pdfText].filter(Boolean).join('\n\n');
    if (visionImages.length > 0) {
      const vision = await transcribeImages(visionImages, maxWorkouts, {
        call: async (payload) =>
          (
            await groqFetchWithFailover(GROQ_URL, GROQ_API_KEY, [VISION_MODEL], payload, {
              logBody: false,
            })
          ).res,
      });
      visionTokens = vision.tokens;
      if (!vision.ok) {
        if (vision.error === 'ficha_muito_grande') {
          return tooLarge(vision.reason, visionMaterial(vision.pages), { partial: true });
        }
        console.error('[coach-import-workout-ai] vision:', vision.error);
        if (vision.error === 'rate_limit') return rateLimited(vision.retryAfterSeconds);
        return aiFailed(vision.status);
      }
      combined = [text, visionMaterial(vision.pages)].filter(Boolean).join('\n\n');
    }

    const prepared = prepareMaterial(combined, maxWorkouts);
    if (!prepared.ok) return tooLarge('entrada', combined);
    const { material } = prepared;

    // Catálogo para o casamento. Filtro explícito de escopo: service role
    // IGNORA RLS, então a policy do banco não vale aqui. Sem isso, o exercício
    // exclusivo de um professor apareceria para outro. Ocultos ficam de fora.
    // Paginado porque a API corta em 1000 linhas.
    const catalog = [];
    for (let from = 0; ; from += CATALOG_PAGE) {
      const { data, error } = await supabaseService
        .from('exercises')
        .select('id, name, equipment, owner_id, exercise_groups(slug)')
        .or(coachCatalogFilter(caller.id))
        .is('archived_at', null)
        .order('id')
        .range(from, from + CATALOG_PAGE - 1);
      if (error) {
        console.error('[coach-import-workout-ai] catalog error:', error.code);
        return json(
          { error: 'catalog_failed', detail: 'Não foi possível ler os exercícios. Tente de novo.' },
          500,
        );
      }
      catalog.push(...data.map(toCatalogItem));
      if (data.length < CATALOG_PAGE) break;
    }

    // Etapa 2: estruturar o texto no modelo de texto.
    const callGroq = async (responseFormat: object) => {
      const { res } = await groqFetchWithFailover(
        GROQ_URL,
        GROQ_API_KEY,
        textModelChain(TEXT_MODEL),
        buildImportPayload({ text: material, maxWorkouts, responseFormat }),
        { logBody: false },
      );
      const errText = res.ok ? '' : await res.text().catch(() => '');
      return { res, errText };
    };

    let { res: groqRes, errText } = await callGroq(IMPORT_RESPONSE_FORMAT);
    if (shouldFallbackToJsonObject(groqRes.status, errText)) {
      ({ res: groqRes, errText } = await callGroq({ type: 'json_object' }));
    }

    if (!groqRes.ok) {
      console.error(
        '[coach-import-workout-ai] groq error:',
        groqRes.status,
        `corpo de ${errText.length} caracteres`,
      );
      if (isRequestTooLarge(groqRes.status, errText)) return tooLarge('limite_tokens', material);
      if (groqRes.status === 429) {
        return rateLimited(parseRetryAfter(groqRes.headers.get('retry-after')) ?? 60);
      }
      return aiFailed(groqRes.status);
    }

    const groqJson = await groqRes.json();
    const content = groqJson.choices?.[0]?.message?.content ?? '';
    const tokens = visionTokens + (groqJson.usage?.total_tokens ?? 0) || null;

    // JSON cortado no max_tokens: a ficha rende mais saída do que cabe.
    if (groqJson.choices?.[0]?.finish_reason === 'length') {
      return tooLarge('saida', material, { tokens: tokens ?? 0 });
    }

    const result = processImportOutput(content, catalog, caller.id, {
      maxWorkouts,
      material,
    });
    if (!result.ok) {
      console.error(
        '[coach-import-workout-ai] parse error:',
        `resposta de ${content.length} caracteres`,
      );
      await logEvent(supabaseService, caller.id, startedAt, {
        status: 'error',
        errorCode: result.reason,
        tokens,
      });
      return json(
        { error: 'parse_failed', detail: 'IA devolveu formato inválido.' },
        502,
      );
    }

    await logEvent(supabaseService, caller.id, startedAt, {
      ...usageOutcome(result.body),
      tokens,
    });

    return json(result.body);
  } catch (err) {
    // Só o tipo do erro: a mensagem pode citar o conteúdo processado.
    console.error(
      '[coach-import-workout-ai] unexpected:',
      err instanceof Error ? err.name : typeof err,
    );
    return json(
      { error: 'internal', detail: 'Não foi possível importar o treino. Tente de novo.' },
      500,
    );
  }
});

// =====================================================================
// Helpers
// =====================================================================
/** Bytes do PDF recebido, soltando o base64 (limite de 256 MB da function). */
function pdfBytesFrom(pdf: PdfInput, body: Body): Uint8Array | null {
  const bytes = base64ToBytes(pdf.base64);
  pdf.base64 = '';
  delete body.pdf;
  return bytes;
}

/** PDF que não abre: não chama a IA nem conta na cota. Log sem nada do arquivo. */
function pdfRejected(error: 'pdf_protegido' | 'pdf_invalido', size: number) {
  console.error('[coach-import-workout-ai] pdf:', error, `${size} bytes`);
  return json({ error }, 422);
}

async function logEvent(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  startedAt: number,
  params: {
    status: 'success' | 'error' | 'quota_exceeded';
    tokens?: number | null;
    errorCode?: string | null;
  },
) {
  const { error } = await supabase.from('ai_usage_log').insert({
    user_id: userId,
    feature: 'coach_import_workout',
    duration_ms: Date.now() - startedAt,
    tokens: params.tokens ?? null,
    status: params.status,
    error_code: params.errorCode ?? null,
  });
  if (error) console.error('[coach-import-workout-ai] log error:', error.code);
}

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}
