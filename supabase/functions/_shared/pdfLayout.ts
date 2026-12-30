// Leitura do PDF com estrutura: transforma os itens de texto crus do PDF.js em
// texto que preserva o desenho da ficha (linhas, tabelas, colunas de página) e
// diz quais páginas não têm texto (escaneadas). Módulo puro, sem dependência: a
// biblioteca de PDF só entrega os itens.

/** Menos caracteres úteis que isto = página sem texto (CA-23). */
export const PAGE_MIN_CHARS = 40;

// Tolerâncias em múltiplos da altura da fonte, salvo onde diz o contrário.
/** Diferença de y aceita dentro de uma linha (sobrescrito, fontes misturadas). */
export const LINE_Y_TOLERANCE = 0.5;
/** Lacuna até aqui é a mesma palavra quebrada em dois itens (um espaço tem ~0,25). */
export const GLUE_GAP = 0.15;
/** Lacuna a partir daqui pode separar células de tabela. */
export const CELL_GAP = 1;
/** Linhas com a lacuna no mesmo lugar para ela virar " | ". */
export const TABLE_MIN_LINES = 3;
/** Faixa (fração da largura) em que a coluna direita de uma página começa. Fora
 *  dela costuma ser coluna de tabela. */
export const COLUMN_START_RANGE: readonly [number, number] = [0.35, 0.65];
/** Vão mínimo entre as duas colunas de página. */
export const COLUMN_MIN_GUTTER = 1.5;
/** Folga para um item ainda contar como início da coluna direita. */
export const COLUMN_START_TOLERANCE = 0.5;
/** Linhas mínimas de cada lado para valer como duas colunas. */
export const COLUMN_MIN_LINES = 5;
/** Fração das linhas da direita que precisa começar com palavra: coluna de
 *  tabela (séries, repetições, descanso) começa com número. */
export const COLUMN_MIN_WORD_RATIO = 0.6;
/** Mediana mínima de caracteres úteis por linha em cada coluna de página. */
export const COLUMN_MIN_LINE_CHARS = 8;
/** Tabela disfarçada de duas colunas: os números (séries, repetições) estão
 *  quase todos de um lado só. Colunas de página têm a mesma cara dos dois lados. */
export const TABLE_DIGITS_RIGHT = 0.6;
export const TABLE_DIGITS_LEFT = 0.2;
/** Fração da altura da página, no topo e no pé, onde vale procurar cabeçalho e
 *  rodapé: "Treino 1"/"Treino 2" no corpo não pode sumir. */
export const HEADER_FOOTER_ZONE = 0.12;
/** Tamanho máximo do texto do PDF enviado ao modelo (CA-22). */
export const PDF_TEXT_MAX_CHARS = 40000;

export type RawPdfTextItem = {
  str: string;
  transform: number[];
  width: number;
  height: number;
  hasEOL?: boolean;
};
export type RawPdfPage = { page: number; width: number; height: number; items: RawPdfTextItem[] };
/** `y` a partir de cima. */
export type PdfTextItem = { page: number; str: string; x: number; y: number; w: number; h: number };
export type PdfLayoutPage = { page: number; text: string; hasText: boolean };

type Line = { y: number; h: number; items: PdfTextItem[] };

export function toPdfTextItems(page: RawPdfPage): PdfTextItem[] {
  const out: PdfTextItem[] = [];
  for (const raw of page.items ?? []) {
    const str = typeof raw?.str === 'string' ? raw.str : '';
    const x = raw?.transform?.[4];
    const baseline = raw?.transform?.[5];
    if (!str.trim() || !Number.isFinite(x) || !Number.isFinite(baseline)) continue;
    out.push({
      page: page.page,
      str,
      x,
      y: page.height - baseline,
      w: raw.width || 0,
      h: raw.height || Math.abs(raw.transform[3]) || 0,
    });
  }
  return out;
}

export function usefulCharCount(text: string): number {
  return text.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
}

function groupLines(items: PdfTextItem[]): Line[] {
  const lines: Line[] = [];
  for (const item of [...items].sort((a, b) => a.y - b.y)) {
    const line = lines[lines.length - 1];
    if (line && item.y - line.y <= Math.max(line.h, item.h) * LINE_Y_TOLERANCE) {
      line.items.push(item);
      line.h = Math.max(line.h, item.h);
    } else {
      lines.push({ y: item.y, h: item.h, items: [item] });
    }
  }
  for (const line of lines) line.items.sort((a, b) => a.x - b.x);
  return lines;
}

const collapseSpaces = (text: string) => text.replace(/\s+/g, ' ').trim();

const lineText = (line: Line) => collapseSpaces(line.items.map((i) => i.str).join(' '));

/** Lacuna larga antes do item `index` da linha, como intervalo de x. */
function cellGap(line: Line, index: number): [number, number] | null {
  const prev = line.items[index - 1];
  const start = prev.x + prev.w;
  const end = line.items[index].x;
  return end - start >= line.h * CELL_GAP ? [start, end] : null;
}

/** Desenha as linhas, com " | " nas lacunas que se repetem no mesmo lugar (a
 *  sobreposição dos vãos vale para célula alinhada à esquerda, direita ou centro). */
function renderLines(lines: Line[]): string[] {
  const gaps = lines.map((line) =>
    line.items.map((_, i) => (i ? cellGap(line, i) : null)),
  );
  const isColumn = ([start, end]: [number, number]) =>
    gaps.filter((row) => row.some((g) => g && g[0] < end && g[1] > start)).length >= TABLE_MIN_LINES;

  return lines.map((line, row) => {
    let text = '';
    line.items.forEach((item, i) => {
      if (i) {
        const gap = gaps[row][i];
        const prev = line.items[i - 1];
        if (gap && isColumn(gap)) text += ' | ';
        else if (item.x - (prev.x + prev.w) > line.h * GLUE_GAP) text += ' ';
      }
      text += item.str;
    });
    return collapseSpaces(text);
  });
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

type Columns = { top: Line[]; left: PdfTextItem[]; right: PdfTextItem[]; bottom: Line[]; gutter: number };

/** Testa se a página se divide em duas colunas com a direita começando em `start`.
 *  Só linhas do começo e do fim (título, assinatura) podem atravessar o vão. */
function splitAt(lines: Line[], start: number): Columns | null {
  const isRight = (i: PdfTextItem) => i.x >= start - i.h * COLUMN_START_TOLERANCE;
  const isLeft = (line: Line, i: PdfTextItem) => i.x + i.w <= start - line.h * COLUMN_MIN_GUTTER;
  const spans = lines.map((line) => line.items.some((i) => !isRight(i) && !isLeft(line, i)));
  const first = spans.indexOf(false);
  if (first < 0) return null;
  const last = spans.lastIndexOf(false);
  if (spans.slice(first, last + 1).includes(true)) return null;

  const body = lines.slice(first, last + 1);
  const rightLines = body.map((l) => l.items.filter(isRight)).filter((l) => l.length);
  const leftLines = body.map((l) => l.items.filter((i) => !isRight(i))).filter((l) => l.length);
  if (leftLines.length < COLUMN_MIN_LINES || rightLines.length < COLUMN_MIN_LINES) return null;

  const words = rightLines.filter((l) => /\p{L}{4}/u.test(l[0].str)).length;
  if (words / rightLines.length < COLUMN_MIN_WORD_RATIO) return null;
  const withDigits = (side: PdfTextItem[][]) =>
    side.filter((l) => l.some((i) => /\d/.test(i.str))).length / side.length;
  if (withDigits(rightLines) >= TABLE_DIGITS_RIGHT && withDigits(leftLines) < TABLE_DIGITS_LEFT) {
    return null;
  }
  const chars = (side: PdfTextItem[][]) =>
    median(side.map((l) => usefulCharCount(l.map((i) => i.str).join(''))));
  if (Math.min(chars(leftLines), chars(rightLines)) < COLUMN_MIN_LINE_CHARS) return null;

  const left = leftLines.flat();
  return {
    top: lines.slice(0, first),
    left,
    right: rightLines.flat(),
    bottom: lines.slice(last + 1),
    gutter: start - left.reduce((max, i) => Math.max(max, i.x + i.w), 0),
  };
}

function findColumns(lines: Line[], width: number): Columns | null {
  const [min, max] = COLUMN_START_RANGE;
  const starts = new Set<number>();
  for (const line of lines) {
    for (const item of line.items) {
      if (item.x >= width * min && item.x <= width * max) starts.add(Math.round(item.x));
    }
  }
  let best: Columns | null = null;
  for (const start of starts) {
    const columns = splitAt(lines, start);
    if (columns && (!best || columns.gutter > best.gutter)) best = columns;
  }
  return best;
}

function renderPage(lines: Line[], width: number): string {
  const columns = findColumns(lines, width);
  const blocks = columns
    ? [columns.top, groupLines(columns.left), groupLines(columns.right), columns.bottom]
    : [lines];
  return blocks.flatMap(renderLines).join('\n');
}

/** Chave de comparação do cabeçalho/rodapé ("página 1 de 3" = "página 2 de 3").
 *  `null` para linha fora das margens. */
function marginKey(line: Line, height: number): string | null {
  const zone = line.y <= height * HEADER_FOOTER_ZONE
    ? 'topo'
    : line.y >= height * (1 - HEADER_FOOTER_ZONE)
      ? 'pe'
      : null;
  return zone && `${zone}:${lineText(line).toLowerCase().replace(/[\d\s]+/g, '')}`;
}

export function layoutPdf(pages: RawPdfPage[]): {
  pages: PdfLayoutPage[];
  pagesWithoutText: number[];
} {
  const read = pages.map((page) => ({ page, lines: groupLines(toPdfTextItems(page)) }));

  // Só páginas com texto servem de referência: a escaneada não tem o cabeçalho.
  const reference = read.filter(
    ({ lines }) => usefulCharCount(lines.map(lineText).join('')) >= PAGE_MIN_CHARS,
  );
  const margins = reference.map(
    ({ page, lines }) => new Set(lines.map((l) => marginKey(l, page.height))),
  );
  const repeated = (key: string | null) =>
    key !== null && margins.length >= 2 && margins.every((set) => set.has(key));

  const result = read.map(({ page, lines }) => {
    const body = lines.filter((l) => !repeated(marginKey(l, page.height)));
    const text = renderPage(body, page.width);
    return { page: page.page, text, hasText: usefulCharCount(text) >= PAGE_MIN_CHARS };
  });

  return { pages: result, pagesWithoutText: result.filter((p) => !p.hasText).map((p) => p.page) };
}

/** Junta as páginas com marcador, cortando em linha inteira. */
export function joinPdfPages(
  pages: { page: number; text: string }[],
  maxChars = PDF_TEXT_MAX_CHARS,
): string {
  const text = [...pages]
    .sort((a, b) => a.page - b.page)
    .map((p) => `--- Página ${p.page} ---\n${p.text}`)
    .join('\n\n');
  if (text.length <= maxChars) return text;
  return text.slice(0, Math.max(0, text.lastIndexOf('\n', maxChars))).trimEnd();
}
