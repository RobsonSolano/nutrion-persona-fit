// Lógica pura da fila de envio do cárdio GPS (sem react-native/expo).

import { MARCADORES_REDE, mensagemDoErro } from '@/lib/friendlyError';

/** Além dos marcadores de rede do app, falhas de tempo esgotado ou requisição abortada. */
const MARCADORES_EXTRAS = ['network error', 'timeout', 'timed out', 'aborted'];

/**
 * Diz se a falha foi de rede (vale re-tentar depois). O supabase-js não lança
 * `Error` em falha de rede: devolve um objeto simples com `message`; por isso
 * a leitura é defensiva. Erro com código do Postgres/PostgREST é resposta do
 * servidor, nunca rede.
 */
export function ehErroDeRede(err: unknown): boolean {
  if (err && typeof err === 'object') {
    const code = (err as { code?: unknown }).code;
    if (typeof code === 'string' && code !== '') return false;
  }
  const msg = mensagemDoErro(err).toLowerCase();
  if (!msg) return false;
  if (msg.includes('cardio_')) return false;
  return [...MARCADORES_REDE, ...MARCADORES_EXTRAS].some((m) => msg.includes(m));
}
