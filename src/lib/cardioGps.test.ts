import { describe, expect, it } from 'vitest';
import {
  acumularPontos,
  avaliarPonto,
  ehLacuna,
  gpsPronto,
  haversineM,
  LACUNA_DESLOCAMENTO_M,
  LACUNA_GPS_S,
  PRECISAO_MAX_M,
  PRECISAO_PRONTO_M,
  qualidadeGps,
  ritmoAtualSegKm,
  ritmoMedioSegKm,
  segmentosParaDesenho,
  segundosSemGps,
  tetoGpsMps,
  trajetoVazio,
  velocidadeAtualMps,
  type PontoGps,
} from './cardioGps';
import { gerarLeiturasSimuladas, ROTA_IBIRAPUERA } from './cardioGps.fixture';
import { decodePolyline } from './polyline';

const LAT = -23.58025;
const LNG = -46.66101;
// 1 m de latitude em graus
const M_LAT = 1 / 110540;

function pt(p: Partial<PontoGps> & { ts: number }): PontoGps {
  return { lat: LAT, lng: LNG, acc: 5, alt: null, speed: null, segment: 0, ...p };
}

function paraPontos(l: ReturnType<typeof gerarLeiturasSimuladas>): PontoGps[] {
  return l.map((x) => ({ ...x, segment: 0 }));
}

describe('fixture do Ibirapuera', () => {
  const rota = decodePolyline(ROTA_IBIRAPUERA);

  it('tem 240 pontos, começa e termina no mesmo lugar e mede 5078 m', () => {
    expect(rota).toHaveLength(240);
    expect(rota[0].lat).toBeCloseTo(-23.58025, 5);
    expect(rota[0].lng).toBeCloseTo(-46.66101, 5);
    expect(rota[239].lat).toBeCloseTo(-23.58025, 5);
    expect(rota[239].lng).toBeCloseTo(-46.66101, 5);
    let total = 0;
    for (let i = 1; i < rota.length; i++) total += haversineM(rota[i - 1], rota[i]);
    expect(Math.abs(total - 5078)).toBeLessThanOrEqual(1);
  });

  it('o gerador é determinístico para a mesma semente', () => {
    const a = gerarLeiturasSimuladas({ velocidadeMps: 3, semente: 7, maxLeituras: 50 });
    const b = gerarLeiturasSimuladas({ velocidadeMps: 3, semente: 7, maxLeituras: 50 });
    const c = gerarLeiturasSimuladas({ velocidadeMps: 3, semente: 8, maxLeituras: 50 });
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });
});

describe('constantes e haversine', () => {
  it('expõe os limiares de precisão', () => {
    expect(PRECISAO_MAX_M).toBe(25);
    expect(PRECISAO_PRONTO_M).toBe(20);
  });

  it('gpsPronto aceita precisão até 20 m', () => {
    expect(gpsPronto(20)).toBe(true);
    expect(gpsPronto(20.1)).toBe(false);
    expect(gpsPronto(null)).toBe(false);
    expect(gpsPronto(undefined)).toBe(false);
  });

  it('haversine: 1 grau de latitude ≈ 111,2 km', () => {
    const d = haversineM({ lat: 0, lng: 0 }, { lat: 1, lng: 0 });
    expect(d).toBeGreaterThan(111190);
    expect(d).toBeLessThan(111200);
    expect(haversineM({ lat: 1, lng: 2 }, { lat: 1, lng: 2 })).toBe(0);
  });

  it('teto por modalidade', () => {
    expect(tetoGpsMps('corrida')).toBe(8);
    expect(tetoGpsMps('caminhada')).toBe(4);
    expect(tetoGpsMps('bike')).toBe(25);
    expect(tetoGpsMps('outro')).toBe(25);
  });
});

describe('avaliarPonto', () => {
  const base = pt({ ts: 0 });

  it('primeiro ponto bom é aceito e vira âncora', () => {
    expect(avaliarPonto(null, null, base, 'caminhada')).toEqual({
      aceito: true,
      somaM: 0,
      novaAncora: true,
    });
  });

  it('descarta precisão ruim (26 m)', () => {
    expect(avaliarPonto(null, null, pt({ ts: 0, acc: 26 }), 'caminhada')).toEqual({
      aceito: false,
      motivo: 'precisao',
    });
  });

  it('descarta timestamp repetido ou anterior', () => {
    expect(avaliarPonto(base, base, pt({ ts: 0 }), 'caminhada')).toEqual({
      aceito: false,
      motivo: 'tempo',
    });
    expect(avaliarPonto(pt({ ts: 5000 }), base, pt({ ts: 4000 }), 'caminhada')).toEqual({
      aceito: false,
      motivo: 'tempo',
    });
  });

  it('descarta salto de 200 m em 2 s em caminhada', () => {
    const longe = pt({ ts: 2000, lat: LAT + 200 * M_LAT });
    expect(avaliarPonto(base, base, longe, 'caminhada')).toEqual({
      aceito: false,
      motivo: 'velocidade',
    });
  });

  it('segmento novo não checa velocidade e não soma distância', () => {
    const longe = pt({ ts: 2000, lat: LAT + 200 * M_LAT, segment: 1 });
    expect(avaliarPonto(base, base, longe, 'caminhada')).toEqual({
      aceito: true,
      somaM: 0,
      novaAncora: true,
    });
  });

  it('jitter: deslocamento pequeno não soma; maior que o limiar soma e vira âncora', () => {
    const perto = pt({ ts: 2000, lat: LAT + 2 * M_LAT });
    expect(avaliarPonto(base, base, perto, 'corrida')).toEqual({
      aceito: true,
      somaM: 0,
      novaAncora: false,
    });
    const mexeu = pt({ ts: 2000, lat: LAT + 10 * M_LAT });
    const r = avaliarPonto(base, base, mexeu, 'corrida');
    expect(r.aceito).toBe(true);
    if (r.aceito) {
      expect(r.somaM).toBeGreaterThan(9.9);
      expect(r.somaM).toBeLessThan(10.1);
      expect(r.novaAncora).toBe(true);
    }
  });
});

describe('acumularPontos', () => {
  it('não muta a entrada', () => {
    const t = trajetoVazio();
    const copia = JSON.stringify(t);
    const pontos = [pt({ ts: 0 }), pt({ ts: 2000, lat: LAT + 10 * M_LAT })];
    acumularPontos(t, pontos, 'corrida');
    expect(JSON.stringify(t)).toBe(copia);
  });

  it('60 leituras de pessoa parada (deriva do POC) somam menos de 10 m', () => {
    const l = gerarLeiturasSimuladas({ velocidadeMps: 0, fracaoRuins: 0, maxLeituras: 60 });
    expect(l).toHaveLength(60);
    const { trajeto } = acumularPontos(trajetoVazio(), paraPontos(l), 'corrida');
    expect(trajeto.distanciaM).toBeLessThan(10);
  });

  it('segmento novo: tempo ativo não inclui o buraco da pausa', () => {
    const pontos = [
      pt({ ts: 0 }),
      pt({ ts: 2000, lat: LAT + 10 * M_LAT }),
      pt({ ts: 602000, lat: LAT + 12 * M_LAT, segment: 1 }),
      pt({ ts: 604000, lat: LAT + 22 * M_LAT, segment: 1 }),
    ];
    const { trajeto } = acumularPontos(trajetoVazio(), pontos, 'corrida');
    expect(trajeto.tempoAtivoS).toBe(4);
    expect(trajeto.distanciaM).toBeGreaterThan(19);
    expect(trajeto.distanciaM).toBeLessThan(21);
  });

  it('conta descartados, recebidos e velocidade máxima do aparelho', () => {
    const pontos = [
      pt({ ts: 0, speed: 3 }),
      pt({ ts: 2000, acc: 40 }),
      pt({ ts: 4000, lat: LAT + 10 * M_LAT, speed: 99 }),
      pt({ ts: 6000, lat: LAT + 20 * M_LAT, speed: 5 }),
    ];
    const { trajeto, aceitos } = acumularPontos(trajetoVazio(), pontos, 'corrida');
    expect(trajeto.recebidos).toBe(4);
    expect(trajeto.descartados).toBe(1);
    expect(aceitos).toHaveLength(3);
    expect(trajeto.maxVelocidadeMps).toBe(5);
    expect(qualidadeGps(trajeto)).toMatchObject({ points: 4, discarded: 1, avg_accuracy_m: 5, gap_s: 0 });
  });

  it('é serializável em JSON', () => {
    const l = gerarLeiturasSimuladas({ velocidadeMps: 3, maxLeituras: 200 });
    const { trajeto } = acumularPontos(trajetoVazio(), paraPontos(l), 'corrida');
    expect(JSON.parse(JSON.stringify(trajeto))).toEqual(trajeto);
  });
});

describe('corrida simulada no Ibirapuera', () => {
  const V = 3.05;
  const leituras = gerarLeiturasSimuladas({
    velocidadeMps: V,
    paradas: [
      { emM: 1065, duracaoS: 45 },
      { emM: 3536, duracaoS: 45 },
    ],
  });
  const { trajeto } = acumularPontos(trajetoVazio(), paraPontos(leituras), 'corrida');

  it('distância dentro de ±3% de 5078 m', () => {
    expect(Math.abs(trajeto.distanciaM - 5078) / 5078).toBeLessThan(0.03);
  });

  it('gera 5 parciais, descarta ruins e mantém a precisão média', () => {
    expect(trajeto.splits).toHaveLength(5);
    expect(trajeto.splits.map((s) => s.km)).toEqual([1, 2, 3, 4, 5]);
    expect(trajeto.descartados).toBeGreaterThan(0);
    const q = qualidadeGps(trajeto);
    expect(q.avg_accuracy_m).not.toBeNull();
    expect(q.avg_accuracy_m as number).toBeLessThanOrEqual(8);
  });

  it('parciais sem parada duram ≈ 328 s (±10%); as com parada, mais', () => {
    for (const i of [0, 2, 4]) {
      expect(trajeto.splits[i].duration_s).toBeGreaterThan(328 * 0.9);
      expect(trajeto.splits[i].duration_s).toBeLessThan(328 * 1.1);
      expect(Number.isInteger(trajeto.splits[i].duration_s)).toBe(true);
    }
    expect(trajeto.splits[1].duration_s).toBeGreaterThan(328 + 30);
  });

  it('ritmo atual ≈ 328 s/km no meio de um trecho sem parada', () => {
    const ate = leituras.filter((l) => l.ts <= 1300 * 1000);
    const { trajeto: t } = acumularPontos(trajetoVazio(), paraPontos(ate), 'corrida');
    const r = ritmoAtualSegKm(t);
    expect(r).not.toBeNull();
    expect(Math.abs((r as number) - 328) / 328).toBeLessThan(0.15);
    const v = velocidadeAtualMps(t);
    expect(v).not.toBeNull();
    expect(Math.abs((v as number) - V) / V).toBeLessThan(0.25);
  });

  it('histórico fica limitado a cerca de 120 s', () => {
    const h = trajeto.historico;
    expect(h[h.length - 1].t - h[0].t).toBeLessThanOrEqual(121);
  });
});

describe('ritmos', () => {
  it('ritmo médio', () => {
    expect(ritmoMedioSegKm(1800, 5000)).toBe(360);
    expect(ritmoMedioSegKm(1800, 0)).toBeNull();
  });

  it('ritmo atual é null com pouca informação', () => {
    expect(ritmoAtualSegKm(trajetoVazio())).toBeNull();
    expect(velocidadeAtualMps(trajetoVazio())).toBeNull();
  });
});

describe('segmentosParaDesenho', () => {
  it('separa por segmento e ignora os de menos de 2 pontos', () => {
    const pontos = [
      pt({ ts: 0, segment: 0 }),
      pt({ ts: 1000, segment: 0, lat: LAT + M_LAT }),
      pt({ ts: 2000, segment: 1 }),
      pt({ ts: 3000, segment: 2 }),
      pt({ ts: 4000, segment: 2, lat: LAT + M_LAT }),
      pt({ ts: 5000, segment: 2, lat: LAT + 2 * M_LAT }),
    ];
    const seg = segmentosParaDesenho(pontos);
    expect(seg).toHaveLength(2);
    expect(seg[0]).toHaveLength(2);
    expect(seg[1]).toHaveLength(3);
    // O desenho é suavizado: o primeiro ponto fica junto da leitura, não idêntico.
    expect(haversineM(seg[0][0], { lat: LAT, lng: LNG })).toBeLessThan(1);
  });
});

describe('lacunas do GPS (Android cortando o GPS com a tela bloqueada)', () => {
  // Leituras a cada 2 s andando para o norte, com um buraco de 40 s (e 80 m) no meio.
  const comBuraco = (): PontoGps[] => {
    const pts: PontoGps[] = [];
    for (let i = 0; i < 10; i++) pts.push(pt({ ts: i * 2000, lat: LAT + i * 2.8 * M_LAT }));
    const t0 = 18_000 + 40_000;
    const y0 = 9 * 2.8 + 80;
    for (let i = 0; i < 10; i++) pts.push(pt({ ts: t0 + i * 2000, lat: LAT + (y0 + i * 2.8) * M_LAT }));
    return pts;
  };

  it('mede o maior buraco e o tempo total em buracos de mais de 20 s', () => {
    const { trajeto } = acumularPontos(trajetoVazio(), comBuraco(), 'corrida');
    const q = qualidadeGps(trajeto);
    expect(q.max_gap_s).toBe(40);
    expect(q.gap_s).toBe(40);
  });

  it('leituras regulares não contam como buraco', () => {
    const pts = Array.from({ length: 20 }, (_, i) => pt({ ts: i * 2000, lat: LAT + i * 2.8 * M_LAT }));
    const q = qualidadeGps(acumularPontos(trajetoVazio(), pts, 'corrida').trajeto);
    expect(q.max_gap_s).toBe(2);
    expect(q.gap_s).toBe(0);
  });

  it('parado no semáforo (60 s sem leitura, sem sair do lugar) não conta como buraco', () => {
    const pts = [
      ...Array.from({ length: 5 }, (_, i) => pt({ ts: i * 2000, lat: LAT + i * 2.8 * M_LAT })),
      pt({ ts: 8000 + 60_000, lat: LAT + (4 * 2.8 + 3) * M_LAT }),
    ];
    const q = qualidadeGps(acumularPontos(trajetoVazio(), pts, 'corrida').trajeto);
    expect(q.gap_s).toBe(0);
    expect(q.max_gap_s).toBe(60);
  });

  it('uma definição só de buraco: mais de 20 s E mais de 60 m, no mesmo segmento', () => {
    expect(LACUNA_GPS_S).toBe(20);
    expect(LACUNA_DESLOCAMENTO_M).toBe(60);
    const a = pt({ ts: 0 });
    const longe = (s: number, m: number, segment = 0) => pt({ ts: s * 1000, lat: LAT + m * M_LAT, segment });
    expect(ehLacuna(a, longe(25, 80))).toBe(true);
    expect(ehLacuna(a, longe(20, 80))).toBe(false); // 20 s exatos não é buraco
    expect(ehLacuna(a, longe(60, 3))).toBe(false); // semáforo: parado, sem deslocamento
    expect(ehLacuna(a, longe(60, 50))).toBe(false); // andou pouco (≤ 60 m)
    expect(ehLacuna(a, longe(25, 80, 1))).toBe(false); // pausa: outro segmento
  });

  it('buraco de 30 s com 50 m de deslocamento não conta na métrica nem quebra o desenho', () => {
    const pts = [
      ...Array.from({ length: 5 }, (_, i) => pt({ ts: i * 2000, lat: LAT + i * 2.8 * M_LAT })),
      ...Array.from({ length: 5 }, (_, i) =>
        pt({ ts: 8000 + 30_000 + i * 2000, lat: LAT + (4 * 2.8 + 50 + i * 2.8) * M_LAT }),
      ),
    ];
    const q = qualidadeGps(acumularPontos(trajetoVazio(), pts, 'corrida').trajeto);
    expect(q.gap_s).toBe(0);
    expect(segmentosParaDesenho(pts)).toHaveLength(1);
  });

  it('a pausa (segmento novo) não conta como buraco', () => {
    const pts = comBuraco().map((p, i) => (i >= 10 ? { ...p, segment: 1 } : p));
    const q = qualidadeGps(acumularPontos(trajetoVazio(), pts, 'corrida').trajeto);
    expect(q.gap_s).toBe(0);
  });

  it('trajeto salvo antes desta versão (sem os campos novos) não quebra', () => {
    const antigo = { ...trajetoVazio() } as Record<string, unknown>;
    delete antigo.maiorLacunaS;
    delete antigo.lacunasS;
    const q = qualidadeGps(antigo as unknown as ReturnType<typeof trajetoVazio>);
    expect(q.max_gap_s).toBe(0);
    expect(q.gap_s).toBe(0);
  });

  it('segundos sem leitura boa: conta a partir da última aceita', () => {
    const { trajeto } = acumularPontos(trajetoVazio(), comBuraco().slice(0, 10), 'corrida');
    expect(segundosSemGps(trajeto, 18_000 + 16_000)).toBe(16);
    expect(segundosSemGps(trajetoVazio(), 99_000)).toBeNull();
  });

  it('o desenho quebra a linha no buraco em vez de ligar os pontos em reta', () => {
    const seg = segmentosParaDesenho(comBuraco());
    expect(seg).toHaveLength(2);
    expect(seg[0]).toHaveLength(10);
    expect(seg[1]).toHaveLength(10);
  });

  it('buraco curto em distância (parado no semáforo) não quebra a linha', () => {
    const pts = comBuraco().map((p, i) => (i >= 10 ? { ...p, lat: p.lat - 55 * M_LAT } : p));
    expect(segmentosParaDesenho(pts)).toHaveLength(1);
  });
});
