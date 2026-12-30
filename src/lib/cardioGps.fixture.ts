// Fixture do trajeto GPS: rota real a pé no Parque Ibirapuera (~5,08 km) e gerador
// determinístico de leituras simuladas (modelo de ruído do POC). Só para testes.
import { haversineM } from './cardioGps';
import { decodePolyline, M_POR_GRAU_LAT, metrosPorGrauLng, type Ponto } from './polyline';

// Copiada literalmente da linha 220 do POC (as barras duplas viram uma barra no JS).
export const ROTA_IBIRAPUERA = "po|nChnx{GPU`@q@Na@NYp@uBpBmFr@kBVo@JQDITYVWROHIXQn@WrCmAzFaCVQPs@FKXUQGe@ZUFAGVIJIHKFQFOBWOWNVP?VANAHIJMFMFDe@r@?NXSNIv@KRQJLNOt@aAv@eAl@y@^i@d@o@QK`AkAh@[dBk@d@GXAR@VBn@H@@XHh@Pf@d@JJDDHNTh@@DRj@b@zAHVBLVtAHr@@NRtA?F?z@?{@rBfAPIFXJAXAR?J@VDHBLJRTZr@L^DHOLNL~@j@D`@AX}@hAOTBRV^VNXb@RDPOG[C]NWTE??RJHTB`AJj@f@n@FNRn@Xj@i@bAKb@APw@Cc@?E?GBc@Fe@Ne@Ro@^SJIDIJw@d@q@b@URq@j@QTO\\Wr@Sd@M^B?ADg@d@E@e@\\m@^_@L]Bc@D_@?k@K[C[@g@H@E[H]JUFc@N_@JQBI@_@B[?]AOC[Cg@GiAGmF_@o@IuAW]Mk@UGEKEYCFFJFd@Ne@OKGGG[EUCY?c@@QBQ@]DyAH?LgBPc@GgBeAq@}@i@oAGWAK@JFVh@nAp@|@fBdAb@FfBQ?Ma@@_@?WEWC[Ic@Oi@[]]a@q@So@Su@Ug@ACEACAE@C?CBCBCDGXCAGAKCKKNS";

export type LeituraSimulada = {
  ts: number;
  lat: number;
  lng: number;
  acc: number;
  alt: null;
  speed: number | null;
};

export type ParadaSimulada = { emM: number; duracaoS: number };

export type OpcoesSimulacao = {
  velocidadeMps: number;
  intervaloS?: number;
  ruidoM?: number;
  fracaoRuins?: number;
  paradas?: ParadaSimulada[];
  semente?: number;
  inicioTs?: number;
  maxLeituras?: number;
};

type RotaMedida = { pontos: Ponto[]; acumM: number[]; totalM: number };
let rotaCache: RotaMedida | null = null;

function rotaMedida(): RotaMedida {
  if (rotaCache) return rotaCache;
  const pontos = decodePolyline(ROTA_IBIRAPUERA);
  const acumM: number[] = [];
  let total = 0;
  pontos.forEach((p, i) => {
    if (i > 0) total += haversineM(pontos[i - 1], p);
    acumM.push(total);
  });
  rotaCache = { pontos, acumM, totalM: total };
  return rotaCache;
}

/** Posição na rota a `m` metros do início (interpolação linear entre vértices). */
function posicaoEm(m: number): Ponto {
  const { pontos, acumM, totalM } = rotaMedida();
  const alvo = Math.max(0, Math.min(totalM, m));
  let lo = 0;
  let hi = pontos.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (acumM[mid] <= alvo) lo = mid;
    else hi = mid;
  }
  const a = pontos[lo];
  const b = pontos[hi];
  const f = acumM[hi] > acumM[lo] ? (alvo - acumM[lo]) / (acumM[hi] - acumM[lo]) : 0;
  return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f };
}

/** PRNG com semente (mulberry32), devolve números em [0, 1). */
export function mulberry32(semente: number): () => number {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Normal padrão (Box-Muller) a partir de um gerador uniforme. */
export function gaussiano(rng: () => number): () => number {
  return () => {
    let u = 0;
    while (u === 0) u = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
  };
}

/**
 * Leituras de GPS ao longo da rota, com o modelo de ruído do POC: precisão 3 a 8 m nas boas
 * e 26 a 46 m nas ruins, deriva lenta por eixo (estado que passa de uma leitura para a outra)
 * e deslocamento extra aleatório só nas ruins. Determinístico para a mesma semente.
 */
export function gerarLeiturasSimuladas(op: OpcoesSimulacao): LeituraSimulada[] {
  const {
    velocidadeMps,
    intervaloS = 2,
    ruidoM = 8,
    fracaoRuins = 0.06,
    paradas = [],
    semente = 1,
    inicioTs = 0,
    maxLeituras = Number.POSITIVE_INFINITY,
  } = op;
  const rng = mulberry32(semente);
  const gauss = gaussiano(rng);
  const { totalM } = rotaMedida();
  const fila = [...paradas].sort((a, b) => a.emM - b.emM);
  const leituras: LeituraSimulada[] = [];
  let dv = 0;
  let paradoRestante = 0;
  let nx = 0;
  let ny = 0;

  while (leituras.length < maxLeituras) {
    const real = posicaoEm(dv);
    const ruim = rng() < fracaoRuins;
    const acc = ruim ? 26 + rng() * 20 : 3 + rng() * 5;
    const ac = Math.min(acc, ruidoM);
    nx = 0.96 * nx + gauss() * ac * 0.07;
    ny = 0.96 * ny + gauss() * ac * 0.07;
    const ex = nx + (ruim ? gauss() * acc : 0);
    const ey = ny + (ruim ? gauss() * acc : 0);
    const lat = real.lat + ey / M_POR_GRAU_LAT;
    const lng = real.lng + ex / metrosPorGrauLng(real.lat);
    if (fila.length > 0 && dv >= fila[0].emM) {
      paradoRestante = fila[0].duracaoS;
      fila.shift();
    }
    const v = paradoRestante > 0 ? 0 : velocidadeMps;
    leituras.push({
      ts: inicioTs + leituras.length * intervaloS * 1000,
      lat,
      lng,
      acc,
      alt: null,
      speed: v,
    });

    if (dv >= totalM - 0.5) break;
    if (paradoRestante > 0) paradoRestante -= intervaloS;
    else dv = Math.min(totalM, dv + velocidadeMps * intervaloS);
  }
  return leituras;
}
