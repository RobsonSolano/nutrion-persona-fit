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

/**
 * Caminho SVG ("M x y L x y ...") da rota dentro de largura x altura, com margem.
 * Projeção equiretangular local: a longitude é corrigida por cos(latitude média),
 * a proporção é mantida e a rota fica centralizada. Norte em cima.
 * Rota vazia ou com 1 ponto → string vazia.
 */
export function rotaParaPathSvg(
  pontos: Ponto[],
  largura: number,
  altura: number,
  margem: number,
): string {
  const box = bboxDe(pontos);
  if (!box || pontos.length < 2) return '';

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

  return pontos
    .map((p, idx) => {
      const x = arred(offX + (p.lng - box.minLng) * cos * escala);
      const y = arred(offY + (box.maxLat - p.lat) * escala);
      return `${idx === 0 ? 'M' : 'L'} ${x} ${y}`;
    })
    .join(' ');
}
