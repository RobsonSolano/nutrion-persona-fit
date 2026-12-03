import { describe, expect, it } from 'vitest';
import { fallbackGoals } from './fallbackPlan.ts';

describe('fallbackGoals', () => {
  it('GT05 plano reserva usa a mesma conta de metas do plano da IA', () => {
    expect(
      fallbackGoals(
        {
          sex: 'f',
          birth_year: 2002,
          weight_kg: 60,
          height_cm: 158,
          goal_type: 'lose_fat',
          weekly_frequency: '3-4',
          practices_sport: true,
        },
        2026,
      ),
    ).toEqual({ calorie_goal: 1620, protein_goal_g: 120, water_goal_ml: 2600 });
  });

  it('GT05 sem dados do corpo, o plano reserva ainda devolve metas', () => {
    const r = fallbackGoals({ goal_type: 'maintain' }, 2026);
    expect(r.calorie_goal).toBeGreaterThan(1200);
    expect(r.protein_goal_g).toBeGreaterThan(0);
    expect(r.water_goal_ml).toBeGreaterThan(0);
  });
});
