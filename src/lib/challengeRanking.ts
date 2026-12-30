/**
 * Ranking dos desafios: teto diário, desempate e visão (top 1, top 5, "Você").
 * A T04 espelha teto e desempate no SQL. Regra pura (sem react-native/expo).
 */

export type LinhaRanking = {
  user_id: string;
  points: number;
  active_days: number;
  /** Instante do último lançamento (ISO); null = nunca pontuou. */
  last_scored_at: string | null;
};

export type LinhaPosicionada<T extends LinhaRanking = LinhaRanking> = T & { posicao: number };

/**
 * Soma os pontos limitando cada dia local ao teto (`null` = sem teto).
 * Espelho de teste da regra aplicada em SQL (T04); o app em produção não a usa.
 */
export function aplicarTetoDiario(
  lancamentosPorDia: { local_day: string; points: number }[],
  teto: number | null,
): number {
  const porDia = new Map<string, number>();
  for (const l of lancamentosPorDia) {
    porDia.set(l.local_day, (porDia.get(l.local_day) ?? 0) + l.points);
  }
  let total = 0;
  for (const soma of porDia.values()) {
    total += teto === null ? soma : Math.min(soma, teto);
  }
  return total;
}

/** Mais antigo primeiro; sem lançamento (null) por último. */
function compararUltimoLancamento(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return new Date(a).getTime() - new Date(b).getTime();
}

/** Pontos ↓, dias ativos ↓, último lançamento mais antigo ↑ (sem lançamento por último), user_id. */
export function ordenarRanking<T extends LinhaRanking>(linhas: T[]): T[] {
  return [...linhas].sort((a, b) => {
    if (a.points !== b.points) return b.points - a.points;
    if (a.active_days !== b.active_days) return b.active_days - a.active_days;
    const porUltimo = compararUltimoLancamento(a.last_scored_at, b.last_scored_at);
    if (porUltimo !== 0) return porUltimo;
    return a.user_id < b.user_id ? -1 : a.user_id > b.user_id ? 1 : 0;
  });
}

function posicionar<T extends LinhaRanking>(linhas: T[]): LinhaPosicionada<T>[] {
  return ordenarRanking(linhas).map((l, i) => ({ ...l, posicao: i + 1 }));
}

export type VisaoRanking<T extends LinhaRanking = LinhaRanking> = {
  lider: LinhaPosicionada<T> | null;
  topo: LinhaPosicionada<T>[];
  /** Só quando a minha posição está fora do topo. */
  voce: LinhaPosicionada<T> | null;
  /** Separador entre o topo e "Você" quando há linhas escondidas entre eles. */
  mostrarSeparador: boolean;
};

export function montarVisaoRanking<T extends LinhaRanking>(
  linhas: T[],
  meuId: string,
  topN = 5,
): VisaoRanking<T> {
  const todas = posicionar(linhas);
  const topo = todas.slice(0, topN);
  const eu = todas.find((l) => l.user_id === meuId) ?? null;
  const voce = eu && eu.posicao > topN ? eu : null;
  return {
    lider: todas[0] ?? null,
    topo,
    voce,
    mostrarSeparador: voce !== null && voce.posicao > topN + 1,
  };
}

export type FaixaLiderVoce<T extends LinhaRanking = LinhaRanking> = {
  lider: LinhaPosicionada<T> | null;
  voce: LinhaPosicionada<T> | null;
  souLider: boolean;
  /** Pontos que faltam para o líder; 0 se sou o líder; null se não estou no ranking. */
  diferenca: number | null;
};

export function faixaLiderVoce<T extends LinhaRanking>(linhas: T[], meuId: string): FaixaLiderVoce<T> {
  const todas = posicionar(linhas);
  const lider = todas[0] ?? null;
  const voce = todas.find((l) => l.user_id === meuId) ?? null;
  const souLider = lider !== null && voce !== null && lider.user_id === voce.user_id;
  return {
    lider,
    voce,
    souLider,
    diferenca: lider && voce ? (souLider ? 0 : lider.points - voce.points) : null,
  };
}
