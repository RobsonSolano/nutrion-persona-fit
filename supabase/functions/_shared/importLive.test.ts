/**
 * Importação de treino contra a Groq de verdade (CA-42). Desligado por padrão:
 * só roda com IMPORT_LIVE=1, e faz exatamente UM fetch por caso (2 no total),
 * sem retry, failover nem fallback `json_object`.
 *
 *   set -a; source .env.local; set +a; IMPORT_LIVE=1 npx vitest run supabase/functions/_shared/importLive.test.ts
 *
 * A resposta crua é gravada em fixtures/respostas-reais/ (lida depois por
 * importRespostasReais.test.ts). GROQ_VISION_MODEL e GROQ_MODEL, se definidos,
 * sobrepõem os modelos padrão, como na edge.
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
import { buildImportPayload, DEFAULT_VISION_MODEL, type ImportImage } from './importPipeline';
import { IMPORT_RESPONSE_FORMAT } from './importSchema';

async function chamar(caso: string, model: string, text: string, images: ImportImage[]) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error('GROQ_API_KEY ausente no ambiente');

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: groqBody(buildImportPayload({ text, images, responseFormat: IMPORT_RESPONSE_FORMAT }), model),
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
  it('fixture 3 como imagem', { timeout: 120_000 }, async () => {
    const base64 = readFileSync(resolve(FICHAS, '03-dias-semana/ficha.png')).toString('base64');
    const resposta = await chamar(
      '03-imagem',
      process.env.GROQ_VISION_MODEL ?? DEFAULT_VISION_MODEL,
      '',
      [{ base64, mime: 'image/png' }],
    );
    expect(resposta.finish_reason).toBe('stop');
  });

  it('fixture 6 como texto', { timeout: 120_000 }, async () => {
    const texto = readFileSync(resolve(FICHAS, '06-abreviacoes/ficha.txt'), 'utf8');
    const resposta = await chamar('06-texto', process.env.GROQ_MODEL ?? DEFAULT_TEXT_MODEL, texto, []);
    expect(resposta.finish_reason).toBe('stop');
  });
});
