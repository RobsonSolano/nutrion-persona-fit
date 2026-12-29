/**
 * Bi-set e tri-set (CA-12). O banco só conhece PARES (`pair_key` + `pair_role`,
 * migration 20260915000000): bi-set vira par e, de três em diante, os dois
 * primeiros viram par e a nota guarda o grupo inteiro.
 */

export type PairRole = 'principal' | 'conjunto';

export type PairFields = {
  pair_key: string | null;
  pair_role: PairRole | null;
};

type ComGrupo = {
  name: string;
  superset_group: string | null;
  notes: string | null;
};

// Mesmo formato de src/lib/idLocal.ts (a edge não importa de src/).
let contador = 0;

function novaChave(): string {
  contador += 1;
  return `${Date.now()}-${contador}-${Math.random().toString(36).slice(2, 8)}`;
}

function listar(nomes: string[]): string {
  return `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;
}

/** Recebe os exercícios de UM treino, na ordem da ficha. */
export function pairSupersets<T extends ComGrupo>(
  exercicios: T[],
  gerarChave: () => string = novaChave,
): (T & PairFields)[] {
  const itens: (T & PairFields)[] = exercicios.map((e) => ({ ...e, pair_key: null, pair_role: null }));

  const grupos = new Map<string, (T & PairFields)[]>();
  for (const item of itens) {
    const grupo = item.superset_group?.trim().toLowerCase();
    if (!grupo) continue;
    const membros = grupos.get(grupo);
    if (membros) membros.push(item);
    else grupos.set(grupo, [item]);
  }

  /** principal → conjunto, para recolocar o 2º logo depois do 1º. */
  const irmas = new Map<T & PairFields, T & PairFields>();
  for (const membros of grupos.values()) {
    if (membros.length < 2) continue;
    const [principal, conjunto] = membros;
    const chave = gerarChave();
    Object.assign(principal, { pair_key: chave, pair_role: 'principal' });
    Object.assign(conjunto, { pair_key: chave, pair_role: 'conjunto' });
    irmas.set(principal, conjunto);

    if (membros.length === 2) continue;
    const tipo = membros.length === 3 ? 'tri-set' : 'circuito';
    for (const membro of membros) {
      const nota = `${tipo} com ${listar(membros.filter((m) => m !== membro).map((m) => m.name))}`;
      membro.notes = membro.notes ? `${membro.notes} · ${nota}` : nota;
    }
  }

  return itens.flatMap((item) => {
    if (item.pair_role === 'conjunto') return [];
    const irma = irmas.get(item);
    return irma ? [item, irma] : [item];
  });
}

/**
 * Higieniza pares vindos de payload: só sobrevive chave com exatamente duas
 * linhas, uma `principal` e uma `conjunto`. O resto vira solto, para nunca
 * bater no check nem no índice único do banco.
 */
export function sanitizePairs<T extends { pair_key?: string | null; pair_role?: string | null }>(
  exercicios: T[],
): (Omit<T, keyof PairFields> & PairFields)[] {
  const papeis = new Map<string, unknown[]>();
  for (const { pair_key, pair_role } of exercicios) {
    if (typeof pair_key !== 'string' || !pair_key) continue;
    papeis.set(pair_key, [...(papeis.get(pair_key) ?? []), pair_role]);
  }

  return exercicios.map((e) => {
    const grupo = typeof e.pair_key === 'string' ? papeis.get(e.pair_key) : undefined;
    const completo =
      grupo?.length === 2 && grupo.includes('principal') && grupo.includes('conjunto');
    return {
      ...e,
      pair_key: completo ? (e.pair_key as string) : null,
      pair_role: completo ? (e.pair_role as PairRole) : null,
    };
  });
}
