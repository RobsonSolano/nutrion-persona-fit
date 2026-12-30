/**
 * PDF na importação de treino: confere a entrada, abre o arquivo (biblioteca
 * injetada: `unpdf`) e decide o caminho. Nada aqui grava nem loga o conteúdo.
 *
 * Módulo puro, sem import Deno nem URL: roda no Deno e no vitest.
 */

import { isNoText } from './importVision.ts';
import { joinPdfPages, type PdfLayoutPage, type RawPdfPage, type RawPdfTextItem } from './pdfLayout.ts';

/** Espelho no app em `src/lib/pdfImport.ts`: manter iguais. */
export const PDF_LIMITS = {
  maxBytes: 10 * 1024 * 1024,
  maxPages: 12,
  maxScannedPages: 6,
  maxText: 40000,
} as const;

const NAME_MAX = 120;

export type PdfInput = { base64: string; name: string };

/** `pdf: null` = corpo sem PDF (segue como antes). PDF e imagens não vão juntos. */
export function parsePdfInput(body: {
  pdf?: unknown;
  images?: unknown;
}): { ok: true; pdf: PdfInput | null } | { ok: false } {
  if (body.pdf === undefined || body.pdf === null) return { ok: true, pdf: null };
  const { base64, name } = body.pdf as { base64?: unknown; name?: unknown };
  if (typeof base64 !== 'string' || !base64) return { ok: false };
  if (Array.isArray(body.images) && body.images.length > 0) return { ok: false };
  return { ok: true, pdf: { base64, name: typeof name === 'string' ? name.slice(0, NAME_MAX) : '' } };
}

/** Limite da Groq para imagem em base64. */
const PAGE_IMAGE_MAX_BYTES = 4 * 1024 * 1024;
const TOTAL_PAGES_MAX = 10_000;

export type PageImage = { base64: string; mime: 'image/jpeg'; page: number };
export type PageText = { page: number; text: string };

export type PageImagesInput =
  | { ok: true; pages: null }
  | { ok: true; pages: PageImage[]; pdfPagesText: PageText[]; totalPages: number }
  | { ok: false };

/** 2º envio do PDF escaneado: as páginas em imagem (até 6, separadas do limite
 *  de fotos), o texto das outras e o total. `pages: null` = corpo sem elas. */
export function parsePageImagesInput(body: {
  page_images?: unknown;
  pdf_pages_text?: unknown;
  pdf_total_pages?: unknown;
  pdf?: unknown;
  images?: unknown;
}): PageImagesInput {
  const { page_images: list, pdf_total_pages: total } = body;
  if (list === undefined || list === null) return { ok: true, pages: null };
  if (!Array.isArray(list) || list.length === 0 || list.length > PDF_LIMITS.maxScannedPages) return { ok: false };
  if (body.pdf || (Array.isArray(body.images) && body.images.length > 0)) return { ok: false };
  if (!Number.isInteger(total) || (total as number) < 1 || (total as number) > TOTAL_PAGES_MAX) return { ok: false };
  const isPage = (n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= (total as number);

  const pages: PageImage[] = [];
  const seen = new Set<number>();
  for (const item of list) {
    const { base64, mime, page } = (item ?? {}) as Partial<PageImage>;
    if (typeof base64 !== 'string' || !base64 || decodedSize(base64) > PAGE_IMAGE_MAX_BYTES) return { ok: false };
    if (mime !== 'image/jpeg' || !isPage(page) || seen.has(page!)) return { ok: false };
    seen.add(page!);
    pages.push({ base64, mime, page: page! });
  }

  const texts = body.pdf_pages_text ?? [];
  if (!Array.isArray(texts) || texts.length > (total as number)) return { ok: false };
  const pdfPagesText: PageText[] = [];
  const seenText = new Set<number>();
  let chars = 0;
  for (const item of texts) {
    const { page, text } = (item ?? {}) as Partial<PageText>;
    if (!isPage(page) || typeof text !== 'string' || seenText.has(page!)) return { ok: false };
    seenText.add(page!);
    chars += text.length;
    pdfPagesText.push({ page: page!, text });
  }
  if (chars > PDF_LIMITS.maxText) return { ok: false };

  return { ok: true, pages: pages.sort((a, b) => a.page - b.page), pdfPagesText, totalPages: total as number };
}

/** Texto das páginas e transcrições num só material, na ordem das páginas. */
export function mergePdfMaterial(pdfPagesText: PageText[], transcribed: PageText[]): string {
  const read = transcribed
    .map(({ page, text }) => ({ page, text: text.trim() }))
    .filter(({ text }) => text && !isNoText(text));
  return joinPdfPages([...pdfPagesText, ...read], PDF_LIMITS.maxText);
}

/** Corta o texto das páginas para o total não passar do limite, em linha inteira. */
function limitPageTexts(pages: PageText[], max: number): PageText[] {
  let left = max;
  const out: PageText[] = [];
  for (const { page, text } of pages) {
    const cut = text.length <= left ? text : text.slice(0, Math.max(0, text.lastIndexOf('\n', left))).trimEnd();
    if (cut) out.push({ page, text: cut });
    if (cut.length < text.length) break;
    left -= cut.length;
  }
  return out;
}

/** Tamanho em bytes sem decodificar: recusa o arquivo grande antes de gastar memória. */
export function decodedSize(base64: string): number {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

/** `null` = não é base64. */
export function base64ToBytes(base64: string): Uint8Array | null {
  let binary: string;
  try {
    binary = atob(base64);
  } catch {
    return null;
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** O que se usa do `unpdf` (documento do PDF.js). */
export type PdfLibrary = {
  getDocumentProxy(
    data: Uint8Array,
    options: { verbosity: number },
  ): Promise<{
    numPages: number;
    getPage(n: number): Promise<{
      getViewport(params: { scale: number }): { width: number; height: number };
      getTextContent(): Promise<{ items: unknown[] }>;
    }>;
    loadingTask: { destroy(): Promise<void> };
  }>;
};

export type ExtractPdfResult =
  | { ok: true; totalPages: number; pages: RawPdfPage[] }
  | { ok: false; error: 'pdf_protegido' | 'pdf_invalido' | 'muitas_paginas'; totalPages?: number };

/** Itens de texto crus de cada página. Com `maxWorkouts` (só os primeiros
 *  treinos), o PDF grande demais não é recusado: lê só o começo. */
export async function extractPdfPages(
  bytes: Uint8Array,
  lib: PdfLibrary,
  { maxPages, maxWorkouts }: { maxPages: number; maxWorkouts: number | null },
): Promise<ExtractPdfResult> {
  let doc: Awaited<ReturnType<PdfLibrary['getDocumentProxy']>> | null = null;
  try {
    // verbosity 0: o PDF.js não imprime nada do arquivo no log.
    doc = await lib.getDocumentProxy(bytes, { verbosity: 0 });
    const totalPages = doc.numPages;
    if (totalPages > maxPages && !maxWorkouts) return { ok: false, error: 'muitas_paginas', totalPages };

    const pages: RawPdfPage[] = [];
    for (let n = 1; n <= Math.min(totalPages, maxPages); n += 1) {
      const page = await doc.getPage(n);
      const { width, height } = page.getViewport({ scale: 1 });
      const { items } = await page.getTextContent();
      pages.push({
        page: n,
        width,
        height,
        // Marcadores de conteúdo vêm sem `str`.
        items: (items as RawPdfTextItem[]).filter((i) => typeof i.str === 'string'),
      });
    }
    return { ok: true, totalPages, pages };
  } catch (err) {
    const protegido = (err as { name?: unknown } | null)?.name === 'PasswordException';
    return { ok: false, error: protegido ? 'pdf_protegido' : 'pdf_invalido' };
  } finally {
    await doc?.loadingTask.destroy().catch(() => {});
  }
}

export type PdfPlan =
  | { kind: 'texto'; text: string }
  | { kind: 'paginas'; needs_page_images: number[]; pdf_pages_text: { page: number; text: string }[] }
  | { kind: 'muito_grande'; reason: 'paginas' };

/** Todas as páginas com texto → texto; senão pede as imagens das escaneadas. */
export function planPdfImport(
  layout: { pages: PdfLayoutPage[] },
  { totalPages, maxWorkouts }: { totalPages: number; maxWorkouts: number | null },
): PdfPlan {
  const scanned = layout.pages.filter((p) => !p.hasText && p.page <= totalPages).map((p) => p.page);
  if (scanned.length === 0) return { kind: 'texto', text: joinPdfPages(layout.pages, PDF_LIMITS.maxText) };
  if (scanned.length > PDF_LIMITS.maxScannedPages && !maxWorkouts) {
    return { kind: 'muito_grande', reason: 'paginas' };
  }
  return {
    kind: 'paginas',
    needs_page_images: scanned.slice(0, PDF_LIMITS.maxScannedPages),
    pdf_pages_text: limitPageTexts(
      layout.pages.filter((p) => p.hasText).map(({ page, text }) => ({ page, text })),
      PDF_LIMITS.maxText,
    ),
  };
}
