import { describe, expect, it } from 'vitest';
import {
  ARTE,
  FOTO_FEED,
  FOTO_STORY,
  dadosParaCompartilhar,
  enquadrarFoto,
  esconderPontas,
  esconderPontasTrechos,
  formatDuracaoCard,
  medidasCard,
  numerosCard,
  opcoesCaptura,
  pontosDoCard,
  projetarNoMapa,
  rotuloAcessivelCard,
  tituloCard,
  type CardioParaCompartilhar,
} from './cardioCompartilhar';
import { haversineM } from './cardioGps';
import { encodePolyline, type Ponto } from './polyline';

// Reta para o norte: 1 grau de latitude ≈ 111.195 m. Pontos a cada `passoM` metros.
const M_POR_GRAU = (Math.PI / 180) * 6371000;
function reta(n: number, passoM: number): Ponto[] {
  return Array.from({ length: n }, (_, i) => ({ lat: -23 + (i * passoM) / M_POR_GRAU, lng: -46 }));
}
function comprimento(p: Ponto[]): number {
  let t = 0;
  for (let i = 1; i < p.length; i++) t += haversineM(p[i - 1], p[i]);
  return t;
}

const completo: CardioParaCompartilhar = {
  tipo: 'corrida',
  distanciaM: 5080,
  duracaoS: 1712,
  kcal: 412,
  polyline: null,
  quebras: null,
};

describe('constantes', () => {
  it('artes de Story e Feed', () => {
    expect(ARTE.story).toEqual({ largura: 1080, altura: 1920 });
    expect(ARTE.feed).toEqual({ largura: 1080, altura: 1350 });
  });
});

describe('dadosParaCompartilhar', () => {
  const base = { tipo: 'corrida' as const, distanceM: 5080, elapsedS: 2000, movingS: 1712, kcal: 411.6, polyline: 'abc' };
  it('usa movingS quando válido e arredonda kcal', () => {
    const d = dadosParaCompartilhar(base);
    expect(d).toEqual({ tipo: 'corrida', distanciaM: 5080, duracaoS: 1712, kcal: 412, polyline: 'abc', quebras: null });
  });
  it('leva as quebras da rota quando houver (lista vazia ou ausente vira null)', () => {
    expect(dadosParaCompartilhar({ ...base, quebras: [3, 9] }).quebras).toEqual([3, 9]);
    expect(dadosParaCompartilhar({ ...base, quebras: [] }).quebras).toBeNull();
    expect(dadosParaCompartilhar({ ...base, quebras: null }).quebras).toBeNull();
  });
  it('cai no elapsedS sem movingS válido', () => {
    expect(dadosParaCompartilhar({ ...base, movingS: 0 }).duracaoS).toBe(2000);
    expect(dadosParaCompartilhar({ ...base, movingS: null }).duracaoS).toBe(2000);
    expect(dadosParaCompartilhar({ ...base, movingS: NaN }).duracaoS).toBe(2000);
  });
  it('distância, kcal e polyline ausentes viram null', () => {
    const d = dadosParaCompartilhar({ ...base, distanceM: 0.5, kcal: 0, polyline: '' });
    expect(d.distanciaM).toBeNull();
    expect(d.kcal).toBeNull();
    expect(d.polyline).toBeNull();
    expect(dadosParaCompartilhar({ ...base, distanceM: null, kcal: NaN, polyline: null })).toMatchObject({
      distanciaM: null,
      kcal: null,
      polyline: null,
    });
    expect(dadosParaCompartilhar({ ...base, kcal: -5 }).kcal).toBeNull();
  });
});

describe('esconderPontas', () => {
  it('corta 200 m de cada lado com interpolação', () => {
    const pts = reta(11, 100); // 1000 m
    const r = esconderPontas(pts);
    expect(r.cortado).toBe(true);
    expect(comprimento(r.pontos)).toBeGreaterThan(600 - 1);
    expect(comprimento(r.pontos)).toBeLessThan(600 + 1);
    expect(haversineM(pts[0], r.pontos[0])).toBeGreaterThan(199);
    expect(haversineM(pts[0], r.pontos[0])).toBeLessThan(201);
  });
  it('interpola quando o corte cai entre pontos', () => {
    const pts = reta(5, 250); // 1000 m, corte em 200 cai dentro do primeiro trecho
    const r = esconderPontas(pts);
    expect(Math.abs(comprimento(r.pontos) - 600)).toBeLessThan(1);
    expect(Math.abs(haversineM(pts[0], r.pontos[0]) - 200)).toBeLessThan(1);
  });
  it('rota de 800 m não corta; 801 m corta', () => {
    const a = esconderPontas(reta(9, 99.9)); // 799,2 m
    expect(a.cortado).toBe(false);
    expect(a.pontos).toHaveLength(9);
    const b = esconderPontas(reta(2, 801.5));
    expect(b.cortado).toBe(true);
    expect(Math.abs(comprimento(b.pontos) - 401)).toBeLessThan(1);
  });
  it('menos de 2 pontos não corta e a entrada não muda', () => {
    expect(esconderPontas([]).cortado).toBe(false);
    expect(esconderPontas(reta(1, 0)).cortado).toBe(false);
    const pts = reta(11, 100);
    const copia = JSON.parse(JSON.stringify(pts));
    const r = esconderPontas(pts);
    expect(pts).toEqual(copia);
    expect(r.pontos).not.toBe(pts);
    const s = esconderPontas(reta(3, 100));
    expect(s.pontos).toHaveLength(3);
  });
});

describe('esconderPontasTrechos (rota com buraco de GPS ou pausa)', () => {
  // Dois trechos de 500 m para o norte, com um salto de 1 km entre eles (não conta como percurso).
  const deslocar = (pts: Ponto[], m: number) => pts.map((p) => ({ ...p, lat: p.lat + m / M_POR_GRAU }));
  const a = reta(6, 100);
  const b = deslocar(reta(6, 100), 1500);

  it('mede só o percurso dos trechos e corta 200 m do começo do 1º e do fim do último', () => {
    const r = esconderPontasTrechos([a, b]);
    expect(r.cortado).toBe(true);
    expect(r.trechos).toHaveLength(2);
    expect(Math.abs(comprimento(r.trechos[0]) - 300)).toBeLessThan(1);
    expect(Math.abs(comprimento(r.trechos[1]) - 300)).toBeLessThan(1);
    expect(Math.abs(haversineM(a[0], r.trechos[0][0]) - 200)).toBeLessThan(1);
    expect(Math.abs(haversineM(b[5], r.trechos[1][r.trechos[1].length - 1]) - 200)).toBeLessThan(1);
  });

  it('trecho inteiro dentro da ponta escondida sai', () => {
    const curto = reta(2, 150); // 150 m no começo: some no corte de 200 m
    const longo = deslocar(reta(11, 100), 2000);
    const r = esconderPontasTrechos([curto, longo]);
    expect(r.cortado).toBe(true);
    expect(r.trechos).toHaveLength(1);
    expect(Math.abs(comprimento(r.trechos[0]) - (1000 - 50 - 200))).toBeLessThan(1);
  });

  it('percurso somado de até 800 m não corta (mesmo com o salto grande)', () => {
    const r = esconderPontasTrechos([reta(5, 99.9), deslocar(reta(5, 99.9), 3000)]); // 399,6 + 399,6 m
    expect(r.cortado).toBe(false);
    expect(r.trechos.map((t) => t.length)).toEqual([5, 5]);
  });

  it('um trecho só corta igual ao esconderPontas', () => {
    const pts = reta(11, 100);
    expect(esconderPontasTrechos([pts]).trechos).toEqual([esconderPontas(pts).pontos]);
  });
});

describe('textos', () => {
  it('formatDuracaoCard', () => {
    expect(formatDuracaoCard(1712)).toBe('00:28:32');
    expect(formatDuracaoCard(36000 + 61)).toBe('10:01:01');
    expect(formatDuracaoCard(-3)).toBe('00:00:00');
  });
  it('tituloCard', () => {
    expect(tituloCard('corrida')).toBe('CORRIDA');
    expect(tituloCard('bike_ergometrica')).toBe('BIKE ERGOMÉTRICA');
  });
  it('numerosCard completo e parcial', () => {
    expect(numerosCard(completo)).toEqual([
      { valor: '5,08 KM', rotulo: 'DISTÂNCIA' },
      { valor: '00:28:32', rotulo: 'DURAÇÃO' },
      { valor: '412 KCAL', rotulo: 'CALORIAS' },
    ]);
    expect(numerosCard({ ...completo, distanciaM: null })).toEqual([
      { valor: '00:28:32', rotulo: 'DURAÇÃO' },
      { valor: '412 KCAL', rotulo: 'CALORIAS' },
    ]);
    expect(numerosCard({ ...completo, distanciaM: null, kcal: null })).toHaveLength(1);
  });
  it('rotuloAcessivelCard', () => {
    expect(rotuloAcessivelCard(completo, 'foto')).toBe('Card da corrida com foto: 5,08 km em 00:28:32, 412 kcal');
    expect(rotuloAcessivelCard(completo, 'mapa')).toBe(
      'Card da corrida com o mapa do trajeto: 5,08 km em 00:28:32, 412 kcal',
    );
    expect(rotuloAcessivelCard({ ...completo, distanciaM: null, kcal: null }, 'foto')).toBe(
      'Card da corrida com foto: 00:28:32',
    );
    expect(rotuloAcessivelCard({ ...completo, kcal: null }, 'foto')).toBe(
      'Card da corrida com foto: 5,08 km em 00:28:32',
    );
  });
});

describe('medidasCard', () => {
  it('alturas na escala da POC', () => {
    expect(medidasCard('story', 360).altura).toBe(640);
    expect(medidasCard('feed', 360).altura).toBe(450);
    expect(medidasCard('story', 360).largura).toBe(360);
  });
  it('valores base da POC', () => {
    const s = medidasCard('story', 360);
    const f = medidasCard('feed', 360);
    expect(s.margem).toBe(14);
    expect(s.margemBase).toBe(16);
    expect(f.margemBase).toBe(14);
    expect(s.logo).toBe(28);
    expect(s.marcaFonte).toBe(15);
    expect(s.tituloFonte).toBe(17);
    expect(s.numeroFonte).toBe(21);
    expect(s.rotuloFonte).toBe(9.5);
    expect(s.rotaLargura).toBeCloseTo(86.4);
    expect(f.rotaLargura).toBeCloseTo(144);
    expect(s.faixaAltura).toBe(150);
    expect(f.faixaAltura).toBe(118);
    expect(s.rotaBrancaHalo).toBe(5.5);
    expect(s.rotaBranca).toBe(2.6);
    expect(s.rotaVerdeHalo).toBe(6);
    expect(s.rotaVerde).toBe(4);
  });
  it('largura 720 dobra tudo', () => {
    const a = medidasCard('story', 360);
    const b = medidasCard('story', 720);
    for (const k of Object.keys(a) as (keyof typeof a)[]) {
      if (k === 'areaRotaMapa') continue;
      expect(b[k]).toBeCloseTo((a[k] as number) * 2);
    }
    expect(b.areaRotaMapa.altura).toBeCloseTo(a.areaRotaMapa.altura * 2);
  });
  it('área da rota no mapa: 58% da altura, centro a 41% (story) e 40% (feed)', () => {
    const s = medidasCard('story', 360);
    expect(s.areaRotaMapa.altura).toBeCloseTo(640 * 0.58);
    expect(s.areaRotaMapa.y + s.areaRotaMapa.altura / 2).toBeCloseTo(640 * 0.41);
    const f = medidasCard('feed', 360);
    expect(f.areaRotaMapa.y + f.areaRotaMapa.altura / 2).toBeCloseTo(450 * 0.4);
    expect(s.areaRotaMapa.x).toBeGreaterThan(0);
    expect(s.areaRotaMapa.x + s.areaRotaMapa.largura).toBeLessThan(360);
    expect(s.areaRotaMapa.y).toBeGreaterThan(0);
  });
});

describe('enquadrarFoto', () => {
  const casos = [
    { nome: 'story', q: [360, 640], cfg: FOTO_STORY },
    { nome: 'feed', q: [360, 450], cfg: FOTO_FEED },
  ] as const;
  for (const fotoDim of [
    [3000, 4000],
    [4000, 3000],
    [1000, 1000],
  ]) {
    for (const c of casos) {
      it(`cobre o quadro (${c.nome}, foto ${fotoDim.join('x')})`, () => {
        const r = enquadrarFoto({
          fotoLargura: fotoDim[0],
          fotoAltura: fotoDim[1],
          quadroLargura: c.q[0],
          quadroAltura: c.q[1],
          ...c.cfg,
        });
        expect(r.left).toBeLessThanOrEqual(1e-9);
        expect(r.top).toBeLessThanOrEqual(1e-9);
        expect(r.left + r.width).toBeGreaterThanOrEqual(c.q[0] - 1e-9);
        expect(r.top + r.height).toBeGreaterThanOrEqual(c.q[1] - 1e-9);
        expect(r.width / r.height).toBeCloseTo(fotoDim[0] / fotoDim[1]);
      });
    }
  }
  it('respeita o foco e o zoom', () => {
    const base = { fotoLargura: 1000, fotoAltura: 2000, quadroLargura: 100, quadroAltura: 100 };
    const meio = enquadrarFoto({ ...base, focoY: 0.5, zoom: 1 });
    expect(meio.width).toBeCloseTo(100);
    expect(meio.height).toBeCloseTo(200);
    expect(meio.top).toBeCloseTo(-50);
    const topo = enquadrarFoto({ ...base, focoY: 0, zoom: 1 });
    expect(topo.top).toBeCloseTo(0);
    const baixo = enquadrarFoto({ ...base, focoY: 1, zoom: 1 });
    expect(baixo.top).toBeCloseTo(-100);
    const zoom = enquadrarFoto({ ...base, focoY: 0.5, zoom: 1.5 });
    expect(zoom.width).toBeCloseTo(150);
    expect(zoom.left).toBeCloseTo(-25);
    const zoomMenor1 = enquadrarFoto({ ...base, focoY: 0.5, zoom: 0.5 });
    expect(zoomMenor1.width).toBeCloseTo(100);
  });
  it('foto inválida devolve o quadro', () => {
    const r = enquadrarFoto({ fotoLargura: 0, fotoAltura: 0, quadroLargura: 100, quadroAltura: 50, focoY: 0.5, zoom: 1 });
    expect(r).toEqual({ width: 100, height: 50, left: 0, top: 0 });
  });
});

describe('projetarNoMapa', () => {
  const lim = { norte: -22.9, sul: -23.1, leste: -46.5, oeste: -46.7 };
  it('cantos nos cantos do retângulo', () => {
    const [nw, se] = projetarNoMapa(
      [
        { lat: lim.norte, lng: lim.oeste },
        { lat: lim.sul, lng: lim.leste },
      ],
      lim,
      200,
      300,
    );
    expect(nw.x).toBeCloseTo(0);
    expect(nw.y).toBeCloseTo(0);
    expect(se.x).toBeCloseTo(200);
    expect(se.y).toBeCloseTo(300);
  });
  it('meio da latitude não é linear (Mercator) e x é linear', () => {
    const lim2 = { norte: 60, sul: 0, leste: 10, oeste: 0 };
    const [m] = projetarNoMapa([{ lat: 30, lng: 5 }], lim2, 100, 100);
    expect(m.x).toBeCloseTo(50);
    expect(m.y).toBeGreaterThan(50 + 1);
    const [c] = projetarNoMapa([{ lat: 30, lng: 5 }], { norte: 30.1, sul: 29.9, leste: 10, oeste: 0 }, 100, 100);
    expect(c.y).toBeCloseTo(50, 0);
  });
  it('limites degenerados não geram NaN', () => {
    const [p] = projetarNoMapa([{ lat: 1, lng: 1 }], { norte: 1, sul: 1, leste: 1, oeste: 1 }, 100, 100);
    expect(Number.isFinite(p.x)).toBe(true);
    expect(Number.isFinite(p.y)).toBe(true);
  });
});

describe('opcoesCaptura', () => {
  it('divide pela densidade de pixels', () => {
    expect(opcoesCaptura('story', 3)).toEqual({ format: 'png', quality: 1, result: 'tmpfile', width: 360, height: 640 });
    expect(opcoesCaptura('feed', 2)).toMatchObject({ width: 540, height: 675 });
  });
  it('pixelRatio inválido cai em 1', () => {
    expect(opcoesCaptura('story', 0)).toMatchObject({ width: 1080, height: 1920 });
  });
});

describe('pontosDoCard', () => {
  it('sem polyline devolve vazio sem cortar', () => {
    expect(pontosDoCard(null, true)).toEqual({ pontos: [], trechos: [], cortado: false });
    expect(pontosDoCard('', false)).toEqual({ pontos: [], trechos: [], cortado: false });
  });
  it('sem corte devolve os pontos decodificados', () => {
    const enc = encodePolyline([{ lat: -23.5, lng: -46.6 }, { lat: -23.51, lng: -46.61 }]);
    const r = pontosDoCard(enc, false);
    expect(r.cortado).toBe(false);
    expect(r.pontos).toHaveLength(2);
  });
  it('com quebras devolve os trechos separados (e todos os pontos juntos para enquadrar)', () => {
    const enc = encodePolyline([...reta(3, 100), ...reta(3, 100).map((p) => ({ ...p, lng: -45.99 }))]);
    const r = pontosDoCard(enc, false, [3]);
    expect(r.trechos.map((t) => t.length)).toEqual([3, 3]);
    expect(r.pontos).toHaveLength(6);
    expect(pontosDoCard(enc, false).trechos).toHaveLength(1);
  });
});
