// Limites e textos da importação de PDF conferidos no app. Os limites espelham
// supabase/functions/_shared/importPdf.ts (a edge confere de novo): manter iguais.
import { virgula } from './cardioFormat';
import { FIRST_WORKOUTS, fichaMuitoGrandeAlert, type FichaMuitoGrandeError } from './importTooLarge';

/** MB decimal (1.000.000 bytes), igual ao que o celular mostra no arquivo. */
const MB = 1_000_000;
export const PDF_MAX_MB = 10;
export const PDF_MAX_BYTES = PDF_MAX_MB * MB;
export const PDF_MAX_PAGES = 12;
export const PDF_MAX_SCANNED_PAGES = 6;

export const PDF_PROTECTED_ALERT = {
  title: 'PDF protegido',
  message: 'PDF protegido por senha; exporte sem senha.',
  type: 'warning',
} as const;

/** Mensagem fixa: o erro nativo pode trazer o caminho do arquivo. */
export const PDF_OPEN_ERROR_ALERT = {
  title: 'Não consegui abrir o PDF',
  message: 'Escolha o arquivo de novo.',
  type: 'error',
} as const;

export type PdfErrorKind = 'protegido' | 'invalido';

/** A edge não conseguiu abrir o PDF (422). Não conta na cota. */
export class PdfImportError extends Error {
  kind: PdfErrorKind;
  constructor(kind: PdfErrorKind) {
    super(`pdf_${kind}`);
    this.name = 'PdfImportError';
    this.kind = kind;
  }
}

/** Para supabase.functions.invoke: o body do não-2xx fica em FunctionsHttpError.context. */
export async function pdfErrorFromInvokeError(error: unknown): Promise<PdfImportError | null> {
  const ctx = (error as { context?: unknown } | null)?.context;
  if (!(ctx instanceof Response) || ctx.status !== 422) return null;
  try {
    const code = (await ctx.clone().json())?.error;
    if (code === 'pdf_protegido') return new PdfImportError('protegido');
    return code === 'pdf_invalido' ? new PdfImportError('invalido') : null;
  } catch {
    return null;
  }
}

export function pdfErrorAlert(kind: PdfErrorKind) {
  if (kind === 'protegido') return PDF_PROTECTED_ALERT;
  return {
    title: 'Não consegui abrir o PDF',
    message: 'Exporte o PDF de novo e tente outra vez, ou mande as páginas como foto.',
    type: 'warning',
  } as const;
}

/** Build sem o módulo que converte as páginas em imagem. */
export const PDF_SCANNED_ALERT = {
  title: 'PDF escaneado',
  message: 'Este PDF tem páginas escaneadas. Mande essas páginas como foto.',
  type: 'info',
} as const;

const SPLIT_PDF = 'Divida o PDF ou mande as páginas do treino como foto.';
const FIRST_AS_IMAGE = `Você pode importar só os ${FIRST_WORKOUTS} primeiros treinos (as primeiras páginas vão como imagem) ou enviar os treinos separados.`;

export type PdfLimitReason = 'tamanho' | 'paginas';

/** `pages` null = não deu para contar no app; a edge confere. */
export function checkPdfLimits({
  size,
  pages,
}: {
  size: number;
  pages: number | null;
}): { ok: true } | { ok: false; reason: PdfLimitReason } {
  if (size > PDF_MAX_BYTES) return { ok: false, reason: 'tamanho' };
  if (pages !== null && pages > PDF_MAX_PAGES) return { ok: false, reason: 'paginas' };
  return { ok: true };
}

export function formatPdfSize(bytes: number): string {
  const kb = Math.max(1, Math.round(bytes / 1000));
  return kb < 1000 ? `${kb} KB` : `${virgula(bytes / MB, 1)} MB`;
}

/** `canRender`: o app consegue mandar as primeiras páginas como imagem. */
export function pdfLimitAlert(
  reason: PdfLimitReason,
  { size, pages }: { size: number; pages: number | null },
  { canRender = false }: { canRender?: boolean } = {},
) {
  if (reason === 'tamanho') {
    // Arredonda para cima: 10 MB e um byte não pode aparecer como "10,0 MB".
    const mb = virgula(Math.ceil((size / MB) * 10) / 10, 1);
    return {
      title: 'Ficha muito grande',
      message: `O PDF tem ${mb} MB e o limite é ${PDF_MAX_MB} MB. ${canRender ? FIRST_AS_IMAGE : SPLIT_PDF}`,
      canFirst: canRender,
    };
  }
  return {
    title: 'Ficha muito grande',
    message: `O PDF tem ${pages} páginas e o limite é ${PDF_MAX_PAGES}. Você pode importar só os ${FIRST_WORKOUTS} primeiros treinos ou enviar os treinos separados.`,
    canFirst: true,
  };
}

/** Mensagem do "Não consegui extrair". Sem o seletor de PDF, o app é antigo. */
export function noWorkoutsMessage(pdfAvailable: boolean): string {
  const base =
    'A IA não encontrou treinos no material enviado. Tente com imagens mais nítidas ou descrição mais detalhada. Fotos nítidas, uma página por foto.';
  return pdfAvailable ? base : `${base} Se for PDF, atualize o app.`;
}

/** Aviso do 413 de um envio de PDF. `pages` 0 = a edge recusou o arquivo pelo
 *  tamanho, antes de abrir: reenviar o mesmo arquivo não adianta, só imagens. */
export function pdfTooLargeAlert(
  err: FichaMuitoGrandeError,
  {
    firstTried,
    pdf,
    canRender,
  }: { firstTried: boolean; pdf: { size: number; pages: number | null }; canRender: boolean },
) {
  if (err.pages !== 0) return fichaMuitoGrandeAlert(err, firstTried, 'pdf');
  const canFirst = canRender && !firstTried;
  // O app mediu até 10 MB: não mostra um tamanho que desminta o aviso.
  if (pdf.size <= PDF_MAX_BYTES) {
    return {
      title: 'Ficha muito grande',
      message: `O PDF passou do limite de ${PDF_MAX_MB} MB. ${canFirst ? FIRST_AS_IMAGE : SPLIT_PDF}`,
      canFirst,
    };
  }
  return pdfLimitAlert('tamanho', pdf, { canRender: canFirst });
}

/** Páginas que vão como imagem num PDF grande demais para subir inteiro. */
export function firstPagesToRender(totalPages: number): number[] {
  return Array.from({ length: Math.min(totalPages, PDF_MAX_SCANNED_PAGES) }, (_, i) => i + 1);
}

/** "página N" na prévia é só de PDF; na foto o número seria o da imagem. */
export function keepPdfSourcePages<T extends { workouts: { source_pages?: number[] }[] }>(
  result: T,
  fromPdf: boolean,
): T {
  if (fromPdf) return result;
  return { ...result, workouts: result.workouts.map((w) => ({ ...w, source_pages: [] })) };
}
