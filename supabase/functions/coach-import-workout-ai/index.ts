// NutriOn — Edge Function coach-import-workout-ai
// Recebe até 3 imagens (base64) + texto livre descrevendo um ou mais
// treinos e devolve JSON estruturado com os treinos extraídos, já casados com
// o catálogo visível ao professor. A lógica de entrada e saída mora em
// `_shared/importPipeline.ts` (testada); aqui só a orquestração.
//
// NÃO persiste nada. O coach revisa e a edge `coach-save-imported-workout`
// salva depois. Imagens são consumidas só em memória — nunca vão pra storage.
// Nenhum log leva texto da ficha, resposta da IA ou corpo de erro do Groq.

import { serve } from 'std/http/server.ts';
import { createClient } from '@supabase/supabase-js';
import { DEFAULT_TEXT_MODEL, groqFetchWithFailover, textModelChain } from '../_shared/groqRetry.ts';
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
    const { images, text } = input;
    if (images.length === 0 && !text) {
      return json(
        {
          error: 'empty_input',
          detail: 'Envie ao menos uma imagem ou descrição.',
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

    const models = images.length > 0 ? [VISION_MODEL] : textModelChain(TEXT_MODEL);
    const callGroq = async (responseFormat: object) => {
      const { res } = await groqFetchWithFailover(
        GROQ_URL,
        GROQ_API_KEY,
        models,
        buildImportPayload({ text, images, responseFormat }),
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
      if (groqRes.status === 429) {
        const retryHeader = groqRes.headers.get('retry-after');
        const retryAfter = parseRetryAfter(retryHeader) ?? 60;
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
      }
      await logEvent(supabaseService, caller.id, startedAt, {
        status: 'error',
        errorCode: `groq_${groqRes.status}`,
      });
      return json({ error: 'ai_failed' }, 502);
    }

    const groqJson = await groqRes.json();
    const content = groqJson.choices?.[0]?.message?.content ?? '';
    const tokens = groqJson.usage?.total_tokens ?? null;

    const result = processImportOutput(content, catalog, caller.id);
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
function parseRetryAfter(header: string | null): number | null {
  if (!header) return null;
  const n = Number(header);
  if (Number.isFinite(n)) return Math.ceil(n);
  const ts = Date.parse(header);
  if (Number.isFinite(ts)) {
    return Math.max(1, Math.ceil((ts - Date.now()) / 1000));
  }
  return null;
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
