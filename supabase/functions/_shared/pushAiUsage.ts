// Lógica pura do push com IA: qual modelo chamar, como ler a resposta do Groq
// e o que gravar em ai_usage_log. Sem imports Deno — testável no vitest; o
// pushAi.ts só faz as chamadas de rede e de banco.

import { DEFAULT_TEXT_MODEL, textModelChain } from './groqRetry.ts';
import { aiUsageFeature, type PushType } from './pushPrompts.ts';

/** Orçamento de tokens do push. O gpt-oss raciocina dentro do MESMO
 *  max_tokens: com 200, o raciocínio comia o orçamento e o Groq devolvia
 *  `json_validate_failed`, então todo push caía no template (visto em
 *  produção: nenhum push com IA desde 2026-08). Título+corpo usam ~40. */
export const PUSH_MAX_TOKENS = 400;

/** Cadeia de modelos do push: o secret GROQ_MODEL (ou o default do projeto)
 *  e os fallbacks de groqRetry — igual ao chat-ai e ao plan-generator. */
export function pushTextModels(envModel: string | undefined): string[] {
  const primary = envModel?.trim() ? envModel.trim() : DEFAULT_TEXT_MODEL;
  return textModelChain(primary);
}

/** Códigos gravados em ai_usage_log.error_code. Os mesmos do chat-ai, para o
 *  cron-ai-quota-alert contar as falhas do push junto (alertRule.ts). */
export type PushAiErrorCode =
  | 'rate_limit'
  | 'groq_api_error'
  | 'empty_response'
  | 'parse_failed';

export class PushAiError extends Error {
  constructor(
    readonly code: PushAiErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'PushAiError';
  }
}

export function pushAiErrorCodeForStatus(status: number): PushAiErrorCode {
  return status === 429 ? 'rate_limit' : 'groq_api_error';
}

/** Código de qualquer falha da geração: os nossos mantêm o código; exceção de
 *  rede ou inesperada vira groq_api_error. */
export function pushAiErrorCode(err: unknown): PushAiErrorCode {
  return err instanceof PushAiError ? err.code : 'groq_api_error';
}

/** Lê `{title, body}` da resposta do Groq. JSON sem título ou corpo é falha
 *  (antes virava push com texto vazio). */
export function parsePushCompletion(json: unknown): {
  title: string;
  body: string;
  tokens: number;
} {
  // deno-lint-ignore no-explicit-any
  const j = json as any;
  const content = j?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new PushAiError('empty_response', 'Groq devolveu conteúdo vazio');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new PushAiError('parse_failed', 'Groq devolveu JSON inválido');
  }
  // deno-lint-ignore no-explicit-any
  const p = parsed as any;
  const title = typeof p?.title === 'string' ? p.title.trim() : '';
  const body = typeof p?.body === 'string' ? p.body.trim() : '';
  if (!title || !body) {
    throw new PushAiError('parse_failed', 'JSON sem title/body');
  }
  const tokens = Number(j?.usage?.total_tokens);
  return { title, body, tokens: Number.isFinite(tokens) ? tokens : 0 };
}

/** Linha de ai_usage_log para uma geração de push, nas colunas que a tabela
 *  tem (tokens, status, error_code, duration_ms). */
export function pushAiUsageRow(
  userId: string,
  type: PushType,
  durationMs: number,
  outcome: { ok: true; tokens: number } | { ok: false; code: PushAiErrorCode },
) {
  return {
    user_id: userId,
    feature: aiUsageFeature(type),
    duration_ms: Math.round(durationMs),
    tokens: outcome.ok ? outcome.tokens : null,
    status: outcome.ok ? ('success' as const) : ('error' as const),
    error_code: outcome.ok ? null : outcome.code,
  };
}
