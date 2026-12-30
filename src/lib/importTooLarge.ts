// Aviso "Ficha muito grande" da importação de treino com IA. A edge
// `coach-import-workout-ai` responde 413 { error: 'ficha_muito_grande', pages,
// workouts_detected } quando a ficha passa do que a IA lê de uma vez (ver
// supabase/functions/_shared/importVision.ts). Esse erro não conta na cota.

/** Quantos treinos o "Importar os primeiros" pede (`max_workouts` da edge). */
export const FIRST_WORKOUTS = 5;

export class FichaMuitoGrandeError extends Error {
  pages: number | null;
  workoutsDetected: number | null;
  constructor({ pages = null, workoutsDetected = null }: { pages?: number | null; workoutsDetected?: number | null }) {
    super('ficha_muito_grande');
    this.name = 'FichaMuitoGrandeError';
    this.pages = pages;
    this.workoutsDetected = workoutsDetected;
  }
}

const numOrNull = (v: unknown) => (typeof v === 'number' ? v : null);

export function parseFichaMuitoGrande(status: number, bodyText: string): FichaMuitoGrandeError | null {
  if (status !== 413) return null;
  try {
    const b = JSON.parse(bodyText);
    if (b?.error !== 'ficha_muito_grande') return null;
    return new FichaMuitoGrandeError({
      pages: numOrNull(b.pages),
      workoutsDetected: numOrNull(b.workouts_detected),
    });
  } catch {
    return null;
  }
}

/** Para supabase.functions.invoke: o body do não-2xx fica em FunctionsHttpError.context. */
export async function fichaMuitoGrandeFromInvokeError(error: unknown): Promise<FichaMuitoGrandeError | null> {
  const ctx = (error as { context?: unknown } | null)?.context;
  if (!(ctx instanceof Response) || ctx.status !== 413) return null;
  try {
    return parseFichaMuitoGrande(413, await ctx.clone().text());
  } catch {
    return null;
  }
}

export const FIRST_WORKOUTS_LABEL = `Importar os ${FIRST_WORKOUTS} primeiros treinos`;
export const SEND_SEPARATELY_LABEL = 'Enviar os treinos separados';

/** Texto do aviso e se cabe a opção dos primeiros treinos. `firstTried`: o pedido que falhou já era o dos
 *  primeiros treinos, então só resta mandar separado. Com 5 treinos ou menos
 *  detectados, "os 5 primeiros" seria a ficha inteira e não aparece. */
export function fichaMuitoGrandeAlert(
  err: FichaMuitoGrandeError,
  firstTried: boolean,
  source: 'imagens' | 'pdf' = 'imagens',
) {
  const n = err.workoutsDetected;
  const where = err.pages && err.pages > 1 ? ` em ${err.pages} ${source === 'pdf' ? 'páginas' : 'imagens'}` : '';
  const what = n
    ? `Encontrei ${n} treinos${where}, mais do que a IA consegue ler de uma vez.`
    : 'A ficha passou do tamanho que a IA consegue ler de uma vez.';
  const canFirst = !firstTried && (n === null || n > FIRST_WORKOUTS);
  const next = firstTried
    ? ` Mesmo só com os ${FIRST_WORKOUTS} primeiros treinos ela não coube: envie os treinos separados.`
    : canFirst
      ? ` Você pode importar só os ${FIRST_WORKOUTS} primeiros treinos ou enviar os treinos separados.`
      : ' Envie os treinos separados.';
  return {
    title: 'Ficha muito grande',
    message: what + next,
    canFirst,
  };
}

export const SEND_SEPARATELY_ALERT = {
  title: 'Envie os treinos separados',
  message:
    'Mande uma foto (ou página) por treino, ou cole um treino por vez no campo de texto. Cada envio com resultado conta como uma importação do dia.',
  type: 'info',
} as const;

export const SEND_SEPARATELY_PDF_ALERT = {
  title: 'Envie os treinos separados',
  message:
    'Divida o PDF em partes menores ou mande as páginas de cada treino como foto. Cada envio com resultado conta como uma importação do dia.',
  type: 'info',
} as const;
