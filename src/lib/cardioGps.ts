// Lógica pura do trajeto GPS do cárdio: filtro de ruído, distância (haversine), parciais por
// km, ritmo e qualidade do sinal. Sem I/O (nada de expo-location, react-native ou Supabase).
import { modalidade, type CardioActivityType } from './cardioActivity';
import type { CardioSplit } from './cardioFormat';
import type { Ponto } from './polyline';
import { suavizarPontos } from './cardioRotaSuave';

export type PontoGps = {
  ts: number; // milissegundos
  lat: number;
  lng: number;
  acc: number; // precisão horizontal em metros
  alt: number | null;
  speed: number | null; // m/s do aparelho
  segment: number; // muda a cada retomada após pausa
};

export const PRECISAO_MAX_M = 25;
export const PRECISAO_PRONTO_M = 20;

const RAIO_TERRA_M = 6371008.8;
/**
 * Buraco de GPS (o celular cortou as leituras, ex.: economia de bateria com a tela bloqueada):
 * intervalo de mais de LACUNA_GPS_S entre duas leituras do mesmo segmento E deslocamento de mais
 * de LACUNA_DESLOCAMENTO_M. O deslocamento separa do "parado no semáforo", que também fica sem
 * leitura (distanceInterval). Vale para a métrica (gap_s) e para o desenho (quebra a linha).
 */
export const LACUNA_GPS_S = 20;
export const LACUNA_DESLOCAMENTO_M = 60;
const JANELA_HISTORICO_S = 120;

export function gpsPronto(acc: number | null | undefined): boolean {
  return typeof acc === 'number' && Number.isFinite(acc) && acc <= PRECISAO_PRONTO_M;
}

export function haversineM(a: Ponto, b: Ponto): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * RAIO_TERRA_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Só vale para modalidades sem teto na tabela (não gravam por GPS); iguala o teto da bike. */
const TETO_GPS_PADRAO_MPS = 25;

export function tetoGpsMps(tipo: CardioActivityType): number {
  return modalidade(tipo).tetoVelocidadeMps ?? TETO_GPS_PADRAO_MPS;
}

export type AvaliacaoPonto =
  | { aceito: false; motivo: 'precisao' | 'tempo' | 'velocidade' }
  | { aceito: true; somaM: number; novaAncora: boolean };

/** Decide se o ponto entra e quanto soma de distância (só movimento real). */
export function avaliarPonto(
  ultimoAceito: PontoGps | null,
  ancora: PontoGps | null,
  p: PontoGps,
  tipo: CardioActivityType,
): AvaliacaoPonto {
  if (!(p.acc <= PRECISAO_MAX_M)) return { aceito: false, motivo: 'precisao' };
  if (!ultimoAceito) return { aceito: true, somaM: 0, novaAncora: true };
  if (p.ts <= ultimoAceito.ts) return { aceito: false, motivo: 'tempo' };
  if (p.segment === ultimoAceito.segment) {
    const dt = (p.ts - ultimoAceito.ts) / 1000;
    if (haversineM(ultimoAceito, p) / dt > tetoGpsMps(tipo)) {
      return { aceito: false, motivo: 'velocidade' };
    }
  }
  if (!ancora || ancora.segment !== p.segment) {
    return { aceito: true, somaM: 0, novaAncora: true };
  }
  const d = haversineM(ancora, p);
  if (d > Math.max(3, (ancora.acc + p.acc) / 4)) {
    return { aceito: true, somaM: d, novaAncora: true };
  }
  return { aceito: true, somaM: 0, novaAncora: false };
}

export type Trajeto = {
  distanciaM: number;
  tempoAtivoS: number;
  splits: CardioSplit[];
  ultimoAceito: PontoGps | null;
  ancora: PontoGps | null;
  ancoraTempoAtivoS: number;
  /** Tempo ativo (sem arredondar) em que o último parcial fechou. */
  tempoUltimoSplitS: number;
  maxVelocidadeMps: number;
  recebidos: number;
  descartados: number;
  somaPrecisao: number;
  aceitos: number;
  historico: { t: number; d: number }[];
  /** Maior intervalo (s) entre leituras aceitas do mesmo segmento. Ausente em sessões antigas. */
  maiorLacunaS?: number;
  /** Soma (s) dos intervalos acima de LACUNA_GPS_S com deslocamento (não parado). Ausente em sessões antigas. */
  lacunasS?: number;
};

export function trajetoVazio(): Trajeto {
  return {
    distanciaM: 0,
    tempoAtivoS: 0,
    splits: [],
    ultimoAceito: null,
    ancora: null,
    ancoraTempoAtivoS: 0,
    tempoUltimoSplitS: 0,
    maxVelocidadeMps: 0,
    recebidos: 0,
    descartados: 0,
    somaPrecisao: 0,
    aceitos: 0,
    historico: [],
    maiorLacunaS: 0,
    lacunasS: 0,
  };
}

/** Aplica os pontos em ordem; devolve um trajeto novo (a entrada não é alterada). */
export function acumularPontos(
  t: Trajeto,
  pontos: PontoGps[],
  tipo: CardioActivityType,
): { trajeto: Trajeto; aceitos: PontoGps[] } {
  const n: Trajeto = { ...t, splits: [...t.splits], historico: [...t.historico] };
  const aceitos: PontoGps[] = [];
  const tetoVelocidadeAparelho = tetoGpsMps(tipo);

  for (const p of pontos) {
    n.recebidos += 1;
    const r = avaliarPonto(n.ultimoAceito, n.ancora, p, tipo);
    if (!r.aceito) {
      n.descartados += 1;
      continue;
    }
    if (n.ultimoAceito && n.ultimoAceito.segment === p.segment) {
      const dt = (p.ts - n.ultimoAceito.ts) / 1000;
      n.tempoAtivoS += dt;
      n.maiorLacunaS = Math.max(n.maiorLacunaS ?? 0, dt);
      if (ehLacuna(n.ultimoAceito, p)) n.lacunasS = (n.lacunasS ?? 0) + dt;
    }
    if (r.somaM > 0) {
      const antes = n.distanciaM;
      n.distanciaM += r.somaM;
      while (n.distanciaM >= (n.splits.length + 1) * 1000) {
        const alvo = (n.splits.length + 1) * 1000;
        const frac = (alvo - antes) / r.somaM;
        const tc = n.ancoraTempoAtivoS + frac * (n.tempoAtivoS - n.ancoraTempoAtivoS);
        n.splits.push({ km: n.splits.length + 1, duration_s: Math.round(tc - n.tempoUltimoSplitS) });
        n.tempoUltimoSplitS = tc;
      }
    }
    if (r.novaAncora) {
      n.ancora = p;
      n.ancoraTempoAtivoS = n.tempoAtivoS;
    }
    n.ultimoAceito = p;
    n.aceitos += 1;
    n.somaPrecisao += p.acc;
    if (p.speed != null && p.speed >= 0 && p.speed <= tetoVelocidadeAparelho) {
      n.maxVelocidadeMps = Math.max(n.maxVelocidadeMps, p.speed);
    }
    n.historico.push({ t: n.tempoAtivoS, d: n.distanciaM });
    aceitos.push(p);
  }

  const corte = n.tempoAtivoS - JANELA_HISTORICO_S;
  let i = 0;
  while (i < n.historico.length - 1 && n.historico[i].t < corte) i += 1;
  if (i > 0) n.historico = n.historico.slice(i);
  return { trajeto: n, aceitos };
}

function janela(t: Trajeto, janelaS: number): { dt: number; dd: number } | null {
  const h = t.historico.find((x) => x.t >= t.tempoAtivoS - janelaS);
  if (!h) return null;
  return { dt: t.tempoAtivoS - h.t, dd: t.distanciaM - h.d };
}

/** Segundos por km na janela recente; null com menos de 5 s ou 5 m. */
export function ritmoAtualSegKm(t: Trajeto, janelaS = 30): number | null {
  const j = janela(t, janelaS);
  if (!j || j.dt < 5 || j.dd < 5) return null;
  return (j.dt / j.dd) * 1000;
}

/** Velocidade (m/s) na janela recente; null com menos de 5 s de histórico. */
export function velocidadeAtualMps(t: Trajeto, janelaS = 10): number | null {
  const j = janela(t, janelaS);
  if (!j || j.dt < 5) return null;
  return j.dd / j.dt;
}

export function ritmoMedioSegKm(movingS: number, distanceM: number): number | null {
  return distanceM > 0 ? movingS / (distanceM / 1000) : null;
}

export function qualidadeGps(t: Trajeto): {
  points: number;
  discarded: number;
  avg_accuracy_m: number | null;
  /** Maior intervalo sem leitura boa (s). */
  max_gap_s: number;
  /** Tempo total em buracos de mais de LACUNA_GPS_S com deslocamento (s). */
  gap_s: number;
} {
  return {
    points: t.recebidos,
    discarded: t.descartados,
    avg_accuracy_m: t.aceitos > 0 ? Math.round((t.somaPrecisao / t.aceitos) * 10) / 10 : null,
    max_gap_s: Math.round(t.maiorLacunaS ?? 0),
    gap_s: Math.round(t.lacunasS ?? 0),
  };
}

/** Entre duas leituras houve buraco de GPS? (definição única: ver LACUNA_GPS_S). */
export function ehLacuna(
  ant: Pick<PontoGps, 'ts' | 'lat' | 'lng' | 'segment'>,
  p: Pick<PontoGps, 'ts' | 'lat' | 'lng' | 'segment'>,
): boolean {
  return (
    ant.segment === p.segment &&
    (p.ts - ant.ts) / 1000 > LACUNA_GPS_S &&
    haversineM(ant, p) > LACUNA_DESLOCAMENTO_M
  );
}

/** Segundos desde a última leitura aceita (para o aviso ao vivo); null sem nenhuma leitura. */
export function segundosSemGps(t: Trajeto, agora: number): number | null {
  return t.ultimoAceito ? Math.round((agora - t.ultimoAceito.ts) / 1000) : null;
}

/**
 * Um array de pontos por trecho (ordem de chegada), já suavizado para o desenho (ver
 * cardioRotaSuave); segmentos com menos de 2 pontos saem. Além da pausa, um buraco de leituras
 * com salto grande quebra o trecho: a linha não atravessa casas ou o mar ligando dois pontos.
 */
export function segmentosParaDesenho(pontos: PontoGps[]): Ponto[][] {
  let trecho = 0;
  const porTrecho = pontos.map((p, i) => {
    const ant = pontos[i - 1];
    if (ant && (p.segment !== ant.segment || ehLacuna(ant, p))) trecho += 1;
    return { ...p, segment: trecho };
  });
  const grupos: Ponto[][] = [];
  let atual: Ponto[] = [];
  let seg: number | null = null;
  for (const p of suavizarPontos(porTrecho)) {
    if (seg !== null && p.segment !== seg) {
      grupos.push(atual);
      atual = [];
    }
    seg = p.segment;
    atual.push({ lat: p.lat, lng: p.lng });
  }
  if (atual.length > 0) grupos.push(atual);
  return grupos.filter((g) => g.length >= 2);
}
