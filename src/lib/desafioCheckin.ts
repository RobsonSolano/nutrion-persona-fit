// Lançamento com várias atividades (spec 2026-12-20-desafios, T25). Lógica pura, sem RN.
//
// Os limites e as mensagens antecipam `add_challenge_checkin`; quem decide e
// calcula os pontos é o servidor. `inicioMin` = minutos desde 00:00 do dia do
// lançamento, no fuso do aparelho.
import { montarInicio, parseHora } from './cardioActivity';
import { dois } from './cardioFormat';
import {
  DURACAO_MAX,
  DURACAO_MIN,
  ehOutro,
  MSG_LANCAMENTO,
  TITULO_MAX,
  validarLancamento,
} from './challengeLancamento';
import type { MetaFoto } from './desafioDataFoto';
import type { CheckinPontuavel, TipoAtividade } from './challengeScoring';
import type { AtividadeCatalogo, AtividadeCheckinPayload, PayloadCheckin } from '@/types/desafios';

export const MAX_ATIVIDADES = 5;
export const ATIVIDADE_MIN_MIN = DURACAO_MIN;
export const ATIVIDADE_MAX_MIN = DURACAO_MAX;
export const TOTAL_MIN_MIN = 1;
export const TOTAL_MAX_MIN = 600;

export const MSG_CHECKIN = {
  semTitulo: 'Dê um título ao lançamento.',
  semAtividade: 'Adicione pelo menos uma atividade.',
  maxAtividades: `Você pode lançar até ${MAX_ATIVIDADES} atividades.`,
  semTotal: 'Informe o tempo total.',
  duracao: `A duração vai de ${formatarDuracao(ATIVIDADE_MIN_MIN)} a ${formatarDuracao(ATIVIDADE_MAX_MIN)}.`,
  total: `O tempo total vai de ${formatarDuracao(TOTAL_MIN_MIN)} a ${formatarDuracao(TOTAL_MAX_MIN)}.`,
} as const;

export type AtividadeRascunho = {
  uid: string;
  atividade: AtividadeCatalogo;
  nomeOutro: string;
  inicioMin: number;
  duracaoMin: number;
  distanciaM: number | null;
  calorias: number | null;
};

// -------------------------------------------------------- horas e minutos

/** Campos "Horas" e "Minutos" → total em minutos; vazios = null; inválido = NaN. */
export function parseHorasMinutos(horas: string, minutos: string): number | null {
  const h = horas.trim();
  const m = minutos.trim();
  if (!h && !m) return null;
  if (!/^\d*$/.test(h) || !/^\d*$/.test(m) || Number(m) > 59) return NaN;
  return Number(h) * 60 + Number(m);
}

/** Valor dos dois campos a partir do total em minutos. */
export function separarHorasMinutos(min: number | null): { horas: string; minutos: string } {
  if (min == null || !Number.isFinite(min)) return { horas: '', minutos: '' };
  return { horas: String(Math.floor(min / 60)), minutos: String(min % 60) };
}

/** "30 min", "1 h", "1 h 30". */
export function formatarDuracao(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${dois(m)}`;
}

/** 1320 → "22:00". */
export function horaDeMinutos(min: number): string {
  return `${dois(Math.floor(min / 60))}:${dois(min % 60)}`;
}

/** Minutos desde 00:00 do instante, no fuso do aparelho (0 a 1439). */
export function minutosDoDia(data: Date): number {
  return data.getHours() * 60 + data.getMinutes();
}

/** "22:00" → 1320; texto que não é hora → null. */
export function minutosDaHora(texto: string): number | null {
  const h = parseHora(texto);
  return h ? h.horas * 60 + h.minutos : null;
}

// ----------------------------------------------------------- início e total

export type CabecalhoLancamento = {
  inicioMin: number | null;
  totalMin: number | null;
  inicioManual: boolean;
  totalManual: boolean;
};

export function cabecalhoInicial(): CabecalhoLancamento {
  return { inicioMin: null, totalMin: null, inicioManual: false, totalManual: false };
}

/** Início = a atividade mais cedo; total = soma das durações. */
export function calcularInicioETotal(atividades: AtividadeRascunho[]): {
  inicioMin: number | null;
  totalMin: number | null;
} {
  if (atividades.length === 0) return { inicioMin: null, totalMin: null };
  return {
    inicioMin: Math.min(...atividades.map((a) => a.inicioMin)),
    totalMin: atividades.reduce((s, a) => s + a.duracaoMin, 0),
  };
}

/** Recalcula só o que a pessoa não editou à mão. */
export function aplicarAtividades(cab: CabecalhoLancamento, atividades: AtividadeRascunho[]): CabecalhoLancamento {
  const auto = calcularInicioETotal(atividades);
  return {
    ...cab,
    inicioMin: cab.inicioManual ? cab.inicioMin : auto.inicioMin,
    totalMin: cab.totalManual ? cab.totalMin : auto.totalMin,
  };
}

export function editarInicio(cab: CabecalhoLancamento, min: number | null): CabecalhoLancamento {
  return { ...cab, inicioMin: min, inicioManual: true };
}

export function editarTotal(cab: CabecalhoLancamento, min: number | null): CabecalhoLancamento {
  return { ...cab, totalMin: min, totalManual: true };
}

/** "Recalcular": início e total voltam ao automático. */
export function recalcular(cab: CabecalhoLancamento, atividades: AtividadeRascunho[]): CabecalhoLancamento {
  return aplicarAtividades({ ...cab, inicioManual: false, totalManual: false }, atividades);
}

// -------------------------------------------------------------- validação

const ehMinutoDoDia = (min: number | null): min is number => min != null && Number.isInteger(min) && min >= 0 && min < 24 * 60;

/** Mesmas regras por atividade do servidor. Devolve a mensagem ou null. */
export function validarAtividadeCheckin(a: AtividadeRascunho, allowOther: boolean): string | null {
  if (!ehMinutoDoDia(a.inicioMin)) return MSG_LANCAMENTO.hora;
  const erro = validarLancamento({
    atividade: a.atividade,
    duration_min: a.duracaoMin,
    distance_m: a.distanciaM,
    calories: a.calorias,
    titulo: '',
    nomeOutro: a.nomeOutro,
    allowOther,
  });
  return erro === MSG_LANCAMENTO.duracao ? MSG_CHECKIN.duracao : erro;
}

export type PendenciasCheckin = { titulo?: string; atividades?: string; total?: string };

/** O que falta para habilitar "Lançar"; objeto vazio = pode. */
export function pendenciasCheckin(p: {
  titulo: string;
  atividades: AtividadeRascunho[];
  totalMin: number | null;
}): PendenciasCheckin {
  const faltas: PendenciasCheckin = {};
  if (!p.titulo.trim()) faltas.titulo = MSG_CHECKIN.semTitulo;
  if (p.atividades.length === 0) faltas.atividades = MSG_CHECKIN.semAtividade;
  if (!p.totalMin) faltas.total = MSG_CHECKIN.semTotal;
  return faltas;
}

export type CamposTocados = Partial<Record<keyof PendenciasCheckin, boolean>>;

/** Erro só aparece no campo já mexido, ou em todos depois de tentar lançar. */
export function errosVisiveis(erros: PendenciasCheckin, tocados: CamposTocados, tentou: boolean): PendenciasCheckin {
  if (tentou) return erros;
  const campos = Object.keys(erros) as (keyof PendenciasCheckin)[];
  return Object.fromEntries(campos.filter((c) => tocados[c]).map((c) => [c, erros[c]]));
}

/** Início sugerido para a próxima atividade: o fim da última, sem passar das 23:59. */
export function horaSugeridaAtividade(atividades: AtividadeRascunho[], semAtividadesMin: number): number {
  const ultima = atividades[atividades.length - 1];
  return ultima ? Math.min(ultima.inicioMin + ultima.duracaoMin, 24 * 60 - 1) : semAtividadesMin;
}

/** Dia 'AAAA-MM-DD' + minutos desde 00:00, no fuso do aparelho. */
const instante = (dia: string, min: number) => montarInicio(dia, { horas: Math.floor(min / 60), minutos: min % 60 });

/** Folga igual à da tela atual para o "ainda não chegou". */
const FOLGA_FUTURO_MS = 60_000;

/** Validação completa antes de enviar. Devolve a primeira mensagem ou null. */
export function validarCheckin(p: {
  titulo: string;
  /** Dia do lançamento, 'AAAA-MM-DD'. */
  dia: string;
  inicioMin: number | null;
  totalMin: number | null;
  atividades: AtividadeRascunho[];
  allowOther: boolean;
  agora?: Date;
}): string | null {
  const titulo = p.titulo.trim();
  if (!titulo) return MSG_CHECKIN.semTitulo;
  if (titulo.length > TITULO_MAX) return MSG_LANCAMENTO.titulo;

  if (p.atividades.length === 0) return MSG_CHECKIN.semAtividade;
  if (p.atividades.length > MAX_ATIVIDADES) return MSG_CHECKIN.maxAtividades;
  for (const a of p.atividades) {
    const erro = validarAtividadeCheckin(a, p.allowOther);
    if (erro) return erro;
  }

  const total = p.totalMin;
  if (total == null || !Number.isInteger(total) || total < TOTAL_MIN_MIN || total > TOTAL_MAX_MIN) {
    return MSG_CHECKIN.total;
  }

  if (!ehMinutoDoDia(p.inicioMin)) return MSG_LANCAMENTO.hora;
  const limite = (p.agora ?? new Date()).getTime() + FOLGA_FUTURO_MS;
  const inicios = [p.inicioMin, ...p.atividades.map((a) => a.inicioMin)];
  if (inicios.some((min) => instante(p.dia, min).getTime() > limite)) return MSG_LANCAMENTO.futuro;
  return null;
}

// ---------------------------------------------------------------- payload

/** O que o lançamento novo e a edição enviam igual (tudo menos os ids). */
export function montarCamposCheckin(f: {
  titulo: string;
  dia: string;
  inicioMin: number;
  totalMin: number;
  atividades: AtividadeRascunho[];
  /** Data e nome lidos na escolha da foto (DS-73). */
  foto?: MetaFoto;
}): Omit<PayloadCheckin, 'challenge_id' | 'entry_id' | 'checkin_id'> {
  const { takenAt, nomeOriginal } = f.foto ?? {};
  return {
    title: f.titulo.trim(),
    started_at: instante(f.dia, f.inicioMin).toISOString(),
    total_minutes: f.totalMin,
    activities: f.atividades.map((a) => {
      const item: AtividadeCheckinPayload = {
        activity_key: a.atividade.key,
        started_at: instante(f.dia, a.inicioMin).toISOString(),
        duration_min: a.duracaoMin,
      };
      const outro = ehOutro(a.atividade);
      if (outro) item.activity_label = a.nomeOutro.trim();
      if (a.atividade.kind === 'dist' && a.distanciaM != null && a.distanciaM > 0) {
        item.distance_m = Math.round(a.distanciaM);
      }
      if (!outro && a.calorias != null && a.calorias > 0) item.calories = Math.round(a.calorias);
      return item;
    }),
    ...(takenAt ? { photo_taken_at: takenAt } : {}),
    ...(nomeOriginal ? { photo_original_name: nomeOriginal } : {}),
  };
}

/** JSON de `add_challenge_checkin`. Chamar só depois de `validarCheckin`. */
export function montarPayloadCheckin(
  f: Parameters<typeof montarCamposCheckin>[0] & {
    challengeId: string;
    entryId: string;
    checkinId: string;
  },
): PayloadCheckin {
  return {
    challenge_id: f.challengeId,
    entry_id: f.entryId,
    checkin_id: f.checkinId,
    ...montarCamposCheckin(f),
  };
}

/** Formulário → entrada da prévia de pontos (`explicarPontosCheckin`). */
export function paraPontuacao(totalMin: number | null, atividades: AtividadeRascunho[]): CheckinPontuavel {
  return {
    total_minutes: totalMin != null && Number.isFinite(totalMin) ? totalMin : 0,
    atividades: atividades.map((a) => ({
      activity_key: a.atividade.key,
      kind: a.atividade.kind as TipoAtividade,
      distance_m: a.distanciaM,
      calories: a.calorias,
      rotulo: a.atividade.label.toLowerCase(),
    })),
  };
}
