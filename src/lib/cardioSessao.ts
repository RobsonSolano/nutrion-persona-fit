// Lógica pura da sessão de cárdio por GPS: cronômetro por timestamps, pausa manual, auto-pausa
// opcional, processamento do lote de leituras e rota final. Sem I/O: tudo recebe `agora`
// (epoch ms) por parâmetro e a sessão é serializável em JSON (vai inteira para o SQLite).
import { estimarCalorias, type CardioActivityType } from './cardioActivity';
import type { CardioSplit } from './cardioFormat';
import {
  PRECISAO_MAX_M,
  acumularPontos,
  haversineM,
  ritmoAtualSegKm,
  ritmoMedioSegKm,
  segmentosParaDesenho,
  trajetoVazio,
  velocidadeAtualMps,
  type PontoGps,
  type Trajeto,
} from './cardioGps';
import { aparaEsporas } from './cardioRotaSuave';
import { bboxDe, encodePolyline, simplificarRota, type Bbox, type Ponto } from './polyline';

export type LeituraGps = {
  ts: number;
  lat: number;
  lng: number;
  acc: number;
  alt: number | null;
  speed: number | null;
};

export type SessaoGps = {
  tipo: CardioActivityType;
  iniciadoEm: number;
  finalizadoEm: number | null;
  movimentoAcumuladoMs: number;
  /** Início do trecho em movimento; null = parado (pausa manual, auto-pausa ou finalizada). */
  movimentoDesde: number | null;
  pausa: 'manual' | 'auto' | null;
  segmento: number;
  autoPausaLigada: boolean;
  autoPausa: { abaixoDesde: number | null; acimaDesde: number | null };
  /** Leituras dos últimos ~10 s (ts da leitura mais recente). */
  janela: LeituraGps[];
  ultimaLeitura: LeituraGps | null;
  ultimoVivoEm: number;
  trajeto: Trajeto;
};

export type EventoSessao = 'autoPausou' | 'autoRetomou' | null;

export const JANELA_AUTOPAUSA_MS = 10_000;
export const AUTOPAUSA_PARADO_MS = 8_000;
export const AUTOPAUSA_RETOMA_MS = 3_000;
/** Menos que isso entre a leitura mais antiga e a atual não dá velocidade confiável. */
const JANELA_MIN_MS = 4_000;

/** Velocidade (m/s) abaixo da qual a pessoa é considerada parada. */
const LIMIAR_PARADO_MPS: Partial<Record<CardioActivityType, number>> = {
  caminhada: 0.6,
  corrida: 1.0,
  bike: 1.5,
};
const LIMIAR_PADRAO_MPS = 1.0;

function limiarMps(tipo: CardioActivityType): number {
  return LIMIAR_PARADO_MPS[tipo] ?? LIMIAR_PADRAO_MPS;
}

const AUTO_ZERADA = () => ({ abaixoDesde: null, acimaDesde: null });

export function iniciarSessao(
  tipo: CardioActivityType,
  agora: number,
  autoPausaLigada = false,
): SessaoGps {
  return {
    tipo,
    iniciadoEm: agora,
    finalizadoEm: null,
    movimentoAcumuladoMs: 0,
    movimentoDesde: agora,
    pausa: null,
    segmento: 0,
    autoPausaLigada,
    autoPausa: AUTO_ZERADA(),
    janela: [],
    ultimaLeitura: null,
    ultimoVivoEm: agora,
    trajeto: trajetoVazio(),
  };
}

export function tempoTotalMs(s: SessaoGps, agora: number): number {
  return Math.max(0, (s.finalizadoEm ?? agora) - s.iniciadoEm);
}

export function tempoMovimentoMs(s: SessaoGps, agora: number): number {
  const trecho = s.movimentoDesde === null ? 0 : (s.finalizadoEm ?? agora) - s.movimentoDesde;
  return s.movimentoAcumuladoMs + Math.max(0, trecho);
}

/** Fecha o trecho em movimento em `ate` (nunca antes do início do trecho). */
function acumularMovimento(s: SessaoGps, ate: number): SessaoGps {
  if (s.movimentoDesde === null) return s;
  return {
    ...s,
    movimentoAcumuladoMs: s.movimentoAcumuladoMs + Math.max(0, ate - s.movimentoDesde),
    movimentoDesde: null,
  };
}

/** Pausa manual; idempotente. Se estava em auto-pausa, passa a manual (o tempo já está parado). */
export function pausar(s: SessaoGps, agora: number): SessaoGps {
  if (s.finalizadoEm !== null || s.pausa === 'manual') return s;
  const parado = acumularMovimento(s, agora);
  return { ...parado, pausa: 'manual', autoPausa: AUTO_ZERADA() };
}

/** Sai da pausa (manual ou automática) com segmento novo; sem pausa não faz nada. */
export function retomar(s: SessaoGps, agora: number): SessaoGps {
  if (s.finalizadoEm !== null || s.pausa === null) return s;
  return {
    ...s,
    pausa: null,
    movimentoDesde: agora,
    segmento: s.segmento + 1,
    autoPausa: AUTO_ZERADA(),
    // Leituras de antes da pausa não dizem nada sobre a velocidade de agora.
    janela: [],
  };
}

export function alternarAutoPausa(s: SessaoGps, ligada: boolean, agora: number): SessaoGps {
  if (s.finalizadoEm !== null || s.autoPausaLigada === ligada) return s;
  const base: SessaoGps = { ...s, autoPausaLigada: ligada, autoPausa: AUTO_ZERADA() };
  if (!ligada && s.pausa === 'auto') return { ...retomar(base, agora), janela: s.janela };
  return base;
}

/** Velocidade suavizada da janela; null sem leituras boas suficientes. */
function velocidadeJanela(janela: LeituraGps[]): number | null {
  const boas = janela.filter((l) => l.acc <= PRECISAO_MAX_M);
  if (boas.length < 2) return null;
  const antiga = boas[0];
  const atual = boas[boas.length - 1];
  const dtMs = atual.ts - antiga.ts;
  if (dtMs < JANELA_MIN_MS) return null;
  return haversineM(antiga, atual) / (dtMs / 1000);
}

/** Máquina de estados da auto-pausa para uma leitura (a janela já inclui a leitura). */
function aplicarAutoPausa(s: SessaoGps, l: LeituraGps): { sessao: SessaoGps; evento: EventoSessao } {
  let sessao = s;
  let evento: EventoSessao = null;
  const janela = sessao.janela;
    if (sessao.autoPausaLigada && l.acc <= PRECISAO_MAX_M) {
      const v = velocidadeJanela(janela);
      if (v !== null) {
        const limiar = limiarMps(sessao.tipo);
        if (sessao.pausa === null) {
          if (v < limiar) {
            const desde = sessao.autoPausa.abaixoDesde ?? l.ts;
            if (l.ts - desde >= AUTOPAUSA_PARADO_MS) {
              sessao = {
                ...acumularMovimento(sessao, desde),
                pausa: 'auto',
                autoPausa: AUTO_ZERADA(),
              };
              evento = 'autoPausou';
            } else {
              sessao = { ...sessao, autoPausa: { abaixoDesde: desde, acimaDesde: null } };
            }
          } else {
            sessao = { ...sessao, autoPausa: AUTO_ZERADA() };
          }
        } else if (v >= limiar) {
          const desde = sessao.autoPausa.acimaDesde ?? l.ts;
          if (l.ts - desde >= AUTOPAUSA_RETOMA_MS) {
            sessao = {
              ...sessao,
              pausa: null,
              movimentoDesde: Math.max(desde, sessao.iniciadoEm),
              segmento: sessao.segmento + 1,
              autoPausa: AUTO_ZERADA(),
            };
            evento = 'autoRetomou';
          } else {
            sessao = { ...sessao, autoPausa: { abaixoDesde: null, acimaDesde: desde } };
          }
        } else {
          sessao = { ...sessao, autoPausa: AUTO_ZERADA() };
        }
      }
    }
  return { sessao, evento };
}

export function processarLote(
  s: SessaoGps,
  leituras: LeituraGps[],
  agora: number,
): { sessao: SessaoGps; gravar: PontoGps[]; evento: EventoSessao } {
  if (s.finalizadoEm !== null) return { sessao: s, gravar: [], evento: null };

  const ordenadas = [...leituras].sort((a, b) => a.ts - b.ts);
  let sessao: SessaoGps = { ...s, ultimoVivoEm: Math.max(s.ultimoVivoEm, agora) };
  const gravar: PontoGps[] = [];
  let evento: EventoSessao = null;

  for (const l of ordenadas) {
    let janela = [...sessao.janela, l];
    const corte = l.ts - JANELA_AUTOPAUSA_MS;
    janela = janela.filter((x) => x.ts >= corte);
    const ultima = sessao.ultimaLeitura && sessao.ultimaLeitura.ts > l.ts ? sessao.ultimaLeitura : l;
    sessao = { ...sessao, janela, ultimaLeitura: ultima };

    if (sessao.pausa === 'manual') continue;

    const auto = aplicarAutoPausa(sessao, l);
    sessao = auto.sessao;
    if (auto.evento) evento = auto.evento;

    if (sessao.pausa !== null) continue;

    const ponto: PontoGps = {
      ts: l.ts,
      lat: l.lat,
      lng: l.lng,
      acc: l.acc,
      alt: l.alt,
      speed: l.speed,
      segment: sessao.segmento,
    };
    const r = acumularPontos(sessao.trajeto, [ponto], sessao.tipo);
    sessao = { ...sessao, trajeto: r.trajeto };
    gravar.push(...r.aceitos);
  }

  return { sessao, gravar, evento };
}

/**
 * Parada detectada pelo relógio, não por leitura: o sistema deixa de mandar pontos quando a pessoa
 * para (e o GPS pode sumir). Com auto-pausa ligada e gravando, sem ponto aceito há
 * `AUTOPAUSA_PARADO_MS`, pausa em 'auto' fechando o movimento no último ponto aceito. Não cria
 * segmento nem mexe no trajeto; a retomada continua sendo a de `aplicarAutoPausa`.
 */
export function avaliarParadaPorTempo(
  s: SessaoGps,
  agora: number,
): { sessao: SessaoGps; evento: EventoSessao } {
  if (s.finalizadoEm !== null || !s.autoPausaLigada || s.pausa !== null) {
    return { sessao: s, evento: null };
  }
  const ref = Math.max(s.trajeto.ultimoAceito?.ts ?? s.iniciadoEm, s.movimentoDesde ?? 0);
  if (agora - ref < AUTOPAUSA_PARADO_MS) return { sessao: s, evento: null };
  return {
    sessao: { ...acumularMovimento(s, ref), pausa: 'auto', autoPausa: AUTO_ZERADA() },
    evento: 'autoPausou',
  };
}

/** "Estou vivo": avança `ultimoVivoEm` (nunca recua) para a recuperação não perder o tempo. */
export function marcarVivo(s: SessaoGps, agora: number): SessaoGps {
  if (s.finalizadoEm !== null || agora <= s.ultimoVivoEm) return s;
  return { ...s, ultimoVivoEm: agora };
}

/** Congela tempos em `agora`; idempotente. */
export function finalizar(s: SessaoGps, agora: number): SessaoGps {
  if (s.finalizadoEm !== null) return s;
  const parado = acumularMovimento(s, agora);
  return { ...parado, finalizadoEm: agora };
}

/**
 * Sessão reaberta depois de o app ser fechado ou morto: o movimento vale só até a última vez
 * em que o app estava vivo e a sessão fica em pausa manual.
 */
export function congelarParaRecuperacao(s: SessaoGps): SessaoGps {
  if (s.finalizadoEm !== null) return s;
  const parado = acumularMovimento(s, s.ultimoVivoEm);
  return { ...parado, pausa: 'manual', autoPausa: AUTO_ZERADA() };
}

export type MetricasAoVivo = {
  totalS: number;
  movimentoS: number;
  distanciaM: number;
  ritmoAtualSegKm: number | null;
  ritmoMedioSegKm: number | null;
  velocidadeAtualMps: number | null;
  velocidadeMediaMps: number | null;
  kcal: number;
  splits: CardioSplit[];
  kmFechados: number;
  precisaoM: number | null;
  pontoDescartado: boolean;
};

export function metricasAoVivo(
  s: SessaoGps,
  agora: number,
  pesoKg: number | null,
): MetricasAoVivo {
  const totalS = tempoTotalMs(s, agora) / 1000;
  const movimentoS = tempoMovimentoMs(s, agora) / 1000;
  const distanciaM = s.trajeto.distanciaM;
  const emMovimento = s.pausa === null && s.finalizadoEm === null;
  return {
    totalS,
    movimentoS,
    distanciaM,
    ritmoAtualSegKm: emMovimento ? ritmoAtualSegKm(s.trajeto) : null,
    ritmoMedioSegKm: ritmoMedioSegKm(movimentoS, distanciaM),
    velocidadeAtualMps: emMovimento ? velocidadeAtualMps(s.trajeto) : null,
    velocidadeMediaMps: movimentoS > 0 && distanciaM > 0 ? distanciaM / movimentoS : null,
    kcal: estimarCalorias({ tipo: s.tipo, elapsedS: movimentoS, distanceM: distanciaM, pesoKg }).kcal,
    splits: s.trajeto.splits,
    kmFechados: s.trajeto.splits.length,
    precisaoM: s.ultimaLeitura?.acc ?? null,
    pontoDescartado: s.ultimaLeitura !== null && s.ultimaLeitura.acc > PRECISAO_MAX_M,
  };
}

export type RotaFinal = {
  /** A linha por segmento (o que o resumo desenha); a polyline é ela concatenada. */
  segmentos: Ponto[][];
  polyline: string;
  /**
   * Índices (nos pontos da polyline) onde começa cada trecho a partir do 2º: sem eles a rota
   * salva ligaria em reta o fim de um trecho ao começo do outro (pausa, buraco de GPS). Sem
   * quebra → []. Ver segmentosDaRota.
   */
  quebras: number[];
  bbox: Bbox;
  startLat: number;
  startLng: number;
  brutos: number;
  simplificados: number;
};

/**
 * Rota final por segmento: desenho suavizado (segmentosParaDesenho), simplificado (Douglas-Peucker)
 * e sem esporas nas pontas (aparaEsporas). É o que se salva e o que o resumo mostra.
 */
export function segmentosFinais(pontos: PontoGps[], toleranciaM = 4): Ponto[][] {
  return segmentosParaDesenho(pontos)
    .map((g) => aparaEsporas(simplificarRota(g, toleranciaM)))
    .filter((g) => g.length >= 2);
}

/** Codifica a rota final; início e caixa vêm dela (o marcador fica no começo da linha). Sem rota → null. */
export function finalizarRota(pontos: PontoGps[], toleranciaM = 4): RotaFinal | null {
  const grupos = segmentosFinais(pontos, toleranciaM);
  const desenho = grupos.flat();
  const bbox = bboxDe(desenho);
  if (!bbox) return null;
  const quebras: number[] = [];
  let acumulado = 0;
  for (const g of grupos.slice(0, -1)) {
    acumulado += g.length;
    quebras.push(acumulado);
  }
  return {
    segmentos: grupos,
    polyline: encodePolyline(desenho),
    quebras,
    bbox,
    startLat: desenho[0].lat,
    startLng: desenho[0].lng,
    brutos: pontos.length,
    simplificados: desenho.length,
  };
}
