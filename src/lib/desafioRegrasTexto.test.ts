import { describe, expect, it } from 'vitest';
import { linhasRegras, type RegrasEntrada } from './desafioRegrasTexto';

const base: RegrasEntrada = {
  scoring_preset: 'presenca',
  points_per_entry: 10,
  points_per_time: 0,
  time_step_min: null,
  points_per_km: 0,
  points_per_100kcal: 0,
  daily_points_cap: 20,
  max_entries_per_day: 3,
  backlog_days: 1,
  allow_other: true,
  main_period: 'day',
  starts_on: '2026-12-01',
  ends_on: '2026-12-31',
  activity_rules: [],
};

const textos = (e: RegrasEntrada) => linhasRegras(e).linhas.map((l) => l.texto);

describe('linhasRegras', () => {
  it('Presença: pontos por lançamento', () => {
    expect(textos(base)[0]).toBe('Presença: 10 pts por lançamento');
  });

  it('Minutos, Calorias e Distância', () => {
    expect(textos({ ...base, scoring_preset: 'minutos', points_per_entry: 0, points_per_time: 10, time_step_min: 10 })[0]).toBe(
      'Minutos: 10 pts a cada 10 min',
    );
    expect(textos({ ...base, scoring_preset: 'calorias', points_per_entry: 0, points_per_100kcal: 10 })[0]).toBe(
      'Calorias: 10 pts a cada 100 kcal',
    );
    expect(textos({ ...base, scoring_preset: 'distancia', points_per_entry: 0, points_per_km: 1 })[0]).toBe(
      'Distância: 1 pt por km',
    );
  });

  it('teto diário, janela, máximo por dia e Outro', () => {
    const t = textos(base);
    expect(t).toContain('Máximo de 20 pts por dia');
    expect(t).toContain('Dá para lançar até 1 dia atrás');
    expect(t).toContain('Até 3 lançamentos por dia');
    expect(t).toContain("Aceita 'Outro'");
  });

  it('variações: sem teto, mesmo dia, 1 lançamento, sem Outro, dias no plural', () => {
    const t = textos({ ...base, daily_points_cap: null, backlog_days: 0, max_entries_per_day: 1, allow_other: false });
    expect(t).toContain('Sem teto diário');
    expect(t).toContain('Só no mesmo dia');
    expect(t).toContain('Até 1 lançamento por dia');
    expect(t).toContain("Não aceita 'Outro'");
    expect(textos({ ...base, backlog_days: 3 })).toContain('Dá para lançar até 3 dias atrás');
  });

  it('período principal e datas', () => {
    const t = textos(base);
    expect(t).toContain('Ranking principal: Hoje');
    expect(t).toContain('Período: 1 a 31 dez');
    expect(textos({ ...base, main_period: 'all' })).toContain('Ranking principal: Geral');
  });

  it('Personalizado: formas ligadas e tabela por atividade', () => {
    const r = linhasRegras({
      ...base,
      scoring_preset: 'personalizado',
      points_per_entry: 5,
      points_per_time: 2,
      time_step_min: 15,
      points_per_km: 3,
      activity_rules: [
        { activity_key: 'corrida', label: 'Corrida', points: 15 },
        { activity_key: 'yoga', label: 'Yoga', points: 0 },
        { activity_key: 'natacao', label: 'Natação', points: 1 },
      ],
    });
    const t = r.linhas.map((l) => l.texto);
    expect(t[0]).toBe('Personalizado');
    expect(t).toContain('5 pts por lançamento');
    expect(t).toContain('2 pts a cada 15 min');
    expect(t).toContain('3 pts por km');
    expect(t.some((x) => x.includes('kcal') && x.startsWith('Calorias'))).toBe(false);
    expect(r.atividades).toEqual([
      { rotulo: 'Corrida', texto: '15 pts' },
      { rotulo: 'Natação', texto: '1 pt' },
    ]);
  });

  it('modo pronto não tem tabela de atividades', () => {
    expect(linhasRegras(base).atividades).toEqual([]);
  });
});
