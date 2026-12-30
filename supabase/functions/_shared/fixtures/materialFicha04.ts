// Material da ficha 04 (PDF com texto), comum a importLivePdf.test.ts (envia) e
// importRespostasReaisPdf.test.ts (confere a resposta salva).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { extractPdfPages, PDF_LIMITS, planPdfImport, type PdfLibrary } from '../importPdf';
import { layoutPdf } from '../pdfLayout';
import { FICHAS } from './importPaths';

/** O mesmo material que a chamada real recebeu (antes da máscara). */
export async function materialDaFicha04() {
  const lib = (await import('unpdf')) as unknown as PdfLibrary;
  const bytes = new Uint8Array(readFileSync(resolve(FICHAS, '04-app-personal/ficha.pdf')));
  const extraido = await extractPdfPages(bytes, lib, { maxPages: PDF_LIMITS.maxPages, maxWorkouts: null });
  if (!extraido.ok) throw new Error(extraido.error);
  const plano = planPdfImport(layoutPdf(extraido.pages), { totalPages: extraido.totalPages, maxWorkouts: null });
  if (plano.kind !== 'texto') throw new Error(`esperado caminho de texto, veio ${plano.kind}`);
  return plano.text;
}
