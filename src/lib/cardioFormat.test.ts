import { describe, expect, it } from 'vitest';
import {
  formatDistanciaKm,
  formatDistanciaKmValor,
  formatKcalValor,
  formatRitmoValor,
  formatVelocidadeValor,
  formatKcal,
  formatRitmo,
  formatSplit,
  formatTempo,
  formatVelocidade,
  quandoFoi,
  resumoCardio,
  rotuloDia,
} from './cardioFormat';

describe('formatDistanciaKm', () => {
  it('formata com 2 casas e vírgula', () => {
    expect(formatDistanciaKm(6500)).toBe('6,50 km');
    expect(formatDistanciaKm(10000)).toBe('10,00 km');
  });
  it('abaixo de 1 km e zero', () => {
    expect(formatDistanciaKm(850)).toBe('0,85 km');
    expect(formatDistanciaKm(0)).toBe('0,00 km');
  });
  it('valor inválido vira 0,00 km', () => {
    expect(formatDistanciaKm(-5)).toBe('0,00 km');
    expect(formatDistanciaKm(Number.NaN)).toBe('0,00 km');
  });
});

describe('formatTempo', () => {
  it('abaixo de 1 h usa mm:ss', () => {
    expect(formatTempo(2400)).toBe('40:00');
    expect(formatTempo(65)).toBe('01:05');
    expect(formatTempo(0)).toBe('00:00');
    expect(formatTempo(3599)).toBe('59:59');
  });
  it('a partir de 1 h usa h:mm:ss', () => {
    expect(formatTempo(3600)).toBe('1:00:00');
    expect(formatTempo(3912)).toBe('1:05:12');
  });
  it('inválido vira 00:00', () => {
    expect(formatTempo(-1)).toBe('00:00');
    expect(formatTempo(Number.NaN)).toBe('00:00');
  });
});

describe('formatRitmo', () => {
  it('formata min\'seg"/km', () => {
    expect(formatRitmo(332)).toBe('5\'32"/km');
    expect(formatRitmo(300)).toBe('5\'00"/km');
    expect(formatRitmo(65)).toBe('1\'05"/km');
  });
  it('arredonda segundos', () => {
    expect(formatRitmo(331.6)).toBe('5\'32"/km');
  });
  it('inválido, zero ou acima de 1 h/km mostra o traço', () => {
    expect(formatRitmo(0)).toBe('–\'––"/km');
    expect(formatRitmo(-3)).toBe('–\'––"/km');
    expect(formatRitmo(3601)).toBe('–\'––"/km');
    expect(formatRitmo(Number.NaN)).toBe('–\'––"/km');
    expect(formatRitmo(null)).toBe('–\'––"/km');
  });
  it('1 h/km exato ainda é válido', () => {
    expect(formatRitmo(3600)).toBe('60\'00"/km');
  });
});

describe('formatVelocidade', () => {
  it('converte m/s em km/h com vírgula', () => {
    expect(formatVelocidade(6.75)).toBe('24,3 km/h');
    expect(formatVelocidade(0)).toBe('0,0 km/h');
  });
  it('inválido vira 0,0', () => {
    expect(formatVelocidade(-1)).toBe('0,0 km/h');
    expect(formatVelocidade(Number.NaN)).toBe('0,0 km/h');
  });
});

describe('formatKcal', () => {
  it('estimada leva ≈', () => {
    expect(formatKcal(412, 'estimated')).toBe('≈ 412 kcal');
  });
  it('informada pela pessoa não leva ≈', () => {
    expect(formatKcal(412, 'user')).toBe('412 kcal');
  });
  it('fonte ausente conta como estimada', () => {
    expect(formatKcal(412, null)).toBe('≈ 412 kcal');
  });
  it('arredonda e trata zero', () => {
    expect(formatKcal(411.6, 'user')).toBe('412 kcal');
    expect(formatKcal(0, 'user')).toBe('0 kcal');
  });
});

describe('resumoCardio', () => {
  it('junta tudo', () => {
    expect(
      resumoCardio({
        distance_m: 6500,
        elapsed_s: 2400,
        calories_kcal: 412,
        calories_source: 'estimated',
      }),
    ).toBe('6,50 km · 40:00 · ≈ 412 kcal');
  });
  it('sem distância não mostra 0 km', () => {
    expect(
      resumoCardio({
        distance_m: 0,
        elapsed_s: 2400,
        calories_kcal: 300,
        calories_source: 'user',
      }),
    ).toBe('40:00 · 300 kcal');
    expect(
      resumoCardio({
        distance_m: null,
        elapsed_s: 2400,
        calories_kcal: null,
        calories_source: null,
      }),
    ).toBe('40:00');
  });
  it('sem nada devolve texto vazio', () => {
    expect(
      resumoCardio({
        distance_m: null,
        elapsed_s: null,
        calories_kcal: null,
        calories_source: null,
      }),
    ).toBe('');
  });
});

describe('quandoFoi', () => {
  const agora = new Date(2026, 11, 19, 10, 0); // sáb 19 dez 2026

  it('hoje', () => {
    expect(quandoFoi(new Date(2026, 11, 19, 7, 30), agora)).toBe('Hoje · 07:30');
  });
  it('ontem', () => {
    expect(quandoFoi(new Date(2026, 11, 18, 18, 10), agora)).toBe('Ontem · 18:10');
  });
  it('até 6 dias atrás usa o dia da semana', () => {
    expect(quandoFoi(new Date(2026, 11, 14, 7, 30), agora)).toBe('Seg · 07:30');
    expect(quandoFoi(new Date(2026, 11, 13, 6, 5), agora)).toBe('Dom · 06:05');
  });
  it('7 dias ou mais usa dia e mês', () => {
    expect(quandoFoi(new Date(2026, 11, 12, 7, 30), agora)).toBe('12 dez');
  });
  it('outro ano mostra o ano', () => {
    expect(quandoFoi(new Date(2025, 11, 12, 7, 30), agora)).toBe('12 dez 2025');
  });
  it('virada de ano: 31 dez é ontem em 1 jan', () => {
    expect(
      quandoFoi(new Date(2026, 11, 31, 23, 0), new Date(2027, 0, 1, 8, 0)),
    ).toBe('Ontem · 23:00');
  });
  it('depois da meia-noite conta como hoje mesmo com poucas horas de diferença', () => {
    expect(
      quandoFoi(new Date(2026, 11, 19, 0, 5), new Date(2026, 11, 19, 23, 59)),
    ).toBe('Hoje · 00:05');
  });
  it('data no futuro cai no formato de data', () => {
    expect(quandoFoi(new Date(2026, 11, 25, 7, 0), agora)).toBe('25 dez');
  });
});

describe('rotuloDia', () => {
  it('hoje, ontem e dia da semana', () => {
    expect(rotuloDia('2026-12-19', '2026-12-19')).toBe('Hoje, 19 dez');
    expect(rotuloDia('2026-12-18', '2026-12-19')).toBe('Ontem, 18 dez');
    expect(rotuloDia('2026-12-17', '2026-12-19')).toBe('Qui, 17 dez');
  });
  it('atravessa o mês', () => {
    expect(rotuloDia('2026-11-30', '2026-12-01')).toBe('Ontem, 30 nov');
  });
});

describe('formatSplit', () => {
  it('rótulo e tempo do km', () => {
    expect(formatSplit({ km: 1, duration_s: 331 })).toEqual({
      rotulo: 'Km 1',
      tempo: '5\'31"',
    });
  });
  it('tempo inválido mostra traço', () => {
    expect(formatSplit({ km: 2, duration_s: 0 }).tempo).toBe('–\'––"');
  });
});

describe('formatos sem unidade', () => {
  it('devolvem só o valor, o mesmo que as versões com unidade', () => {
    expect(formatDistanciaKmValor(6500)).toBe('6,50');
    expect(formatVelocidadeValor(6.75)).toBe('24,3');
    expect(formatRitmoValor(332)).toBe('5\'32"');
    expect(formatRitmoValor(null)).toBe('–\'––"');
    expect(formatKcalValor(412.4)).toBe('412');
    expect(formatKcalValor(-1)).toBe('0');
  });
});
