// Metas nutricionais determinísticas (Mifflin-St Jeor), sem IA.
//
// POR QUE EXISTE: um coach FREE tem direito a alunos (student_limit) mas não à
// IA de professor (ai_coach). O cadastro por template precisa de metas (kcal,
// proteína, água) pro app do aluno funcionar, e essas metas vinham da IA. Sem
// isso, o free nunca cadastrava.
//
// É ESPELHO de supabase/functions/_shared/planGoals.ts (+ os defaults de
// fallbackGoals em _shared/fallbackPlan.ts) — a mesma conta que o plano por IA
// e o plano reserva usam. O app não importa o código das edge functions
// (imports .ts do Deno), então o teste de paridade em baselineGoals.test.ts
// trava os dois lados juntos: mudou a conta lá, este arquivo tem que mudar.

import type { GoalType, Sex, WeeklyFrequency } from '@/types/database';

export type BaselineGoalsInput = {
  sex: Sex | null;
  birthYear: number | null;
  weightKg: number | null;
  heightCm: number | null;
  goalType: GoalType | null;
  weeklyFrequency?: WeeklyFrequency | null;
};

export type BaselineGoals = {
  calorie_goal: number;
  protein_goal_g: number;
  water_goal_ml: number;
};

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

const AJUSTE_POR_OBJETIVO: Record<GoalType, number> = {
  lose_fat: 0.8,
  reduce_body_fat: 0.85,
  gain_muscle: 1.1,
  maintain: 1,
};

const PROTEINA_G_POR_KG: Record<GoalType, number> = {
  lose_fat: 2.0,
  reduce_body_fat: 2.0,
  gain_muscle: 1.8,
  maintain: 1.6,
};

/** Menor número da faixa semanal ("3-4" → 3); null sem frequência. */
function treinosMinimos(freq: WeeklyFrequency | null | undefined): number | null {
  const m = /^(\d+)-\d+$/.exec(freq ?? '');
  return m ? Number(m[1]) : null;
}

/**
 * Mifflin-St Jeor × fator de atividade pela frequência × ajuste do objetivo,
 * nunca abaixo da TMB. Sem dado do corpo, usa 70 kg / 170 cm / 30 anos.
 */
export function computeBaselineGoals(
  input: BaselineGoalsInput,
  currentYear: number = new Date().getFullYear(),
): BaselineGoals {
  const peso = input.weightKg || 70;
  const altura = input.heightCm || 170;
  const idade = currentYear - (input.birthYear || currentYear - 30);
  const sexo = input.sex ?? 'o';
  // 'o' (outro) fica na média das constantes masculina (+5) e feminina (−161).
  const constanteSexo = sexo === 'm' ? 5 : sexo === 'f' ? -161 : -78;
  const tmb = 10 * peso + 6.25 * altura - 5 * idade + constanteSexo;

  const minimo = treinosMinimos(input.weeklyFrequency);
  const fator = minimo == null ? 1.2 : minimo >= 5 ? 1.725 : minimo >= 3 ? 1.55 : 1.375;
  const objetivo = input.goalType ?? 'maintain';
  const kcal = Math.max(tmb * fator * AJUSTE_POR_OBJETIVO[objetivo], tmb);

  return {
    calorie_goal: clamp(Math.round(kcal), 800, 6000),
    protein_goal_g: clamp(Math.round(peso * PROTEINA_G_POR_KG[objetivo]), 40, 400),
    water_goal_ml: clamp(Math.round(peso * 35 + ((minimo ?? 0) >= 3 ? 500 : 0)), 1000, 8000),
  };
}
