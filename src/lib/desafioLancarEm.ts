// "Lançar em" (spec 2026-12-20-desafios, T16): lançar a mesma atividade em
// vários desafios. Lógica pura, sem RN; o servidor valida cada lançamento.

import {
  calcularPontosCheckin,
  comoCheckin,
  explicarPontosCheckin,
  pts,
  type CheckinPontuavel,
  type Lancamento,
  type RegraPontuacao,
} from './challengeScoring';
import { MSG_LANCAMENTO } from './challengeLancamento';
import type { EstadoDesafio, PayloadCheckin, PayloadLancamento } from '@/types/desafios';

export type CandidatoLancar = {
  challenge_id: string;
  name: string;
  estado: EstadoDesafio;
  my_status: 'active' | 'pending';
};

/** Desafios onde dá para lançar agora: membro ativo e em andamento. */
export function desafiosParaLancar<T extends CandidatoLancar>(lista: T[]): T[] {
  return lista.filter((d) => d.estado === 'andamento' && d.my_status === 'active');
}

/** O bloco "Lançar em" só aparece com 2 ou mais desafios, incluindo o atual; com 1 lança direto. */
export function mostrarLancarEm(candidatos: CandidatoLancar[], idAtual: string): boolean {
  return candidatos.length >= 2 && candidatos.some((c) => c.challenge_id === idAtual);
}

export type DesafioParaPrevia = {
  id: string;
  name: string;
  regra: RegraPontuacao;
  allow_other: boolean;
};

export type PreviaDesafio = {
  id: string;
  name: string;
  pontos: number;
  texto: string;
  /** false = o desafio não aceita essa atividade (Outro desligado). */
  aceita: boolean;
};

/** Prévia de pontos por desafio (a conta de cada regra; o valor final vem do servidor). */
export function montarPreviaPorDesafio(desafios: DesafioParaPrevia[], l: Lancamento): PreviaDesafio[] {
  return montarPreviaCheckinPorDesafio(desafios, comoCheckin(l));
}

/** Prévia por desafio do lançamento com várias atividades; um Outro na lista já exige desafio que aceite. */
export function montarPreviaCheckinPorDesafio(desafios: DesafioParaPrevia[], checkin: CheckinPontuavel): PreviaDesafio[] {
  const temOutro = checkin.atividades.some((a) => a.kind === 'outro');
  return desafios.map((d) => ({
    id: d.id,
    name: d.name,
    pontos: calcularPontosCheckin(d.regra, checkin),
    texto: explicarPontosCheckin(d.regra, checkin).texto,
    aceita: !(temOutro && !d.allow_other),
  }));
}

/** Explicação curta mostrada junto dos pontos de cada desafio marcado em "Lançar em". */
export function textoLinhaLancarEm(l: PreviaDesafio): string {
  return l.aceita ? l.texto : MSG_LANCAMENTO.outroDesligado;
}

export type ResultadoPorDesafio =
  | { id: string; name: string; ok: true; pontos: number }
  | { id: string; name: string; ok: false; mensagem: string };

/** Um desafio-alvo do lançamento, com o payload já montado. */
export type ItemLancarEm = { id: string; name: string; payload: PayloadLancamento };

/** Um desafio-alvo do lançamento com foto, com o payload de `add_challenge_checkin`. */
export type ItemLancarCheckin = { id: string; name: string; payload: PayloadCheckin };

export type ResumoLancamento = {
  todosOk: boolean;
  titulo: string;
  mensagem: string;
  falharamIds: string[];
};


/** Texto do aviso final: o que entrou e, se algum falhou, quais e por quê. */
export function resumirResultadoLancamento(rs: ResultadoPorDesafio[]): ResumoLancamento {
  const oks = rs.filter((r): r is Extract<ResultadoPorDesafio, { ok: true }> => r.ok);
  const falhas = rs.filter((r): r is Extract<ResultadoPorDesafio, { ok: false }> => !r.ok);
  const total = oks.reduce((s, r) => s + r.pontos, 0);
  const falharamIds = falhas.map((r) => r.id);
  if (falhas.length === 0) {
    return {
      todosOk: true,
      titulo: oks.length > 1 ? `+${total} pts em ${oks.length} desafios` : `+${total} pts`,
      mensagem: oks.length > 1 ? 'Lançamento salvo nos desafios.' : 'Lançamento salvo no desafio.',
      falharamIds,
    };
  }
  const linhas = falhas.map((r) => `${r.name}: ${r.mensagem}`);
  const entrou = oks.length > 0 ? `Entrou em ${oks.map((r) => r.name).join(', ')} (${pts(total)}).\n` : '';
  return {
    todosOk: false,
    titulo: oks.length > 0 ? 'Lançado só em parte' : 'Não foi possível lançar',
    mensagem: `${entrou}Não entrou em:\n${linhas.join('\n')}`,
    falharamIds,
  };
}
