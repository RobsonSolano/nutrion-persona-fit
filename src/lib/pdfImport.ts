// Limites e textos da importação de PDF conferidos no app. Os limites espelham
// supabase/functions/_shared/importPdf.ts (a edge confere de novo): manter iguais.
import { virgula } from './cardioFormat';
import { FIRST_WORKOUTS } from './importTooLarge';

export const PDF_MAX_BYTES = 10 * 1024 * 1024;
export const PDF_MAX_PAGES = 12;
export const PDF_MAX_SCANNED_PAGES = 6;

const MB = 1024 * 1024;
export const PDF_MAX_MB = PDF_MAX_BYTES / MB;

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
  const kb = Math.max(1, Math.round(bytes / 1024));
  return kb < 1024 ? `${kb} KB` : `${virgula(bytes / MB, 1)} MB`;
}

export function pdfLimitAlert(
  reason: PdfLimitReason,
  { size, pages }: { size: number; pages: number | null },
) {
  if (reason === 'tamanho') {
    // Arredonda para cima: 10 MB e um byte não pode aparecer como "10,0 MB".
    const mb = virgula(Math.ceil((size / MB) * 10) / 10, 1);
    return {
      title: 'Ficha muito grande',
      message: `O PDF tem ${mb} MB e o limite é ${PDF_MAX_MB} MB. Divida o PDF ou mande as páginas do treino como foto.`,
      canFirst: false,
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
