// Helper que orquestra:
//  1) verifica opt-out + cooldown + hora silenciosa
//  2) gera título/corpo via Groq (ou template fixo no fallback)
//  3) envia via Expo Push
//  4) loga em push_history + ai_usage_log (sucesso e falha da IA)

import type { SupabaseClient } from '@supabase/supabase-js';
import { sendExpoPush } from './expoPush.ts';
import { groqFetchWithFailover } from './groqRetry.ts';
import {
  buildUserPrompt,
  PERSONA_SYSTEM,
  staticTemplate,
  type PushType,
} from './pushPrompts.ts';
import {
  parsePushCompletion,
  PUSH_MAX_TOKENS,
  PushAiError,
  pushAiErrorCode,
  pushAiErrorCodeForStatus,
  pushAiUsageRow,
  pushTextModels,
} from './pushAiUsage.ts';
import { TIPOS_PUSH_DESAFIOS } from './pushDesafios.ts';

const GROQ_API_KEY = Deno.env.get('GROQ_API_KEY');
// Mesma cadeia do resto do projeto (groqRetry): secret GROQ_MODEL ou
// DEFAULT_TEXT_MODEL, com fallback se o modelo cair ou der 429/5xx.
const TEXT_MODELS = pushTextModels(Deno.env.get('GROQ_MODEL'));
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

const QUIET_START_BRT = 22; // 22h
const QUIET_END_BRT = 7; // 7h
// Tipos críticos ignoram quiet hours e cooldowns globais
const CRITICAL_TYPES: PushType[] = [
  'coach_plan_update',
  'goal_achieved',
  'student_account_deleted',
  'coach_unlinked',
  // O desfecho da contratação muda o estado da conta — não segura até as 7h.
  'enrollment_accepted',
  'enrollment_declined',
  'student_left_coach',
];

// Cooldown por tipo (em horas) — entre 2 envios do MESMO tipo pro MESMO user
const COOLDOWN_HOURS_BY_TYPE: Record<PushType, number> = {
  inactivity_reminder: 24,
  streak_celebration: 24, // marco é único; 24h evita refazer
  daily_workout_reminder: 12,
  water_reminder: 20, // 20h = garante 1×/dia mesmo se cron rodar duas vezes
  weekly_summary: 6 * 24,
  coach_adherence_alert: 48,
  coach_plan_update: 0,
  goal_achieved: 0,
  protein_reminder: 20,
  daily_workout_check: 20,
  streak_warning: 20,
  student_account_deleted: 0, // evento único, sempre enviar
  coach_unlinked: 0, // evento único, sempre enviar
  enrollment_accepted: 0, // evento único, sempre enviar
  enrollment_declined: 0, // evento único, sempre enviar
  student_left_coach: 0, // evento único, sempre enviar
};

// Pushes transacionais dos Desafios não contam no teto nem no intervalo
// mínimo dos pushes de IA.
const EXCLUIDOS_DO_TETO = `(${TIPOS_PUSH_DESAFIOS.join(',')})`;

const GLOBAL_DAILY_MAX = 3; // máx 3 pushes/dia
const GLOBAL_MIN_GAP_MIN = 30; // 30 min entre 2 pushes consecutivos

export type SendPushAiResult =
  | { ok: true; status: 'sent'; title: string; body: string }
  | { ok: true; status: 'skipped'; reason: string }
  | { ok: false; error: string };

export async function sendPushAi(
  // deno-lint-ignore no-explicit-any
  supa: SupabaseClient<any, 'public', any>,
  recipientUserId: string,
  type: PushType,
  context: Record<string, unknown>,
  options?: { dryRun?: boolean },
): Promise<SendPushAiResult> {
  // 1. Opt-out
  const { data: pref } = await supa
    .from('push_preferences')
    .select('enabled')
    .eq('user_id', recipientUserId)
    .eq('type', type)
    .maybeSingle();
  if (pref?.enabled === false) {
    await logSkip(supa, recipientUserId, type, 'opted_out');
    return { ok: true, status: 'skipped', reason: 'opted_out' };
  }

  // 2. Quiet hours (exceto críticos)
  if (!CRITICAL_TYPES.includes(type) && isQuietHourBrt()) {
    await logSkip(supa, recipientUserId, type, 'quiet_hours');
    return { ok: true, status: 'skipped', reason: 'quiet_hours' };
  }

  // 3. Cooldown global e por tipo
  if (!CRITICAL_TYPES.includes(type)) {
    const last24h = await countSentInLastHours(supa, recipientUserId, 24);
    if (last24h >= GLOBAL_DAILY_MAX) {
      await logSkip(supa, recipientUserId, type, 'rate_limit');
      return { ok: true, status: 'skipped', reason: 'rate_limit' };
    }
    const minutesSinceLast = await minutesSinceLastSent(
      supa,
      recipientUserId,
    );
    if (
      minutesSinceLast != null
      && minutesSinceLast < GLOBAL_MIN_GAP_MIN
    ) {
      await logSkip(supa, recipientUserId, type, 'rate_limit');
      return { ok: true, status: 'skipped', reason: 'rate_limit' };
    }
  }
  const cooldownHrs = COOLDOWN_HOURS_BY_TYPE[type];
  if (cooldownHrs > 0) {
    const lastOfTypeHrs = await hoursSinceLastSentOfType(
      supa,
      recipientUserId,
      type,
    );
    if (lastOfTypeHrs != null && lastOfTypeHrs < cooldownHrs) {
      await logSkip(supa, recipientUserId, type, 'cooldown');
      return { ok: true, status: 'skipped', reason: 'cooldown' };
    }
  }

  // 4. Gera título/corpo via Groq (ou template fixo)
  let title = '';
  let body = '';
  let aiTokens: number | null = null;
  let aiGenerated = false;

  const useTemplate = type === 'water_reminder' || !GROQ_API_KEY;
  if (useTemplate) {
    const t = staticTemplate(type, context);
    title = t.title;
    body = t.body;
  } else {
    const startedAt = Date.now();
    try {
      const result = await callGroq(type, context);
      title = clampTitle(result.title);
      body = clampBody(result.body);
      aiTokens = result.tokens;
      aiGenerated = true;
      await logAiUsage(
        supa,
        pushAiUsageRow(recipientUserId, type, Date.now() - startedAt, {
          ok: true,
          tokens: result.tokens,
        }),
      );
    } catch (err) {
      console.error('[pushAi] groq failed, falling back to template:', err);
      // Falha também vai pro ai_usage_log: o cron-ai-quota-alert conta e
      // avisa os admins (a IA do push ficou meses falhando sem ninguém ver).
      await logAiUsage(
        supa,
        pushAiUsageRow(recipientUserId, type, Date.now() - startedAt, {
          ok: false,
          code: pushAiErrorCode(err),
        }),
      );
      const t = staticTemplate(type, context);
      title = t.title;
      body = t.body;
      // continua o fluxo — não bloquear push por falha de IA
    }
  }

  if (options?.dryRun) {
    return { ok: true, status: 'sent', title, body };
  }

  // 5. Envia via Expo
  const expoResult = await sendExpoPush(supa, recipientUserId, {
    title,
    body,
    data: { type, ...((context.data as Record<string, unknown>) ?? {}) },
  });

  if (!expoResult.ok) {
    await supa.from('push_history').insert({
      user_id: recipientUserId,
      type,
      title,
      body,
      ai_generated: aiGenerated,
      ai_tokens: aiTokens,
      status: 'failed',
      skip_reason: 'expo_failed',
      expo_response: { error: expoResult.error },
    });
    return { ok: false, error: expoResult.error };
  }

  if ('skipped' in expoResult && expoResult.skipped === 'no_token') {
    await logSkip(supa, recipientUserId, type, 'no_token');
    return { ok: true, status: 'skipped', reason: 'no_token' };
  }

  await supa.from('push_history').insert({
    user_id: recipientUserId,
    type,
    title,
    body,
    ai_generated: aiGenerated,
    ai_tokens: aiTokens,
    status: 'sent',
    expo_response: (expoResult as { expo: unknown }).expo,
  });

  return { ok: true, status: 'sent', title, body };
}

// =====================================================================
// Helpers internos
// =====================================================================

async function callGroq(
  type: PushType,
  context: Record<string, unknown>,
): Promise<{ title: string; body: string; tokens: number }> {
  const userPrompt = buildUserPrompt(type, context);

  // groqFetchWithFailover monta o body via groqBody, que põe o
  // reasoning_effort certo do gpt-oss (sem ele o raciocínio estoura o
  // max_tokens e o JSON mode falha).
  const { res, model } = await groqFetchWithFailover(
    GROQ_URL,
    GROQ_API_KEY!,
    TEXT_MODELS,
    {
      messages: [
        { role: 'system', content: PERSONA_SYSTEM },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.7,
      max_tokens: PUSH_MAX_TOKENS,
      response_format: { type: 'json_object' },
    },
  );

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new PushAiError(
      pushAiErrorCodeForStatus(res.status),
      `Groq ${res.status} (${model}): ${text.slice(0, 300)}`,
    );
  }

  return parsePushCompletion(await res.json());
}

async function logAiUsage(
  // deno-lint-ignore no-explicit-any
  supa: SupabaseClient<any, 'public', any>,
  row: ReturnType<typeof pushAiUsageRow>,
): Promise<void> {
  const { error } = await supa.from('ai_usage_log').insert(row);
  if (error) console.error('[pushAi] ai_usage_log insert error:', error);
}

function clampTitle(s: string): string {
  return smartClamp(s, 50);
}

function clampBody(s: string): string {
  return smartClamp(s, 120);
}

// Corta no último boundary de palavra antes do limite e acrescenta "…".
// Evita o problema de notificações terminando no meio da palavra
// (ex.: "...desfoque do seu objetiv") quando o LLM extrapola o limite.
function smartClamp(s: string, max: number): string {
  const trimmed = s.trim().replace(/^["']|["']$/g, '');
  if (trimmed.length <= max) return trimmed;
  // Reserva 1 char pro caractere de reticência "…".
  const budget = max - 1;
  const slice = trimmed.slice(0, budget);
  // Última fronteira de palavra/pontuação dentro do budget.
  const boundary = slice.search(/[\s.,;:!?—–-]+[^\s.,;:!?—–-]*$/);
  const cut = boundary > budget * 0.5 ? slice.slice(0, boundary) : slice;
  return `${cut.replace(/[\s.,;:!?—–-]+$/, '')}…`;
}

function isQuietHourBrt(): boolean {
  // BRT = UTC-3 (Brasil sem horário de verão desde 2019)
  const utcHour = new Date().getUTCHours();
  const brtHour = (utcHour - 3 + 24) % 24;
  // Janela 22h–7h cobre fim de noite (22, 23) + madrugada (0..6)
  return brtHour >= QUIET_START_BRT || brtHour < QUIET_END_BRT;
}

async function countSentInLastHours(
  // deno-lint-ignore no-explicit-any
  supa: SupabaseClient<any, 'public', any>,
  userId: string,
  hours: number,
): Promise<number> {
  const since = new Date(Date.now() - hours * 3600 * 1000).toISOString();
  const { count, error } = await supa
    .from('push_history')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('status', 'sent')
    .not('type', 'in', EXCLUIDOS_DO_TETO)
    .gte('sent_at', since);
  if (error) {
    console.error('[pushAi] countSentInLastHours error', error);
    return 0;
  }
  return count ?? 0;
}

async function minutesSinceLastSent(
  // deno-lint-ignore no-explicit-any
  supa: SupabaseClient<any, 'public', any>,
  userId: string,
): Promise<number | null> {
  const { data } = await supa
    .from('push_history')
    .select('sent_at')
    .eq('user_id', userId)
    .eq('status', 'sent')
    .not('type', 'in', EXCLUIDOS_DO_TETO)
    .order('sent_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data?.sent_at) return null;
  return (Date.now() - new Date(data.sent_at).getTime()) / 60000;
}

async function hoursSinceLastSentOfType(
  // deno-lint-ignore no-explicit-any
  supa: SupabaseClient<any, 'public', any>,
  userId: string,
  type: PushType,
): Promise<number | null> {
  const { data } = await supa
    .from('push_history')
    .select('sent_at')
    .eq('user_id', userId)
    .eq('type', type)
    .eq('status', 'sent')
    .order('sent_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data?.sent_at) return null;
  return (Date.now() - new Date(data.sent_at).getTime()) / 3600000;
}

async function logSkip(
  // deno-lint-ignore no-explicit-any
  supa: SupabaseClient<any, 'public', any>,
  userId: string,
  type: PushType,
  reason: string,
): Promise<void> {
  await supa.from('push_history').insert({
    user_id: userId,
    type,
    title: '',
    body: '',
    status: 'skipped',
    skip_reason: reason,
  });
}
