// Extrai os itens de texto crus (formato do PDF.js) de cada ficha.pdf e grava
// itens.json ao lado, para os testes do pdfLayout. A ficha com senha fica de fora.
//   node tests/fixtures/treino-pdf/extrair-itens.mjs
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { getDocumentProxy } from 'unpdf';

const base = dirname(fileURLToPath(import.meta.url));

const pastas = readdirSync(base, { withFileTypes: true })
  .filter((e) => e.isDirectory() && e.name !== '10-senha' && existsSync(join(base, e.name, 'ficha.pdf')))
  .map((e) => e.name)
  .sort();

for (const pasta of pastas) {
  const bytes = new Uint8Array(readFileSync(join(base, pasta, 'ficha.pdf')));
  const pdf = await getDocumentProxy(bytes, { verbosity: 0 });
  const pages = [];
  for (let n = 1; n <= pdf.numPages; n += 1) {
    const page = await pdf.getPage(n);
    const { width, height } = page.getViewport({ scale: 1 });
    const { items } = await page.getTextContent();
    pages.push({
      page: n,
      width,
      height,
      items: items
        .filter((i) => typeof i.str === 'string')
        .map(({ str, transform, width: w, height: h, hasEOL }) => ({ str, transform, width: w, height: h, hasEOL })),
    });
  }
  const saida = { arquivo: `${pasta}/ficha.pdf`, total_pages: pdf.numPages, pages };
  writeFileSync(join(base, pasta, 'itens.json'), `${JSON.stringify(saida, null, 1)}\n`);
  await pdf.loadingTask.destroy();
  const chars = pages.flatMap((p) => p.items).reduce((soma, i) => soma + i.str.length, 0);
  console.log(`${pasta}: ${pages.length} página(s), ${chars} caracteres`);
}
