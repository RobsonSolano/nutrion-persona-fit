/**
 * Importação por foto em duas etapas. O modelo de visão do plano grátis da
 * Groq (`qwen/qwen3.8-27b`) só gera 1.000 tokens de saída por minuto (OTPM),
 * e a ficha estruturada pede ~2.000 (429 em 2026-12-29). Então:
 *
 *   1. visão: cada imagem, na ordem, só é TRANSCRITA em texto simples, com
 *      max_tokens que cabe no OTPM (`transcribeImages`);
 *   2. texto: a transcrição, mascarada, vai pelo caminho de texto que já existe
 *      (prompt few-shot + schema estrito + validação + casamento).
 *
 * O que não cabe vira "ficha muito grande" (`fichaMuitoGrandeBody`), e o app
 * oferece importar só os primeiros treinos ou mandar os treinos separados.
 *
 * Módulo puro, sem import Deno nem URL: roda no Deno e no vitest.
 */

import { isRequestTooLarge, parseRetryAfter } from './groqRetry.ts';
import { IMPORT_LIMITS, type ImportImage } from './importPipeline.ts';

/** Limite de saída por minuto do modelo de visão no plano grátis. */
export const VISION_OTPM = 1000;
export const VISION_WINDOW_MS = 60_000;
/** Por imagem: ~2.700 caracteres de transcrição, com folga no OTPM. A ficha 3
 *  (745 caracteres) cabe em ~300. */
export const VISION_MAX_TOKENS = 900;
/** Abaixo disso não vale chamar com a sobra da janela: espera e chama cheio. */
export const VISION_MIN_TOKENS = 400;
/** Espera total entre imagens. Com o texto depois, fica longe dos 150 s de
 *  parede da Edge Function. */
export const VISION_MAX_WAIT_MS = 65_000;

export const TRANSCRIPTION_PROMPT = [
  'Você transcreve fotos de fichas de treino de academia.',
  'Copie o texto da imagem fielmente, linha por linha, na ordem de leitura. Não resuma, não corrija, não traduza, não comente.',
  'Sem JSON e sem markdown. Tabela: uma linha por linha da tabela, células separadas por " | ".',
  'Trecho ilegível: copie os caracteres como aparecem (inclusive "?"), sem adivinhar.',
  'Não copie dados pessoais do aluno (nome, telefone, e-mail, documento, idade, peso).',
  'Se a imagem não tiver texto de treino, responda só: SEM TEXTO',
].join('\n');

/** Payload da transcrição de UMA imagem, sem `model` (vai pelo `groqBody`). */
export function buildTranscriptionPayload(image: ImportImage, maxTokens: number) {
  return transcriptionPayload(`data:${image.mime ?? 'image/jpeg'};base64,${image.base64}`, maxTokens);
}

function transcriptionPayload(dataUrl: string, maxTokens: number) {
  return {
    messages: [
      { role: 'system', content: TRANSCRIPTION_PROMPT },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Transcreva esta ficha.' },
          { type: 'image_url', image_url: { url: dataUrl } },
        ],
      },
    ],
    temperature: 0,
    max_tokens: maxTokens,
  };
}

const NO_TEXT = /^sem texto\.?$/i;

/** Resposta da visão para imagem sem texto de treino. */
export const isNoText = (transcription: string) => NO_TEXT.test(transcription);

/** Junta as transcrições na ordem, com marcador por imagem (o número da imagem
 *  vira `source_pages` na etapa de texto). */
export function joinTranscriptions(pages: string[]): string {
  return pages
    .map((page, i) => ({ page: page.trim(), n: i + 1 }))
    .filter(({ page }) => page && !NO_TEXT.test(page))
    .map(({ page, n }) => `--- imagem ${n} ---\n${page}`)
    .join('\n\n');
}

const HEADING = new RegExp(
  [
    String.raw`^\s*treino\s+([a-z]|\d{1,2})\b`,
    String.raw`^\s*dia\s+\d{1,2}\b`,
    String.raw`^\s*(segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado|domingo)\b`,
  ].join('|'),
  'i',
);

/** Quantos treinos a ficha parece ter (títulos por letra, número ou dia da
 *  semana). Só informa o aviso; o que vale é o que a IA extrai. */
export function countWorkoutHeadings(text: string): number {
  return text.split('\n').filter((line) => HEADING.test(line)).length;
}

/** Corta na última quebra de linha até `max`: nunca deixa meia linha. */
function cutAtLine(text: string, max: number): string {
  if (text.length <= max) return text;
  const end = text.lastIndexOf('\n', max);
  return text.slice(0, end > 0 ? end : max);
}

/** Texto que vai para a etapa de texto (a máscara de dados pessoais fica no
 *  `buildImportPayload`). Acima do limite de entrada é ficha muito grande, a
 *  menos que o professor tenha pedido só os primeiros treinos: aí vale o
 *  começo da ficha. */
export function prepareMaterial(
  text: string,
  maxWorkouts: number | null,
): { ok: true; material: string } | { ok: false } {
  if (text.length <= IMPORT_LIMITS.inputText) return { ok: true, material: text };
  return maxWorkouts ? { ok: true, material: cutAtLine(text, IMPORT_LIMITS.inputText) } : { ok: false };
}

export type VisionUse = { at: number; tokens: number };

/** Quanto esperar e quantos tokens pedir na próxima transcrição, pelo uso real
 *  da janela de 1 minuto. Com sobra, usa a sobra sem esperar; senão (ou com
 *  `full`), espera até caber uma chamada cheia. O OTPM vale para a conta toda:
 *  o que este cálculo não vê (outra importação, chat) aparece como 429 de
 *  janela cheia, tratado em `transcribeImages` pelo retry-after. */
export function planVisionCall(
  history: VisionUse[],
  now: number,
  full = false,
): { waitMs: number; maxTokens: number } {
  const free = (t: number) =>
    VISION_OTPM - history.filter((h) => h.at > t - VISION_WINDOW_MS).reduce((sum, h) => sum + h.tokens, 0);
  const available = free(now);
  if (available >= VISION_MAX_TOKENS) return { waitMs: 0, maxTokens: VISION_MAX_TOKENS };
  if (!full && available >= VISION_MIN_TOKENS) return { waitMs: 0, maxTokens: available };

  const when =
    history
      .map((h) => h.at + VISION_WINDOW_MS)
      .sort((a, b) => a - b)
      .find((t) => t > now && free(t) >= VISION_MAX_TOKENS) ?? now;
  return { waitMs: when - now, maxTokens: VISION_MAX_TOKENS };
}

export type TooLargeReason = 'transcricao' | 'paginas' | 'limite_tokens' | 'entrada' | 'saida';

export type TranscribeResult =
  | { ok: true; pages: string[]; tokens: number }
  | { ok: false; error: 'ficha_muito_grande'; reason: TooLargeReason; pages: string[]; tokens: number }
  | { ok: false; error: 'rate_limit'; retryAfterSeconds: number; tokens: number }
  | { ok: false; error: 'ai_failed'; status: number; tokens: number };

type TranscribeDeps = {
  /** Uma chamada à Groq com o payload (a edge põe o modelo de visão). */
  call: (payload: ReturnType<typeof buildTranscriptionPayload>) => Promise<Response>;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

/** Transcreve as imagens na ordem, respeitando o OTPM. Com `maxWorkouts`, o que
 *  não couber (página cortada, espera longa) não derruba: segue com o começo. */
export async function transcribeImages(
  images: ImportImage[],
  maxWorkouts: number | null,
  {
    call,
    now = Date.now,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  }: TranscribeDeps,
): Promise<TranscribeResult> {
  const pages: string[] = [];
  const history: VisionUse[] = [];
  let waited = 0;
  let tokens = 0;

  const tooLarge = (reason: TooLargeReason): TranscribeResult => ({
    ok: false,
    error: 'ficha_muito_grande',
    reason,
    pages,
    tokens,
  });
  const done = (): TranscribeResult => ({ ok: true, pages, tokens });

  for (const image of images) {
    const dataUrl = `data:${image.mime ?? 'image/jpeg'};base64,${image.base64}`;
    // 2ª tentativa sempre com max_tokens cheio: depois de 429 de janela cheia
    // ou de página cortada com a sobra da janela.
    for (let attempt = 0; attempt < 2; attempt++) {
      const plan = planVisionCall(history, now(), attempt > 0);
      if (waited + plan.waitMs > VISION_MAX_WAIT_MS) {
        return maxWorkouts && pages.length ? done() : tooLarge('paginas');
      }
      if (plan.waitMs > 0) {
        await sleep(plan.waitMs);
        waited += plan.waitMs;
      }

      const res = await call(transcriptionPayload(dataUrl, plan.maxTokens));
      if (!res.ok) {
        const bodyText = await res.text().catch(() => '');
        if (isRequestTooLarge(res.status, bodyText)) return tooLarge('limite_tokens');
        if (res.status !== 429) return { ok: false, error: 'ai_failed', status: res.status, tokens };
        const wait = (parseRetryAfter(res.headers.get('retry-after')) ?? VISION_WINDOW_MS / 1000) * 1000;
        if (attempt > 0 || waited + wait > VISION_MAX_WAIT_MS) {
          return { ok: false, error: 'rate_limit', retryAfterSeconds: wait / 1000, tokens };
        }
        await sleep(wait);
        waited += wait;
        continue;
      }

      const data = await res.json();
      const content = String(data.choices?.[0]?.message?.content ?? '').trim();
      history.push({ at: now(), tokens: data.usage?.completion_tokens ?? plan.maxTokens });
      tokens += data.usage?.total_tokens ?? 0;

      if (data.choices?.[0]?.finish_reason !== 'length') {
        pages.push(content);
        break;
      }
      if (plan.maxTokens < VISION_MAX_TOKENS && attempt === 0) continue;
      if (!maxWorkouts) return tooLarge('transcricao');
      // Cortada: vale até a última linha inteira, e as imagens seguintes ficam de fora.
      pages.push(content.slice(0, Math.max(0, content.lastIndexOf('\n'))).trim());
      return done();
    }
  }
  return done();
}

/** Corpo do 413 que o app transforma no aviso "Ficha muito grande". */
export function fichaMuitoGrandeBody({
  reason,
  pages,
  material,
  partial = false,
}: {
  reason: TooLargeReason;
  pages: number;
  material: string;
  /** A leitura parou antes do fim: os treinos contados não são os da ficha. */
  partial?: boolean;
}) {
  return {
    error: 'ficha_muito_grande' as const,
    reason,
    detail: 'Ficha muito grande: passou do que a IA consegue ler de uma vez.',
    pages,
    workouts_detected: partial ? null : countWorkoutHeadings(material) || null,
  };
}
