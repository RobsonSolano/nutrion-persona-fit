import { describe, it, expect } from 'vitest';
import {
  coachImportLimitAlert,
  dailyLimitFromInvokeError,
  parseDailyLimit,
  DailyLimitError,
} from './dailyLimit';

describe('parseDailyLimit', () => {
  it('429 daily_limit com limit → DailyLimitError com o limite', () => {
    const err = parseDailyLimit(429, JSON.stringify({ error: 'daily_limit', limit: 8 }));
    expect(err).toBeInstanceOf(DailyLimitError);
    expect(err?.limit).toBe(8);
  });

  it('429 daily_limit sem campo limit → DailyLimitError com limit null', () => {
    const err = parseDailyLimit(429, JSON.stringify({ error: 'daily_limit' }));
    expect(err).toBeInstanceOf(DailyLimitError);
    expect(err?.limit).toBeNull();
  });

  it('429 com outro erro → null (segue tratamento normal)', () => {
    expect(parseDailyLimit(429, JSON.stringify({ error: 'algo_outro' }))).toBeNull();
  });

  it('429 body não-JSON → null', () => {
    expect(parseDailyLimit(429, 'Rate limited')).toBeNull();
  });

  it('status diferente de 429 → null', () => {
    expect(parseDailyLimit(402, JSON.stringify({ error: 'daily_limit', limit: 8 }))).toBeNull();
    expect(parseDailyLimit(200, JSON.stringify({ error: 'daily_limit', limit: 8 }))).toBeNull();
  });
});

describe('parseDailyLimit com tier', () => {
  it('lê o tier do body', () => {
    const err = parseDailyLimit(429, JSON.stringify({ error: 'daily_limit', limit: 1, tier: 'pro' }));
    expect(err?.tier).toBe('pro');
  });

  it('sem tier (outras cotas) → null', () => {
    expect(parseDailyLimit(429, JSON.stringify({ error: 'daily_limit', limit: 8 }))?.tier).toBeNull();
  });
});

describe('dailyLimitFromInvokeError', () => {
  const invokeError = (status: number, body: unknown) => ({
    context: new Response(JSON.stringify(body), { status }),
  });

  it('429 daily_limit no context → DailyLimitError', async () => {
    const err = await dailyLimitFromInvokeError(
      invokeError(429, { error: 'daily_limit', limit: 5, tier: 'premium' }),
    );
    expect(err).toBeInstanceOf(DailyLimitError);
    expect(err?.limit).toBe(5);
    expect(err?.tier).toBe('premium');
  });

  it('429 rate_limit, outro status ou erro sem Response → null', async () => {
    expect(await dailyLimitFromInvokeError(invokeError(429, { error: 'rate_limit' }))).toBeNull();
    expect(await dailyLimitFromInvokeError(invokeError(502, { error: 'daily_limit' }))).toBeNull();
    expect(await dailyLimitFromInvokeError(new Error('rede'))).toBeNull();
    expect(await dailyLimitFromInvokeError(null)).toBeNull();
  });
});

describe('coachImportLimitAlert', () => {
  it('com plano acima oferece "Ver planos"', () => {
    for (const tier of ['pro', 'premium', null]) {
      expect(coachImportLimitAlert(5, tier)).toEqual({
        title: 'Importações de hoje concluídas',
        message: 'Você usou as 5 importações de hoje do seu plano. Amanhã libera de novo.',
        type: 'info',
        confirmLabel: 'Ver planos',
        cancelLabel: 'Fechar',
      });
    }
  });

  it('limite 1 usa o singular', () => {
    expect(coachImportLimitAlert(1, 'pro').message).toBe(
      'Você já usou a importação de hoje do seu plano. Amanhã libera de novo.',
    );
  });

  it('elite não tem plano acima: sem confirmLabel', () => {
    expect(coachImportLimitAlert(10, 'elite')).toEqual({
      title: 'Importações de hoje concluídas',
      message: 'Você usou as 10 importações de hoje do seu plano. Amanhã libera de novo.',
      type: 'info',
    });
  });
});
