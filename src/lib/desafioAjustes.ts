// Ajustes do desafio (spec 2026-12-20-desafios, T14). Lógica pura, sem RN:
// o que o organizador pode editar em cada estado, validação do novo fim, volta do
// detalhe do servidor para o formulário da criação e montagem do payload de
// `update_challenge` (só o que mudou). O servidor continua sendo a barreira.

import {
  DURACAO_MAX_DIAS,
  montarPayloadDesafio,
  type FormDesafio,
} from '@/lib/challengeForm';
import type { FormPersonalizado } from '@/lib/challengeScoring';
import { CAPA_PADRAO, capaValida } from '@/lib/desafioCapas';
import { somarDias } from '@/lib/diaLocal';
import type { DesafioDetalhe, EstadoDesafio, PayloadDesafio } from '@/types/desafios';

const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Parâmetro `p` de `update_challenge`: tudo opcional; descrição `null` limpa o texto. */
export type PayloadEdicao = Partial<Omit<PayloadDesafio, 'description'>> & {
  description?: string | null;
};

/** Pontuação e ajustes do ranking só mudam antes do início (evita recálculo). */
export function podeEditarRegras(estado: EstadoDesafio): boolean {
  return estado === 'futuro';
}

/** Mensagem de erro do novo fim ou null. Só estender, até início + 365 dias. */
export function validarNovoFim(fimAtual: string, inicio: string, novoFim: string): string | null {
  if (!DATA_RE.test(novoFim)) return 'Escolha quando o desafio termina.';
  if (novoFim < fimAtual) return 'O fim só pode ser estendido, não antecipado.';
  if (novoFim > somarDias(inicio, DURACAO_MAX_DIAS)) {
    return `O desafio pode durar até ${DURACAO_MAX_DIAS} dias.`;
  }
  return null;
}

/** Estado do formulário a partir do `challenge_detail` (base da edição). */
export function formDeDetalhe(d: DesafioDetalhe): FormDesafio {
  const personalizado: FormPersonalizado = {
    porLancamento: { ligado: false, pontos: null },
    porAtividade: { ligado: false, regras: {} },
    porTempo: { ligado: false, pontos: null, passoMin: 10 },
    maximoPorDia: null,
  };
  if (d.scoring_preset === 'personalizado') {
    if (d.points_per_entry > 0) personalizado.porLancamento = { ligado: true, pontos: d.points_per_entry };
    if (d.points_per_time > 0) {
      personalizado.porTempo = { ligado: true, pontos: d.points_per_time, passoMin: d.time_step_min ?? 10 };
    }
    const regras: Record<string, number> = {};
    for (const r of d.activity_rules) if (r.points > 0) regras[r.activity_key] = r.points;
    if (Object.keys(regras).length > 0) personalizado.porAtividade = { ligado: true, regras };
    personalizado.maximoPorDia = d.daily_points_cap;
  }
  return {
    capa: capaValida(d.cover_preset ?? CAPA_PADRAO),
    nome: d.name,
    descricao: d.description ?? '',
    inicio: d.starts_on,
    fim: d.ends_on,
    modo: d.scoring_preset,
    personalizado,
    periodo: d.main_period,
    aceitarOutro: d.allow_other,
    janelaDias: d.backlog_days,
    maxPorDia: d.max_entries_per_day,
  };
}

/** Bloco da pontuação. Sempre manda `activity_rules` para não herdar regras antigas. */
function blocoPontuacao(form: FormDesafio): PayloadEdicao {
  const p = montarPayloadDesafio(form);
  const bloco: PayloadEdicao = { scoring_preset: p.scoring_preset, activity_rules: p.activity_rules ?? [] };
  if (form.modo === 'personalizado') {
    bloco.points_per_entry = p.points_per_entry ?? 0;
    bloco.points_per_time = p.points_per_time ?? 0;
    if (p.time_step_min != null) bloco.time_step_min = p.time_step_min;
    if (p.daily_points_cap != null) bloco.daily_points_cap = p.daily_points_cap;
  }
  return bloco;
}

/**
 * Manda só o que mudou. Fora do `futuro`, nunca inclui chave de regra (o servidor
 * recusaria com `desafio_regras_travadas`). Lança se a pontuação personalizada
 * editada for inválida: a tela valida antes, isto é a última barreira.
 */
export function montarPayloadEdicao(
  original: FormDesafio,
  editado: FormDesafio,
  estado: EstadoDesafio,
): PayloadEdicao {
  const payload: PayloadEdicao = {};

  const nome = editado.nome.trim();
  if (nome !== original.nome.trim()) payload.name = nome;

  const descricao = editado.descricao.trim();
  if (descricao !== original.descricao.trim()) payload.description = descricao || null;

  if (editado.capa !== original.capa) payload.cover_preset = editado.capa;
  if (editado.fim !== original.fim) payload.ends_on = editado.fim;

  if (!podeEditarRegras(estado)) return payload;

  if (editado.periodo !== original.periodo) payload.main_period = editado.periodo;
  if (editado.aceitarOutro !== original.aceitarOutro) payload.allow_other = editado.aceitarOutro;
  if (editado.janelaDias !== original.janelaDias) payload.backlog_days = editado.janelaDias;
  if (editado.maxPorDia !== original.maxPorDia) payload.max_entries_per_day = editado.maxPorDia;

  const novo = blocoPontuacao(editado);
  if (JSON.stringify(novo) !== JSON.stringify(blocoPontuacao(original))) Object.assign(payload, novo);
  return payload;
}
