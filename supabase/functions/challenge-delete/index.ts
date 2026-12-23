// Persona Fit — Edge Function challenge-delete
// "Excluir desafio" (DS-11): apaga as fotos do storage na hora e só então exclui o
// desafio. Se as fotos não saírem, o desafio fica. Chamada pelo organizador (JWT).

import { serve } from 'std/http/server.ts';
import { createClient } from '@supabase/supabase-js';
import { BUCKET_MIDIA, apagarPrefixoDesafio, ehUuid } from '../_shared/challengeMedia.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (!SERVICE_ROLE_KEY) return json({ error: 'missing_service_role' }, 500);

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) return json({ error: 'unauthorized' }, 401);

    // Cliente do usuário: o delete_challenge roda com as checagens do SQL.
    const supaUser = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const {
      data: { user: caller },
      error: callerErr,
    } = await supaUser.auth.getUser();
    if (callerErr || !caller) return json({ error: 'unauthorized' }, 401);

    const body = (await req.json().catch(() => null)) as { challenge_id?: unknown } | null;
    const challengeId = body?.challenge_id;
    if (!ehUuid(challengeId)) return json({ error: 'desafio_nao_encontrado' }, 404);

    const supaService = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // O dono é conferido ANTES de apagar qualquer arquivo (o service role ignora a RLS).
    const { data: desafio, error: lerErr } = await supaService
      .from('challenges')
      .select('owner_id')
      .eq('id', challengeId)
      .maybeSingle();
    if (lerErr) {
      console.error('[challenge-delete] leitura:', lerErr.message);
      return json({ error: 'internal_error' }, 500);
    }
    if (!desafio) return json({ error: 'desafio_nao_encontrado' }, 404);
    if (desafio.owner_id !== caller.id) return json({ error: 'desafio_sem_permissao' }, 403);

    const { erro } = await apagarPrefixoDesafio(
      supaService.storage.from(BUCKET_MIDIA),
      challengeId,
    );
    if (erro) {
      console.error('[challenge-delete] fotos:', challengeId, erro);
      return json({ error: 'desafio_midia_falhou' }, 500);
    }

    const { error: delErr } = await supaUser.rpc('delete_challenge', {
      p_challenge_id: challengeId,
    });
    if (delErr) {
      console.error('[challenge-delete] delete_challenge:', delErr.message);
      if (delErr.message.includes('desafio_nao_encontrado')) {
        return json({ error: 'desafio_nao_encontrado' }, 404);
      }
      if (delErr.message.includes('desafio_sem_permissao')) {
        return json({ error: 'desafio_sem_permissao' }, 403);
      }
      return json({ error: 'internal_error' }, 500);
    }

    return json({ ok: true });
  } catch (err) {
    console.error('[challenge-delete] unexpected:', err);
    return json({ error: 'internal_error' }, 500);
  }
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}
