/**
 * Importação de treino contra a Groq de verdade (CA-42), no fluxo de foto em
 * duas etapas. Desligado por padrão: só roda com IMPORT_LIVE=1, e faz
 * exatamente 2 fetches (1 por chamada), sem retry, failover nem fallback
 * `json_object`:
 *   1. transcrição da imagem da fixture 3 no modelo de visão (max_tokens do OTPM);
 *   2. estruturação da transcrição (mascarada) no modelo de texto.
 * Se a 1ª falhar, a 2ª não acontece.
 *
 *   set -a; source .env.local; set +a; IMPORT_LIVE=1 npx vitest run supabase/functions/_shared/importLive.test.ts
 *
 * As respostas cruas vão para fixtures/respostas-reais/ (03-imagem-transcricao.json
 * e 03-imagem.json, lidas depois por importRespostasReais.test.ts). A fixture 6
 * (06-texto.json) ficou da rodada anterior, só texto. GROQ_VISION_MODEL e
 * GROQ_MODEL, se definidos, sobrepõem os modelos padrão, como na edge.
 *
 * A imagem da fixture 3 é o texto dela renderizado no macOS:
 *   textutil -convert html -font Helvetica -fontsize 26 -output /tmp/ficha.html tests/fixtures/treino-pdf/03-dias-semana/ficha.txt
 *   qlmanage -t -s 1280 -o /tmp /tmp/ficha.html   # gera /tmp/ficha.html.png (1280 px)
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { FICHAS, RESPOSTAS } from './fixtures/importPaths';
import { DEFAULT_TEXT_MODEL, groqBody } from './groqRetry';
import { buildImportPayload, DEFAULT_VISION_MODEL } from './importPipeline';
import { IMPORT_RESPONSE_FORMAT } from './importSchema';
import { buildTranscriptionPayload, joinTranscriptions, prepareMaterial, VISION_MAX_TOKENS } from './importVision';

async function chamar(caso: string, model: string, payload: Record<string, unknown>) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error('GROQ_API_KEY ausente no ambiente');

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: groqBody(payload, model),
  });
  const bodyText = await res.text();
  mkdirSync(RESPOSTAS, { recursive: true });

  const gravar = (arquivo: string, dados: object) =>
    writeFileSync(resolve(RESPOSTAS, arquivo), `${JSON.stringify(dados, null, 2)}\n`);

  if (!res.ok) {
    gravar(`${caso}.erro.json`, { model, status: res.status, body: bodyText });
    throw new Error(`Groq respondeu ${res.status}: ver ${caso}.erro.json`);
  }

  const data = JSON.parse(bodyText);
  const resposta = {
    model: data.model ?? model,
    finish_reason: data.choices?.[0]?.finish_reason ?? null,
    usage: data.usage ?? null,
    content: data.choices?.[0]?.message?.content ?? '',
  };
  gravar(`${caso}.json`, resposta);
  return resposta;
}

describe.skipIf(!process.env.IMPORT_LIVE)('importação com a Groq de verdade', () => {
  it('fixture 3 como imagem: transcrição + estruturação', { timeout: 180_000 }, async () => {
    const base64 = readFileSync(resolve(FICHAS, '03-dias-semana/ficha.png')).toString('base64');
    const transcricao = await chamar(
      '03-imagem-transcricao',
      process.env.GROQ_VISION_MODEL ?? DEFAULT_VISION_MODEL,
      buildTranscriptionPayload({ base64, mime: 'image/png' }, VISION_MAX_TOKENS),
    );
    expect(transcricao.finish_reason).toBe('stop');

    const preparado = prepareMaterial(joinTranscriptions([transcricao.content]), null);
    if (!preparado.ok) throw new Error('transcrição passou do limite de entrada');
    const resposta = await chamar(
      '03-imagem',
      process.env.GROQ_MODEL ?? DEFAULT_TEXT_MODEL,
      buildImportPayload({ text: preparado.material, responseFormat: IMPORT_RESPONSE_FORMAT }),
    );
    expect(resposta.finish_reason).toBe('stop');
  });
});
