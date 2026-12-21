// Formulário de criar desafio (spec 2026-12-20-desafios, T09). Lógica pura, sem RN:
// estado inicial, validação por passo e montagem do payload de `create_challenge`.
// Os limites espelham os do servidor; o servidor continua sendo a barreira.
// Quem precisa de "hoje" recebe por parâmetro (nada de relógio aqui dentro).

import { CAPA_PADRAO, type CapaPreset } from '@/lib/desafioCapas';
import {
  MODOS_PRONTOS,
  regraDoModo,
  validarPersonalizado,
  type FormPersonalizado,
  type ModoPontuacao,
  type ModoPronto,
  type RegraPontuacao,
} from '@/lib/challengeScoring';
import { somarDias } from '@/lib/diaLocal';
import type { PayloadDesafio, PeriodoRanking } from '@/types/desafios';

export const NOME_MIN = 3;
export const NOME_MAX = 40;
export const DESCRICAO_MAX = 280;
export const INICIO_MAX_DIAS = 60;
export const DURACAO_MAX_DIAS = 365;
export const JANELA_MIN = 0;
export const JANELA_MAX = 7;
export const LANCAMENTOS_DIA_MIN = 1;
export const LANCAMENTOS_DIA_MAX = 10;

export type FormDesafio = {
  capa: CapaPreset;
  nome: string;
  descricao: string;
  /** 'AAAA-MM-DD'. */
  inicio: string;
  /** 'AAAA-MM-DD'; '' enquanto não escolhido. */
  fim: string;
  modo: ModoPontuacao;
  personalizado: FormPersonalizado;
  periodo: PeriodoRanking;
  aceitarOutro: boolean;
  janelaDias: number;
  maxPorDia: number;
};

export function personalizadoVazio(): FormPersonalizado {
  return {
    porLancamento: { ligado: false, pontos: null },
    porAtividade: { ligado: false, regras: {} },
    porTempo: { ligado: false, pontos: null, passoMin: 10 },
    maximoPorDia: null,
  };
}

export function estadoInicialDesafio(hoje: string): FormDesafio {
  return {
    capa: CAPA_PADRAO,
    nome: '',
    descricao: '',
    inicio: hoje,
    fim: '',
    modo: 'presenca',
    personalizado: personalizadoVazio(),
    periodo: 'day',
    aceitarOutro: true,
    janelaDias: 1,
    maxPorDia: 3,
  };
}

export type ErrosPasso1 = { nome?: string; descricao?: string; inicio?: string; fim?: string };
export type ErrosPasso3 = { janelaDias?: string; maxPorDia?: string };

const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;

export function validarPasso1(form: FormDesafio, hoje: string): ErrosPasso1 {
  const erros: ErrosPasso1 = {};
  const nome = form.nome.trim();
  if (nome.length < NOME_MIN || nome.length > NOME_MAX) {
    erros.nome = `O nome deve ter de ${NOME_MIN} a ${NOME_MAX} caracteres.`;
  }
  if (form.descricao.trim().length > DESCRICAO_MAX) {
    erros.descricao = `A descrição pode ter até ${DESCRICAO_MAX} caracteres.`;
  }

  const inicioOk = DATA_RE.test(form.inicio);
  if (!inicioOk || form.inicio < hoje) {
    erros.inicio = 'O início deve ser hoje ou depois.';
  } else if (form.inicio > somarDias(hoje, INICIO_MAX_DIAS)) {
    erros.inicio = `O início pode ser em até ${INICIO_MAX_DIAS} dias.`;
  }

  if (!DATA_RE.test(form.fim)) {
    erros.fim = 'Escolha quando o desafio termina.';
  } else if (inicioOk && form.fim < form.inicio) {
    erros.fim = 'O fim não pode ser antes do início.';
  } else if (inicioOk && form.fim > somarDias(form.inicio, DURACAO_MAX_DIAS)) {
    erros.fim = `O desafio pode durar até ${DURACAO_MAX_DIAS} dias.`;
  }
  return erros;
}

/** Mensagem de erro do passo 2 ou null. Só o Personalizado pode falhar. */
export function validarPasso2(form: FormDesafio): string | null {
  if (form.modo !== 'personalizado') return null;
  const r = validarPersonalizado(form.personalizado);
  return r.ok ? null : r.mensagem;
}

const ehInteiro = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

export function validarPasso3(form: FormDesafio): ErrosPasso3 {
  const erros: ErrosPasso3 = {};
  if (!ehInteiro(form.janelaDias) || form.janelaDias < JANELA_MIN || form.janelaDias > JANELA_MAX) {
    erros.janelaDias = `A janela vai de ${JANELA_MIN} a ${JANELA_MAX} dias.`;
  }
  if (
    !ehInteiro(form.maxPorDia) ||
    form.maxPorDia < LANCAMENTOS_DIA_MIN ||
    form.maxPorDia > LANCAMENTOS_DIA_MAX
  ) {
    erros.maxPorDia = `O máximo vai de ${LANCAMENTOS_DIA_MIN} a ${LANCAMENTOS_DIA_MAX} lançamentos por dia.`;
  }
  return erros;
}

/** Regra para a prévia; null quando o Personalizado ainda está inválido. */
export function regraDoForm(form: FormDesafio): RegraPontuacao | null {
  if (form.modo !== 'personalizado') return regraDoModo(form.modo);
  const r = validarPersonalizado(form.personalizado);
  return r.ok ? r.regra : null;
}

/**
 * Parâmetro `p` de `create_challenge`. Modo pronto manda só `scoring_preset`
 * (o servidor preenche). Personalizado manda as formas ligadas; forma desligada
 * vai como 0 / sem passo / sem `activity_rules`. Lança se o Personalizado for
 * inválido: a tela valida antes, isto é a última barreira.
 */
export function montarPayloadDesafio(form: FormDesafio): PayloadDesafio {
  const payload: PayloadDesafio = {
    name: form.nome.trim(),
    cover_preset: form.capa,
    starts_on: form.inicio,
    ends_on: form.fim,
    scoring_preset: form.modo,
    main_period: form.periodo,
    allow_other: form.aceitarOutro,
    backlog_days: form.janelaDias,
    max_entries_per_day: form.maxPorDia,
  };
  const descricao = form.descricao.trim();
  if (descricao) payload.description = descricao;

  if (form.modo === 'personalizado') {
    const r = validarPersonalizado(form.personalizado);
    if (!r.ok) throw new Error(r.mensagem);
    const { regra } = r;
    payload.points_per_entry = regra.points_per_entry;
    payload.points_per_time = regra.points_per_time;
    if (regra.time_step_min != null) payload.time_step_min = regra.time_step_min;
    if (regra.daily_points_cap != null) payload.daily_points_cap = regra.daily_points_cap;
    if (form.personalizado.porAtividade.ligado) {
      payload.activity_rules = Object.entries(regra.activity_rules).map(([activity_key, points]) => ({
        activity_key,
        points,
      }));
    }
  }
  return payload;
}

/** Uma linha com a regra e o teto do modo pronto (lida de MODOS_PRONTOS, sem duplicar números). */
export function descricaoModoPronto(modo: ModoPronto): string {
  const r = MODOS_PRONTOS[modo];
  const regra =
    r.points_per_entry > 0
      ? `${r.points_per_entry} pts por lançamento`
      : r.points_per_time > 0
        ? `${r.points_per_time} pts a cada ${r.time_step_min} min`
        : r.points_per_100kcal > 0
          ? `${r.points_per_100kcal} pts a cada 100 kcal`
          : `${r.points_per_km} pts por km`;
  const teto = r.daily_points_cap == null ? 'sem teto por dia' : `teto de ${r.daily_points_cap} pts por dia`;
  return `${regra} · ${teto}`;
}
