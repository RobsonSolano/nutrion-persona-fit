import { describe, it, expect } from 'vitest';
import { dailyAiQuota } from './aiQuota';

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
