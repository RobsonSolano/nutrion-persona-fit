/**
 * PDF na importação de treino: confere a entrada, abre o arquivo (biblioteca
 * injetada: `unpdf`) e decide o caminho. Nada aqui grava nem loga o conteúdo.
 *
 * Módulo puro, sem import Deno nem URL: roda no Deno e no vitest.
 */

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
    pdf_pages_text: layout.pages.filter((p) => p.hasText).map(({ page, text }) => ({ page, text })),
  };
}
