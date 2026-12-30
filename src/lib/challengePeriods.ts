/**
 * Calendário dos desafios: dia local no fuso do desafio, limites de
 * Hoje/Semana/Mês/Geral, estado e rótulos. Regra pura (sem react-native/expo).
 * Datas como 'AAAA-MM-DD'; cálculo com Date.UTC para não depender do fuso do aparelho.
 */

import { MESES } from './cardioFormat';

export type PeriodoRanking = 'day' | 'week' | 'month' | 'all';
export type EstadoDesafio = 'futuro' | 'andamento' | 'encerrado';
export type IntervaloDesafio = { starts_on: string; ends_on: string };

export const ROTULO_PERIODO: Record<PeriodoRanking, string> = {
  day: 'Hoje',
  week: 'Semana',
  month: 'Mês',
  all: 'Geral',
};

// Deslocamento fixo em minutos (sem Intl com timeZone, que varia no Hermes).
// São Paulo não tem horário de verão desde 2019.
const DESLOCAMENTO_MIN: Record<string, number> = { 'America/Sao_Paulo': -180 };
// Fuso desconhecido cai em São Paulo (único fuso do MVP).
const DESLOCAMENTO_PADRAO_MIN = -180;

const MS_DIA = 86_400_000;
const MS_MINUTO = 60_000;
const DIAS_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

function partes(iso: string): { a: number; m: number; d: number } {
  const [a, m, d] = iso.split('-').map(Number);
  return { a, m, d };
}

function paraIso(utc: number): string {
  const dt = new Date(utc);
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${mm}-${dd}`;
}

function utcDe(iso: string): number {
  const { a, m, d } = partes(iso);
  return Date.UTC(a, m - 1, d);
}

function somar(iso: string, delta: number): string {
  return paraIso(utcDe(iso) + delta * MS_DIA);
}

const deslocamentoMs = (fuso: string) =>
  (DESLOCAMENTO_MIN[fuso] ?? DESLOCAMENTO_PADRAO_MIN) * MS_MINUTO;

/** Relógio de parede do fuso do desafio, lido pelos getters `getUTC*` do retorno. */
export function relogioNoFuso(instante: Date, fuso: string): Date {
  return new Date(instante.getTime() + deslocamentoMs(fuso));
}

/** Hora local do fuso do desafio (dia 'AAAA-MM-DD') → instante. */
export function instanteNoFuso(
  diaIso: string,
  hora: number,
  minuto: number,
  segundo: number,
  fuso: string,
): Date {
  const { a, m, d } = partes(diaIso);
  return new Date(Date.UTC(a, m - 1, d, hora, minuto, segundo) - deslocamentoMs(fuso));
}

/** Dia 'AAAA-MM-DD' de um instante no fuso do desafio. */
export function diaLocalDoDesafio(instante: Date, fuso: string): string {
  return paraIso(relogioNoFuso(instante, fuso).getTime());
}

export function hojeDoDesafio(fuso: string, agora: Date = new Date()): string {
  return diaLocalDoDesafio(agora, fuso);
}

const maior = (a: string, b: string) => (a > b ? a : b);
const menor = (a: string, b: string) => (a < b ? a : b);

/** Limites do período que contém `refIso`, recortados a starts_on..ends_on. */
export function limitesPeriodo(
  periodo: PeriodoRanking,
  refIso: string,
  desafio: IntervaloDesafio,
): { inicio: string; fim: string } {
  let inicio = refIso;
  let fim = refIso;
  if (periodo === 'week') {
    const dow = new Date(utcDe(refIso)).getUTCDay(); // 0 = domingo
    inicio = somar(refIso, -((dow + 6) % 7)); // segunda
    fim = somar(inicio, 6);
  } else if (periodo === 'month') {
    const { a, m } = partes(refIso);
    inicio = paraIso(Date.UTC(a, m - 1, 1));
    fim = paraIso(Date.UTC(a, m, 0));
  } else if (periodo === 'all') {
    return { inicio: desafio.starts_on, fim: desafio.ends_on };
  }
  return { inicio: maior(inicio, desafio.starts_on), fim: menor(fim, desafio.ends_on) };
}

export function estadoDesafio(desafio: IntervaloDesafio, hojeIso: string): EstadoDesafio {
  if (hojeIso < desafio.starts_on) return 'futuro';
  if (hojeIso > desafio.ends_on) return 'encerrado';
  return 'andamento';
}

/** 'Hoje', 'Ontem' ou 'Quarta, 16 dez'. */
export function rotuloDiaFeed(diaIso: string, hojeIso: string): string {
  const dias = Math.round((utcDe(hojeIso) - utcDe(diaIso)) / MS_DIA);
  if (dias === 0) return 'Hoje';
  if (dias === 1) return 'Ontem';
  const { m, d } = partes(diaIso);
  return `${DIAS_SEMANA[new Date(utcDe(diaIso)).getUTCDay()]}, ${d} ${MESES[m - 1]}`;
}

export type GrupoDia<T> = { dia: string; rotulo: string; itens: T[] };

/** Agrupa por `local_day` mantendo a ordem de chegada (mais recentes primeiro). */
export function agruparPorDia<T extends { local_day: string }>(itens: T[], hojeIso: string): GrupoDia<T>[] {
  const grupos: GrupoDia<T>[] = [];
  for (const item of itens) {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.dia === item.local_day) {
      ultimo.itens.push(item);
    } else {
      grupos.push({ dia: item.local_day, rotulo: rotuloDiaFeed(item.local_day, hojeIso), itens: [item] });
    }
  }
  return grupos;
}

/** '1 a 31 dez', '20 dez a 15 jan', '20 dez' (um dia só). */
export function rotuloPeriodoDesafio(startsOn: string, endsOn: string): string {
  const i = partes(startsOn);
  const f = partes(endsOn);
  if (startsOn === endsOn) return `${i.d} ${MESES[i.m - 1]}`;
  if (i.a === f.a && i.m === f.m) return `${i.d} a ${f.d} ${MESES[f.m - 1]}`;
  return `${i.d} ${MESES[i.m - 1]} a ${f.d} ${MESES[f.m - 1]}`;
}
