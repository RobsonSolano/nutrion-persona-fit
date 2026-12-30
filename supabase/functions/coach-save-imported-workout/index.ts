// NutriOn — Edge Function coach-save-imported-workout
// Recebe o payload final (revisado pelo coach) de uma importação via IA
// e persiste atomicamente:
//   1. Exercícios marcados como `new` viram entradas no catálogo `exercises`
//      exclusivo do professor (se ele já tem um com o nome, reusa). Os marcados
//      Público nascem com pedido `pendente`.
//   2. Cada workout vira uma `workout_routine` (destination='aluno') ou
//      `workout_template` (destination='template'), com seus filhos.
//   3. Em falha parcial, faz rollback dos artefatos criados nessa sessão.

import { serve } from 'std/http/server.ts';
import { createClient } from '@supabase/supabase-js';
import {
  buildExerciseInsert,
  buildExerciseRows,
  collectExistingIds,
  collectNewExercises,
  parseSaveBody,
} from '../_shared/saveImport.ts';
import { coachCatalogFilter } from '../_shared/importPipeline.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
/** Ids por consulta, para a URL do PostgREST não estourar. */
const ID_BATCH = 100;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST')
    return json({ error: 'Method not allowed' }, 405);
  if (!SERVICE_ROLE_KEY) return json({ error: 'missing_service_role' }, 500);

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

    const { data: callerProfile } = await supabaseService
      .from('profiles')
      .select('role')
      .eq('id', caller.id)
      .maybeSingle();
    if (callerProfile?.role !== 'professor') {
      return json({ error: 'forbidden', detail: 'Apenas professores.' }, 403);
    }

    const body = parseSaveBody(await req.json().catch(() => null));
    if (!body) return json({ error: 'invalid_body' }, 400);
    if (body.destination === 'aluno' && body.student_id) {
      const { data: student } = await supabaseService
        .from('profiles')
        .select('role, coach_id')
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

    // Exercício existente precisa estar no escopo do professor (público ou
    // dele): o insert abaixo usa service_role e não passa pela RLS.
    const existingIds = collectExistingIds(body.workouts);
    for (let i = 0; i < existingIds.length; i += ID_BATCH) {
      const batch = existingIds.slice(i, i + ID_BATCH);
      const { data: visible, error: vErr } = await supabaseService
        .from('exercises')
        .select('id')
        .in('id', batch)
        .or(coachCatalogFilter(caller.id));
      if (vErr) throw new Error(`exercise_check_failed: ${vErr.message}`);
      if ((visible ?? []).length !== batch.length) {
        return json(
          { error: 'forbidden', detail: 'Exercício indisponível. Importe o treino de novo.' },
          403,
        );
      }
    }

    // Carrega grupos pra resolver slug → id.
    const { data: groups } = await supabaseService
      .from('exercise_groups')
      .select('id, slug');
    const groupBySlug = new Map<string, string>();
    for (const g of groups ?? []) groupBySlug.set(g.slug as string, g.id as string);

    // Passo 1: cria/garante exercícios novos no catálogo (um por chave).
    const createdExerciseIds: string[] = [];
    const createdRoutineIds: string[] = [];
    const createdTemplateIds: string[] = [];
    const exerciseIdByNewKey = new Map<string, string>();
    let requestedPublicCount = 0;

    try {
      for (const [key, novo] of collectNewExercises(body.workouts)) {
        const groupId = groupBySlug.get(novo.group_slug);
        if (!groupId) {
          throw new Error(`group_slug_invalido: ${novo.group_slug}`);
        }
        // Tenta criar; se já existe, busca o existente pra reusar.
        const insertRes = await supabaseService
          .from('exercises')
          .insert(buildExerciseInsert(novo, groupId, caller.id))
          .select('id')
          .maybeSingle();

        if (insertRes.data?.id) {
          createdExerciseIds.push(insertRes.data.id as string);
          exerciseIdByNewKey.set(key, insertRes.data.id as string);
          if (novo.public_request) requestedPublicCount += 1;
          continue;
        }
        // Conflito no índice de unicidade do professor — reusa o dele, sem
        // mexer no pedido que ele já tenha.
        const existing = await supabaseService
          .from('exercises')
          .select('id')
          .eq('group_id', groupId)
          .eq('name', novo.name)
          .eq('owner_id', caller.id)
          .limit(1)
          .maybeSingle();
        if (existing.data?.id) {
          exerciseIdByNewKey.set(key, existing.data.id as string);
        } else {
          throw new Error(
            `exercise_create_failed (${novo.name}): ${insertRes.error?.message ?? 'unknown'}`,
          );
        }
      }

      // Passo 2: cria workouts (routine ou template).
      for (const w of body.workouts) {
        const groupId = w.group_slug ? groupBySlug.get(w.group_slug) ?? null : null;

        if (body.destination === 'aluno') {
          const { data: routine, error: rErr } = await supabaseService
            .from('workout_routines')
            .insert({
              user_id: body.student_id!,
              created_by_coach: caller.id,
              name: w.name,
              modality: w.modality,
              group_id: groupId,
              description: w.description ?? null,
            })
            .select('id')
            .single();
          if (rErr || !routine) {
            throw new Error(
              `routine_insert_failed: ${rErr?.message ?? 'unknown'}`,
            );
          }
          createdRoutineIds.push(routine.id as string);

          const rows = buildExerciseRows(w.exercises, exerciseIdByNewKey).map(
            (row) => ({ routine_id: routine.id as string, ...row }),
          );
          if (rows.length > 0) {
            const { error: exErr } = await supabaseService
              .from('workout_routine_exercises')
              .insert(rows);
            if (exErr) {
              throw new Error(`routine_exs_insert_failed: ${exErr.message}`);
            }
          }
        } else {
          const { data: tpl, error: tErr } = await supabaseService
            .from('workout_templates')
            .insert({
              coach_id: caller.id,
              name: w.name,
              modality: w.modality,
              group_id: groupId,
              description: w.description ?? null,
            })
            .select('id')
            .single();
          if (tErr || !tpl) {
            throw new Error(
              `template_insert_failed: ${tErr?.message ?? 'unknown'}`,
            );
          }
          createdTemplateIds.push(tpl.id as string);

          const rows = buildExerciseRows(w.exercises, exerciseIdByNewKey).map(
            (row) => ({ template_id: tpl.id as string, ...row }),
          );
          if (rows.length > 0) {
            const { error: exErr } = await supabaseService
              .from('workout_template_exercises')
              .insert(rows);
            if (exErr) {
              throw new Error(`template_exs_insert_failed: ${exErr.message}`);
            }
          }
        }
      }

      return json({
        created_routine_ids: createdRoutineIds,
        created_template_ids: createdTemplateIds,
        created_exercises_count: createdExerciseIds.length,
        requested_public_count: requestedPublicCount,
      });
    } catch (innerErr) {
      // Rollback: deleta o que foi criado.
      // Cascade pega os filhos das routines/templates.
      console.error('[coach-save-imported-workout] rollback:', innerErr);
      if (createdRoutineIds.length > 0) {
        await supabaseService
          .from('workout_routines')
          .delete()
          .in('id', createdRoutineIds);
      }
      if (createdTemplateIds.length > 0) {
        await supabaseService
          .from('workout_templates')
          .delete()
          .in('id', createdTemplateIds);
      }
      if (createdExerciseIds.length > 0) {
        await supabaseService
          .from('exercises')
          .delete()
          .in('id', createdExerciseIds);
      }
      const detail =
        innerErr instanceof Error ? innerErr.message : String(innerErr);
      return json({ error: 'save_failed', detail }, 500);
    }
  } catch (err) {
    console.error('[coach-save-imported-workout] unexpected:', err);
    return json(
      {
        error: 'internal',
        detail: err instanceof Error ? err.message : String(err),
      },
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
