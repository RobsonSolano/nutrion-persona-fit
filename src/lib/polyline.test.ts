import { describe, expect, it } from 'vitest';
import {
  bboxDe,
  decodePolyline,
  encodePolyline,
  pontosParaPathSvg,
  rotaParaPathSvg,
  segmentosDaRota,
  simplificarRota,
  type Ponto,
} from './polyline';
import { haversineM } from './cardioGps';
import { ROTA_IBIRAPUERA } from './cardioGps.fixture';

// O texto oficial termina em crase + arroba: vxq`@
const EXEMPLO_GOOGLE = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';

describe('decodePolyline', () => {
  it('decodifica o exemplo oficial do Google', () => {
    const pts = decodePolyline(EXEMPLO_GOOGLE);
    expect(pts).toHaveLength(3);
    expect(pts[0]).toEqual({ lat: 38.5, lng: -120.2 });
    expect(pts[1]).toEqual({ lat: 40.7, lng: -120.95 });
    expect(pts[2]).toEqual({ lat: 43.252, lng: -126.453 });
  });

  it('texto vazio ou nulo devolve lista vazia', () => {
    expect(decodePolyline('')).toEqual([]);
    expect(decodePolyline(null)).toEqual([]);
    expect(decodePolyline(undefined)).toEqual([]);
  });

  it('texto truncado não lança e ignora o ponto incompleto', () => {
    expect(decodePolyline('_p~iF~ps|U_ulL')).toEqual([{ lat: 38.5, lng: -120.2 }]);
  });
});

describe('encodePolyline', () => {
  it('codifica o exemplo oficial do Google', () => {
    const txt = encodePolyline([
      { lat: 38.5, lng: -120.2 },
      { lat: 40.7, lng: -120.95 },
      { lat: 43.252, lng: -126.453 },
    ]);
    expect(txt).toBe(EXEMPLO_GOOGLE);
  });

  it('lista vazia gera texto vazio', () => {
    expect(encodePolyline([])).toBe('');
  });

  it('ida e volta preserva os pontos (precisão 1e5)', () => {
    const pts = [
      { lat: -23.55052, lng: -46.63331 },
      { lat: -23.55101, lng: -46.63222 },
      { lat: -23.5, lng: 0 },
      { lat: 0, lng: 179.99999 },
    ];
    expect(decodePolyline(encodePolyline(pts))).toEqual(pts);
  });
});

describe('bboxDe', () => {
  it('rota vazia devolve null', () => {
    expect(bboxDe([])).toBeNull();
  });

  it('calcula os limites', () => {
    expect(
      bboxDe([
        { lat: 1, lng: 5 },
        { lat: -2, lng: 7 },
        { lat: 3, lng: -1 },
      ]),
    ).toEqual({ minLat: -2, minLng: -1, maxLat: 3, maxLng: 7 });
  });
});

function numerosDoPath(path: string): number[][] {
  return path
    .split(/[ML]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => s.split(/\s+/).map(Number));
}

describe('rotaParaPathSvg', () => {
  it('rota vazia ou com 1 ponto devolve string vazia', () => {
    expect(rotaParaPathSvg([], 100, 100, 5)).toBe('');
    expect(rotaParaPathSvg([{ lat: 1, lng: 1 }], 100, 100, 5)).toBe('');
  });

  it('começa com M, usa L e fica dentro da caixa respeitando a margem', () => {
    const pts = [
      { lat: -23.55, lng: -46.65 },
      { lat: -23.54, lng: -46.64 },
      { lat: -23.545, lng: -46.63 },
    ];
    const path = rotaParaPathSvg(pts, 200, 100, 10);
    expect(path.startsWith('M ')).toBe(true);
    expect(path.match(/L/g)).toHaveLength(2);
    for (const [x, y] of numerosDoPath(path)) {
      expect(x).toBeGreaterThanOrEqual(10 - 0.1);
      expect(x).toBeLessThanOrEqual(190 + 0.1);
      expect(y).toBeGreaterThanOrEqual(10 - 0.1);
      expect(y).toBeLessThanOrEqual(90 + 0.1);
    }
  });

  it('preserva a proporção (corrigindo a longitude pelo cosseno da latitude)', () => {
    // 0,01° de lat e 0,01° de lng a 60° de latitude: a largura vale cos(60°) = 0,5 da altura.
    const pts = [
      { lat: 60, lng: 10 },
      { lat: 60.01, lng: 10.01 },
    ];
    const [[x1, y1], [x2, y2]] = numerosDoPath(rotaParaPathSvg(pts, 1000, 1000, 0));
    const dx = Math.abs(x2 - x1);
    const dy = Math.abs(y2 - y1);
    expect(dx / dy).toBeCloseTo(Math.cos((60.005 * Math.PI) / 180), 1);
  });

  it('norte fica em cima (y menor para latitude maior)', () => {
    const [[, ySul], [, yNorte]] = numerosDoPath(
      rotaParaPathSvg(
        [
          { lat: 0, lng: 0 },
          { lat: 0.01, lng: 0 },
        ],
        100,
        100,
        0,
      ),
    );
    expect(yNorte).toBeLessThan(ySul);
  });

  it('centraliza a rota no lado que sobra', () => {
    // Rota só vertical numa caixa larga: o x fica no meio.
    const pts = [
      { lat: 0, lng: 0 },
      { lat: 0.01, lng: 0 },
    ];
    const [[x1], [x2]] = numerosDoPath(rotaParaPathSvg(pts, 200, 100, 0));
    expect(x1).toBeCloseTo(100, 1);
    expect(x2).toBeCloseTo(100, 1);
  });

  it('pontos todos iguais não geram NaN', () => {
    const p = { lat: 1, lng: 1 };
    const path = rotaParaPathSvg([p, p, p], 100, 100, 5);
    expect(path).not.toContain('NaN');
    expect(path.startsWith('M ')).toBe(true);
  });
});

describe('rotaParaPathSvg com vários trechos (buraco de GPS ou pausa)', () => {
  const a: Ponto[] = [
    { lat: 0, lng: 0 },
    { lat: 0.01, lng: 0 },
  ];
  const b: Ponto[] = [
    { lat: 0.02, lng: 0.01 },
    { lat: 0.03, lng: 0.01 },
    { lat: 0.03, lng: 0.02 },
  ];

  it('cada trecho começa com um M novo (sem L ligando um trecho ao outro)', () => {
    const path = rotaParaPathSvg([a, b], 100, 100, 5);
    expect(path.match(/M/g)).toHaveLength(2);
    expect(path.match(/L/g)).toHaveLength(3);
  });

  it('mesma projeção para todos: igual ao desenho da rota inteira, só trocando o L por M', () => {
    const junto = rotaParaPathSvg([...a, ...b], 100, 100, 5);
    const separado = rotaParaPathSvg([a, b], 100, 100, 5);
    expect(numerosDoPath(separado)).toEqual(numerosDoPath(junto));
  });

  it('trecho de 1 ponto sai; nada desenhável devolve vazio', () => {
    expect(rotaParaPathSvg([a, [{ lat: 5, lng: 5 }]], 100, 100, 5).match(/M/g)).toHaveLength(1);
    expect(rotaParaPathSvg([[{ lat: 1, lng: 1 }], []], 100, 100, 5)).toBe('');
    expect(rotaParaPathSvg([], 100, 100, 5)).toBe('');
  });

  it('pontosParaPathSvg aceita trechos já projetados', () => {
    expect(
      pontosParaPathSvg([
        [
          { x: 1, y: 2 },
          { x: 3, y: 4 },
        ],
        [
          { x: 5, y: 6 },
          { x: 7, y: 8 },
        ],
      ]),
    ).toBe('M 1 2 L 3 4 M 5 6 L 7 8');
    expect(pontosParaPathSvg([{ x: 1, y: 2 }, { x: 3, y: 4 }])).toBe('M 1 2 L 3 4');
  });
});

describe('segmentosDaRota (rota salva com as quebras)', () => {
  const pts: Ponto[] = Array.from({ length: 6 }, (_, i) => ({ lat: i / 100, lng: i / 100 }));
  const enc = encodePolyline(pts);
  const em = (...idx: number[]) => idx.map((i) => pts[i]);

  it('sem quebras devolve a rota inteira num trecho só', () => {
    expect(segmentosDaRota(enc)).toEqual([em(0, 1, 2, 3, 4, 5)]);
    expect(segmentosDaRota(enc, null)).toEqual([em(0, 1, 2, 3, 4, 5)]);
    expect(segmentosDaRota(enc, [])).toEqual([em(0, 1, 2, 3, 4, 5)]);
  });

  it('corta nos índices onde cada trecho começa', () => {
    expect(segmentosDaRota(enc, [2, 4])).toEqual([em(0, 1), em(2, 3), em(4, 5)]);
  });

  it('trecho com menos de 2 pontos sai', () => {
    expect(segmentosDaRota(enc, [1, 3])).toEqual([em(1, 2), em(3, 4, 5)]);
    expect(segmentosDaRota(enc, [5])).toEqual([em(0, 1, 2, 3, 4)]);
  });

  it('ignora índices inválidos: fora da faixa, repetidos, fora de ordem, não inteiros', () => {
    expect(segmentosDaRota(enc, [0, 3, 3, 2, 99, -1, 2.5, Number.NaN])).toEqual([
      em(0, 1, 2),
      em(3, 4, 5),
    ]);
  });

  it('polyline vazia, nula ou de 1 ponto devolve []', () => {
    expect(segmentosDaRota(null, [1])).toEqual([]);
    expect(segmentosDaRota(undefined)).toEqual([]);
    expect(segmentosDaRota('')).toEqual([]);
    expect(segmentosDaRota(encodePolyline([pts[0]]))).toEqual([]);
  });

  it('quebras que não são lista (dado estranho do banco) são ignoradas', () => {
    expect(segmentosDaRota(enc, 'x' as unknown as number[])).toEqual([em(0, 1, 2, 3, 4, 5)]);
  });
});

describe('simplificarRota', () => {
  const pts = () => decodePolyline(ROTA_IBIRAPUERA);
  const dist = (r: { lat: number; lng: number }[]) =>
    r.reduce((s, p, i) => (i === 0 ? 0 : s + haversineM(r[i - 1], p)), 0);

  it('menos de 3 pontos devolve cópia', () => {
    const entrada = [{ lat: 1, lng: 2 }, { lat: 3, lng: 4 }];
    const saida = simplificarRota(entrada, 4);
    expect(saida).toEqual(entrada);
    expect(saida).not.toBe(entrada);
    expect(simplificarRota([], 4)).toEqual([]);
  });

  it('remove ponto colinear e mantém extremos', () => {
    const r = simplificarRota(
      [{ lat: 0, lng: 0 }, { lat: 0.0001, lng: 0 }, { lat: 0.0002, lng: 0 }],
      4,
    );
    expect(r).toEqual([{ lat: 0, lng: 0 }, { lat: 0.0002, lng: 0 }]);
  });

  it('Ibirapuera com 4 m: menos pontos, mesmo início e fim, distância dentro de 1%', () => {
    const orig = pts();
    expect(orig).toHaveLength(240);
    const r = simplificarRota(orig, 4);
    expect(r.length).toBeLessThan(orig.length);
    expect(r[0]).toEqual(orig[0]);
    expect(r[r.length - 1]).toEqual(orig[orig.length - 1]);
    expect(Math.abs(dist(r) - dist(orig)) / dist(orig)).toBeLessThan(0.01);
  });

  it('não altera a entrada', () => {
    const orig = pts();
    const copia = JSON.stringify(orig);
    simplificarRota(orig, 4);
    expect(JSON.stringify(orig)).toBe(copia);
  });
});
