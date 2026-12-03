// Metas diárias (kcal, proteína, água) calculadas em código.
//
// Antes a IA calculava. Ela ignorava o déficit pedido no prompt: uma mulher
// de 60 kg querendo emagrecer recebeu 1.940 kcal, praticamente a manutenção.
// Conta fixa é testável e a explicação do plano passa a citar estes números.
//
// Lógica pura, sem imports Deno: roda no vitest.

import type { PlanInput } from './plan-generator.ts';

export type PlanGoals = {
  calorie_goal: number;
  protein_goal_g: number;
  water_goal_ml: number;
};

type GoalsInput = Pick<
  PlanInput,
  | 'sex'
  | 'birth_year'
  | 'weight_kg'
  | 'height_cm'
  | 'goal_type'
  | 'weekly_frequency'
  | 'practices_sport'
>;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Limites da faixa ("3-4" → {min: 3, max: 4}). Null se não der pra ler. */
export function frequencyBounds(
  freq: string | null | undefined,
): { min: number; max: number } | null {
  const m = /^(\d+)\s*-\s*(\d+)$/.exec(freq?.trim() ?? '');
  if (!m) return null;
  return { min: Number(m[1]), max: Number(m[2]) };
}

function activityFactor(input: GoalsInput): number {
  const bounds = frequencyBounds(input.weekly_frequency);
  if (!bounds) return 1.2;
  if (bounds.min >= 5) return 1.725;
  if (bounds.min >= 3) return 1.55;
  return 1.375;
}

const AJUSTE_POR_OBJETIVO: Record<string, number> = {
  lose_fat: 0.8,
  reduce_body_fat: 0.85,
  gain_muscle: 1.1,
  maintain: 1,
};

const PROTEINA_G_POR_KG: Record<string, number> = {
  lose_fat: 2.0,
  reduce_body_fat: 2.0,
  gain_muscle: 1.8,
  maintain: 1.6,
};

/** Frase curta com a direção da meta, para a IA não chamar superávit de
 *  déficit na explicação (aconteceu no teste real com ganho de massa). */
export function describeGoalAdjustment(goal: PlanInput['goal_type']): string {
  switch (goal) {
    case 'lose_fat':
      return 'déficit de 20% sobre o gasto diário, para perder gordura';
    case 'reduce_body_fat':
      return 'déficit de 15% sobre o gasto diário, para reduzir gordura';
    case 'gain_muscle':
      return 'superávit de 10% sobre o gasto diário, para ganhar massa';
    default:
      return 'manutenção: igual ao gasto diário';
  }
}

/**
 * Mifflin-St Jeor × fator de atividade × ajuste do objetivo, nunca abaixo da
 * TMB. Devolve null quando falta dado do corpo: aí vale o número da IA.
 */
export function computeGoals(
  input: GoalsInput,
  currentYear: number = new Date().getFullYear(),
): PlanGoals | null {
  const { weight_kg: peso, height_cm: altura, birth_year, sex } = input;
  if (!peso || !altura || !birth_year || !sex) return null;

  const idade = currentYear - birth_year;
  // 'o' (outro) fica na média das constantes masculina (+5) e feminina (−161).
  const constanteSexo = sex === 'm' ? 5 : sex === 'f' ? -161 : -78;
  const tmb = 10 * peso + 6.25 * altura - 5 * idade + constanteSexo;

  const ajuste = AJUSTE_POR_OBJETIVO[input.goal_type ?? 'maintain'] ?? 1;
  const kcal = Math.max(tmb * activityFactor(input) * ajuste, tmb);

  const proteinaPorKg = PROTEINA_G_POR_KG[input.goal_type ?? 'maintain'] ?? 1.6;
  const treinaTresOuMais = (frequencyBounds(input.weekly_frequency)?.min ?? 0) >= 3;

  // Mesmos limites que sanitizePlan aplica nas metas da IA.
  return {
    calorie_goal: clamp(Math.round(kcal), 800, 6000),
    protein_goal_g: clamp(Math.round(peso * proteinaPorKg), 40, 400),
    water_goal_ml: clamp(Math.round(peso * 35 + (treinaTresOuMais ? 500 : 0)), 1000, 8000),
  };
}
