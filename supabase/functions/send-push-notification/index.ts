// NutriOn — Edge Function send-push-notification
// Envia push via Expo Push API. Chamável pelo cliente com event_type
// específico — internamente valida ownership e descobre o destinatário.
//
// Eventos suportados:
//   new_request       — aluno cria solicitação → push pro coach
//   request_response  — coach responde solicitação → push pro aluno
//   challenge_join_request  — pedido de entrada em Desafio → push pro dono
//                             (máx. 1 por desafio a cada 30 min)
//   challenge_join_approved — dono aprovou → push pro solicitante
//   challenge_content_reported — lançamento ocultado por denúncias → push pro
//                             dono (uma vez só por lançamento)
// Os de Desafios são transacionais: sem IA, fora do teto de IA e sem
// hora silenciosa.
//
// Free tier do Expo Push é gratuito e ilimitado pra esse volume.

import { serve } from 'std/http/server.ts';
import { createClient } from '@supabase/supabase-js';
import { sendExpoPush } from '../_shared/expoPush.ts';
import {
  ehTipoPushDesafio,
  podeAvisarDenuncia,
  podeEnviarPedido,
  textoAprovado,
  textoConteudoDenunciado,
  textoPedidoEntrada,
  type TipoPushDesafio,
} from '../_shared/pushDesafios.ts';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type Body = {
  event?: string;
  request_id?: string;
  challenge_id?: string;
  user_id?: string;
  entry_id?: string;
};

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS });
  }
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }
  if (!SERVICE_ROLE_KEY) {
    return json({ error: 'missing_service_role' }, 500);
  }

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
    if (callerErr || !caller) {
      return json({ error: 'Unauthorized' }, 401);
    }

    const body = (await req.json().catch(() => null)) as Body | null;
    if (!body?.event) {
      return json({ error: 'invalid_body', detail: 'event obrigatório.' }, 400);
    }

    if (body.event === 'challenge_content_reported') {
      return await handleDenuncia(supabaseService, caller.id, body);
    }

    if (ehTipoPushDesafio(body.event)) {
      return await handleDesafio(supabaseService, caller.id, body.event, body);
    }

    if (!body.request_id) {
      return json(
        { error: 'invalid_body', detail: 'request_id obrigatório.' },
        400,
      );
    }

    // Pega a request + nomes via join com profiles.
    const { data: request, error: reqErr } = await supabaseService
      .from('student_requests')
      .select(
        'id, student_id, coach_id, message, status, coach_response, student:profiles!student_requests_student_id_fkey(full_name), coach:profiles!student_requests_coach_id_fkey(full_name)',
      )
      .eq('id', body.request_id)
      .single();

    if (reqErr || !request) {
      return json({ error: 'request_not_found' }, 404);
    }

    let recipientId: string;
    let title: string;
    let bodyText: string;

    if (body.event === 'new_request') {
      // Caller precisa ser o student da request.
      if (caller.id !== request.student_id) {
        return json({ error: 'forbidden' }, 403);
      }
      recipientId = request.coach_id;
      const studentName =
        // deno-lint-ignore no-explicit-any
        (request.student as any)?.full_name ?? 'Um aluno';
      title = 'Nova solicitação';
      bodyText = `${studentName} abriu uma solicitação.`;
    } else if (body.event === 'request_response') {
      // Caller precisa ser o coach da request.
      if (caller.id !== request.coach_id) {
        return json({ error: 'forbidden' }, 403);
      }
      recipientId = request.student_id;
      const coachName =
        // deno-lint-ignore no-explicit-any
        (request.coach as any)?.full_name ?? 'Seu professor';
      title = 'Resposta do professor';
      bodyText = `${coachName} respondeu sua solicitação.`;
    } else {
      return json({ error: 'unknown_event' }, 400);
    }

    const result = await sendExpoPush(supabaseService, recipientId, {
      title,
      body: bodyText,
      data: { event: body.event, request_id: body.request_id },
    });
    if (!result.ok) {
      return json({ error: 'expo_push_failed', detail: result.error }, 502);
    }
    return json(result);
  } catch (err) {
    console.error('[send-push-notification] unexpected error:', err);
    return json(
      {
        error: 'internal_error',
        detail: err instanceof Error ? err.message : String(err),
      },
      500,
    );
  }
});

async function handleDesafio(
  // deno-lint-ignore no-explicit-any
  supa: any,
  callerId: string,
  tipo: Exclude<TipoPushDesafio, 'challenge_content_reported'>,
  body: Body,
): Promise<Response> {
  const challengeId = body.challenge_id;
  if (!challengeId || !UUID_RE.test(challengeId)) {
    return json(
      { error: 'invalid_body', detail: 'challenge_id inválido.' },
      400,
    );
  }
  const alvoId = body.user_id;
  if (tipo === 'challenge_join_approved' && !(alvoId && UUID_RE.test(alvoId))) {
    return json({ error: 'invalid_body', detail: 'user_id inválido.' }, 400);
  }

  const { data: desafio } = await supa
    .from('challenges')
    .select('id, name, owner_id')
    .eq('id', challengeId)
    .maybeSingle();
  if (!desafio) return json({ error: 'challenge_not_found' }, 404);

  let recipientId: string;
  let texto: { title: string; body: string };

  if (tipo === 'challenge_join_request') {
    // Chamador precisa ter pedido pendente neste desafio.
    const { data: meu } = await supa
      .from('challenge_members')
      .select('status')
      .eq('challenge_id', challengeId)
      .eq('user_id', callerId)
      .maybeSingle();
    if (meu?.status !== 'pending') return json({ error: 'forbidden' }, 403);

    recipientId = desafio.owner_id;
    const { count } = await supa
      .from('challenge_members')
      .select('user_id', { count: 'exact', head: true })
      .eq('challenge_id', challengeId)
      .eq('status', 'pending');
    texto = textoPedidoEntrada(Math.max(count ?? 1, 1), desafio.name);
  } else {
    // Chamador precisa ser o dono; alvo precisa estar ativo.
    if (desafio.owner_id !== callerId) return json({ error: 'forbidden' }, 403);
    const { data: alvo } = await supa
      .from('challenge_members')
      .select('status')
      .eq('challenge_id', challengeId)
      .eq('user_id', alvoId!)
      .maybeSingle();
    if (alvo?.status !== 'active') return json({ error: 'forbidden' }, 403);

    recipientId = alvoId!;
    texto = textoAprovado(desafio.name);
  }

  const data = { event: tipo, challenge_id: challengeId };
  const registrar = criarRegistro(supa, recipientId, tipo, texto, data);

  // Opt-out do destinatário.
  if (await desligouTipo(supa, recipientId, tipo)) {
    await registrar({ status: 'skipped', skip_reason: 'opted_out' });
    return json({ ok: true, status: 'skipped', reason: 'opted_out' });
  }

  // Janela de 30 min por desafio (só para pedidos).
  if (tipo === 'challenge_join_request') {
    const { data: ultimo } = await supa
      .from('push_history')
      .select('sent_at')
      .eq('user_id', recipientId)
      .eq('type', tipo)
      .eq('status', 'sent')
      .eq('data->>challenge_id', challengeId)
      .order('sent_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!podeEnviarPedido(ultimo?.sent_at ?? null, new Date())) {
      await registrar({ status: 'skipped', skip_reason: 'cooldown' });
      return json({ ok: true, status: 'skipped', reason: 'cooldown' });
    }
  }

  return await enviar(supa, recipientId, texto, data, registrar);
}

// Ocultação automática por denúncias → push ao organizador, uma vez só por
// lançamento. challenge_reports não tem policy: leitura só com service_role.
async function handleDenuncia(
  // deno-lint-ignore no-explicit-any
  supa: any,
  callerId: string,
  body: Body,
): Promise<Response> {
  const tipo = 'challenge_content_reported';
  const challengeId = body.challenge_id;
  const entryId = body.entry_id;
  if (
    !challengeId || !UUID_RE.test(challengeId) ||
    !entryId || !UUID_RE.test(entryId)
  ) {
    return json(
      { error: 'invalid_body', detail: 'challenge_id ou entry_id inválido.' },
      400,
    );
  }

  const [
    { data: desafio, error: desafioErr },
    { data: lancamento, error: lancamentoErr },
    { data: denuncia, error: denunciaErr },
  ] = await Promise.all([
    supa
      .from('challenges')
      .select('id, name, owner_id')
      .eq('id', challengeId)
      .maybeSingle(),
    supa
      .from('challenge_entries')
      .select('id, user_id, hidden_at')
      .eq('id', entryId)
      .eq('challenge_id', challengeId)
      .maybeSingle(),
    supa
      .from('challenge_reports')
      .select('id')
      .eq('target', 'entry')
      .eq('entry_id', entryId)
      .eq('reporter_id', callerId)
      .maybeSingle(),
  ]);
  if (desafioErr) throw new Error(desafioErr.message);
  if (!desafio) return json({ error: 'challenge_not_found' }, 404);
  if (lancamentoErr) throw new Error(lancamentoErr.message);
  if (denunciaErr) throw new Error(denunciaErr.message);

  const permitido = podeAvisarDenuncia({
    lancamento,
    donoId: desafio.owner_id,
    chamadorDenunciou: !!denuncia,
  });
  if (!permitido) return json({ error: 'forbidden' }, 403);

  const recipientId: string = desafio.owner_id;
  const texto = textoConteudoDenunciado(desafio.name);
  // Ids como o banco devolve: a busca de repetido compara texto.
  const data = {
    event: tipo,
    challenge_id: desafio.id,
    entry_id: lancamento.id,
  };
  const registrar = criarRegistro(supa, recipientId, tipo, texto, data);

  const { data: anteriores, error: anterioresErr } = await supa
    .from('push_history')
    .select('sent_at')
    .eq('user_id', recipientId)
    .eq('type', tipo)
    .eq('data->>entry_id', lancamento.id)
    .limit(1);
  if (anterioresErr) throw new Error(anterioresErr.message);
  if (anteriores?.length) {
    await registrar({ status: 'skipped', skip_reason: 'duplicate' });
    return json({ ok: true, status: 'skipped', reason: 'duplicate' });
  }

  if (await desligouTipo(supa, recipientId, tipo)) {
    await registrar({ status: 'skipped', skip_reason: 'opted_out' });
    return json({ ok: true, status: 'skipped', reason: 'opted_out' });
  }

  return await enviar(supa, recipientId, texto, data, registrar);
}

type Texto = { title: string; body: string };
type Registrar = (extra: Record<string, unknown>) => Promise<void>;

// Uma falha no histórico não muda a resposta, mas precisa aparecer no log.
function criarRegistro(
  // deno-lint-ignore no-explicit-any
  supa: any,
  recipientId: string,
  tipo: TipoPushDesafio,
  texto: Texto,
  data: Record<string, unknown>,
): Registrar {
  return async (extra) => {
    const { error } = await supa.from('push_history').insert({
      user_id: recipientId,
      type: tipo,
      title: texto.title,
      body: texto.body,
      data,
      ai_generated: false,
      ...extra,
    });
    if (error) {
      console.error('[send-push-notification] push_history:', tipo, error);
    }
  };
}

async function desligouTipo(
  // deno-lint-ignore no-explicit-any
  supa: any,
  userId: string,
  tipo: TipoPushDesafio,
): Promise<boolean> {
  const { data: pref } = await supa
    .from('push_preferences')
    .select('enabled')
    .eq('user_id', userId)
    .eq('type', tipo)
    .maybeSingle();
  return pref?.enabled === false;
}

async function enviar(
  // deno-lint-ignore no-explicit-any
  supa: any,
  recipientId: string,
  texto: Texto,
  data: Record<string, unknown>,
  registrar: Registrar,
): Promise<Response> {
  const result = await sendExpoPush(supa, recipientId, { ...texto, data });
  if (!result.ok) {
    await registrar({
      status: 'failed',
      skip_reason: 'expo_failed',
      expo_response: { error: result.error },
    });
    return json({ error: 'expo_push_failed', detail: result.error }, 502);
  }
  if ('skipped' in result && result.skipped === 'no_token') {
    await registrar({ status: 'skipped', skip_reason: 'no_token' });
    return json({ ok: true, status: 'skipped', reason: 'no_token' });
  }
  await registrar({
    status: 'sent',
    expo_response: (result as { expo?: unknown }).expo ?? null,
  });
  return json({ ok: true, status: 'sent' });
}

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}
