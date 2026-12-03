import { describe, expect, it } from 'vitest';
import { computeGoals, describeGoalAdjustment } from './planGoals.ts';

const CAMILA = {
  sex: 'f' as const,
  birth_year: 2002,
  weight_kg: 60,
  height_cm: 158,
  goal_type: 'lose_fat' as const,
  weekly_frequency: '3-4',
  practices_sport: true,
};

describe('computeGoals', () => {
  it('GT05 caso Camila: déficit de 20% sobre Mifflin × 1,55', () => {
    // TMB = 600 + 987,5 − 120 − 161 = 1306,5 → × 1,55 = 2025 → × 0,8 = 1620
    expect(computeGoals(CAMILA, 2026)).toEqual({
      calorie_goal: 1620,
      protein_goal_g: 120,
      water_goal_ml: 2600,
    });
  });

  it('GT05 ganho de massa masculino: +10% e 1,8 g/kg', () => {
    // TMB = 800 + 1125 − 150 + 5 = 1780 → × 1,725 = 3070,5 → × 1,1 = 3377,55
    const r = computeGoals(
      {
        sex: 'm',
        birth_year: 1996,
        weight_kg: 80,
        height_cm: 180,
        goal_type: 'gain_muscle',
        weekly_frequency: '5-6',
        practices_sport: true,
      },
      2026,
    );
    expect(r).toEqual({
      calorie_goal: 3378,
      protein_goal_g: 144,
      water_goal_ml: 3300,
    });
  });

  it('GT05 reduzir gordura usa −15% e manter usa 0%', () => {
    const reduzir = computeGoals({ ...CAMILA, goal_type: 'reduce_body_fat' }, 2026);
    const manter = computeGoals({ ...CAMILA, goal_type: 'maintain' }, 2026);
    expect(reduzir?.calorie_goal).toBe(1721);
    expect(manter?.calorie_goal).toBe(2025);
    expect(manter?.protein_goal_g).toBe(96);
  });

  it('GT05 frequência baixa usa fator 1,375 e não soma 500 ml de água', () => {
    const r = computeGoals({ ...CAMILA, weekly_frequency: '1-2', goal_type: 'maintain' }, 2026);
    expect(r?.calorie_goal).toBe(1796);
    expect(r?.water_goal_ml).toBe(2100);
  });

  it('GT05 sem treino usa fator 1,2', () => {
    const r = computeGoals(
      { ...CAMILA, practices_sport: false, weekly_frequency: null, goal_type: 'maintain' },
      2026,
    );
    expect(r?.calorie_goal).toBe(1568);
  });

  it('GT05 nunca fica abaixo da TMB', () => {
    const r = computeGoals(
      { ...CAMILA, practices_sport: false, weekly_frequency: null },
      2026,
    );
    // 1306,5 × 1,2 × 0,8 = 1254 < TMB → sobe para a TMB
    expect(r?.calorie_goal).toBe(1307);
  });

  it('GT05 a meta vai para a IA com a direção certa (déficit x superávit)', () => {
    expect(describeGoalAdjustment('lose_fat')).toMatch(/déficit de 20%/);
    expect(describeGoalAdjustment('reduce_body_fat')).toMatch(/déficit de 15%/);
    expect(describeGoalAdjustment('gain_muscle')).toMatch(/superávit de 10%/);
    expect(describeGoalAdjustment('maintain')).toMatch(/manutenção/);
  });

  it('GT05 sem peso, altura, idade ou sexo devolve null (usa o valor da IA)', () => {
    expect(computeGoals({ ...CAMILA, weight_kg: null }, 2026)).toBeNull();
    expect(computeGoals({ ...CAMILA, height_cm: null }, 2026)).toBeNull();
    expect(computeGoals({ ...CAMILA, birth_year: null }, 2026)).toBeNull();
    expect(computeGoals({ ...CAMILA, sex: null }, 2026)).toBeNull();
  });
});
