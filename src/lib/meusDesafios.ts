/**
 * "Meus desafios" (aba Desafios): separação em seções, subtítulo do card e
 * estado vazio. Regra pura (sem react-native/expo).
 */

import { MESES } from './cardioFormat';
import { rotuloPeriodoDesafio } from './challengePeriods';
import { denunciasARevisar } from './desafioDenunciasTela';
import type { DesafioResumo } from '@/types/desafios';

/** Máximo fixo de participantes por desafio (igual ao banco). */
export const MAX_MEMBROS_DESAFIO = 40;

export type SecoesDesafios = {
  andamento: DesafioResumo[];
  aguardando: DesafioResumo[];
  encerrados: DesafioResumo[];
};

/** Pendente vai para "Aguardando" em qualquer estado; futuro ativo fica em "Em andamento". */
export function separarSecoes(lista: DesafioResumo[]): SecoesDesafios {
  const secoes: SecoesDesafios = { andamento: [], aguardando: [], encerrados: [] };
  for (const d of lista) {
    if (d.my_status === 'pending') secoes.aguardando.push(d);
    else if (d.estado === 'encerrado') secoes.encerrados.push(d);
    else secoes.andamento.push(d);
  }
  // Mais recentes primeiro no histórico.
  secoes.encerrados.sort((a, b) => (a.ends_on < b.ends_on ? 1 : a.ends_on > b.ends_on ? -1 : 0));
  return secoes;
}

function diaMes(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${MESES[m - 1]}`;
}

/** Chip do card do organizador: "N para revisar" (itens, não denúncias); null esconde. */
export function paraRevisarCard(resumo: DesafioResumo): string | null {
  const n = denunciasARevisar(resumo);
  return n > 0 ? `${n} para revisar` : null;
}

/**
 * Linha de apoio do card. Encerrado mostra só "N pessoas" (o limite de vagas não importa mais).
 * `semPosicao`: o card já mostra a posição em destaque, então o subtítulo a omite.
 */
export function subtituloCard(resumo: DesafioResumo, opcoes: { semPosicao?: boolean } = {}): string {
  if (resumo.my_status === 'pending') return 'Pedido enviado · o organizador decide';
  const pessoas =
    resumo.estado === 'encerrado'
      ? `${resumo.members_count} ${resumo.members_count === 1 ? 'pessoa' : 'pessoas'}`
      : `${resumo.members_count}/${MAX_MEMBROS_DESAFIO} pessoas`;
  const rank = resumo.my_rank;

  if (resumo.estado === 'futuro') {
    return `Começa em ${diaMes(resumo.starts_on)} · ${pessoas}`;
  }
  const base = `${rotuloPeriodoDesafio(resumo.starts_on, resumo.ends_on)} · ${pessoas}`;
  if (rank == null || opcoes.semPosicao) return base;
  if (resumo.estado === 'encerrado') {
    return rank === 1 ? `${base} · Campeão` : `${base} · Você terminou em ${rank}º`;
  }
  return `${base} · Você é o ${rank}º hoje`;
}
