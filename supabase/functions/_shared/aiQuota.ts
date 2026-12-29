// Cotas diárias de IA (chat, análise de prato, gerar treino e importar treino) — TS PURO, sem imports Deno,
// testável por vitest. Fonte única das cotas para as edge functions.
// Regra [PREM]-03: quem tem assinatura PRÓPRIA premium ou acima ganha a cota maior;
// aluno que só herda do professor (own_tier free/pro) fica na base.

import { tierAtLeast, type Tier } from './tier.ts';

/** chat e sanity = mensagens/análises; workout = "Gerar novo treino" (GN-05). */
export type AiQuota = { chat: number; sanity: number; workout: number };

const BASE: AiQuota = { chat: 10, sanity: 8, workout: 1 };
const PREMIUM: AiQuota = { chat: 20, sanity: 15, workout: 2 };

export function dailyAiQuota(ent: { own_tier?: string | null }): AiQuota {
  return tierAtLeast(ent.own_tier, 'premium') ? PREMIUM : BASE;
}

/** Importações de treino com IA por dia, pelo `tier` do entitlement do professor.
 *  Mudar valor: aqui, no espelho `src/lib/aiQuota.ts` e deploy da function. */
export const COACH_IMPORT_DAILY: Record<Tier, number> = {
  free: 0,
  pro: 1,
  premium: 5,
  elite: 10,
};

/** Tier desconhecido, null ou ausente = free. */
export function coachImportQuota(tier: string | null | undefined): number {
  const known = !!tier && Object.prototype.hasOwnProperty.call(COACH_IMPORT_DAILY, tier);
  return COACH_IMPORT_DAILY[known ? (tier as Tier) : 'free'];
}
