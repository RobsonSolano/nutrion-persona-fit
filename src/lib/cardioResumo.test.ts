import { describe, expect, it } from 'vitest';
import { avisoLacunaGps, barrasParciais, montarPayloadResumo, textoQualidadeGps } from './cardioResumo';
import { finalizar, iniciarSessao } from './cardioSessao';
import type { PontoGps } from './cardioGps';
import { trajetoVazio } from './cardioGps';

const T0 = 1_700_000_000_000;

function pontos(n: number): PontoGps[] {
  return Array.from({ length: n }, (_, i) => ({
    ts: T0 + i * 1000,
    lat: -23.5 + i * 0.0001,
    lng: -46.6,
    acc: 5,
    alt: null,
    speed: null,
    segment: 0,
  })) as PontoGps[];
}

describe('barrasParciais', () => {
  it('lista vazia não gera barras', () => {
    expect(barrasParciais([], false)).toEqual([]);
  });

  it('a mais rápida fica em destaque e com barra cheia', () => {
    const b = barrasParciais(
      [
        { km: 1, duration_s: 330 },
        { km: 2, duration_s: 300 },
        { km: 3, duration_s: 360 },
      ],
      false,
    );
    expect(b.map((x) => x.melhor)).toEqual([false, true, false]);
    expect(b[1].proporcao).toBe(1);
    expect(b[0].proporcao).toBeCloseTo(300 / 330, 5);
    expect(b[0].rotulo).toBe('Km 1');
    expect(b[1].valor).toBe(`5'00"`);
  });

  it('bike mostra km/h', () => {
    const b = barrasParciais([{ km: 1, duration_s: 180 }], true);
    expect(b[0].valor).toBe('20,0 km/h');
  });

  it('duração inválida vira barra mínima, sem destaque', () => {
    const b = barrasParciais(
      [
        { km: 1, duration_s: 0 },
        { km: 2, duration_s: 300 },
      ],
      false,
    );
    expect(b[0].melhor).toBe(false);
    expect(b[0].proporcao).toBeGreaterThan(0);
    expect(b[1].melhor).toBe(true);
  });
});

describe('montarPayloadResumo', () => {
  const base = () => {
    const s0 = iniciarSessao('corrida', T0, false);
    const s = finalizar(
      { ...s0, trajeto: { ...trajetoVazio(), distanciaM: 1500.4, maxVelocidadeMps: 3.5, recebidos: 10, descartados: 2, aceitos: 8, somaPrecisao: 40 } },
      T0 + 600_000,
    );
    return s;
  };

  it('monta payload gps com rota simplificada e sem pontos brutos', () => {
    const p = montarPayloadResumo({
      sessao: base(),
      clientId: 'cid',
      pontos: pontos(30),
      pesoKg: 70,
      notas: ' boa ',
      devicePlatform: 'ios',
      appVersion: '1.0.0',
    });
    expect(p.source).toBe('gps');
    expect(p.client_id).toBe('cid');
    expect(p.elapsed_s).toBe(600);
    expect(p.distance_m).toBe(1500);
    expect(p.route_polyline).toBeTruthy();
    expect(p.route_bbox).toBeTruthy();
    expect(p.gps_quality).toMatchObject({ points: 10, discarded: 2, avg_accuracy_m: 5, gap_s: 0 });
    expect(p.notes).toBe('boa');
    expect(p.calories_kcal).toBeGreaterThan(0);
    expect(JSON.stringify(p)).not.toContain('"acc"');
  });

  it('sem quebra na rota não manda route_breaks', () => {
    const p = montarPayloadResumo({
      sessao: base(),
      clientId: 'cid',
      pontos: pontos(30),
      pesoKg: null,
      notas: '',
      devicePlatform: 'android',
      appVersion: null,
    });
    expect('route_breaks' in p).toBe(false);
  });

  it('pausa no meio: manda route_breaks com onde começa o 2º trecho', () => {
    const pts = pontos(30).map((x, i) => (i >= 15 ? { ...x, segment: 1 } : x));
    const p = montarPayloadResumo({
      sessao: base(),
      clientId: 'cid',
      pontos: pts,
      pesoKg: null,
      notas: '',
      devicePlatform: 'android',
      appVersion: null,
    });
    expect(p.route_breaks).toHaveLength(1);
    expect(Number.isInteger(p.route_breaks?.[0])).toBe(true);
    expect(p.route_breaks?.[0]).toBeGreaterThan(1);
  });

  it('sem pontos suficientes não leva rota', () => {
    const p = montarPayloadResumo({
      sessao: base(),
      clientId: 'cid',
      pontos: pontos(1),
      pesoKg: null,
      notas: '',
      devicePlatform: 'android',
      appVersion: null,
    });
    expect(p.route_polyline).toBeNull();
  });

  it('sessão não finalizada é recusada', () => {
    expect(() =>
      montarPayloadResumo({
        sessao: iniciarSessao('corrida', T0, false),
        clientId: 'c',
        pontos: [],
        pesoKg: null,
        notas: '',
        devicePlatform: 'ios',
        appVersion: null,
      }),
    ).toThrow();
  });
});

describe('montarPayloadResumo com cadência', () => {
  const entrada = (tipo: 'corrida' | 'bike', cadencia?: { passos: number; mediaSpm: number } | null) => {
    const s0 = iniciarSessao(tipo, T0, false);
    const sessao = finalizar(
      { ...s0, trajeto: { ...trajetoVazio(), distanciaM: 1500, aceitos: 8, recebidos: 8 } },
      T0 + 600_000,
    );
    return {
      sessao,
      clientId: 'cid',
      pontos: pontos(30),
      pesoKg: 70,
      notas: '',
      devicePlatform: 'ios' as const,
      appVersion: null,
      ...(cadencia === undefined ? {} : { cadencia }),
    };
  };

  it('corrida com cadência leva passos e média', () => {
    const p = montarPayloadResumo(entrada('corrida', { passos: 1700, mediaSpm: 170 }));
    expect(p.steps).toBe(1700);
    expect(p.avg_cadence_spm).toBe(170);
  });

  it('sem cadência, ambos nulos', () => {
    const p = montarPayloadResumo(entrada('corrida'));
    expect(p.steps).toBeNull();
    expect(p.avg_cadence_spm).toBeNull();
    const q = montarPayloadResumo(entrada('corrida', null));
    expect(q.steps).toBeNull();
  });

  it('bike com cadência vira nulo', () => {
    const p = montarPayloadResumo(entrada('bike', { passos: 1700, mediaSpm: 170 }));
    expect(p.steps).toBeNull();
    expect(p.avg_cadence_spm).toBeNull();
  });
});

describe('textoQualidadeGps', () => {
  it('sem pontos aceitos omite a precisão média', () => {
    expect(textoQualidadeGps(trajetoVazio())).toBe(
      'GPS: 0 pontos aceitos · 0 descartados (precisão pior que 25 m).',
    );
  });

  it('com pontos mostra aceitos, descartados e média com vírgula', () => {
    const t = { ...trajetoVazio(), recebidos: 12, descartados: 2, aceitos: 10, somaPrecisao: 105 };
    expect(textoQualidadeGps(t)).toBe(
      'GPS: 10 pontos aceitos · 2 descartados (precisão pior que 25 m) · precisão média 10,5 m.',
    );
  });
});

describe('avisoLacunaGps (o celular cortou o GPS)', () => {
  it('sem buraco relevante não avisa', () => {
    expect(avisoLacunaGps({ gap_s: 0 }, 1800)).toBeNull();
    expect(avisoLacunaGps({ gap_s: 20 }, 1800)).toBeNull();
  });

  it('1 minuto ou mais sem leitura boa avisa, em minutos', () => {
    expect(avisoLacunaGps({ gap_s: 1500 }, 1725)).toBe(
      'O GPS do celular ficou 25 min sem sinal bom. O trajeto e a distância podem estar incompletos.',
    );
  });

  it('atividade curta: 15% do tempo em movimento já avisa, em segundos', () => {
    expect(avisoLacunaGps({ gap_s: 45 }, 240)).toBe(
      'O GPS do celular ficou 45 s sem sinal bom. O trajeto e a distância podem estar incompletos.',
    );
  });

  it('atividade antiga, sem o campo, não avisa', () => {
    expect(avisoLacunaGps({}, 600)).toBeNull();
  });
});
