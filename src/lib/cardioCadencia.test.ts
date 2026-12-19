import { describe, expect, it } from 'vitest';
import {
  abrirAssinatura,
  cadenciaAoVivoSpm,
  cadenciaMediaSpm,
  cadenciaParaSalvar,
  cadenciaVazia,
  fecharAssinatura,
  formatCadencia,
  formatPassos,
  MAX_CADENCIA_SPM,
  MAX_PASSOS,
  registrarPassos,
  type CadenciaEstado,
} from './cardioCadencia';

describe('constantes', () => {
  it('têm os limites da spec', () => {
    expect(MAX_PASSOS).toBe(200_000);
    expect(MAX_CADENCIA_SPM).toBe(300);
  });
});

describe('registrarPassos', () => {
  it('soma delta dentro de uma assinatura', () => {
    let c = abrirAssinatura(cadenciaVazia(), 0);
    c = registrarPassos(c, 10, 1000, true);
    c = registrarPassos(c, 25, 2000, true);
    expect(c.passos).toBe(25);
    expect(c.ultimoValor).toBe(25);
  });

  it('duas assinaturas: o pedômetro recomeça do zero', () => {
    let c = abrirAssinatura(cadenciaVazia(), 0);
    c = registrarPassos(c, 40, 1000, true);
    c = fecharAssinatura(c, 2000);
    c = abrirAssinatura(c, 5000);
    expect(c.ultimoValor).toBeNull();
    c = registrarPassos(c, 15, 6000, true);
    expect(c.passos).toBe(55);
  });

  it('delta negativo é ignorado, mas atualiza ultimoValor', () => {
    let c = abrirAssinatura(cadenciaVazia(), 0);
    c = registrarPassos(c, 30, 1000, true);
    c = registrarPassos(c, 20, 2000, true);
    expect(c.passos).toBe(30);
    expect(c.ultimoValor).toBe(20);
  });

  it('contar = false não soma, mas acompanha o último valor', () => {
    let c = abrirAssinatura(cadenciaVazia(), 0);
    c = registrarPassos(c, 12, 1000, false);
    expect(c.passos).toBe(0);
    c = registrarPassos(c, 20, 2000, true);
    expect(c.passos).toBe(8);
  });

  it('descarta amostras com mais de 60 s e não muta a entrada', () => {
    const a = abrirAssinatura(cadenciaVazia(), 0);
    const b = registrarPassos(a, 5, 1000, true);
    expect(a.amostras).toEqual([]);
    const c = registrarPassos(b, 9, 70_000, true);
    expect(c.amostras.map((x) => x.ts)).toEqual([70_000]);
  });
});

describe('abrir/fechar assinatura', () => {
  it('abrir é idempotente', () => {
    const a = abrirAssinatura(cadenciaVazia(), 100);
    expect(abrirAssinatura(a, 900)).toEqual(a);
  });

  it('fechar soma a cobertura e fecha; fechar fechada não muda', () => {
    const a = abrirAssinatura(cadenciaVazia(), 1000);
    const f = fecharAssinatura(a, 4000);
    expect(f.coberturaMs).toBe(3000);
    expect(f.assinadaDesde).toBeNull();
    expect(fecharAssinatura(f, 9000)).toEqual(f);
  });
});

describe('cadenciaAoVivoSpm', () => {
  it('null sem assinatura e durante o aquecimento', () => {
    expect(cadenciaAoVivoSpm(cadenciaVazia(), 30_000)).toBeNull();
    const c = abrirAssinatura(cadenciaVazia(), 0);
    expect(cadenciaAoVivoSpm(c, 9_999)).toBeNull();
  });

  it('50 passos em 20 s = 150 passos/min', () => {
    let c = abrirAssinatura(cadenciaVazia(), 0);
    c = registrarPassos(c, 0, 0, true);
    c = registrarPassos(c, 50, 20_000, true);
    expect(cadenciaAoVivoSpm(c, 20_000)).toBe(150);
  });

  it('parado = 0', () => {
    let c = abrirAssinatura(cadenciaVazia(), 0);
    c = registrarPassos(c, 40, 5_000, true);
    c = registrarPassos(c, 40, 30_000, true);
    expect(cadenciaAoVivoSpm(c, 60_000)).toBe(0);
  });
});

describe('cadenciaMediaSpm', () => {
  it('limites de 59 s e 60 s', () => {
    expect(cadenciaMediaSpm(100, 59)).toBeNull();
    expect(cadenciaMediaSpm(160, 60)).toBe(160);
  });
  it('média e faixa', () => {
    expect(cadenciaMediaSpm(5120, 1800)).toBe(171);
    expect(cadenciaMediaSpm(0, 600)).toBeNull();
    expect(cadenciaMediaSpm(-5, 600)).toBeNull();
    expect(cadenciaMediaSpm(10_000, 60)).toBeNull();
    expect(cadenciaMediaSpm(1, 6000)).toBeNull();
  });
});

describe('cadenciaParaSalvar', () => {
  const estado = (passos: number, coberturaMs: number): CadenciaEstado => ({
    ...cadenciaVazia(),
    passos,
    coberturaMs,
  });

  it('iOS tem prioridade', () => {
    const r = cadenciaParaSalvar({ passosIos: 3000, estado: estado(100, 1_800_000), totalMs: 1_800_000, movingS: 1500 });
    expect(r).toEqual({ passos: 3000, mediaSpm: 120 });
  });

  it('cobertura 79% → null; 80% → média', () => {
    expect(cadenciaParaSalvar({ passosIos: null, estado: estado(3000, 790), totalMs: 1000 * 1000, movingS: 1500 })).toBeNull();
    expect(cadenciaParaSalvar({ passosIos: null, estado: estado(3000, 800_000), totalMs: 1_000_000, movingS: 1500 })).toEqual({
      passos: 3000,
      mediaSpm: 120,
    });
    expect(cadenciaParaSalvar({ passosIos: null, estado: estado(3000, 790_000), totalMs: 1_000_000, movingS: 1500 })).toBeNull();
  });

  it('sem dados, totalMs 0 ou média inválida → null', () => {
    expect(cadenciaParaSalvar({ passosIos: null, estado: null, totalMs: 1000, movingS: 1500 })).toBeNull();
    expect(cadenciaParaSalvar({ passosIos: 0, estado: estado(0, 1000), totalMs: 1000, movingS: 1500 })).toBeNull();
    expect(cadenciaParaSalvar({ passosIos: null, estado: estado(10, 0), totalMs: 0, movingS: 1500 })).toBeNull();
    expect(cadenciaParaSalvar({ passosIos: 3000, estado: null, totalMs: 1000, movingS: 30 })).toBeNull();
  });
});

describe('formatação', () => {
  it('formatCadencia e formatPassos', () => {
    expect(formatCadencia(168)).toBe('168 passos/min');
    expect(formatPassos(5120)).toBe('5.120 passos');
    expect(formatPassos(999)).toBe('999 passos');
    expect(formatPassos(1234567)).toBe('1.234.567 passos');
  });
});

describe('serialização', () => {
  it('sobrevive a JSON', () => {
    let c = abrirAssinatura(cadenciaVazia(), 0);
    c = registrarPassos(c, 10, 1000, true);
    expect(JSON.parse(JSON.stringify(c))).toEqual(c);
  });
});
