/**
 * Importação de PDF contra a Groq de verdade (CA-42, Fase B). Desligado por
 * padrão: só roda com IMPORT_LIVE_PDF=1, e faz exatamente 2 fetches (1 por
 * caso), sem retry, failover nem fallback `json_object`:
 *   1. fixture 4 (PDF com texto): `unpdf` → `pdfLayout` → modelo de texto;
 *   2. fixture 8 (escaneada), página 1: transcrição no modelo de visão, como o
 *      celular mandaria.
 * A estruturação da transcrição não é chamada: é o mesmo caminho do caso 1.
 *
 *   set -a; source .env.local; set +a; IMPORT_LIVE_PDF=1 npx vitest run supabase/functions/_shared/importLivePdf.test.ts
 *
 * As respostas cruas vão para fixtures/respostas-reais/ (04-pdf-texto.json e
 * 08-escaneado-transcricao.json, lidas por importRespostasReaisPdf.test.ts).
 * GROQ_MODEL e GROQ_VISION_MODEL, se definidos, sobrepõem os modelos padrão.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { FICHAS, RESPOSTAS } from './fixtures/importPaths';
import { materialDaFicha04 } from './fixtures/materialFicha04';
import { DEFAULT_TEXT_MODEL, groqBody } from './groqRetry';
import { buildImportPayload, DEFAULT_VISION_MODEL } from './importPipeline';
import { IMPORT_RESPONSE_FORMAT } from './importSchema';
import { buildTranscriptionPayload, prepareMaterial, VISION_MAX_TOKENS } from './importVision';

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

describe.skipIf(!process.env.IMPORT_LIVE_PDF)('importação de PDF com a Groq de verdade', () => {
  it('fixture 4: PDF com texto, estruturado no modelo de texto', { timeout: 180_000 }, async () => {
    const preparado = prepareMaterial(await materialDaFicha04(), null);
    if (!preparado.ok) throw new Error('o texto do PDF passou do limite de entrada');

    const resposta = await chamar(
      '04-pdf-texto',
      process.env.GROQ_MODEL ?? DEFAULT_TEXT_MODEL,
      buildImportPayload({ text: preparado.material, responseFormat: IMPORT_RESPONSE_FORMAT }),
    );
    expect(resposta.finish_reason).toBe('stop');
  });

  it('fixture 8: página escaneada transcrita no modelo de visão', { timeout: 180_000 }, async () => {
    const base64 = readFileSync(resolve(FICHAS, '08-escaneado/pagina-1.jpg')).toString('base64');
    const resposta = await chamar(
      '08-escaneado-transcricao',
      process.env.GROQ_VISION_MODEL ?? DEFAULT_VISION_MODEL,
      buildTranscriptionPayload({ base64, mime: 'image/jpeg' }, VISION_MAX_TOKENS),
    );
    expect(resposta.finish_reason).toBe('stop');
  });
});
