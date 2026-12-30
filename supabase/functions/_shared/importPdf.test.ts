import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { beforeAll, describe, expect, it } from 'vitest';
import { FICHAS } from './fixtures/importPaths';
import {
  PDF_LIMITS,
  base64ToBytes,
  decodedSize,
  extractPdfPages,
  parsePdfInput,
  planPdfImport,
  type PdfLibrary,
} from './importPdf';
import { layoutPdf, type PdfLayoutPage } from './pdfLayout';

const ficha = (pasta: string) => new Uint8Array(readFileSync(join(FICHAS, pasta, 'ficha.pdf')));
const opcoes = { maxPages: PDF_LIMITS.maxPages, maxWorkouts: null };

let lib: PdfLibrary;
beforeAll(async () => {
  lib = (await import('unpdf')) as unknown as PdfLibrary;
});

async function extrair(pasta: string) {
  const res = await extractPdfPages(ficha(pasta), lib, opcoes);
  if (!res.ok) throw new Error(res.error);
  return res;
}

describe('PDF_LIMITS', () => {
  it('iguais aos do contrato', () => {
    expect(PDF_LIMITS).toEqual({
      maxBytes: 10 * 1024 * 1024,
      maxPages: 12,
      maxScannedPages: 6,
      maxText: 40000,
    });
  });
});

describe('parsePdfInput', () => {
  it('corpo sem pdf segue como antes', () => {
    expect(parsePdfInput({ text: 'oi', images: [] })).toEqual({ ok: true, pdf: null });
    expect(parsePdfInput({ pdf: null })).toEqual({ ok: true, pdf: null });
  });

  it('aceita base64 e corta o nome em 120 caracteres', () => {
    expect(parsePdfInput({ pdf: { base64: 'JVBERi0=', name: 'a'.repeat(300) }, images: [] })).toEqual({
      ok: true,
      pdf: { base64: 'JVBERi0=', name: 'a'.repeat(120) },
    });
    expect(parsePdfInput({ pdf: { base64: 'JVBERi0=' } })).toEqual({
      ok: true,
      pdf: { base64: 'JVBERi0=', name: '' },
    });
  });

  it('recusa pdf junto com imagens', () => {
    expect(parsePdfInput({ pdf: { base64: 'JVBERi0=' }, images: [{ base64: 'x' }] })).toEqual({ ok: false });
  });

  it('recusa pdf sem base64 válido', () => {
    for (const pdf of ['x', 1, [], {}, { base64: '' }, { base64: 5 }]) {
      expect(parsePdfInput({ pdf })).toEqual({ ok: false });
    }
  });
});

describe('base64', () => {
  it('mede o tamanho sem decodificar, igual ao decodificado', () => {
    for (const n of [0, 1, 2, 3, 4, 100, 101]) {
      const base64 = Buffer.alloc(n, 7).toString('base64');
      expect(decodedSize(base64)).toBe(n);
      expect(base64ToBytes(base64)).toEqual(new Uint8Array(n).fill(7));
    }
  });

  it('texto que não é base64 volta null', () => {
    expect(base64ToBytes('não é base64 %%%')).toBeNull();
  });
});

describe('extractPdfPages', () => {
  it('ficha de planilha vira texto com marcador de página', async () => {
    const res = await extrair('01-planilha');
    const plano = planPdfImport(layoutPdf(res.pages), { totalPages: res.totalPages, maxWorkouts: null });
    expect(plano.kind).toBe('texto');
    if (plano.kind === 'texto') expect(plano.text).toContain('--- Página 1 ---');
  });

  it('ficha de 3 páginas sai com os 3 marcadores em ordem', async () => {
    const res = await extrair('04-app-personal');
    expect(res.totalPages).toBe(3);
    const plano = planPdfImport(layoutPdf(res.pages), { totalPages: res.totalPages, maxWorkouts: null });
    expect(plano.kind).toBe('texto');
    if (plano.kind !== 'texto') return;
    const posicoes = [1, 2, 3].map((n) => plano.text.indexOf(`--- Página ${n} ---`));
    expect(posicoes[0]).toBe(0);
    expect(posicoes[1]).toBeGreaterThan(posicoes[0]);
    expect(posicoes[2]).toBeGreaterThan(posicoes[1]);
  });

  it('escaneado abre', async () => {
    const res = await extrair('08-escaneado');
    expect(res.totalPages).toBe(2);
    expect(res.pages.map((p) => p.page)).toEqual([1, 2]);
  });

  it('com senha', async () => {
    expect(await extractPdfPages(ficha('10-senha'), lib, opcoes)).toEqual({ ok: false, error: 'pdf_protegido' });
  });

  it('bytes que não são PDF', async () => {
    const lixo = new TextEncoder().encode('isto não é um PDF');
    expect(await extractPdfPages(lixo, lib, opcoes)).toEqual({ ok: false, error: 'pdf_invalido' });
  });

  it('páginas demais: recusa, ou lê só as primeiras quando pedem os primeiros treinos', async () => {
    expect(await extractPdfPages(ficha('11-doze-paginas'), lib, { maxPages: 11, maxWorkouts: null })).toEqual({
      ok: false,
      error: 'muitas_paginas',
      totalPages: 12,
    });
    const res = await extractPdfPages(ficha('11-doze-paginas'), lib, { maxPages: 11, maxWorkouts: 5 });
    expect(res.ok && res.pages.length).toBe(11);
    expect(res.ok && res.totalPages).toBe(12);
  });

  it('fecha o documento mesmo quando a leitura de uma página falha', async () => {
    let fechado = false;
    const falha: PdfLibrary = {
      getDocumentProxy: async () => ({
        numPages: 1,
        getPage: async () => {
          throw new Error('página quebrada');
        },
        loadingTask: {
          destroy: async () => {
            fechado = true;
          },
        },
      }),
    };
    expect(await extractPdfPages(new Uint8Array(), falha, opcoes)).toEqual({ ok: false, error: 'pdf_invalido' });
    expect(fechado).toBe(true);
  });

  it('12 páginas dentro do orçamento de CPU do spike (~1 s)', async () => {
    const bytes = ficha('11-doze-paginas');
    const inicio = performance.now();
    const res = await extractPdfPages(bytes, lib, opcoes);
    if (res.ok) layoutPdf(res.pages);
    expect(performance.now() - inicio).toBeLessThan(1000);
    expect(res.ok && res.pages.length).toBe(12);
  });
});

describe('planPdfImport', () => {
  const pagina = (page: number, hasText: boolean): PdfLayoutPage => ({
    page,
    hasText,
    text: hasText ? `Treino da página ${page}` : '',
  });

  it('página sem texto: pede a imagem e devolve o texto das outras', () => {
    const layout = { pages: [pagina(1, true), pagina(2, false)] };
    expect(planPdfImport(layout, { totalPages: 2, maxWorkouts: null })).toEqual({
      kind: 'paginas',
      needs_page_images: [2],
      pdf_pages_text: [{ page: 1, text: 'Treino da página 1' }],
    });
  });

  it('6 páginas sem texto cabem', () => {
    const layout = { pages: [1, 2, 3, 4, 5, 6].map((n) => pagina(n, false)) };
    expect(planPdfImport(layout, { totalPages: 6, maxWorkouts: null }).kind).toBe('paginas');
  });

  it('7 sem texto é muito grande; com os primeiros treinos, pede as 6 primeiras', () => {
    const layout = { pages: [1, 2, 3, 4, 5, 6, 7].map((n) => pagina(n, false)) };
    expect(planPdfImport(layout, { totalPages: 7, maxWorkouts: null })).toEqual({
      kind: 'muito_grande',
      reason: 'paginas',
    });
    expect(planPdfImport(layout, { totalPages: 7, maxWorkouts: 5 })).toEqual({
      kind: 'paginas',
      needs_page_images: [1, 2, 3, 4, 5, 6],
      pdf_pages_text: [],
    });
  });

  it('o texto para no limite, em linha inteira', () => {
    const layout = { pages: [{ page: 1, hasText: true, text: 'Supino reto 4x10\n'.repeat(4000) }] };
    const plano = planPdfImport(layout, { totalPages: 1, maxWorkouts: null });
    expect(plano.kind).toBe('texto');
    if (plano.kind !== 'texto') return;
    expect(plano.text.length).toBeLessThanOrEqual(PDF_LIMITS.maxText);
    expect(plano.text.endsWith('4x10')).toBe(true);
  });
});
