// Decisão pura de recuperação do cárdio GPS ao reabrir o app (CA-12). Sem I/O.
// Sessão criada por este processo (origem 'execucao') é filtrada pelo hook, antes de hidratar.
import { formatDistanciaKm, formatHora, formatTempo } from './cardioFormat';
import { tempoMovimentoMs, type SessaoGps } from './cardioSessao';

/** Último ponto recebido há no máximo isso → o sistema matou o app há pouco: retoma direto. */
export const LIMITE_QUEDA_MS = 45_000;

export type DecisaoRecuperacao =
  | 'nada'
  | 'retomar_direto'
  | 'perguntar_aberto'
  | 'perguntar_finalizado';

export function decidirRecuperacao(i: {
  rascunho: { status: 'aberto' | 'finalizado'; ultimoVivoEm: number | null } | null;
  agora: number;
  primeiroPlano: boolean;
  limiteMs?: number;
}): DecisaoRecuperacao {
  if (!i.rascunho) return 'nada';
  if (i.rascunho.status === 'finalizado') return 'perguntar_finalizado';
  const vivo = i.rascunho.ultimoVivoEm;
  const limite = i.limiteMs ?? LIMITE_QUEDA_MS;
  if (vivo === null || !Number.isFinite(vivo) || !i.primeiroPlano) return 'perguntar_aberto';
  return i.agora - vivo > limite ? 'perguntar_aberto' : 'retomar_direto';
}

/** "3,20 km · 18:04 · começou às 07:12" (tempo em movimento já congelado; sem km, omite). */
export function resumoRascunho(sessao: SessaoGps): string {
  const partes: string[] = [];
  if (sessao.trajeto.distanciaM > 0) partes.push(formatDistanciaKm(sessao.trajeto.distanciaM));
  partes.push(formatTempo(tempoMovimentoMs(sessao, sessao.ultimoVivoEm) / 1000));
  partes.push(`começou às ${formatHora(new Date(sessao.iniciadoEm))}`);
  return partes.join(' · ');
}
