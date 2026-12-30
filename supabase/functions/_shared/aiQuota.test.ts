import { describe, it, expect } from 'vitest';
import { COACH_IMPORT_DAILY, coachImportQuota, dailyAiQuota } from './aiQuota';

describe('dailyAiQuota', () => {
  it('PREM-03 GN05 own_tier free/pro (trial é pro) → base, 1 treino/dia', () => {
    expect(dailyAiQuota({ own_tier: 'free' })).toEqual({ chat: 10, sanity: 8, workout: 1 });
    expect(dailyAiQuota({ own_tier: 'pro' })).toEqual({ chat: 10, sanity: 8, workout: 1 });
  });

  it('PREM-03 GN05 own_tier premium/elite → 20/15, 2 treinos/dia', () => {
    expect(dailyAiQuota({ own_tier: 'premium' })).toEqual({ chat: 20, sanity: 15, workout: 2 });
    expect(dailyAiQuota({ own_tier: 'elite' })).toEqual({ chat: 20, sanity: 15, workout: 2 });
  });

  it('PREM-03 own_tier ausente ou null → base', () => {
    expect(dailyAiQuota({})).toEqual({ chat: 10, sanity: 8, workout: 1 });
    expect(dailyAiQuota({ own_tier: null })).toEqual({ chat: 10, sanity: 8, workout: 1 });
  });

  it('PREM-03 aluno que herda do professor (tier elite, own_tier free) → base', () => {
    expect(dailyAiQuota({ tier: 'elite', own_tier: 'free' } as { own_tier: string })).toEqual({ chat: 10, sanity: 8, workout: 1 });
  });
});

describe('coachImportQuota', () => {
  it.each([
    ['free', 0],
    ['pro', 1],
    ['premium', 5],
    ['elite', 10],
  ] as const)('CA-16 tier %s: %i importações por dia', (tier, limit) => {
    expect(coachImportQuota(tier)).toBe(limit);
    expect(COACH_IMPORT_DAILY[tier]).toBe(limit);
  });

  it('CA-16 tier desconhecido, null ou ausente = free (0)', () => {
    for (const tier of ['x', 'toString', '', null, undefined]) {
      expect(coachImportQuota(tier)).toBe(0);
    }
  });
});
