// Lançamento manual de cárdio (spec 2026-12-19-cardio, CA-01..CA-03). Lógica pura
// → testável sem RN: catálogo de modalidades, estimativa de calorias, leitura
// dos campos digitados, validação e montagem do payload da RPC
// `log_cardio_activity`.
//
// Os limites e os tetos de velocidade espelham a RPC do servidor (migration do
// cárdio): se mudar um aqui, mude lá, senão o cliente aceita o que o servidor
// recusa (ou o contrário). O servidor é a barreira de verdade; esta validação
// só poupa a ida e volta e dá mensagem na hora.
//
// Funções que dependem do relógio recebem `agora` por parâmetro.

import { distanciaSalvaM, movimentoSalvoS } from '@/lib/cardioMedias';
import { MAX_CADENCIA_SPM, MAX_PASSOS, type CadenciaSalva } from '@/lib/cardioCadencia';
import {
  formatDistanciaKm,
  quandoFoiIso,
  resumoCardio,
  valido,
  virgula,
  type CardioSplit,
} from '@/lib/cardioFormat';
import { formatDuracao } from '@/lib/cardioMetrics';
import type { Bbox } from '@/lib/polyline';
import { diaLocalIso } from '@/lib/diaLocal';

export type CardioActivityType =
  | 'corrida'
  | 'caminhada'
  | 'bike'
  | 'esteira'
  | 'bike_ergometrica'
  | 'eliptico'
  | 'remo'
  | 'outro';

export type CardioSource = 'manual' | 'gps';
export type CaloriesSource = 'estimated' | 'user';

export type Modalidade = {
  tipo: CardioActivityType;
  rotulo: string;
  /** Aceita gravação por GPS (só ao ar livre). */
  gps: boolean;
  /** false só em "outro": distância não faz sentido e é recusada. */
  temDistancia: boolean;
  /** RPM só na bike ergométrica. */
  temRpm: boolean;
  /** Bikes mostram km/h em vez de ritmo (min/km). */
  usaKmh: boolean;
  /** Passos/min (pedômetro) só em corrida e caminhada. */
  temCadencia: boolean;
  /** MET do Compendium. */
  met: number;
  /** Velocidade média máxima aceita, em m/s. null = não aceita distância. */
  tetoVelocidadeMps: number | null;
};

export const CARDIO_MODALIDADES: readonly Modalidade[] = [
  { tipo: 'corrida', rotulo: 'Corrida', gps: true, temDistancia: true, temRpm: false, usaKmh: false, temCadencia: true, met: 9.8, tetoVelocidadeMps: 8 },
  { tipo: 'caminhada', rotulo: 'Caminhada', gps: true, temDistancia: true, temRpm: false, usaKmh: false, temCadencia: true, met: 3.5, tetoVelocidadeMps: 4 },
  { tipo: 'bike', rotulo: 'Bike', gps: true, temDistancia: true, temRpm: false, usaKmh: true, temCadencia: false, met: 8.0, tetoVelocidadeMps: 25 },
  { tipo: 'esteira', rotulo: 'Esteira', gps: false, temDistancia: true, temRpm: false, usaKmh: false, temCadencia: false, met: 9.0, tetoVelocidadeMps: 8 },
  { tipo: 'bike_ergometrica', rotulo: 'Bike ergométrica', gps: false, temDistancia: true, temRpm: true, usaKmh: true, temCadencia: false, met: 6.8, tetoVelocidadeMps: 25 },
  { tipo: 'eliptico', rotulo: 'Elíptico', gps: false, temDistancia: true, temRpm: false, usaKmh: false, temCadencia: false, met: 5.0, tetoVelocidadeMps: 8 },
  { tipo: 'remo', rotulo: 'Remo ergômetro', gps: false, temDistancia: true, temRpm: false, usaKmh: false, temCadencia: false, met: 7.0, tetoVelocidadeMps: 7 },
  { tipo: 'outro', rotulo: 'Outro', gps: false, temDistancia: false, temRpm: false, usaKmh: false, temCadencia: false, met: 5.0, tetoVelocidadeMps: null },
];

/** Única consulta ao catálogo; tipo desconhecido (dado antigo/futuro) → undefined. */
function acharModalidade(tipo: string): Modalidade | undefined {
  return CARDIO_MODALIDADES.find((m) => m.tipo === tipo);
}

/** Tipo já validado (CardioActivityType): o catálogo cobre todos. */
export function modalidade(tipo: CardioActivityType): Modalidade {
  return acharModalidade(tipo) as Modalidade;
}

/** Param de rota (string solta) → tipo do catálogo, ou null se não existir. */
export function tipoDoParametro(p: string | string[] | undefined): CardioActivityType | null {
  return typeof p === 'string' ? (acharModalidade(p)?.tipo ?? null) : null;
}

/** Rótulo para exibição; chave desconhecida (dado antigo/futuro) vira "Cárdio". */
export function rotuloModalidade(tipo: string): string {
  return acharModalidade(tipo)?.rotulo ?? 'Cárdio';
}

/** "Último: Corrida · 6,50 km · Hoje · 07:30" ou "Nenhum cárdio registrado". */
export function subtituloUltimoCardio(
  c: { activity_type: string; distance_m: number | null; started_at: string } | null | undefined,
  agora: Date,
): string {
  if (!c) return 'Nenhum cárdio registrado';
  const partes = [
    rotuloModalidade(c.activity_type),
    resumoCardio({ distance_m: c.distance_m }),
    quandoFoiIso(c.started_at, agora),
  ].filter(Boolean);
  return `Último: ${partes.join(' · ')}`;
}

// ---------------------------------------------------------------- limites

export const MAX_DISTANCIA_M = 1_000_000;
export const MAX_RPM = 300;
export const MAX_ELAPSED_S = 24 * 3600;
export const MAX_CALORIAS = 20000;
/** Tolerância de relógio entre aparelho e servidor para "início no futuro". */
export const TOLERANCIA_FUTURO_MS = 5 * 60 * 1000;

export const PESO_PADRAO_KG = 70;

// --------------------------------------------------------------- calorias

export type EstimativaCalorias = {
  kcal: number;
  pesoUsadoKg: number;
  pesoPadrao: boolean;
  metodo: 'acsm' | 'met';
};

/**
 * Calorias estimadas. Corrida e caminhada com distância usam a equação do ACSM
 * (VO2 pela velocidade em m/min); as demais, ou sem distância, o MET fixo.
 * kcal = MET × peso × horas.
 */
export function estimarCalorias(p: {
  tipo: CardioActivityType;
  elapsedS: number;
  distanceM: number | null | undefined;
  pesoKg: number | null | undefined;
}): EstimativaCalorias {
  const peso = p.pesoKg;
  const pesoValido = valido(peso) && peso > 0;
  const pesoUsadoKg = pesoValido ? peso : PESO_PADRAO_KG;
  const horas = Math.max(0, p.elapsedS) / 3600;

  const distancia = p.distanceM ?? 0;
  const acsm =
    (p.tipo === 'corrida' || p.tipo === 'caminhada') &&
    distancia > 0 &&
    p.elapsedS > 0;

  let met: number;
  if (acsm) {
    const vMetrosPorMin = distancia / (p.elapsedS / 60);
    const coef = p.tipo === 'corrida' ? 0.2 : 0.1;
    met = (coef * vMetrosPorMin + 3.5) / 3.5;
  } else {
    met = modalidade(p.tipo).met;
  }

  return {
    kcal: Math.round(met * pesoUsadoKg * horas),
    pesoUsadoKg,
    pesoPadrao: !pesoValido,
    metodo: acsm ? 'acsm' : 'met',
  };
}

/** Uma casa decimal, sem ",0": 70 → "70", 70.5 → "70,5". */
function numeroPtBr(v: number): string {
  return virgula(v, 1).replace(/,0$/, '');
}

/** Texto de apoio sob o campo de calorias. */
export function notaEstimativa(r: EstimativaCalorias): string {
  return r.pesoPadrao
    ? `estimado com ${PESO_PADRAO_KG} kg`
    : `estimado com ${numeroPtBr(r.pesoUsadoKg)} kg do perfil`;
}

// ------------------------------------------------------- campos digitados

/** Distância digitada em km ("6,5", "6.5", "10") → metros inteiros. */
export function parseDistanciaKm(texto: string): {
  metros: number | null;
  erro: string | null;
} {
  const t = texto.trim();
  if (!t) return { metros: null, erro: null };
  if (!/^\d+([.,]\d+)?$/.test(t)) {
    return { metros: null, erro: 'Distância inválida. Use só números, como 6,5.' };
  }
  return { metros: Math.round(Number(t.replace(',', '.')) * 1000), erro: null };
}

/** "7:30" / "07:30" → { horas, minutos }; fora de 00:00..23:59 → null. */
export function parseHora(texto: string): { horas: number; minutos: number } | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(texto.trim());
  if (!m) return null;
  const horas = Number(m[1]);
  const minutos = Number(m[2]);
  if (horas > 23 || minutos > 59) return null;
  return { horas, minutos };
}

/** Dia 'AAAA-MM-DD' + hora → Date no fuso local do aparelho. */
export function montarInicio(
  diaIso: string,
  hora: { horas: number; minutos: number },
): Date {
  const [a, m, d] = diaIso.split('-').map(Number);
  return new Date(a, m - 1, d, hora.horas, hora.minutos, 0, 0);
}

// -------------------------------------------------------------- validação

export type FormManual = {
  tipo: CardioActivityType;
  inicio: Date;
  elapsedS: number;
  distanciaM: number | null;
  rpm: number | null;
  /** kcal final do campo (estimado ou editado); null = sem calorias. */
  calorias: number | null;
  notas: string;
};

/**
 * Mensagens do cárdio. Fonte única: `friendlyError` usa as chaves `tipo`,
 * `origem`, `duracaoServidor`, `distancia`, `velocidade`, `rpm`, `calorias` e
 * `futuro` para traduzir os códigos da RPC. `origem` e `duracaoServidor` só
 * chegam do servidor; a validação local não as devolve.
 */
export const MSG_CARDIO = {
  tipo: 'Escolha uma modalidade válida.',
  origem: 'Não foi possível identificar a origem do lançamento. Tente de novo.',
  duracaoVazia: 'Informe a duração.',
  duracaoMax: 'A duração máxima é de 24 horas.',
  duracaoServidor: 'A duração precisa ser maior que zero e ter no máximo 24 horas.',
  distancia: 'Distância inválida.',
  distanciaMax: 'A distância máxima é de 1.000 km.',
  velocidade: 'Essa distância não combina com o tempo informado. Confira os números.',
  rpm: 'RPM inválido.',
  calorias: 'Calorias inválidas.',
  futuro: 'A data e a hora não podem estar no futuro.',
  tempoMovimento: 'O tempo em movimento não combina com a duração total.',
  rota: 'Não foi possível ler o trajeto gravado. Tente salvar de novo.',
  parciais: 'As parciais por km vieram inválidas. Tente salvar de novo.',
} as const;

/**
 * Limite de sanidade (m/s) da velocidade média no GPS, igual para todas as
 * modalidades. Espelha a RPC log_cardio_activity.
 */
export const MAX_VELOCIDADE_GPS_MPS = 50;

function velocidadeAcimaDoTeto(distanciaM: number, elapsedS: number, tetoMps: number): boolean {
  return elapsedS > 0 && distanciaM / elapsedS > tetoMps;
}

/** O teto por modalidade só vale no manual; o GPS já vem filtrado, aqui só o limite de sanidade. */
export function validarPayloadGps(
  p: Pick<PayloadCardioGps, 'distance_m' | 'elapsed_s'>,
): string | null {
  if (p.distance_m != null && velocidadeAcimaDoTeto(p.distance_m, p.elapsed_s, MAX_VELOCIDADE_GPS_MPS)) {
    return MSG_CARDIO.velocidade;
  }
  return null;
}

/** Mesmas regras e limites da RPC. Devolve a mensagem ou null se estiver ok. */
export function validarLancamentoManual(
  f: FormManual,
  agora: Date,
): string | null {
  const mod = acharModalidade(f.tipo);
  if (!mod) return MSG_CARDIO.tipo;

  if (!Number.isFinite(f.elapsedS) || f.elapsedS <= 0) return MSG_CARDIO.duracaoVazia;
  if (f.elapsedS > MAX_ELAPSED_S) return MSG_CARDIO.duracaoMax;

  const d = f.distanciaM;
  if (d != null) {
    if (!Number.isFinite(d) || d < 0) return MSG_CARDIO.distancia;
    if (d > MAX_DISTANCIA_M) return MSG_CARDIO.distanciaMax;
    if (!mod.temDistancia && d > 0) return MSG_CARDIO.distancia;
    if (
      mod.tetoVelocidadeMps != null &&
      velocidadeAcimaDoTeto(d, f.elapsedS, mod.tetoVelocidadeMps)
    ) {
      return MSG_CARDIO.velocidade;
    }
  }

  if (f.rpm != null) {
    if (!mod.temRpm || !Number.isFinite(f.rpm) || f.rpm < 0 || f.rpm > MAX_RPM) {
      return MSG_CARDIO.rpm;
    }
  }

  if (f.calorias != null) {
    if (!Number.isFinite(f.calorias) || f.calorias < 0 || f.calorias > MAX_CALORIAS) {
      return MSG_CARDIO.calorias;
    }
  }

  if (f.inicio.getTime() > agora.getTime() + TOLERANCIA_FUTURO_MS) {
    return MSG_CARDIO.futuro;
  }
  return null;
}

// ---------------------------------------------------------------- payload

export type PayloadCardioManual = {
  client_id: string;
  activity_type: CardioActivityType;
  source: 'manual';
  started_at: string;
  day: string;
  elapsed_s: number;
  distance_m: number | null;
  calories_kcal: number | null;
  calories_source: CaloriesSource | null;
  avg_rpm: number | null;
  notes: string | null;
  routine_name: string;
  device_platform: 'ios' | 'android';
  app_version: string | null;
};

/** "Corrida · 6,50 km" (com distância) ou "Elíptico · 40 min" (sem). */
export function nomeDoLancamento(
  mod: Modalidade,
  distanciaM: number | null,
  elapsedS: number,
): string {
  if (distanciaM != null && distanciaM > 0) {
    return `${mod.rotulo} · ${formatDistanciaKm(distanciaM)}`;
  }
  return `${mod.rotulo} · ${formatDuracao(Math.max(1, Math.round(elapsedS / 60)))}`;
}

/** Campos que os dois montadores (manual e GPS) normalizam do mesmo jeito. */
function camposComuns(i: {
  clientId: string;
  tipo: CardioActivityType;
  inicio: Date;
  calorias: number | null;
  notas: string;
  devicePlatform: 'ios' | 'android';
  appVersion: string | null;
}) {
  return {
    client_id: i.clientId,
    activity_type: i.tipo,
    started_at: i.inicio.toISOString(),
    day: diaLocalIso(i.inicio),
    calories_kcal: i.calorias == null ? null : Math.round(i.calorias),
    notes: i.notas.trim() || null,
    device_platform: i.devicePlatform,
    app_version: i.appVersion,
  };
}

export type PayloadCardioGps = Omit<PayloadCardioManual, 'source' | 'avg_rpm'> & {
  source: 'gps';
  avg_rpm: null;
  moving_s: number;
  max_speed_mps: number | null;
  elevation_gain_m: null;
  route_polyline: string | null;
  route_bbox: Bbox | null;
  /** Onde começa cada trecho da polyline a partir do 2º (pausa, buraco de GPS). Só vai se houver. */
  route_breaks?: number[];
  start_lat: number | null;
  start_lng: number | null;
  splits: CardioSplit[];
  gps_quality: { points: number; discarded: number; avg_accuracy_m: number | null } | null;
  steps: number | null;
  avg_cadence_spm: number | null;
};

/** Monta o `p` da RPC para uma gravação por GPS. Recebe números prontos. */
export function montarPayloadGps(i: {
  clientId: string;
  tipo: CardioActivityType;
  inicio: Date;
  elapsedS: number;
  movingS: number;
  distanciaM: number;
  maxVelocidadeMps: number | null;
  calorias: number | null;
  rota: { polyline: string; bbox: Bbox; startLat: number; startLng: number; quebras?: number[] } | null;
  splits: CardioSplit[];
  qualidade: PayloadCardioGps['gps_quality'];
  notas: string;
  devicePlatform: 'ios' | 'android';
  appVersion: string | null;
  cadencia?: CadenciaSalva | null;
}): PayloadCardioGps {
  const mod = acharModalidade(i.tipo);
  if (!mod || !mod.gps) throw new Error('cardio_origem_invalida');

  // Math.floor: a mesma regra do formatTempo, para Resumo e detalhe mostrarem o mesmo tempo.
  const elapsed = Math.max(1, Math.floor(i.elapsedS));
  const moving = movimentoSalvoS(i.movingS, elapsed);
  const distanceM = distanciaSalvaM(i.distanciaM);

  const cadencia = mod.temCadencia ? (i.cadencia ?? null) : null;
  const passos = cadencia ? Math.round(cadencia.passos) : null;
  const media = cadencia ? Math.round(cadencia.mediaSpm) : null;

  return {
    ...camposComuns(i),
    source: 'gps',
    elapsed_s: elapsed,
    moving_s: moving,
    distance_m: distanceM,
    max_speed_mps:
      i.maxVelocidadeMps == null || !Number.isFinite(i.maxVelocidadeMps)
        ? null
        : Math.round(i.maxVelocidadeMps * 1000) / 1000,
    elevation_gain_m: null,
    calories_source: i.calorias == null ? null : 'estimated',
    avg_rpm: null,
    routine_name: nomeDoLancamento(mod, distanceM, elapsed),
    route_polyline: i.rota?.polyline ?? null,
    route_bbox: i.rota?.bbox ?? null,
    ...(i.rota?.quebras?.length ? { route_breaks: i.rota.quebras } : {}),
    start_lat: i.rota?.startLat ?? null,
    start_lng: i.rota?.startLng ?? null,
    splits: i.splits,
    gps_quality: i.qualidade,
    steps: passos !== null && passos >= 0 && passos <= MAX_PASSOS ? passos : null,
    avg_cadence_spm: media !== null && media >= 1 && media <= MAX_CADENCIA_SPM ? media : null,
  };
}

/** Monta o `p` da RPC `log_cardio_activity` (nomes do contrato da T01). */
export function montarPayloadManual(
  f: FormManual & {
    clientId: string;
    devicePlatform: 'ios' | 'android';
    appVersion: string | null;
    caloriasEditadas: boolean;
  },
): PayloadCardioManual {
  const mod = modalidade(f.tipo);
  const distanceM =
    mod.temDistancia && f.distanciaM != null && f.distanciaM > 0
      ? Math.round(f.distanciaM)
      : null;

  return {
    ...camposComuns(f),
    source: 'manual',
    elapsed_s: Math.round(f.elapsedS),
    distance_m: distanceM,
    calories_source:
      f.calorias == null ? null : f.caloriasEditadas ? 'user' : 'estimated',
    avg_rpm: mod.temRpm && f.rpm != null ? Math.round(f.rpm) : null,
    routine_name: nomeDoLancamento(mod, distanceM, f.elapsedS),
  };
}

/**
 * UUID v4 só com `Math.random` (sem `crypto`/`expo-crypto`: módulo nativo
 * exigiria build novo; ver idLocal.ts). Serve de chave de idempotência do
 * lançamento, não de segredo.
 */
export function novoUuidV4(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}
