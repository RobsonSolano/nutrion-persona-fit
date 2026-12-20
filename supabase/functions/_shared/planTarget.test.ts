import { describe, expect, it } from 'vitest';
import type { CatalogExercise } from './plan-generator.ts';
import { buildTargetSkeleton, isWorkoutTarget, WORKOUT_TARGETS } from './planSkeleton.ts';
import { catalogForSkeleton, repairPlan, validatePlan } from './planValidation.ts';
import { WORKOUT_TARGETS as ALVOS_DO_APP } from '../../../src/lib/workoutTargets.ts';

const LIVRE = { blockLowerLimbs: false };
const SEM_PERNA = { blockLowerLimbs: true };
const base = { sex: 'm' as const, goal_type: 'gain_muscle' as const, practices_sport: true };

let seq = 0;
function ex(
  name: string,
  group: string,
  opts: Partial<CatalogExercise> = {},
): CatalogExercise {
  seq += 1;
  return {
    id: `id-${seq}`,
    name,
    group_slug: group,
    group_name: group,
    equipment: 'halteres',
    is_compound: false,
    modality: 'musculacao',
    ...opts,
  };
}

const CATALOGO: CatalogExercise[] = [
  ex('Supino reto (halteres)', 'chest'),
  ex('Supino inclinado (halteres)', 'chest'),
  ex('Crucifixo (halteres)', 'chest'),
  ex('Flexão de braço', 'chest', { equipment: 'peso corporal' }),
  ex('Crossover com elástico', 'chest', { equipment: 'elástico' }),
  ex('Tríceps francês (halter)', 'triceps'),
  ex('Mergulho no banco', 'triceps', { equipment: 'peso corporal' }),
  ex('Rosca direta (halteres)', 'biceps'),
  ex('Rosca martelo (halteres)', 'biceps'),
  ex('Abdominal supra', 'core', { equipment: 'peso corporal' }),
  ex('Prancha', 'core', { equipment: 'peso corporal' }),
  ex('Abdominal infra', 'core', { equipment: 'peso corporal' }),
  ex('Abdominal bicicleta', 'core', { equipment: 'peso corporal' }),
  ex('Prancha lateral', 'core', { equipment: 'peso corporal' }),
  ex('Esteira (caminhada)', 'cardio', { equipment: 'máquina', finisher_ok: true }),
  ex('Bicicleta ergométrica', 'cardio', { equipment: 'máquina', finisher_ok: true }),
  ex('Elíptico', 'cardio', { equipment: 'máquina', finisher_ok: true }),
  ex('Corrida (ao ar livre)', 'cardio', { modality: 'corrida', equipment: 'equipamento' }),
];

describe('buildTargetSkeleton', () => {
  it('GN04 o servidor aceita exatamente os alvos que o app oferece', () => {
    expect([...WORKOUT_TARGETS].sort()).toEqual(ALVOS_DO_APP.map((t) => t.id).sort());
    expect(isWorkoutTarget('peito')).toBe(true);
    expect(isWorkoutTarget('xyz')).toBe(false);
  });

  it.each(WORKOUT_TARGETS)('GN04 alvo %s gera exatamente 1 rotina', (target) => {
    const s = buildTargetSkeleton(target, { ...base, restrictions: LIVRE });
    expect(s).not.toBeNull();
    expect(s!.slots).toHaveLength(1);
    expect(s!.external).toEqual([]);
  });

  it('GN04 peito exige peito e só aceita grupos do dia', () => {
    const slot = buildTargetSkeleton('peito', { ...base, restrictions: LIVRE })!.slots[0];
    expect(slot.modality).toBe('musculacao');
    expect(slot.group_slug).toBe('chest');
    expect(slot.required.chest).toBeGreaterThanOrEqual(3);
    expect(slot.allowed).not.toContain('back');
    expect(slot.allowed).not.toContain('legs');
  });

  it('GN04 glúteo pede foco em glúteo', () => {
    const slot = buildTargetSkeleton('gluteo', { ...base, restrictions: LIVRE })!.slots[0];
    expect(slot.group_slug).toBe('legs');
    expect(slot.focus.gluteo).toBeGreaterThanOrEqual(2);
  });

  it('GN04 pernas de mulher exige glúteo; de homem não', () => {
    const f = buildTargetSkeleton('pernas', { ...base, sex: 'f', restrictions: LIVRE })!.slots[0];
    const m = buildTargetSkeleton('pernas', { ...base, restrictions: LIVRE })!.slots[0];
    expect(f.focus.gluteo).toBeGreaterThanOrEqual(2);
    expect(m.focus.gluteo ?? 0).toBe(0);
    expect(m.focus.quadriceps).toBeGreaterThanOrEqual(2);
  });

  it('GN04 quem quer emagrecer ganha cárdio de finalização nos alvos de força', () => {
    const input = { ...base, goal_type: 'lose_fat' as const, restrictions: LIVRE };
    expect(buildTargetSkeleton('peito', input)!.slots[0].requireCardio).toBe(true);
    expect(buildTargetSkeleton('aerobico', input)!.slots[0].requireCardio).toBe(false);
    expect(buildTargetSkeleton('peito', { ...base, restrictions: LIVRE })!.slots[0].requireCardio).toBe(false);
  });

  it('GN04 aeróbico é musculação com cárdio como treino principal', () => {
    const slot = buildTargetSkeleton('aerobico', { ...base, restrictions: LIVRE })!.slots[0];
    expect(slot.modality).toBe('musculacao');
    expect(slot.cardioIsMain).toBe(true);
    expect(slot.allowed).toEqual(['cardio']);
  });

  it('GN04 corrida ao ar livre usa a modalidade corrida', () => {
    const slot = buildTargetSkeleton('corrida', { ...base, restrictions: LIVRE })!.slots[0];
    expect(slot.modality).toBe('corrida');
    expect(slot.name).toBe('Corrida ao ar livre');
  });

  it('GN04 em casa é sem academia; HIIT é crossfit', () => {
    expect(buildTargetSkeleton('casa', { ...base, restrictions: LIVRE })!.noGym).toBe(true);
    expect(buildTargetSkeleton('hiit', { ...base, restrictions: LIVRE })!.slots[0].modality).toBe(
      'crossfit',
    );
  });

  it.each(['pernas', 'gluteo', 'corrida'] as const)(
    'GN04 com restrição de membro inferior, %s é recusado',
    (target) => {
      expect(buildTargetSkeleton(target, { ...base, restrictions: SEM_PERNA })).toBeNull();
    },
  );

  it('GN04 com restrição de membro inferior, full body e em casa viram superiores', () => {
    const fb = buildTargetSkeleton('full_body', { ...base, restrictions: SEM_PERNA })!.slots[0];
    const casa = buildTargetSkeleton('casa', { ...base, restrictions: SEM_PERNA })!.slots[0];
    expect(fb.allowed).not.toContain('legs');
    expect(casa.allowed).not.toContain('legs');
  });

  it('GN04 o reparo monta peito e aeróbico só com o catálogo', () => {
    for (const target of ['peito', 'aerobico', 'bracos', 'core'] as const) {
      const skeleton = buildTargetSkeleton(target, { ...base, restrictions: LIVRE })!;
      const catalog = catalogForSkeleton(CATALOGO, skeleton);
      const routines = repairPlan([], skeleton, catalog);
      expect(routines).toHaveLength(1);
      expect(routines[0].exercises.length).toBeGreaterThan(0);
      expect(validatePlan(routines, skeleton, catalog)).toEqual([]);
    }
  });
});
