import { describe, expect, it } from 'vitest';
import { segmentosParaDesenho, type PontoGps } from './cardioGps';
import { aparaEsporas, curvaGraus, suavizarPontos } from './cardioRotaSuave';
import { finalizarRota } from './cardioSessao';
import { gaussiano, mulberry32 } from './cardioGps.fixture';
import { decodePolyline, M_POR_GRAU_LAT, metrosPorGrauLng, type Ponto } from './polyline';

// Origem dos cenários e conversão metro ↔ grau (projeção local de polyline.ts).
const LAT0 = -23.58;
const LNG0 = -46.66;
const M_LNG = metrosPorGrauLng(LAT0);

type XY = { x: number; y: number };

const paraPonto = (p: XY): Ponto => ({ lat: LAT0 + p.y / M_POR_GRAU_LAT, lng: LNG0 + p.x / M_LNG });
const paraXY = (p: Ponto): XY => ({ x: (p.lng - LNG0) * M_LNG, y: (p.lat - LAT0) * M_POR_GRAU_LAT });

/** Posição a `m` metros do início de um caminho (em metros), por interpolação. */
function posicaoEm(caminho: XY[], m: number): XY {
  let resto = m;
  for (let i = 1; i < caminho.length; i++) {
    const a = caminho[i - 1];
    const b = caminho[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (resto <= len) {
      const f = len > 0 ? resto / len : 0;
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    }
    resto -= len;
  }
  return caminho[caminho.length - 1];
}

function comprimento(caminho: XY[]): number {
  let t = 0;
  for (let i = 1; i < caminho.length; i++) {
    t += Math.hypot(caminho[i].x - caminho[i - 1].x, caminho[i].y - caminho[i - 1].y);
  }
  return t;
}

type Cenario = {
  caminho: XY[];
  velocidadeMps: number;
  intervaloS: number;
  /** Desvio padrão do erro por eixo, em metros. */
  ruidoM: number;
  /** Precisão informada pelo aparelho em cada leitura. */
  acc: number;
  /** Índice da leitura → deslocamento extra (o "espeto" que entra na casa e volta). */
  espetos?: Record<number, XY>;
  semente?: number;
  segment?: number;
  inicioTs?: number;
};

function simular(c: Cenario): PontoGps[] {
  const gauss = gaussiano(mulberry32(c.semente ?? 7));
  const total = comprimento(c.caminho);
  const n = Math.floor(total / (c.velocidadeMps * c.intervaloS)) + 1;
  const out: PontoGps[] = [];
  for (let i = 0; i < n; i++) {
    const real = posicaoEm(c.caminho, i * c.velocidadeMps * c.intervaloS);
    const extra = c.espetos?.[i] ?? { x: 0, y: 0 };
    const p = paraPonto({
      x: real.x + gauss() * c.ruidoM + extra.x,
      y: real.y + gauss() * c.ruidoM + extra.y,
    });
    out.push({
      ts: (c.inicioTs ?? 0) + i * c.intervaloS * 1000,
      lat: p.lat,
      lng: p.lng,
      acc: c.acc,
      alt: null,
      speed: c.velocidadeMps,
      segment: c.segment ?? 0,
    });
  }
  return out;
}

/** Distância do ponto ao caminho real (menor distância a qualquer trecho). */
function distAoCaminho(p: XY, caminho: XY[]): number {
  let melhor = Infinity;
  for (let i = 1; i < caminho.length; i++) {
    const a = caminho[i - 1];
    const b = caminho[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
    melhor = Math.min(melhor, Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)));
  }
  return melhor;
}

/** Menor distância (m) de qualquer ponto da linha até `alvo`. */
function distMinA(pontos: XY[], alvo: XY): number {
  return Math.min(...pontos.map((p) => Math.hypot(p.x - alvo.x, p.y - alvo.y)));
}

// Rua com uma esquina em (0, 150): sobe 150 m e vira à direita por mais 150 m.
const L_150: XY[] = [
  { x: 0, y: 0 },
  { x: 0, y: 150 },
  { x: 150, y: 150 },
];

function desvios(pontos: Ponto[], caminho: XY[]): { media: number; max: number } {
  const d = pontos.map((p) => distAoCaminho(paraXY(p), caminho));
  return { media: d.reduce((s, v) => s + v, 0) / d.length, max: Math.max(...d) };
}

/** Quantas vezes a linha dá meia-volta (curva maior que `limiteGraus`) entre trechos de mais de 1 m. */
function meiasVoltas(pontos: Ponto[], limiteGraus = 120): number {
  const xy = pontos.map(paraXY);
  const trechos: XY[] = [];
  for (let i = 1; i < xy.length; i++) {
    const v = { x: xy[i].x - xy[i - 1].x, y: xy[i].y - xy[i - 1].y };
    if (Math.hypot(v.x, v.y) > 1) trechos.push(v);
  }
  let n = 0;
  for (let i = 1; i < trechos.length; i++) {
    if (curvaGraus(trechos[i - 1], trechos[i]) > limiteGraus) n += 1;
  }
  return n;
}

// Caminhada na rua como no teste real do dev: GPS de cidade (precisão ~15 m), uma leitura a cada
// 5 s (~7 m de passo, menor que o erro) e dois "espetos" de 18 m que entram nas casas e voltam.
const RUA: XY[] = [
  { x: 0, y: 0 },
  { x: 0, y: 300 },
];
const CAMINHADA_NA_CIDADE: Cenario = {
  caminho: RUA,
  velocidadeMps: 1.4,
  intervaloS: 5,
  ruidoM: 8,
  acc: 15,
  espetos: { 10: { x: 18, y: 0 }, 25: { x: -18, y: 0 } },
};

describe('suavizarPontos', () => {
  it('lista vazia e ponto único voltam iguais', () => {
    expect(suavizarPontos([])).toEqual([]);
    const um = simular({ ...CAMINHADA_NA_CIDADE, caminho: [{ x: 0, y: 0 }, { x: 0, y: 1 }] });
    expect(suavizarPontos(um.slice(0, 1))).toEqual(um.slice(0, 1));
  });

  it('mantém quantidade, ordem, tempo, precisão e segmento de cada leitura', () => {
    const brutos = simular(CAMINHADA_NA_CIDADE);
    const suaves = suavizarPontos(brutos);
    expect(suaves).toHaveLength(brutos.length);
    suaves.forEach((s, i) => {
      expect(s.ts).toBe(brutos[i].ts);
      expect(s.acc).toBe(brutos[i].acc);
      expect(s.segment).toBe(brutos[i].segment);
    });
  });

  it('caminhada na cidade: a linha fica perto da rua e os espetos somem (4 sorteios)', () => {
    for (const semente of [7, 1, 2, 3]) {
      const brutos = simular({ ...CAMINHADA_NA_CIDADE, semente });
      const antes = desvios(brutos, RUA);
      const depois = desvios(suavizarPontos(brutos), RUA);
      expect(antes.max).toBeGreaterThan(18);
      expect(depois.media).toBeLessThan(antes.media * 0.65);
      // Com erro de ~8 m por eixo, as pontas da linha não ficam muito melhores que isso.
      expect(depois.max).toBeLessThan(12);
    }
  });

  it('curva em L: não corta a esquina nem para antes do fim', () => {
    const brutos = simular({ caminho: L_150, velocidadeMps: 1.4, intervaloS: 3, ruidoM: 4, acc: 8 });
    const suaves = suavizarPontos(brutos).map(paraXY);
    const pertoDaEsquina = distMinA(suaves, { x: 0, y: 150 });
    expect(pertoDaEsquina).toBeLessThan(8);
    const fim = suaves[suaves.length - 1];
    expect(Math.hypot(fim.x - 150, fim.y - 150)).toBeLessThan(8);
  });

  it('bike rápida com GPS bom: sem atraso em relação ao caminho', () => {
    const reta: XY[] = [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
    ];
    const brutos = simular({ caminho: reta, velocidadeMps: 8, intervaloS: 2, ruidoM: 3, acc: 5 });
    const suaves = suavizarPontos(brutos);
    const antes = desvios(brutos, reta);
    const depois = desvios(suaves, reta);
    expect(depois.media).toBeLessThan(antes.media * 0.6);
    expect(depois.max).toBeLessThanOrEqual(antes.max);
    // Sem atraso: o fim da linha acompanha a posição real (a ponta só tem o ruído da última leitura).
    const ultimoReal = posicaoEm(reta, (brutos.length - 1) * 16);
    const ultimo = paraXY(suaves[suaves.length - 1]);
    expect(Math.hypot(ultimo.x - ultimoReal.x, ultimo.y - ultimoReal.y)).toBeLessThan(6);
  });

  it('curva com GPS de cidade: a esquina continua lá', () => {
    for (const semente of [7, 1, 2, 3]) {
      const brutos = simular({ ...CAMINHADA_NA_CIDADE, caminho: L_150, espetos: {}, semente });
      const suaves = suavizarPontos(brutos).map(paraXY);
      const pertoDaEsquina = distMinA(suaves, { x: 0, y: 150 });
      expect(pertoDaEsquina).toBeLessThan(12);
    }
  });

  it('bike fazendo curva: não corta a esquina', () => {
    const L: XY[] = [
      { x: 0, y: 0 },
      { x: 0, y: 400 },
      { x: 400, y: 400 },
    ];
    const brutos = simular({ caminho: L, velocidadeMps: 7, intervaloS: 2, ruidoM: 3, acc: 5 });
    const suaves = suavizarPontos(brutos).map(paraXY);
    const pertoDaEsquina = distMinA(suaves, { x: 0, y: 400 });
    expect(pertoDaEsquina).toBeLessThan(8);
    expect(desvios(suavizarPontos(brutos), L).max).toBeLessThan(8);
  });

  it('não liga um segmento ao outro (a retomada após pausa começa onde a pessoa está)', () => {
    const seg0 = simular({ ...CAMINHADA_NA_CIDADE, ruidoM: 2, acc: 5, espetos: {} });
    const longe: XY[] = [
      { x: 500, y: 0 },
      { x: 500, y: 100 },
    ];
    const seg1 = simular({
      caminho: longe,
      velocidadeMps: 1.4,
      intervaloS: 5,
      ruidoM: 2,
      acc: 5,
      segment: 1,
      inicioTs: seg0[seg0.length - 1].ts + 60_000,
    });
    const suaves = suavizarPontos([...seg0, ...seg1]);
    const primeiroSeg1 = paraXY(suaves[seg0.length]);
    expect(suaves[seg0.length].segment).toBe(1);
    expect(Math.hypot(primeiroSeg1.x - 500, primeiroSeg1.y - 0)).toBeLessThan(8);
  });

  it('leituras com o mesmo horário não geram NaN', () => {
    const brutos = simular(CAMINHADA_NA_CIDADE).slice(0, 5);
    brutos[2] = { ...brutos[2], ts: brutos[1].ts };
    for (const p of suavizarPontos(brutos)) {
      expect(Number.isFinite(p.lat)).toBe(true);
      expect(Number.isFinite(p.lng)).toBe(true);
    }
  });
});

describe('finalizarRota com a rota suavizada', () => {
  it('caminhada na cidade sai sem zigue-zague: nenhuma meia-volta (4 sorteios)', () => {
    for (const semente of [7, 1, 2, 3]) {
      const brutos = simular({ ...CAMINHADA_NA_CIDADE, semente });
      expect(meiasVoltas(brutos)).toBeGreaterThan(3);
      const r = finalizarRota(brutos);
      if (!r) throw new Error('rota nula');
      const dec = decodePolyline(r.polyline);
      expect(meiasVoltas(dec)).toBe(0);
      expect(desvios(dec, RUA).max).toBeLessThan(12);
    }
  });

  it('o início salvo é o começo da linha desenhada e a caixa contém a linha', () => {
    const brutos = simular(CAMINHADA_NA_CIDADE);
    const r = finalizarRota(brutos);
    if (!r) throw new Error('rota nula');
    const dec = decodePolyline(r.polyline);
    expect(Math.abs(dec[0].lat - r.startLat)).toBeLessThan(1e-5);
    expect(Math.abs(dec[0].lng - r.startLng)).toBeLessThan(1e-5);
    for (const p of dec) {
      expect(p.lat).toBeGreaterThanOrEqual(r.bbox.minLat - 1e-5);
      expect(p.lat).toBeLessThanOrEqual(r.bbox.maxLat + 1e-5);
      expect(p.lng).toBeGreaterThanOrEqual(r.bbox.minLng - 1e-5);
      expect(p.lng).toBeLessThanOrEqual(r.bbox.maxLng + 1e-5);
    }
  });
});

describe('segmentosParaDesenho com a rota suavizada', () => {
  it('desenho (ao vivo e no resumo) sai sem zigue-zague e perto da rua (4 sorteios)', () => {
    for (const semente of [7, 1, 2, 3]) {
      const brutos = simular({ ...CAMINHADA_NA_CIDADE, semente });
      const seg = segmentosParaDesenho(brutos);
      expect(seg).toHaveLength(1);
      expect(seg[0]).toHaveLength(brutos.length);
      expect(meiasVoltas(seg[0])).toBe(0);
      expect(desvios(seg[0], RUA).max).toBeLessThan(12);
    }
  });
});

describe('aparaEsporas (pontas que voltam para trás)', () => {
  const linha = (xy: XY[]) => xy.map(paraPonto);
  const fim = (pts: Ponto[]) => paraXY(pts[pts.length - 1]);

  it('tira a espora curta do fim (como na corrida do dev: 7 m voltando a 128°)', () => {
    const r = aparaEsporas(linha([{ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 5, y: 95.5 }]));
    expect(r).toHaveLength(2);
    expect(Math.hypot(fim(r).x - 0, fim(r).y - 100)).toBeLessThan(0.5);
  });

  it('tira a espora curta do começo', () => {
    const r = aparaEsporas(linha([{ x: 5, y: 4.5 }, { x: 0, y: 0 }, { x: 0, y: 100 }]));
    expect(r).toHaveLength(2);
    const ini = paraXY(r[0]);
    expect(Math.hypot(ini.x, ini.y)).toBeLessThan(0.5);
  });

  it('mantém a ida e volta de verdade (perna final longa)', () => {
    const r = aparaEsporas(linha([{ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 3, y: 60 }]));
    expect(r).toHaveLength(3);
  });

  it('mantém uma curva normal perto do fim (90°)', () => {
    const r = aparaEsporas(linha([{ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 10, y: 100 }]));
    expect(r).toHaveLength(3);
  });

  it('linha curta demais fica como está', () => {
    expect(aparaEsporas(linha([{ x: 0, y: 0 }, { x: 0, y: 8 }]))).toHaveLength(2);
  });
});

describe('finalizarRota sem espora nas pontas', () => {
  it('as últimas leituras caindo para trás não viram uma volta no fim da rota salva', () => {
    // Perfil da corrida do dev: precisão ~10 m e as 3 últimas leituras recuando até 12 m ao parar.
    const brutos = simular({ ...CAMINHADA_NA_CIDADE, ruidoM: 5, acc: 10, espetos: {} });
    const n = brutos.length;
    for (let j = 0; j < 3; j++) {
      const p = brutos[n - 3 + j];
      const xy = paraXY(p);
      const f = (j + 1) / 3;
      brutos[n - 3 + j] = { ...p, ...paraPonto({ x: xy.x + 7.2 * f, y: xy.y - 12 * f - 7 * (j + 1) }) };
    }
    const r = finalizarRota(brutos);
    if (!r) throw new Error('rota nula');
    expect(meiasVoltas(decodePolyline(r.polyline), 100)).toBe(0);
  });
});
