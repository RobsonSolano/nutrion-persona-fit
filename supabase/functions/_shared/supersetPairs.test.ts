import { describe, it, expect } from 'vitest';
import { pairSupersets, sanitizePairs } from './supersetPairs';

const ex = (name: string, superset_group: string | null = null, notes: string | null = null) => ({
  name,
  superset_group,
  technique: null,
  notes,
});

function chaves() {
  let n = 0;
  return () => `chave-${++n}`;
}

const resumo = (lista: { name: string; pair_key: string | null; pair_role: string | null }[]) =>
  lista.map((e) => [e.name, e.pair_key, e.pair_role]);

describe('pairSupersets', () => {
  it('bi-set vira par e o 2º vai para logo depois do 1º', () => {
    const out = pairSupersets([ex('A', 'g1'), ex('B'), ex('C', 'g1'), ex('D')], chaves());
    expect(resumo(out)).toEqual([
      ['A', 'chave-1', 'principal'],
      ['C', 'chave-1', 'conjunto'],
      ['B', null, null],
      ['D', null, null],
    ]);
    expect(out.map((e) => e.notes)).toEqual([null, null, null, null]);
  });

  it('cada grupo recebe a sua chave', () => {
    const out = pairSupersets([ex('A', '1'), ex('B', '2'), ex('C', '1'), ex('D', '2')], chaves());
    expect(resumo(out)).toEqual([
      ['A', 'chave-1', 'principal'],
      ['C', 'chave-1', 'conjunto'],
      ['B', 'chave-2', 'principal'],
      ['D', 'chave-2', 'conjunto'],
    ]);
  });

  it('tri-set: os dois primeiros viram par, o 3º fica solto e todos recebem a nota', () => {
    const out = pairSupersets(
      [ex('A', 'g', 'devagar'), ex('B', 'g'), ex('X'), ex('C', 'g')],
      chaves(),
    );
    expect(resumo(out)).toEqual([
      ['A', 'chave-1', 'principal'],
      ['B', 'chave-1', 'conjunto'],
      ['X', null, null],
      ['C', null, null],
    ]);
    expect(out.map((e) => e.notes)).toEqual([
      'devagar · tri-set com B e C',
      'tri-set com A e C',
      null,
      'tri-set com A e B',
    ]);
  });

  it('4 ou mais: nota de circuito com os outros nomes', () => {
    const out = pairSupersets(['A', 'B', 'C', 'D'].map((n) => ex(n, 'g')), chaves());
    expect(out.map((e) => e.pair_role)).toEqual(['principal', 'conjunto', null, null]);
    expect(out[0].notes).toBe('circuito com B, C e D');
    expect(out[3].notes).toBe('circuito com A, B e C');
  });

  it('grupo de um só, vazio ou só com espaço fica solto e sem nota', () => {
    const out = pairSupersets([ex('A', 'só'), ex('B', ''), ex('C', '  '), ex('D', '  ')], chaves());
    expect(out.every((e) => e.pair_key === null && e.pair_role === null)).toBe(true);
    expect(out.every((e) => e.notes === null)).toBe(true);
  });

  it('não altera a entrada', () => {
    const entrada = [ex('A', 'g'), ex('B', 'g'), ex('C', 'g')];
    const copia = structuredClone(entrada);
    pairSupersets(entrada, chaves());
    expect(entrada).toEqual(copia);
  });

  it('gerador padrão segue o formato do app e não repete', () => {
    const out = pairSupersets([ex('A', '1'), ex('B', '1'), ex('C', '2'), ex('D', '2')]);
    expect(out[0].pair_key).toMatch(/^\d+-\d+-[a-z0-9]+$/);
    expect(out[0].pair_key).toBe(out[1].pair_key);
    expect(out[0].pair_key).not.toBe(out[2].pair_key);
  });
});

describe('sanitizePairs', () => {
  const linha = (name: string, pair_key?: unknown, pair_role?: unknown) =>
    ({ name, pair_key, pair_role }) as {
      name: string;
      pair_key?: string | null;
      pair_role?: string | null;
    };

  it('mantém o par completo, em qualquer ordem', () => {
    const out = sanitizePairs([linha('B', 'k', 'conjunto'), linha('S'), linha('A', 'k', 'principal')]);
    expect(resumo(out)).toEqual([
      ['B', 'k', 'conjunto'],
      ['S', null, null],
      ['A', 'k', 'principal'],
    ]);
  });

  it.each([
    ['órfão', [linha('A', 'k', 'principal')]],
    ['papel repetido', [linha('A', 'k', 'principal'), linha('B', 'k', 'principal')]],
    [
      '3ª linha',
      [linha('A', 'k', 'principal'), linha('B', 'k', 'conjunto'), linha('C', 'k', 'conjunto')],
    ],
    ['chave sem papel', [linha('A', 'k'), linha('B', 'k', 'conjunto')]],
    ['papel sem chave', [linha('A', null, 'principal'), linha('B', undefined, 'conjunto')]],
    ['chave vazia', [linha('A', '', 'principal'), linha('B', '', 'conjunto')]],
    ['chave que não é texto', [linha('A', 1, 'principal'), linha('B', 1, 'conjunto')]],
    ['papel desconhecido', [linha('A', 'k', 'principal'), linha('B', 'k', 'outro')]],
  ])('%s vira solto', (_caso, entrada) => {
    const out = sanitizePairs(entrada);
    expect(out).toHaveLength(entrada.length);
    expect(out.every((e) => e.pair_key === null && e.pair_role === null)).toBe(true);
  });
});
