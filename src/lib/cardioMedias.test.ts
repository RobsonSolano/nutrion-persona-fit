import { describe, expect, it } from 'vitest';
import { montarPayloadGps } from './cardioActivity';
import { mediasDoResumo } from './cardioMedias';

describe('mediasDoResumo', () => {
  it('usa os segundos em movimento truncados (floor), como o payload salvo', () => {
    const m = mediasDoResumo({ movimentoS: 1168.7, distanciaM: 3000, totalS: 2000 });
    expect(m.movingS).toBe(1168);
    expect(m.ritmoMedioSegKm).toBe(Math.round(1168 / 3));
    expect(m.velocidadeMediaMps).toBeCloseTo(3000 / 1168, 3);
  });

  it('distância 0 não tem ritmo nem velocidade', () => {
    const m = mediasDoResumo({ movimentoS: 600, distanciaM: 0, totalS: 2000 });
    expect(m.ritmoMedioSegKm).toBeNull();
    expect(m.velocidadeMediaMps).toBeNull();
  });

  it('movimento menor que 1 s vira o mínimo de 1 s', () => {
    expect(mediasDoResumo({ movimentoS: 0.4, distanciaM: 100, totalS: 2000 }).movingS).toBe(1);
  });

  it('o movimento nunca passa do tempo total', () => {
    expect(mediasDoResumo({ movimentoS: 900, distanciaM: 1000, totalS: 600.9 }).movingS).toBe(600);
  });
});

describe('payload e Resumo mostram o mesmo ritmo', () => {
  it('avg do Resumo bate com o que o servidor calcula a partir do payload', () => {
    const entrada = { elapsedS: 1300.9, movingS: 1168.7, distanciaM: 3000.4 };
    const p = montarPayloadGps({
      clientId: '11111111-2222-4333-8444-555555555555',
      tipo: 'corrida',
      inicio: new Date(2026, 11, 19, 7, 30),
      elapsedS: entrada.elapsedS,
      movingS: entrada.movingS,
      distanciaM: entrada.distanciaM,
      maxVelocidadeMps: null,
      calorias: null,
      rota: null,
      splits: [],
      qualidade: null,
      notas: '',
      devicePlatform: 'ios',
      appVersion: null,
    });
    const m = mediasDoResumo({ movimentoS: entrada.movingS, distanciaM: entrada.distanciaM, totalS: entrada.elapsedS });
    expect(m.movingS).toBe(p.moving_s);
    // mesma conta da RPC: round(moving_s / (distance_m / 1000))
    expect(m.ritmoMedioSegKm).toBe(Math.round(p.moving_s / ((p.distance_m as number) / 1000)));
    expect(m.velocidadeMediaMps).toBeCloseTo((p.distance_m as number) / p.moving_s, 3);
  });
});
