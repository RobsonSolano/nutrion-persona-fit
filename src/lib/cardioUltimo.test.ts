import { describe, expect, it } from 'vitest';
import { subtituloUltimoCardio } from './cardioActivity';
import { somarDias } from './diaLocal';
import { formatHora, quandoFoiIso } from './cardioFormat';

describe('subtituloUltimoCardio', () => {
  const agora = new Date(2026, 11, 19, 12, 0, 0);
  it('sem cárdio', () => {
    expect(subtituloUltimoCardio(null, agora)).toBe('Nenhum cárdio registrado');
  });
  it('com distância e data', () => {
    const c = {
      activity_type: 'corrida',
      distance_m: 6500,
      started_at: new Date(2026, 11, 19, 7, 30).toISOString(),
    };
    expect(subtituloUltimoCardio(c, agora)).toBe('Último: Corrida · 6,50 km · Hoje · 07:30');
  });
  it('data inválida e sem distância omite as partes', () => {
    const c = { activity_type: 'corrida', distance_m: null, started_at: 'x' };
    expect(subtituloUltimoCardio(c, agora)).toBe('Último: Corrida');
    expect(quandoFoiIso('x', agora)).toBe('');
  });
});

describe('somarDias e formatHora', () => {
  it('soma e subtrai dias no calendário local', () => {
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(somarDias('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('formata HH:MM', () => {
    expect(formatHora(new Date(2026, 0, 1, 7, 5))).toBe('07:05');
  });
});
