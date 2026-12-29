// Detecção do gating de cota diária do billing-core: 429 { error:'daily_limit', limit, tier? }.
// Converte o 429 num erro tipado pra UI mostrar um aviso amigável ("acabou por hoje,
// renova amanhã") em vez do alerta de erro genérico. Reutilizável (chat, sanity check
// e importação de treino emitem esse 429).

export class DailyLimitError extends Error {
  limit: number | null;
  /** Plano do usuário, quando a função informa (importação de treino). */
  tier: string | null;
  constructor(limit: number | null, tier: string | null = null) {
    super('daily_limit');
    this.name = 'DailyLimitError';
    this.limit = limit;
    this.tier = tier;
  }
}

/**
 * Recebe o status e o texto cru do body. Retorna DailyLimitError só quando é o shape
 * exato do billing-core (429 `daily_limit`) — qualquer outro status/erro retorna null
 * e segue o tratamento normal do caller. `limit` vem do servidor (dinâmico).
 */
export function parseDailyLimit(
  status: number,
  bodyText: string,
): DailyLimitError | null {
  if (status !== 429) return null;
  try {
    const b = JSON.parse(bodyText);
    if (b?.error === 'daily_limit') {
      return new DailyLimitError(
        typeof b.limit === 'number' ? b.limit : null,
        typeof b.tier === 'string' ? b.tier : null,
      );
    }
  } catch {
    // body não-JSON → não é o nosso shape
  }
  return null;
}

/** Aviso amigável de cota diária de análise de prato esgotada — mesmo texto no
 *  check proativo (antes de tentar) e no reativo (429 daily_limit do servidor),
 *  na tela de sanity check e no formulário de refeição. */
export const sanityDoneAlert = (limit: number) =>
  ({
    title: 'Análises de hoje concluídas ✅',
    message: `Você já usou suas ${limit} análises de prato de hoje. Elas renovam amanhã — te espero lá! 🙌`,
    type: 'info',
  }) as const;

/**
 * Para callers via supabase.functions.invoke: o body do não-2xx fica no Response cru em
 * FunctionsHttpError.context (mesmo jeito de `needsUpgradeFromInvokeError`).
 */
export async function dailyLimitFromInvokeError(
  error: unknown,
): Promise<DailyLimitError | null> {
  const ctx = (error as { context?: unknown } | null)?.context;
  if (!(ctx instanceof Response) || ctx.status !== 429) return null;
  try {
    // clone: o 429 que não é daily_limit (rate_limit da IA) segue com o body intacto.
    return parseDailyLimit(429, await ctx.clone().text());
  } catch {
    return null;
  }
}

/** Aviso de cota diária de importação esgotada (check proativo e 429 do servidor).
 *  "Ver planos" só quando há plano acima. */
export function coachImportLimitAlert(limit: number, tier: string | null) {
  const alert = {
    title: 'Importações de hoje concluídas',
    message: `${
      limit === 1
        ? 'Você já usou a importação de hoje do seu plano'
        : `Você usou as ${limit} importações de hoje do seu plano`
    }. Amanhã libera de novo.`,
    type: 'info' as const,
  };
  return tier === 'elite'
    ? alert
    : { ...alert, confirmLabel: 'Ver planos', cancelLabel: 'Fechar' };
}
