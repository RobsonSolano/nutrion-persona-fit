import { describe, expect, it } from 'vitest';
import {
  desafiosParaLancar,
  mostrarLancarEm,
  montarPreviaCheckinPorDesafio,
  montarPreviaPorDesafio,
  resumirResultadoLancamento,
  textoLinhaLancarEm,
  type CandidatoLancar,
} from './desafioLancarEm';
import type { Lancamento, RegraPontuacao } from './challengeScoring';

const regra = (p: Partial<RegraPontuacao> = {}): RegraPontuacao => ({
  points_per_entry: 10,
  points_per_time: 0,
  time_step_min: null,
  points_per_km: 0,
  points_per_100kcal: 0,
  daily_points_cap: null,
  activity_rules: {},
  ...p,
});

const cand = (p: Partial<CandidatoLancar> = {}): CandidatoLancar => ({
  challenge_id: 'a',
  name: 'Desafio A',
  estado: 'andamento',
  my_status: 'active',
  ...p,
});

const lanc: Lancamento = { activity_key: 'corrida', kind: 'dist', duration_min: 30, distance_m: null, calories: null };

describe('desafiosParaLancar', () => {
  it('só os ativos em andamento', () => {
    const r = desafiosParaLancar([
      cand({ challenge_id: '1' }),
      cand({ challenge_id: '2', estado: 'futuro' }),
      cand({ challenge_id: '3', estado: 'encerrado' }),
      cand({ challenge_id: '4', my_status: 'pending' }),
      cand({ challenge_id: '5' }),
    ]);
    expect(r.map((x) => x.challenge_id)).toEqual(['1', '5']);
  });
});

describe('mostrarLancarEm', () => {
  it('só com 2 ou mais, incluindo o desafio atual', () => {
    const a = cand({ challenge_id: 'a' });
    const b = cand({ challenge_id: 'b' });
    expect(mostrarLancarEm([], 'a')).toBe(false);
    expect(mostrarLancarEm([a], 'a')).toBe(false);
    expect(mostrarLancarEm([a, b], 'a')).toBe(true);
    expect(mostrarLancarEm([a, b], 'x')).toBe(false);
  });
});

describe('montarPreviaPorDesafio', () => {
  it('uma linha por desafio com pontos e texto', () => {
    const r = montarPreviaPorDesafio(
      [
        { id: 'a', name: 'A', regra: regra(), allow_other: true },
        { id: 'b', name: 'B', regra: regra({ points_per_entry: 0, points_per_time: 2, time_step_min: 10 }), allow_other: true },
      ],
      lanc,
    );
    expect(r.map((x) => [x.id, x.pontos])).toEqual([['a', 10], ['b', 6]]);
    expect(r[0].aceita).toBe(true);
  });
  it('Outro não aceito no desafio fica indisponível', () => {
    const r = montarPreviaPorDesafio(
      [{ id: 'a', name: 'A', regra: regra(), allow_other: false }],
      { ...lanc, activity_key: 'outro', kind: 'outro' },
    );
    expect(r[0].aceita).toBe(false);
  });
});

describe('resumirResultadoLancamento', () => {
  it('tudo certo', () => {
    const r = resumirResultadoLancamento([{ id: 'a', name: 'A', ok: true, pontos: 10 }]);
    expect(r.todosOk).toBe(true);
    expect(r.titulo).toBe('+10 pts');
  });
  it('soma vários', () => {
    const r = resumirResultadoLancamento([
      { id: 'a', name: 'A', ok: true, pontos: 10 },
      { id: 'b', name: 'B', ok: true, pontos: 5 },
    ]);
    expect(r.titulo).toBe('+15 pts em 2 desafios');
  });
  it('mostra quais falharam', () => {
    const r = resumirResultadoLancamento([
      { id: 'a', name: 'A', ok: true, pontos: 10 },
      { id: 'b', name: 'B', ok: false, mensagem: 'Limite do dia' },
    ]);
    expect(r.todosOk).toBe(false);
    expect(r.falharamIds).toEqual(['b']);
    expect(r.mensagem).toContain('B: Limite do dia');
    expect(r.mensagem).toContain('A');
  });
});

describe('textoLinhaLancarEm', () => {
  it('mostra a explicação da pontuação, ou o aviso do Outro', () => {
    const base = { id: 'a', name: 'A', pontos: 40, texto: '10 por lançamento + 30 por tempo = 40 pts' };
    expect(textoLinhaLancarEm({ ...base, aceita: true })).toBe(base.texto);
    expect(textoLinhaLancarEm({ ...base, aceita: false })).toMatch(/não aceita/);
  });
});

describe('resumirResultadoLancamento com teto', () => {
  it('soma os pontos já limitados pelo teto', () => {
    const r = resumirResultadoLancamento([
      { id: 'a', name: 'A', ok: true, pontos: 50 },
      { id: 'b', name: 'B', ok: true, pontos: 33 },
    ]);
    expect(r.titulo).toBe('+83 pts em 2 desafios');
  });
});

describe('montarPreviaCheckinPorDesafio', () => {
  const corrida = { activity_key: 'corrida', kind: 'dist' as const, distance_m: null, calories: null };
  const outro = { activity_key: 'outro', kind: 'outro' as const, distance_m: null, calories: null };

  it('uma linha por desafio com pontos e texto da regra de cada um', () => {
    const r = montarPreviaCheckinPorDesafio(
      [
        { id: 'a', name: 'A', regra: regra(), allow_other: true },
        { id: 'b', name: 'B', regra: regra({ points_per_entry: 0, points_per_time: 10, time_step_min: 10 }), allow_other: true },
      ],
      { total_minutes: 90, atividades: [corrida, corrida] },
    );
    expect(r.map((x) => [x.id, x.pontos, x.aceita])).toEqual([['a', 10, true], ['b', 90, true]]);
    expect(r[1].texto).toBe('90 por tempo = 90 pts');
  });
  it('Outro em qualquer atividade deixa indisponível o desafio que não aceita', () => {
    const r = montarPreviaCheckinPorDesafio(
      [
        { id: 'a', name: 'A', regra: regra(), allow_other: false },
        { id: 'b', name: 'B', regra: regra(), allow_other: true },
      ],
      { total_minutes: 40, atividades: [corrida, outro] },
    );
    expect(r.map((x) => x.aceita)).toEqual([false, true]);
  });
});
