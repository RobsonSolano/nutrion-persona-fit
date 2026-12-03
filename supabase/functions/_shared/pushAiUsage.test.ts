import { describe, expect, it } from 'vitest';
import { DEFAULT_TEXT_MODEL } from './groqRetry.ts';
import {
  parsePushCompletion,
  PUSH_MAX_TOKENS,
  PushAiError,
  pushAiErrorCode,
  pushAiErrorCodeForStatus,
  pushAiUsageRow,
  pushTextModels,
} from './pushAiUsage.ts';

describe('pushTextModels', () => {
  it('sem secret GROQ_MODEL usa o DEFAULT_TEXT_MODEL, nunca o llama descontinuado', () => {
    const models = pushTextModels(undefined);
    expect(models[0]).toBe(DEFAULT_TEXT_MODEL);
    expect(models.some((m) => m.includes('llama'))).toBe(false);
  });

  it('com secret usa ele primeiro e mantém o fallback da cadeia', () => {
    const models = pushTextModels('openai/gpt-oss-120b');
    expect(models[0]).toBe('openai/gpt-oss-120b');
    expect(models.length).toBeGreaterThan(1);
  });

  it('secret vazio conta como ausente', () => {
    expect(pushTextModels('  ')[0]).toBe(DEFAULT_TEXT_MODEL);
  });
});

describe('PUSH_MAX_TOKENS', () => {
  it('sobra espaço para o raciocínio do gpt-oss além do JSON curto', () => {
    // Com 200, o raciocínio comia o orçamento e o Groq devolvia
    // json_validate_failed: todo push caía no template desde 2026-08.
    expect(PUSH_MAX_TOKENS).toBeGreaterThanOrEqual(400);
  });
});

describe('parsePushCompletion', () => {
  const completion = (content: unknown, usage?: unknown) => ({
    choices: [{ message: { content } }],
    usage,
  });

  it('lê título, corpo e total de tokens', () => {
    const r = parsePushCompletion(
      completion('{"title":"Bora treinar","body":"Seu treino de hoje te espera."}', {
        total_tokens: 274,
      }),
    );
    expect(r).toEqual({
      title: 'Bora treinar',
      body: 'Seu treino de hoje te espera.',
      tokens: 274,
    });
  });

  it('sem usage, tokens = 0', () => {
    const r = parsePushCompletion(completion('{"title":"a","body":"b"}'));
    expect(r.tokens).toBe(0);
  });

  it('conteúdo vazio é empty_response', () => {
    expect(() => parsePushCompletion(completion(''))).toThrowError(
      expect.objectContaining({ code: 'empty_response' }),
    );
    expect(() => parsePushCompletion({})).toThrowError(
      expect.objectContaining({ code: 'empty_response' }),
    );
  });

  it('JSON inválido é parse_failed', () => {
    expect(() => parsePushCompletion(completion('{"title": "cortado'))).toThrowError(
      expect.objectContaining({ code: 'parse_failed' }),
    );
  });

  it('JSON sem título ou corpo é parse_failed (antes virava push em branco)', () => {
    expect(() => parsePushCompletion(completion('{"title":"so titulo"}'))).toThrowError(
      expect.objectContaining({ code: 'parse_failed' }),
    );
    expect(() => parsePushCompletion(completion('{"title":"  ","body":"x"}'))).toThrowError(
      expect.objectContaining({ code: 'parse_failed' }),
    );
  });
});

describe('códigos de erro', () => {
  it('429 é rate_limit; outros status são groq_api_error', () => {
    expect(pushAiErrorCodeForStatus(429)).toBe('rate_limit');
    expect(pushAiErrorCodeForStatus(400)).toBe('groq_api_error');
    expect(pushAiErrorCodeForStatus(503)).toBe('groq_api_error');
  });

  it('erro conhecido mantém o código; exceção qualquer (rede) é groq_api_error', () => {
    expect(pushAiErrorCode(new PushAiError('parse_failed', 'x'))).toBe('parse_failed');
    expect(pushAiErrorCode(new TypeError('fetch failed'))).toBe('groq_api_error');
    expect(pushAiErrorCode('string solta')).toBe('groq_api_error');
  });
});

describe('pushAiUsageRow', () => {
  it('sucesso grava nas colunas reais da ai_usage_log', () => {
    const row = pushAiUsageRow('u1', 'protein_reminder', 812.6, { ok: true, tokens: 274 });
    expect(row).toEqual({
      user_id: 'u1',
      feature: 'push_protein',
      duration_ms: 813,
      tokens: 274,
      status: 'success',
      error_code: null,
    });
  });

  it('falha grava status error com o código', () => {
    const row = pushAiUsageRow('u1', 'streak_warning', 50, {
      ok: false,
      code: 'parse_failed',
    });
    expect(row).toEqual({
      user_id: 'u1',
      feature: 'push_streak_warning',
      duration_ms: 50,
      tokens: null,
      status: 'error',
      error_code: 'parse_failed',
    });
  });

  it('não usa as colunas que a tabela não tem', () => {
    const row = pushAiUsageRow('u1', 'inactivity_reminder', 1, { ok: true, tokens: 1 });
    expect(Object.keys(row)).not.toContain('model');
    expect(Object.keys(row)).not.toContain('input_tokens');
    expect(Object.keys(row)).not.toContain('output_tokens');
  });
});
