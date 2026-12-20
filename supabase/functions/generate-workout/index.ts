// Persona Fit — Edge Function generate-workout ("Gerar novo treino", GN-01..05)
// Usuário comum gera, pela aba Treinos, um plano de treino completo (a semana
// inteira, pelo objetivo do perfil) ou 1 rotina de alvo específico.
//
// Diferente do onboarding-plan, o input vem do PERFIL SALVO (não do body) e
// as metas não mudam: o app só grava as rotinas (e a explicação, no completo).
// Cota diária por plano em _shared/aiQuota.ts (feature `workout_generate`):
// conta as linhas `success` do dia, que só é gravada quando o treino sai.

import { serve } from 'std/http/server.ts';
import { createClient } from '@supabase/supabase-js';
import { DEFAULT_TEXT_MODEL } from '../_shared/groqRetry.ts';
import { generatePlan, type PlanInput, type PlanOut } from '../_shared/plan-generator.ts';
import { formatAnamneseForPrompt } from '../_shared/anamneseFormatter.ts';
import { buildFallbackPlan } from '../_shared/fallbackPlan.ts';
import { getAiCircuitState } from '../_shared/aiCircuit.ts';
import { getEntitlement } from '../_shared/entitlement.ts';
import { dailyAiQuota } from '../_shared/aiQuota.ts';
import { resolveBodyRestrictions } from '../_shared/bodyRestrictions.ts';
import {
  buildSkeleton,
  buildTargetSkeleton,
  isWorkoutTarget,
  type WorkoutTarget,
} from '../_shared/planSkeleton.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const GROQ_API_KEY = Deno.env.get('GROQ_API_KEY')!;
const MODEL = Deno.env.get('GROQ_MODEL') ?? DEFAULT_TEXT_MODEL;

const FEATURE = 'workout_generate';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type Body = { mode?: 'full' | 'target'; target?: string };

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!GROQ_API_KEY) {
    return json({ error: 'missing_secret', detail: 'GROQ_API_KEY não configurada.' }, 500);
  }

  const startedAt = Date.now();

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return json({ error: 'Missing bearer token' }, 401);
    }
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: userErr,
    } = await supabase.auth.getUser();
    if (userErr || !user) return json({ error: 'Unauthorized' }, 401);

    const body = (await req.json().catch(() => null)) as Body | null;
    const mode = body?.mode;
    if (mode !== 'full' && mode !== 'target') {
      return json({ error: 'invalid_body', detail: 'mode deve ser full ou target.' }, 400);
    }
    let target: WorkoutTarget | null = null;
    if (mode === 'target') {
      if (!isWorkoutTarget(body?.target)) {
        return json({ error: 'invalid_target', detail: 'Alvo desconhecido.' }, 400);
      }
      target = body.target;
    }

    const { data: profile, error: profileErr } = await supabase
      .from('profiles')
      .select(
        'role, coach_id, full_name, sex, birth_year, weight_kg, height_cm, goal_type, goal_weight_kg, goal_target_date, practices_sport, sports, weekly_frequency, water_goal_ml, allergies, physical_limitations, bio, has_disability, disability_types, disability_notes',
      )
      .eq('id', user.id)
      .single();
    if (profileErr || !profile) {
      console.error('[generate-workout] profile fetch error:', profileErr);
      return json({ error: 'profile_not_found' }, 404);
    }

    // GN-01/GN-05: aluno recebe treino do professor; professor gera pela
    // ficha do aluno (coach-generate-plan). Aqui só o usuário comum.
    if (profile.role !== 'comum') {
      return json(
        {
          error: 'not_allowed',
          detail:
            profile.role === 'aluno'
              ? 'Seus treinos são montados pelo seu professor.'
              : 'Gere treinos pela ficha do aluno.',
        },
        403,
      );
    }

    const logEvent = async (params: {
      status: 'success' | 'error' | 'quota_exceeded';
      tokens?: number | null;
      errorCode?: string | null;
    }) => {
      const { error } = await supabase.from('ai_usage_log').insert({
        user_id: user.id,
        feature: FEATURE,
        duration_ms: Date.now() - startedAt,
        tokens: params.tokens ?? null,
        status: params.status,
        error_code: params.errorCode ?? null,
      });
      if (error) console.error('[generate-workout] log error:', error);
    };

    const input: PlanInput = {
      full_name: profile.full_name,
      sex: profile.sex,
      birth_year: profile.birth_year,
      weight_kg: profile.weight_kg,
      height_cm: profile.height_cm,
      goal_type: profile.goal_type,
      goal_weight_kg: profile.goal_weight_kg,
      goal_target_date: profile.goal_target_date,
      practices_sport: profile.practices_sport,
      sports: profile.sports,
      weekly_frequency: profile.weekly_frequency,
      water_goal_ml: profile.water_goal_ml,
      allergies: profile.allergies,
      physical_limitations: profile.physical_limitations,
      bio: profile.bio,
      has_disability: profile.has_disability,
      disability_types: profile.disability_types,
      disability_notes: profile.disability_notes,
      visible_owner_id: profile.coach_id ?? null,
    };

    // Esqueleto explícito: alvo → 1 rotina; completo → a semana pelo perfil.
    // Quem marcou "só alimentação" e pede treino completo cai em musculação
    // de iniciante (buildSkeleton faz isso quando não há modalidade).
    const restrictions = resolveBodyRestrictions(input);
    const skeleton = target
      ? buildTargetSkeleton(target, { ...input, restrictions })
      : buildSkeleton({ ...input, restrictions });
    // GN-04: alvo impossível com a restrição declarada → recusa sem gastar cota.
    if (!skeleton) {
      return json(
        {
          error: 'target_blocked',
          detail:
            'Esse alvo usa as pernas e você declarou uma restrição de membro inferior. Escolha outro alvo.',
        },
        422,
      );
    }

    // Independentes entre si: uma ida ao banco só.
    const today = new Date().toISOString().slice(0, 10);
    const [ent, usage, { data: anamnese }, circuit] = await Promise.all([
      getEntitlement(supabase).catch((e) => {
        console.error('[generate-workout] entitlement error:', e);
        return { own_tier: null };
      }),
      supabase
        .from('ai_usage_log')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('day', today)
        .eq('feature', FEATURE)
        .eq('status', 'success'),
      supabase
        .from('student_anamneses')
        .select(
          'injuries, injuries_notes, surgeries, chronic_conditions, chronic_conditions_notes, allergy_food, dietary_restrictions, dietary_notes, sport_history, goal_notes, has_medical_clearance, medical_clearance_notes',
        )
        .eq('user_id', user.id)
        .maybeSingle(),
      getAiCircuitState(supabase),
    ]);

    // GN-05: cota pela assinatura PRÓPRIA; conta toda geração entregue
    // (status success, inclusive o plano reserva).
    if (usage.error) console.error('[generate-workout] usage count error:', usage.error);
    const limit = dailyAiQuota(ent).workout;
    if ((usage.count ?? 0) >= limit) {
      await logEvent({ status: 'quota_exceeded' });
      return json({ error: 'daily_limit', limit }, 429);
    }
    input.anamnese_summary = formatAnamneseForPrompt(anamnese);

    let plan: PlanOut;
    let tokens: number | null = null;
    let fallbackReason: string | null = null;
    if (circuit.open) {
      fallbackReason = 'circuit_open';
      plan = await buildFallbackPlan(supabase, input, { skeleton, restrictions });
    } else {
      const result = await generatePlan(supabase, GROQ_API_KEY, MODEL, input, skeleton);
      if (result.error) {
        const e = result.error;
        if (e.kind === 'empty_catalog') {
          await logEvent({ status: 'error', errorCode: 'empty_catalog' });
          return json(
            {
              error: 'empty_catalog',
              detail: 'Não há exercícios no catálogo para esse treino com as suas restrições.',
            },
            422,
          );
        }
        if (e.kind === 'parse_failed') {
          console.error('[generate-workout] parse_failed:', e.raw);
          await logEvent({ status: 'error', errorCode: 'parse_failed' });
          return json({ error: 'parse_failed', detail: 'A IA não respondeu direito. Tenta de novo.' }, 502);
        }
        fallbackReason = e.kind;
        plan = await buildFallbackPlan(supabase, input, result.context);
      } else {
        plan = result.plan;
        tokens = result.totalTokens ?? null;
      }
    }

    if (plan.routines.length === 0) {
      await logEvent({ status: 'error', errorCode: 'empty_plan' });
      return json(
        {
          error: 'empty_plan',
          detail: 'Não consegui montar um treino com o seu perfil agora. Tenta de novo daqui a pouco.',
        },
        502,
      );
    }

    // Entregou treino = success (o reserva fica marcado no error_code, como
    // no fallback do sanity check). Só aqui a cota é gasta.
    await logEvent({
      status: 'success',
      tokens,
      errorCode: fallbackReason ? `${fallbackReason}_fallback` : null,
    });
    return json({
      routines: plan.routines,
      // Alvo específico não troca a explicação "Por que esse plano".
      rationale: mode === 'full' ? plan.rationale ?? null : null,
    });
  } catch (err) {
    console.error('[generate-workout] unexpected error', err);
    return json(
      { error: 'internal_error', detail: err instanceof Error ? err.message : String(err) },
      500,
    );
  }
});

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}
