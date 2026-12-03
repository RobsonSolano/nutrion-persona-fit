import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchCatalog, generatePlan, type PlanInput } from './plan-generator.ts';
import { buildFallbackPlan } from './fallbackPlan.ts';

// Supabase falso: aplica select/eq/in/is/or do PostgREST o suficiente para
// estes testes e conta as consultas por tabela.
type Row = Record<string, unknown>;

function fakeSupabase(tables: Record<string, Row[]>) {
  const consultas: Record<string, number> = {};
  const from = (table: string) => {
    consultas[table] = (consultas[table] ?? 0) + 1;
    let rows = [...(tables[table] ?? [])];
    let cols: string[] | null = null;
    const q = {
      select(c: string) {
        cols = c.split(',').map((x) => x.trim());
        return q;
      },
      eq(c: string, v: unknown) {
        rows = rows.filter((r) => r[c] === v);
        return q;
      },
      in(c: string, vs: unknown[]) {
        rows = rows.filter((r) => vs.includes(r[c]));
        return q;
      },
      is(c: string, v: unknown) {
        rows = rows.filter((r) => (r[c] ?? null) === v);
        return q;
      },
      or(expr: string) {
        const conds = expr.split(',').map((p) => {
          const [c, , v] = p.split('.');
          return [c, v] as const;
        });
        rows = rows.filter((r) => conds.some(([c, v]) => String(r[c]) === v));
        return q;
      },
      overlaps() {
        return q;
      },
      order() {
        return q;
      },
      then(resolve: (r: { data: Row[]; error: null }) => unknown) {
        const data = cols
          ? rows.map((r) => Object.fromEntries(cols!.map((c) => [c, r[c] ?? null])))
          : rows;
        return Promise.resolve({ data, error: null }).then(resolve);
      },
    };
    return q;
  };
  // deno-lint-ignore no-explicit-any
  return { client: { from } as any, consultas };
}

const GRUPOS = [
  { id: 'g-legs', slug: 'legs', name: 'Pernas' },
  { id: 'g-chest', slug: 'chest', name: 'Peito' },
  { id: 'g-back', slug: 'back', name: 'Costas' },
  { id: 'g-shoulders', slug: 'shoulders', name: 'Ombros' },
  { id: 'g-cardio', slug: 'cardio', name: 'Cárdio' },
];

let seq = 0;
function linha(name: string, group_id: string, extra: Row = {}): Row {
  seq += 1;
  return {
    id: `ex-${seq}`,
    group_id,
    name,
    equipment: 'halteres',
    is_compound: true,
    modality: 'musculacao',
    visibility: 'publico',
    owner_id: null,
    requires_lower_limbs: group_id === 'g-legs',
    archived_at: null,
    muscle_focus: [],
    movement_pattern: null,
    needs_gym: null,
    finisher_ok: false,
    priority: null,
    ...extra,
  };
}

const EXERCICIOS = [
  linha('Agachamento (halteres)', 'g-legs', { muscle_focus: ['quadriceps', 'gluteo'], needs_gym: false }),
  linha('Levantamento romeno unilateral', 'g-legs', { muscle_focus: ['posterior'], needs_gym: false }),
  linha('Supino reto (halteres)', 'g-chest', { needs_gym: false, priority: 14 }),
  linha('Remada curvada (halteres)', 'g-back', { needs_gym: false }),
  linha('Desenvolvimento (halteres)', 'g-shoulders'),
  linha('Esteira (caminhada)', 'g-cardio', { equipment: 'máquina', needs_gym: true, finisher_ok: true }),
  linha('Agachamento antigo (oculto)', 'g-legs', { archived_at: '2026-12-01T00:00:00Z' }),
];

const INPUT: PlanInput = {
  sex: 'm',
  birth_year: 1990,
  weight_kg: 80,
  height_cm: 180,
  goal_type: 'gain_muscle',
  weekly_frequency: '2-3',
  practices_sport: true,
  sports: ['musculacao'],
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('fetchCatalog', () => {
  it('GE-CATALOGO ignora exercício oculto (archived_at) e traz as colunas de classificação', async () => {
    const { client } = fakeSupabase({ exercise_groups: GRUPOS, exercises: EXERCICIOS });
    const cat = await fetchCatalog(client, ['musculacao']);
    const nomes = cat.map((e) => e.name);
    expect(nomes).not.toContain('Agachamento antigo (oculto)');
    expect(nomes).toContain('Agachamento (halteres)');
    const romeno = cat.find((e) => e.name === 'Levantamento romeno unilateral');
    expect(romeno).toMatchObject({ muscle_focus: ['posterior'], needs_gym: false, group_slug: 'legs' });
    expect(cat.find((e) => e.name === 'Supino reto (halteres)')?.priority).toBe(14);
    expect(cat.find((e) => e.name === 'Esteira (caminhada)')).toMatchObject({
      finisher_ok: true,
      needs_gym: true,
      movement_pattern: null,
    });
  });
});

describe('plano reserva reaproveita o contexto (item 3)', () => {
  function groq429() {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"error":{"message":"rate"}}', { status: 429 })),
    );
  }

  it('GE-FALLBACK generatePlan devolve esqueleto, catálogo e restrições quando a IA falha', async () => {
    groq429();
    const { client } = fakeSupabase({ exercise_groups: GRUPOS, exercises: EXERCICIOS });
    const r = await generatePlan(client, 'key', 'modelo', INPUT);
    expect(r.error?.kind).toBe('rate_limit');
    expect(r.context?.skeleton?.slots.length).toBeGreaterThan(0);
    expect(r.context?.catalog.map((e) => e.name)).toContain('Agachamento (halteres)');
    expect(r.context?.restrictions.blockLowerLimbs).toBe(false);
  });

  it('GE-FALLBACK buildFallbackPlan com o contexto não busca o catálogo de novo e monta o mesmo plano', async () => {
    groq429();
    const db = fakeSupabase({ exercise_groups: GRUPOS, exercises: EXERCICIOS });
    const r = await generatePlan(db.client, 'key', 'modelo', INPUT);
    const antes = db.consultas.exercises;

    const comContexto = await buildFallbackPlan(db.client, INPUT, r.context);
    expect(db.consultas.exercises).toBe(antes);

    const semContexto = await buildFallbackPlan(db.client, INPUT);
    expect(db.consultas.exercises).toBe(antes + 1);
    expect(comContexto.routines).toEqual(semContexto.routines);
    expect(comContexto.routines.length).toBeGreaterThan(0);
  });
});
