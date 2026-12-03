import { describe, expect, it } from 'vitest';
import { computeBaselineGoals, type BaselineGoalsInput } from './baselineGoals';

const CAMILA: BaselineGoalsInput = {
  sex: 'f',
  birthYear: 2002,
  weightKg: 60,
  heightCm: 158,
  goalType: 'lose_fat',
  weeklyFrequency: '3-4',
};

describe('computeBaselineGoals', () => {
  it('GT05 mesma conta do plano por IA: Mifflin × fator da frequência × ajuste do objetivo', () => {
    // TMB 1306,5 × 1,55 × 0,8 = 1620
    expect(computeBaselineGoals(CAMILA, 2026)).toEqual({
      calorie_goal: 1620,
      protein_goal_g: 120,
      water_goal_ml: 2600,
    });
  });

  it('GT05 ganho de massa → superávit de 10%', () => {
    const base = computeBaselineGoals({ ...CAMILA, goalType: 'maintain' }, 2026);
    const gain = computeBaselineGoals({ ...CAMILA, goalType: 'gain_muscle' }, 2026);
    expect(gain.calorie_goal).toBe(Math.round(base.calorie_goal * 1.1));
  });

  it('dados faltando caem em defaults seguros, sem NaN', () => {
    const g = computeBaselineGoals(
      { sex: null, birthYear: null, weightKg: null, heightCm: null, goalType: null },
      2026,
    );
    expect(Number.isFinite(g.calorie_goal)).toBe(true);
    expect(g.calorie_goal).toBeGreaterThanOrEqual(800);
    expect(g.protein_goal_g).toBe(112); // 70 × 1,6 (manter)
  });

  it('clampa valores absurdos pra faixas seguras', () => {
    const g = computeBaselineGoals(
      { sex: 'm', birthYear: 2010, weightKg: 300, heightCm: 250, goalType: 'gain_muscle', weeklyFrequency: '6-7' },
      2026,
    );
    expect(g.calorie_goal).toBeLessThanOrEqual(6000);
    expect(g.protein_goal_g).toBeLessThanOrEqual(400);
    expect(g.water_goal_ml).toBeLessThanOrEqual(8000);
  });

  it('GT05 espelho do cliente bate com a conta das edge functions (fallbackGoals)', async () => {
    // Caminho em variável: o tsc não analisa supabase/ (imports .ts do Deno); o vitest resolve.
    const serverPath = '../../supabase/functions/_shared/fallbackPlan.ts';
    const { fallbackGoals } = (await import(/* @vite-ignore */ serverPath)) as {
      fallbackGoals: (input: Record<string, unknown>, year: number) => unknown;
    };
    const sexos = ['m', 'f', 'o', null] as const;
    const objetivos = ['lose_fat', 'reduce_body_fat', 'gain_muscle', 'maintain', null] as const;
    const frequencias = ['1-2', '2-3', '3-4', '4-5', '5-6', '6-7', null] as const;
    for (const sex of sexos) {
      for (const goalType of objetivos) {
        for (const weeklyFrequency of frequencias) {
          for (const corpo of [
            { weightKg: 60, heightCm: 158, birthYear: 2002 },
            { weightKg: 95, heightCm: 185, birthYear: 1980 },
            { weightKg: null, heightCm: null, birthYear: null },
          ]) {
            const cliente = { sex, goalType, weeklyFrequency, ...corpo };
            const servidor = {
              sex,
              goal_type: goalType,
              weekly_frequency: weeklyFrequency,
              weight_kg: corpo.weightKg,
              height_cm: corpo.heightCm,
              birth_year: corpo.birthYear,
            };
            expect(computeBaselineGoals(cliente, 2026), JSON.stringify(cliente)).toEqual(
              fallbackGoals(servidor, 2026),
            );
          }
        }
      }
    }
  });
});
