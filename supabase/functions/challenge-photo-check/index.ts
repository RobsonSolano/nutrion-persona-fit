// Persona Fit — Edge Function challenge-photo-check
// Pré-filtro de nudez das fotos dos Desafios (DS-22): 1 chamada ao modelo de
// visão do Groq por foto. Qualquer falha da IA volta 200 "indefinido" e o app
// publica (as denúncias cobrem). Não usa cota de IA nem plano do usuário.
//
// Pendente: confirmar se o modelo de visão aceita WebP (senão, FORMATO_FILTRO
// em src/lib/desafioMidia.ts vira 'jpeg').

import { serve } from 'std/http/server.ts';
import { createClient } from '@supabase/supabase-js';
import {
  montarMensagensFiltro,
  validarEntrada,
  vereditoDaResposta,
  type MimeFiltro,
  type ResultadoFiltro,
} from '../_shared/filtroNudez.ts';
import { groqBody } from '../_shared/groqRetry.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const GROQ_API_KEY = Deno.env.get('GROQ_API_KEY');
const VISION_MODEL = Deno.env.get('GROQ_VISION_MODEL') ?? 'qwen/qwen3.8-27b';
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
// Menor que os 15 s que o app espera antes de publicar.
const TEMPO_LIMITE_MS = 12_000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS });
  }

  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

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
    if (userErr || !user) {
      return json({ error: 'Unauthorized' }, 401);
    }

    const { data: liberado, error: flagErr } =
      await supabase.rpc('desafios_liberado');
    if (flagErr) {
      console.error('[challenge-photo-check] desafios_liberado:', flagErr.message);
    }
    if (!liberado) {
      return json({ error: 'desafios_indisponivel' }, 403);
    }

    const entrada = validarEntrada(await req.json().catch(() => null));
    if (!entrada.ok) {
      return json({ error: 'imagem_invalida' }, 400);
    }

    const inicio = Date.now();
    const resultado = await consultarIa(entrada.base64, entrada.mime);

    // Nunca logar a imagem.
    console.log(
      '[challenge-photo-check]',
      JSON.stringify({
        ...resultado,
        modelo: VISION_MODEL,
        mime: entrada.mime,
        tamanho_base64: entrada.base64.length,
        ms: Date.now() - inicio,
      }),
    );

    return json(resultado, 200);
  } catch (err) {
    console.error('[challenge-photo-check] erro:', err);
    return json({ error: 'erro_interno' }, 500);
  }
});

// Um fetch só, sem groqFetchWithFailover: com modelo único ele tenta 3 vezes
// com backoff e estoura o tempo que o app espera.
async function consultarIa(
  base64: string,
  mime: MimeFiltro,
): Promise<ResultadoFiltro> {
  if (!GROQ_API_KEY) {
    return { veredito: 'indefinido', motivo: 'sem_chave' };
  }
  try {
    const res = await fetch(GROQ_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${GROQ_API_KEY}`,
      },
      body: groqBody(
        {
          messages: montarMensagensFiltro(base64, mime),
          temperature: 0,
          max_tokens: 100,
          response_format: { type: 'json_object' },
        },
        VISION_MODEL,
      ),
      signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
    });
    const texto = await res.text();
    if (!res.ok) {
      // Sem trechos longos de base64, caso o erro devolva a imagem.
      console.warn(
        `[challenge-photo-check] groq ${res.status}:`,
        texto.replace(/[A-Za-z0-9+/=]{100,}/g, '[…]').slice(0, 300),
      );
    }
    return vereditoDaResposta(res.status, texto);
  } catch (err) {
    const estourou = err instanceof Error && err.name === 'TimeoutError';
    return {
      veredito: 'indefinido',
      motivo: estourou ? 'tempo_esgotado' : 'erro_rede',
    };
  }
}

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}
