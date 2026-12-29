// Rota do cárdio como Google Encoded Polyline (precisão 1e5) e projeção para SVG.
// Lógica pura → testável sem RN. Sem dependência externa: o algoritmo é curto.
// Especificação: https://developers.google.com/maps/documentation/utilities/polylinealgorithm

export type Ponto = { lat: number; lng: number };

export type Bbox = {
  minLat: number;
  minLng: number;
  maxLat: number;
  maxLng: number;
};

const FATOR = 1e5;

/** Metros por grau de latitude e de longitude (na latitude dada): projeção local, boa para poucos km. */
export const M_POR_GRAU_LAT = 110540;
export const metrosPorGrauLng = (lat: number): number => 111320 * Math.cos((lat * Math.PI) / 180);

/** Decodifica o texto em pontos. Texto vazio/nulo → []; texto truncado ignora o ponto incompleto. */
export function decodePolyline(encoded: string | null | undefined): Ponto[] {
  if (!encoded) return [];
  const pontos: Ponto[] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;

  // Lê um inteiro com sinal; devolve null se o texto acabar no meio.
  const ler = (): number | null => {
    let resultado = 0;
    let shift = 0;
    let byte: number;
    do {
      if (i >= encoded.length) return null;
      byte = encoded.charCodeAt(i++) - 63;
      resultado += (byte & 0x1f) * 2 ** shift;
      shift += 5;
    } while (byte >= 0x20);
    return resultado % 2 === 1 ? -(resultado + 1) / 2 : resultado / 2;
  };

  while (i < encoded.length) {
    const dLat = ler();
    const dLng = dLat === null ? null : ler();
    if (dLat === null || dLng === null) break;
    lat += dLat;
    lng += dLng;
    pontos.push({ lat: lat / FATOR, lng: lng / FATOR });
  }
  return pontos;
}

function escrever(valor: number): string {
  let v = valor < 0 ? -valor * 2 - 1 : valor * 2;
  let out = '';
  while (v >= 0x20) {
    out += String.fromCharCode(((v % 0x20) | 0x20) + 63);
    v = Math.floor(v / 0x20);
  }
  return out + String.fromCharCode(v + 63);
}

/** Codifica os pontos em encoded polyline (precisão 1e5, ~1 m). */
export function encodePolyline(pontos: Ponto[]): string {
  let out = '';
  let prevLat = 0;
  let prevLng = 0;
  for (const p of pontos) {
    const lat = Math.round(p.lat * FATOR);
    const lng = Math.round(p.lng * FATOR);
    out += escrever(lat - prevLat) + escrever(lng - prevLng);
    prevLat = lat;
    prevLng = lng;
  }
  return out;
}

/** Caixa que envolve a rota; null se não há pontos. */
export function bboxDe(pontos: Ponto[]): Bbox | null {
  if (pontos.length === 0) return null;
  let minLat = Infinity;
  let minLng = Infinity;
  let maxLat = -Infinity;
  let maxLng = -Infinity;
  for (const p of pontos) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }
  return { minLat, minLng, maxLat, maxLng };
}

const arred = (n: number) => Math.round(n * 10) / 10;

type XY = { x: number; y: number };

/**
 * Caminho SVG ("M x y L x y ...") de pontos já projetados, com 1 casa decimal. Com uma lista de
 * trechos, cada trecho abre com um "M" novo (a linha não liga o fim de um ao começo do outro).
 */
export function pontosParaPathSvg(xy: XY[] | XY[][]): string {
  const trechos = ehListaDeTrechos(xy) ? xy : [xy];
  return trechos
    .map((t) => t.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${arred(p.x)} ${arred(p.y)}`).join(' '))
    .filter((d) => d !== '')
    .join(' ');
}

function ehListaDeTrechos<T>(v: T[] | T[][]): v is T[][] {
  return v.length > 0 && Array.isArray(v[0]);
}

/**
 * Caminho SVG ("M x y L x y ...") da rota dentro de largura x altura, com margem.
 * Projeção equiretangular local: a longitude é corrigida por cos(latitude média),
 * a proporção é mantida e a rota fica centralizada. Norte em cima.
 * Aceita a rota num trecho só ou em vários (buraco de GPS, pausa): a caixa e a escala são as
 * de todos juntos e cada trecho vira um subpath. Trecho com menos de 2 pontos sai; sem nada
 * desenhável → string vazia.
 */
export function rotaParaPathSvg(
  pontos: Ponto[] | Ponto[][],
  largura: number,
  altura: number,
  margem: number,
): string {
  const trechos = (ehListaDeTrechos(pontos) ? pontos : [pontos]).filter((t) => t.length >= 2);
  const box = bboxDe(trechos.flat());
  if (!box) return '';

  const cos = Math.cos((((box.minLat + box.maxLat) / 2) * Math.PI) / 180);
  const dx = (box.maxLng - box.minLng) * cos;
  const dy = box.maxLat - box.minLat;
  const livreX = Math.max(largura - 2 * margem, 0);
  const livreY = Math.max(altura - 2 * margem, 0);

  // Eixo sem extensão não limita a escala; rota de um ponto só (ambos sem extensão) usa 1.
  const razao = (livre: number, d: number) => (d > 0 ? livre / d : Infinity);
  const melhor = Math.min(razao(livreX, dx), razao(livreY, dy));
  const escala = Number.isFinite(melhor) ? melhor : 1;

  const offX = margem + (livreX - dx * escala) / 2;
  const offY = margem + (livreY - dy * escala) / 2;

  return pontosParaPathSvg(
    trechos.map((t) =>
      t.map((p) => ({
        x: offX + (p.lng - box.minLng) * cos * escala,
        y: offY + (box.maxLat - p.lat) * escala,
      })),
    ),
  );
}

/**
 * Trechos da rota salva: decodifica a polyline e corta nos índices de `quebras` (onde começa cada
 * trecho a partir do 2º, no array de pontos concatenado). Índices inválidos (não inteiros, fora
 * de 1..n-1, repetidos ou fora de ordem) são ignorados; trechos com menos de 2 pontos saem.
 * Sem quebras (cárdio antigo) → a rota inteira num trecho só.
 */
export function segmentosDaRota(
  polyline: string | null | undefined,
  quebras?: number[] | null,
): Ponto[][] {
  const pontos = decodePolyline(polyline);
  if (pontos.length < 2) return [];
  const cortes: number[] = [];
  for (const q of Array.isArray(quebras) ? quebras : []) {
    const anterior = cortes.length > 0 ? cortes[cortes.length - 1] : 0;
    if (Number.isInteger(q) && q > anterior && q < pontos.length) cortes.push(q);
  }
  const trechos: Ponto[][] = [];
  let inicio = 0;
  for (const fim of [...cortes, pontos.length]) {
    trechos.push(pontos.slice(inicio, fim));
    inicio = fim;
  }
  return trechos.filter((t) => t.length >= 2);
}

/**
 * Douglas-Peucker iterativo (sem recursão) em metros: projeção local com
 * x = lng·111320·cos(lat0) e y = lat·110540. Mantém o primeiro e o último ponto;
 * com menos de 3 pontos devolve uma cópia. Não altera a entrada.
 */
export function simplificarRota(pontos: Ponto[], toleranciaM: number): Ponto[] {
  const n = pontos.length;
  if (n < 3) return pontos.map((p) => ({ ...p }));

  const mLng = metrosPorGrauLng(pontos[0].lat);
  const xs = pontos.map((p) => p.lng * mLng);
  const ys = pontos.map((p) => p.lat * M_POR_GRAU_LAT);

  const distSegmento = (i: number, a: number, b: number): number => {
    const dx = xs[b] - xs[a];
    const dy = ys[b] - ys[a];
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) return Math.hypot(xs[i] - xs[a], ys[i] - ys[a]);
    const t = Math.max(0, Math.min(1, ((xs[i] - xs[a]) * dx + (ys[i] - ys[a]) * dy) / len2));
    return Math.hypot(xs[i] - (xs[a] + t * dx), ys[i] - (ys[a] + t * dy));
  };

  const manter = new Uint8Array(n);
  manter[0] = 1;
  manter[n - 1] = 1;
  const pilha: [number, number][] = [[0, n - 1]];
  while (pilha.length > 0) {
    const [a, b] = pilha.pop() as [number, number];
    let maior = -1;
    let idx = -1;
    for (let i = a + 1; i < b; i += 1) {
      const d = distSegmento(i, a, b);
      if (d > maior) {
        maior = d;
        idx = i;
      }
    }
    if (idx >= 0 && maior > toleranciaM) {
      manter[idx] = 1;
      pilha.push([a, idx], [idx, b]);
    }
  }
  return pontos.filter((_, i) => manter[i] === 1).map((p) => ({ ...p }));
}
