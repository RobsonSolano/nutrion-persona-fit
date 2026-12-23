// Persona Fit — Edge Function cron-challenge-media-cleanup
// Apaga as fotos dos desafios encerrados (DS-29) e marca media_purged_at.
// O que falhar fica pendente e volta no dia seguinte, no fim da fila.
//
// Agendamento: job nutrion-challenge-media-cleanup (pg_cron, 03:15 UTC),
// criado pela migration 20261222120000.

import { serve } from 'std/http/server.ts';
import { createClient } from '@supabase/supabase-js';
import { BUCKET_MIDIA, apagarPrefixoDesafio, limparEncerrados } from '../_shared/challengeMedia.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CRON_SECRET = Deno.env.get('CRON_SECRET');

const LIMITE = 20;
const PRAZO_MS = 40_000;

serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (!CRON_SECRET) return json({ error: 'missing_cron_secret' }, 500);
  if (req.headers.get('X-Cron-Secret') !== CRON_SECRET) {
    return json({ error: 'forbidden' }, 403);
  }
  if (!SERVICE_ROLE_KEY) return json({ error: 'missing_service_role' }, 500);

  try {
    const supa = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const storage = supa.storage.from(BUCKET_MIDIA);

    const resumo = await limparEncerrados({
      listarPendentes: async (limite) => {
        const { data, error } = await supa.rpc('challenge_media_pendentes', { p_limit: limite });
        if (error) throw new Error(error.message);
        return ((data ?? []) as { challenge_id: string }[]).map((l) => l.challenge_id);
      },
      registrarTentativa: async (id) => {
        const { error } = await supa.rpc('challenge_media_registrar_tentativa', {
          p_challenge_id: id,
        });
        if (error) throw new Error(error.message);
      },
      apagarPrefixo: (id) => apagarPrefixoDesafio(storage, id),
      marcarLimpo: async (id) => {
        const { error } = await supa.rpc('challenge_media_marcar_limpo', { p_challenge_id: id });
        if (error) throw new Error(error.message);
      },
      limite: LIMITE,
      prazoMs: PRAZO_MS,
      registrarFalha: (id, erro) =>
        console.error('[cron-challenge-media-cleanup] desafio', id, erro),
    });

    return json({ ok: true, ...resumo });
  } catch (err) {
    console.error('[cron-challenge-media-cleanup] unexpected:', err);
    return json({ error: 'internal_error' }, 500);
  }
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
