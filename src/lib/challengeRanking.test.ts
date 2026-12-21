import { describe, expect, it } from 'vitest';
import {
  aplicarTetoDiario,
  faixaLiderVoce,
  montarVisaoRanking,
  ordenarRanking,
  type LinhaRanking,
} from './challengeRanking';

const l = (user_id: string, points: number, active_days = 1, last_scored_at: string | null = null): LinhaRanking => ({
  user_id,
  points,
  active_days,
  last_scored_at,
});

describe('aplicarTetoDiario', () => {
  it('Presença: 3 lançamentos de 10 no mesmo dia com teto 20 → 20', () => {
    expect(aplicarTetoDiario([{ local_day: '2026-12-20', points: 10 }, { local_day: '2026-12-20', points: 10 }, { local_day: '2026-12-20', points: 10 }], 20)).toBe(20);
  });
  it('aplica o teto por dia, não no total', () => {
    expect(aplicarTetoDiario([{ local_day: '2026-12-19', points: 30 }, { local_day: '2026-12-20', points: 15 }], 20)).toBe(35);
  });
  it('teto null = sem teto', () => {
    expect(aplicarTetoDiario([{ local_day: 'a', points: 30 }, { local_day: 'a', points: 30 }], null)).toBe(60);
  });
  it('vazio = 0', () => {
    expect(aplicarTetoDiario([], 20)).toBe(0);
  });
});

describe('ordenarRanking', () => {
  it('pontos desc, dias ativos desc, último lançamento mais antigo primeiro', () => {
    const r = ordenarRanking([
      l('d', 10, 1, '2026-12-20T10:00:00Z'),
      l('b', 50, 2, '2026-12-20T09:00:00Z'),
      l('c', 50, 3, '2026-12-20T12:00:00Z'),
      l('a', 50, 3, '2026-12-19T12:00:00Z'),
      l('z', 0, 0, null),
    ]);
    expect(r.map((x) => x.user_id)).toEqual(['a', 'c', 'b', 'd', 'z']);
  });
  it('não altera o array original', () => {
    const o = [l('a', 1), l('b', 2)];
    ordenarRanking(o);
    expect(o[0].user_id).toBe('a');
  });
  it('sem lançamento fica depois de quem tem, com tudo igual; depois por user_id estável', () => {
    const r = ordenarRanking([l('y', 5, 1, null), l('x', 5, 1, '2026-12-20T00:00:00Z'), l('w', 5, 1, null)]);
    expect(r.map((x) => x.user_id)).toEqual(['x', 'w', 'y']);
  });
});

const nove = () => Array.from({ length: 9 }, (_, i) => l(`u${i + 1}`, 100 - i));

describe('montarVisaoRanking', () => {
  it('Você na 9ª posição aparece separado', () => {
    const v = montarVisaoRanking(nove(), 'u9');
    expect(v.lider?.user_id).toBe('u1');
    expect(v.topo).toHaveLength(5);
    expect(v.voce).toMatchObject({ user_id: 'u9', posicao: 9 });
    expect(v.mostrarSeparador).toBe(true);
  });
  it('Você na 3ª não duplica', () => {
    const v = montarVisaoRanking(nove(), 'u3');
    expect(v.voce).toBeNull();
    expect(v.mostrarSeparador).toBe(false);
    expect(v.topo.map((x) => x.posicao)).toEqual([1, 2, 3, 4, 5]);
  });
  it('Você na 6ª (logo abaixo do top) não mostra separador', () => {
    const v = montarVisaoRanking(nove(), 'u6');
    expect(v.voce?.posicao).toBe(6);
    expect(v.mostrarSeparador).toBe(false);
  });
  it('desordenado na entrada é ordenado', () => {
    const v = montarVisaoRanking([l('a', 1), l('b', 9)], 'a');
    expect(v.lider?.user_id).toBe('b');
  });
  it('vazio e sem mim', () => {
    expect(montarVisaoRanking([], 'x')).toEqual({ lider: null, topo: [], voce: null, mostrarSeparador: false });
    expect(montarVisaoRanking(nove(), 'fora').voce).toBeNull();
  });
});

describe('faixaLiderVoce', () => {
  it('diferença de pontos', () => {
    const f = faixaLiderVoce(nove(), 'u4');
    expect(f.lider?.user_id).toBe('u1');
    expect(f.voce?.posicao).toBe(4);
    expect(f.diferenca).toBe(3);
    expect(f.souLider).toBe(false);
  });
  it('sou o líder', () => {
    const f = faixaLiderVoce(nove(), 'u1');
    expect(f.souLider).toBe(true);
    expect(f.diferenca).toBe(0);
  });
  it('não estou no ranking', () => {
    const f = faixaLiderVoce(nove(), 'fora');
    expect(f.voce).toBeNull();
    expect(f.diferenca).toBeNull();
  });
});
