// Suavização da rota GPS do cárdio para o desenho (ao vivo, rota salva e card de compartilhar).
// Na cidade o GPS erra 10 a 25 m para os lados, mais do que a pessoa anda entre duas leituras;
// desenhar os pontos crus vira zigue-zague e "entra nas casas". Aqui cada segmento passa por um
// filtro de Kalman de velocidade constante (posição + velocidade, um por eixo, em metros) com a
// passada de volta de Rauch-Tung-Striebel: cada leitura pesa conforme a precisão informada, e a
// que destoa muito do caminho (o "espeto") perde peso. A distância NÃO usa isto (ver cardioGps).
// Lógica pura, sem I/O.
import type { PontoGps } from './cardioGps';
import { M_POR_GRAU_LAT, metrosPorGrauLng, type Ponto } from './polyline';

/**
 * Aceleração que o modelo admite (m/s²), proporcional à velocidade típica do trecho: a pé as
 * curvas são lentas e o ruído domina (suaviza mais); de bike a curva exige mais (segue mais).
 */
const ACELERACAO_POR_VELOCIDADE = 0.15;
const ACELERACAO_MIN_MPS2 = 0.2;
const ACELERACAO_MAX_MPS2 = 2;
/** Incerteza inicial da velocidade (m/s): cobre de caminhada parada a bike rápida. */
const VELOCIDADE_INICIAL_MPS = 10;
/** Incerteza inicial da posição (m): grande, para não dar peso extra à primeira leitura. */
const POSICAO_INICIAL_M = 1000;
/** Acima de quantos desvios a leitura é tratada como espeto e perde peso. */
const LIMITE_ESPETO_SIGMAS = 2.5;
/** Precisão mínima considerada (m): evita confiança infinita em leitura com acc 0. */
const PRECISAO_MIN_M = 3;
/** A precisão do aparelho é o raio de 68% (2D); o erro por eixo é cerca de raio ÷ 1,5. */
const RAIO_PARA_SIGMA_EIXO = 1.5;

type Estado = { p: number; v: number; ppp: number; ppv: number; pvv: number };

/** Kalman de velocidade constante num eixo, seguido da passada RTS. Devolve as posições suavizadas. */
function suavizarEixo(z: number[], dts: number[], r: number[], aceleracao: number): number[] {
  const n = z.length;
  const filtrado: Estado[] = new Array(n);
  const previsto: Estado[] = new Array(n);
  const q = aceleracao * aceleracao;

  // Prior sem informação de posição: a primeira leitura entra uma vez só, no passo de atualização.
  let s: Estado = { p: z[0], v: 0, ppp: POSICAO_INICIAL_M ** 2, ppv: 0, pvv: VELOCIDADE_INICIAL_MPS ** 2 };
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      const dt = dts[i];
      const dt2 = dt * dt;
      s = {
        p: s.p + dt * s.v,
        v: s.v,
        ppp: s.ppp + 2 * dt * s.ppv + dt2 * s.pvv + (q * dt2 * dt2) / 4,
        ppv: s.ppv + dt * s.pvv + (q * dt2 * dt) / 2,
        pvv: s.pvv + q * dt2,
      };
      previsto[i] = s;
    }
    const inovacao = z[i] - s.p;
    let ri = r[i];
    // Espeto: a leitura está longe demais do que o modelo espera; vale como leitura mais imprecisa.
    const limite = LIMITE_ESPETO_SIGMAS * Math.sqrt(s.ppp + ri);
    if (Math.abs(inovacao) > limite) ri *= (inovacao / limite) ** 2;
    const sTotal = s.ppp + ri;
    const kp = s.ppp / sTotal;
    const kv = s.ppv / sTotal;
    s = {
      p: s.p + kp * inovacao,
      v: s.v + kv * inovacao,
      ppp: (1 - kp) * s.ppp,
      ppv: (1 - kp) * s.ppv,
      pvv: s.pvv - kv * s.ppv,
    };
    filtrado[i] = s;
  }

  // Passada de volta (RTS): cada posição passa a considerar também as leituras seguintes.
  const saida = new Array<number>(n);
  let proxP = filtrado[n - 1].p;
  let proxV = filtrado[n - 1].v;
  saida[n - 1] = proxP;
  for (let i = n - 2; i >= 0; i--) {
    const f = filtrado[i];
    const pr = previsto[i + 1];
    const dt = dts[i + 1];
    // Ganho G = P_f · Fᵀ · P_prev⁻¹ (matrizes 2×2).
    const c11 = f.ppp + dt * f.ppv;
    const c12 = f.ppv;
    const c21 = f.ppv + dt * f.pvv;
    const c22 = f.pvv;
    const det = pr.ppp * pr.pvv - pr.ppv * pr.ppv;
    if (!(Math.abs(det) > 1e-12)) {
      saida[i] = f.p;
      proxP = f.p;
      proxV = f.v;
      continue;
    }
    const i11 = pr.pvv / det;
    const i12 = -pr.ppv / det;
    const i22 = pr.ppp / det;
    const g11 = c11 * i11 + c12 * i12;
    const g12 = c11 * i12 + c12 * i22;
    const g21 = c21 * i11 + c22 * i12;
    const g22 = c21 * i12 + c22 * i22;
    const dp = proxP - pr.p;
    const dv = proxV - pr.v;
    const p = f.p + g11 * dp + g12 * dv;
    const v = f.v + g21 * dp + g22 * dv;
    saida[i] = p;
    proxP = p;
    proxV = v;
  }
  return saida;
}

function mediana(v: number[]): number {
  if (v.length === 0) return 0;
  const o = [...v].sort((a, b) => a - b);
  const m = o.length >> 1;
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

/** Velocidade típica do trecho (m/s): mediana da informada pelo aparelho ou, sem ela, a dos deslocamentos. */
function velocidadeTipica(pontos: PontoGps[], xs: number[], ys: number[], dts: number[]): number {
  const doAparelho = pontos
    .map((p) => p.speed)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0);
  if (doAparelho.length >= pontos.length / 2) return mediana(doAparelho);
  const porDeslocamento: number[] = [];
  for (let i = 1; i < pontos.length; i++) {
    if (dts[i] > 0) porDeslocamento.push(Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]) / dts[i]);
  }
  return mediana(porDeslocamento);
}

function suavizarSegmento(pontos: PontoGps[]): PontoGps[] {
  if (pontos.length < 2) return pontos;
  const lat0 = pontos[0].lat;
  const lng0 = pontos[0].lng;
  const mLng = metrosPorGrauLng(lat0);
  const xs = pontos.map((p) => (p.lng - lng0) * mLng);
  const ys = pontos.map((p) => (p.lat - lat0) * M_POR_GRAU_LAT);
  const dts = pontos.map((p, i) => (i === 0 ? 0 : Math.max(0, (p.ts - pontos[i - 1].ts) / 1000)));
  const r = pontos.map((p) => {
    const acc = Number.isFinite(p.acc) ? Math.max(PRECISAO_MIN_M, p.acc) : PRECISAO_MIN_M;
    const sigma = acc / RAIO_PARA_SIGMA_EIXO;
    return sigma * sigma;
  });
  const aceleracao = Math.min(
    ACELERACAO_MAX_MPS2,
    Math.max(ACELERACAO_MIN_MPS2, ACELERACAO_POR_VELOCIDADE * velocidadeTipica(pontos, xs, ys, dts)),
  );
  const sx = suavizarEixo(xs, dts, r, aceleracao);
  const sy = suavizarEixo(ys, dts, r, aceleracao);
  return pontos.map((p, i) => {
    const lat = lat0 + sy[i] / M_POR_GRAU_LAT;
    const lng = lng0 + sx[i] / mLng;
    return Number.isFinite(lat) && Number.isFinite(lng) ? { ...p, lat, lng } : p;
  });
}

/**
 * Rota suavizada, leitura a leitura: mesma quantidade, ordem, horário, precisão e segmento; só
 * latitude e longitude mudam. Cada segmento (trecho entre pausas) é suavizado à parte.
 */
export function suavizarPontos(pontos: PontoGps[]): PontoGps[] {
  const saida: PontoGps[] = [];
  let inicio = 0;
  for (let i = 1; i <= pontos.length; i++) {
    if (i === pontos.length || pontos[i].segment !== pontos[inicio].segment) {
      for (const p of suavizarSegmento(pontos.slice(inicio, i))) saida.push(p);
      inicio = i;
    }
  }
  return saida;
}

/** Espora: a última perna é curta e volta para trás numa curva fechada (a ponta do GPS se perdendo). */
const ESPORA_MAX_M = 15;
const ESPORA_CURVA_GRAUS = 100;

type Vetor = { x: number; y: number };

/** Quanto a direção muda (0 a 180°) de um trecho para o seguinte; trecho nulo → 0. */
export function curvaGraus(v1: Vetor, v2: Vetor): number {
  const l = Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y);
  if (l === 0) return 0;
  const cos = (v1.x * v2.x + v1.y * v2.y) / l;
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

/** A perna b→c é uma espora em relação a a→b? */
function ehEspora(a: Ponto, b: Ponto, c: Ponto): boolean {
  const mLng = metrosPorGrauLng(b.lat);
  const v1 = { x: (b.lng - a.lng) * mLng, y: (b.lat - a.lat) * M_POR_GRAU_LAT };
  const v2 = { x: (c.lng - b.lng) * mLng, y: (c.lat - b.lat) * M_POR_GRAU_LAT };
  return Math.hypot(v2.x, v2.y) < ESPORA_MAX_M && curvaGraus(v1, v2) > ESPORA_CURVA_GRAUS;
}

/**
 * Tira das pontas de uma linha (já simplificada) as esporas: perna final ou inicial com menos de
 * 15 m que volta para trás em curva de mais de 100°. Curva normal e ida e volta longa ficam.
 */
export function aparaEsporas(pontos: Ponto[]): Ponto[] {
  const r = [...pontos];
  while (r.length >= 3 && ehEspora(r[r.length - 3], r[r.length - 2], r[r.length - 1])) r.pop();
  while (r.length >= 3 && ehEspora(r[2], r[1], r[0])) r.shift();
  return r;
}
