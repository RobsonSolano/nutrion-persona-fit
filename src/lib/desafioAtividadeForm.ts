// Campos do editor de atividade do lançamento ↔ `AtividadeRascunho` (spec
// 2026-12-20-desafios, T30). Lógica pura, sem RN. As regras são as de
// `validarAtividadeCheckin`; aqui só se lê o texto digitado e se diz em qual
// campo está o erro.
import { parseDistanciaKm } from './cardioActivity';
import { MSG_LANCAMENTO, ehOutro, parseCalorias } from './challengeLancamento';
import {
  MSG_CHECKIN,
  formatarDuracao,
  horaDeMinutos,
  minutosDaHora,
  parseHorasMinutos,
  separarHorasMinutos,
  validarAtividadeCheckin,
  type AtividadeRascunho,
} from './desafioCheckin';
import type { AtividadeCatalogo } from '@/types/desafios';

export const MSG_MINUTOS = 'Os minutos vão de 0 a 59.';

export type CamposAtividade = {
  atividade: AtividadeCatalogo | null;
  nomeOutro: string;
  hora: string;
  horas: string;
  minutos: string;
  km: string;
  calorias: string;
};

export type CampoAtividade = 'atividade' | 'nomeOutro' | 'hora' | 'duracao' | 'km' | 'calorias';

export type ResultadoRascunho =
  | { ok: true; rascunho: AtividadeRascunho }
  | { ok: false; campo: CampoAtividade; erro: string };

/** 6500 → "6,5". */
const textoKm = (metros: number) => String(metros / 1000).replace('.', ',');

export function camposDaAtividade(a: AtividadeRascunho | null, horaPadraoMin: number): CamposAtividade {
  return {
    atividade: a?.atividade ?? null,
    nomeOutro: a?.nomeOutro ?? '',
    hora: horaDeMinutos(a?.inicioMin ?? horaPadraoMin),
    ...separarHorasMinutos(a?.duracaoMin ?? null),
    km: a?.distanciaM ? textoKm(a.distanciaM) : '',
    calorias: a?.calorias ? String(a.calorias) : '',
  };
}

const falha = (campo: CampoAtividade, erro: string): ResultadoRascunho => ({ ok: false, campo, erro });

function campoDoErro(erro: string): CampoAtividade {
  switch (erro) {
    case MSG_LANCAMENTO.outroSemNome:
      return 'nomeOutro';
    case MSG_CHECKIN.duracao:
      return 'duracao';
    case MSG_LANCAMENTO.distancia:
    case MSG_LANCAMENTO.velocidade:
      return 'km';
    case MSG_LANCAMENTO.calorias:
      return 'calorias';
    case MSG_LANCAMENTO.hora:
      return 'hora';
    default:
      return 'atividade';
  }
}

/** Campos opcionais que a atividade aceita: a tela mostra e o rascunho lê só estes. */
export function camposAceitos(atividade: AtividadeCatalogo): { km: boolean; calorias: boolean } {
  return { km: atividade.kind === 'dist', calorias: !ehOutro(atividade) };
}

export function montarRascunho(c: CamposAtividade, p: { uid: string; allowOther: boolean }): ResultadoRascunho {
  const { atividade } = c;
  if (!atividade) return falha('atividade', MSG_LANCAMENTO.atividade);
  const outro = ehOutro(atividade);

  const inicioMin = minutosDaHora(c.hora);
  if (inicioMin == null) return falha('hora', MSG_LANCAMENTO.hora);

  if (Number(c.minutos.trim()) > 59) return falha('duracao', MSG_MINUTOS);
  const duracaoMin = parseHorasMinutos(c.horas, c.minutos) ?? NaN;

  // Campo escondido não vale: km só em distância, calorias fora do Outro.
  const aceitos = camposAceitos(atividade);
  const km = aceitos.km ? parseDistanciaKm(c.km) : { metros: null, erro: null };
  if (km.erro) return falha('km', km.erro);
  const calorias = aceitos.calorias ? parseCalorias(c.calorias) : null;
  if (Number.isNaN(calorias)) return falha('calorias', MSG_LANCAMENTO.calorias);

  const rascunho: AtividadeRascunho = {
    uid: p.uid,
    atividade,
    nomeOutro: outro ? c.nomeOutro.trim() : '',
    inicioMin,
    duracaoMin,
    distanciaM: km.metros || null,
    calorias: calorias || null,
  };
  const erro = validarAtividadeCheckin(rascunho, p.allowOther);
  return erro ? falha(campoDoErro(erro), erro) : { ok: true, rascunho };
}

/** Segunda linha da atividade na lista: "22:00 · 1 h · 4 km · 300 kcal". */
export function resumoAtividade(a: AtividadeRascunho): string {
  const partes = [horaDeMinutos(a.inicioMin), formatarDuracao(a.duracaoMin)];
  if (a.distanciaM) partes.push(`${textoKm(a.distanciaM)} km`);
  if (a.calorias) partes.push(`${a.calorias} kcal`);
  return partes.join(' · ');
}
