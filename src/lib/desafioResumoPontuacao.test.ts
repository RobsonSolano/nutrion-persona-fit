import { describe, expect, it } from 'vitest';
import { notaOutro, pontuaPor, posicaoCard } from './desafioResumoPontuacao';
import type { ResumoPontuacao } from '@/types/desafios';

const base: ResumoPontuacao = {
  scoring_preset: 'presenca',
  points_per_entry: 10,
  points_per_time: 0,
  time_step_min: null,
  points_per_km: 0,
  points_per_100kcal: 0,
  daily_points_cap: 20,
  activity_rules: [],
};

describe('pontuaPor', () => {
  it('presença', () => {
    expect(pontuaPor(base)).toEqual({ titulo: 'Presença', detalhe: '10 pts por lançamento · máx. 20 pts por dia' });
  });
  it('minutos, calorias e distância (sem teto)', () => {
    expect(
      pontuaPor({ ...base, scoring_preset: 'minutos', points_per_entry: 0, points_per_time: 10, time_step_min: 10 }).detalhe,
    ).toBe('10 pts a cada 10 min · máx. 20 pts por dia');
    expect(
      pontuaPor({ ...base, scoring_preset: 'calorias', points_per_entry: 0, points_per_100kcal: 1, daily_points_cap: null }),
    ).toEqual({ titulo: 'Calorias', detalhe: '1 pt a cada 100 kcal' });
    expect(
      pontuaPor({ ...base, scoring_preset: 'distancia', points_per_entry: 0, points_per_km: 10, daily_points_cap: null }),
    ).toEqual({ titulo: 'Distância', detalhe: '10 pts por km' });
  });
  it('personalizado junta as formas ligadas e conta atividades', () => {
    const r = pontuaPor({
      ...base,
      scoring_preset: 'personalizado',
      points_per_entry: 5,
      points_per_km: 2,
      daily_points_cap: null,
      activity_rules: [
        { activity_key: 'corrida', label: 'Corrida', points: 15 },
        { activity_key: 'yoga', label: 'Yoga', points: 0 },
      ],
    });
    expect(r.titulo).toBe('Personalizado');
    expect(r.detalhe).toBe('5 pts por lançamento · 2 pts por km · valor por atividade (1)');
  });
});

describe('notaOutro', () => {
  const nota = 'Outro conta lançamento e tempo. Distância e calorias não contam pontos.';
  it('modo pronto mantém a nota padrão', () => {
    expect(notaOutro(base)).toBe(nota);
  });
  it('personalizado com valor para o Outro cita a atividade', () => {
    expect(
      notaOutro({
        ...base,
        scoring_preset: 'personalizado',
        points_per_entry: 5,
        points_per_time: 3,
        time_step_min: 15,
        activity_rules: [{ activity_key: 'outro', label: 'Outro', points: 8 }],
      }),
    ).toBe('Outro conta lançamento, tempo e o valor da atividade Outro. Distância e calorias não contam pontos.');
  });
  it('personalizado só com valor por atividade', () => {
    expect(
      notaOutro({
        ...base,
        scoring_preset: 'personalizado',
        points_per_entry: 0,
        activity_rules: [{ activity_key: 'outro', label: 'Outro', points: 8 }],
      }),
    ).toBe('Outro conta o valor da atividade Outro. Distância e calorias não contam pontos.');
  });
  it('personalizado sem nada que o Outro possa pontuar', () => {
    expect(
      notaOutro({
        ...base,
        scoring_preset: 'personalizado',
        points_per_entry: 0,
        points_per_km: 4,
        activity_rules: [{ activity_key: 'corrida', label: 'Corrida', points: 8 }],
      }),
    ).toBe('Outro não conta pontos neste desafio.');
  });
});

describe('posicaoCard', () => {
  it('andamento mostra hoje; encerrado mostra final', () => {
    expect(posicaoCard({ estado: 'andamento', my_status: 'active', my_rank: 2 })).toEqual({ numero: '2º', legenda: 'hoje' });
    expect(posicaoCard({ estado: 'encerrado', my_status: 'active', my_rank: 1 })).toEqual({ numero: '1º', legenda: 'final' });
  });
  it('sem posição, futuro ou pendente: null', () => {
    expect(posicaoCard({ estado: 'andamento', my_status: 'active', my_rank: null })).toBeNull();
    expect(posicaoCard({ estado: 'futuro', my_status: 'active', my_rank: 3 })).toBeNull();
    expect(posicaoCard({ estado: 'andamento', my_status: 'pending', my_rank: 3 })).toBeNull();
  });
});
