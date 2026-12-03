import { describe, expect, it } from 'vitest';
import type { CatalogExercise, RoutineOut } from './plan-generator.ts';
import {
  buildSkeleton,
  isGluteExercise,
  isPosteriorExercise,
  isQuadExercise,
  type GroupSlug,
} from './planSkeleton.ts';
import {
  catalogForSkeleton,
  movementPatternFromName,
  repairPlan,
  validatePlan,
} from './planValidation.ts';

let seq = 0;
function ex(
  name: string,
  group: GroupSlug,
  opts: Partial<Omit<CatalogExercise, 'id' | 'name' | 'group_slug' | 'group_name'>> = {},
): CatalogExercise {
  seq += 1;
  return {
    ...opts,
    id: `id-${seq}`,
    name,
    group_slug: group,
    group_name: group,
    equipment: opts.equipment === undefined ? 'halteres' : opts.equipment,
    is_compound: opts.is_compound ?? false,
    modality: opts.modality ?? 'musculacao',
  };
}

const CATALOGO: CatalogExercise[] = [
  ex('Agachamento livre (barra)', 'legs', { equipment: 'barra', is_compound: true }),
  ex('Leg press 45°', 'legs', { equipment: 'máquina', is_compound: true }),
  ex('Cadeira extensora', 'legs', { equipment: 'máquina' }),
  ex('Cadeira flexora', 'legs', { equipment: 'máquina' }),
  ex('Agachamento (halteres)', 'legs', { is_compound: true }),
  ex('AGACHAMENTO PÊNDULO', 'legs', { equipment: 'peso corporal' }),
  ex('Stiff (halteres)', 'legs', { is_compound: true }),
  ex('Agachamento búlgaro (halteres)', 'legs', { is_compound: true }),
  ex('Elevação de quadril (ponte)', 'legs', { equipment: 'peso corporal' }),
  ex('Cadeira abdutora', 'legs', { equipment: 'máquina' }),
  ex('Coice de glúteo (peso corporal)', 'legs', { equipment: 'peso corporal' }),
  ex('Supino reto (halteres)', 'chest', { is_compound: true }),
  ex('Supino declinado (barra)', 'chest', { equipment: 'barra', is_compound: true }),
  ex('Flexão de braço', 'chest', { equipment: 'peso corporal', is_compound: true }),
  ex('Crossover com elástico', 'chest', { equipment: 'elástico' }),
  ex('Remada curvada (halteres)', 'back', { is_compound: true }),
  ex('Puxada frontal (pulley)', 'back', { equipment: 'cabo', is_compound: true }),
  ex('Remada unilateral (halter)', 'back', { equipment: 'halter' }),
  ex('Levantamento terra (barra)', 'back', { equipment: 'barra', is_compound: true }),
  ex('Desenvolvimento (halteres)', 'shoulders', { is_compound: true }),
  ex('Elevação lateral (halteres)', 'shoulders'),
  ex('Rosca alternada (halteres)', 'biceps'),
  ex('Tríceps coice (halter)', 'triceps', { equipment: 'halter' }),
  ex('Mergulho em paralelas', 'triceps', { equipment: 'peso corporal' }),
  ex('Prancha (frontal)', 'core', { equipment: 'peso corporal' }),
  ex('Abdominal supra', 'core', { equipment: 'peso corporal' }),
  ex('Esteira (caminhada)', 'cardio', { equipment: null }),
  ex('Caminhada (ao ar livre)', 'cardio', { equipment: 'peso corporal' }),
  ex('Bicicleta ergométrica', 'cardio', { equipment: 'máquina' }),
  ex('Alongamento de peito no batente', 'chest', { modality: 'generico', equipment: 'peso corporal' }),
];

const byName = new Map(CATALOGO.map((e) => [e.name, e]));

function item(name: string, extra: Partial<RoutineOut['exercises'][number]> = {}) {
  const e = byName.get(name);
  if (!e) throw new Error(`fora do catálogo de teste: ${name}`);
  return {
    exercise_id: e.id,
    exercise_name: e.name,
    equipment: e.equipment,
    sets: 3,
    reps_min: 8,
    reps_max: 12,
    weight_min_kg: null,
    weight_max_kg: null,
    duration_min: null,
    notes: null,
    ...extra,
  };
}

function rotina(name: string, nomes: string[], modality: RoutineOut['modality'] = 'musculacao'): RoutineOut {
  return { name, modality, group_slug: null, description: null, exercises: nomes.map((n) => item(n)) };
}

const CAMILA_SKELETON = buildSkeleton({
  sex: 'f',
  sports: ['musculacao', 'luta'],
  weekly_frequency: '3-4',
  practices_sport: true,
  goal_type: 'lose_fat',
  restrictions: { blockLowerLimbs: false },
});

/** O que a IA devolveu para a Camila em 2026-12-02 (reduzido ao catálogo de teste). */
const PLANO_CAMILA_ORIGINAL: RoutineOut[] = [
  rotina('Peito e Tríceps', ['Supino declinado (barra)', 'Mergulho em paralelas', 'Flexão de braço', 'Tríceps coice (halter)']),
  rotina('Costas e Bíceps', ['Puxada frontal (pulley)', 'Levantamento terra (barra)', 'Rosca alternada (halteres)', 'Crossover com elástico']),
];

function nomesDoGrupo(r: RoutineOut, grupo: GroupSlug) {
  return r.exercises.filter((e) => CATALOGO.find((c) => c.id === e.exercise_id)?.group_slug === grupo);
}

describe('validatePlan', () => {
  it('GT03 plano original da Camila é reprovado: sem perna, sem glúteo, sem cárdio', () => {
    const erros = validatePlan(PLANO_CAMILA_ORIGINAL, CAMILA_SKELETON, CATALOGO);
    const texto = erros.join('\n');
    expect(texto).toMatch(/Quadríceps e Glúteo.*Pernas/);
    expect(texto).toMatch(/glúteo/);
    expect(texto).toMatch(/cárdio/);
    expect(texto).toMatch(/Posterior e Glúteo/);
  });

  it('GT03 exercício de grupo errado na rotina é apontado', () => {
    const sk = buildSkeleton({
      sex: 'm',
      sports: ['musculacao'],
      weekly_frequency: '5-6',
      practices_sport: true,
      goal_type: 'gain_muscle',
      restrictions: { blockLowerLimbs: false },
    });
    const indice = sk.slots.findIndex((s) => s.name === 'Costas e Bíceps');
    const routines = sk.slots.map((s) => rotina(s.name, []));
    routines[indice] = rotina('Costas e Bíceps', [
      'Remada curvada (halteres)',
      'Puxada frontal (pulley)',
      'Remada unilateral (halter)',
      'Rosca alternada (halteres)',
      'Crossover com elástico',
    ]);
    const erros = validatePlan(routines, sk, CATALOGO);
    expect(erros.some((e) => /Costas e Bíceps.*Crossover com elástico.*Peito/.test(e))).toBe(true);
  });

  it('GT03 plano completo e correto passa sem erros', () => {
    const routines = [
      rotina('Quadríceps e Glúteo', [
        'Agachamento livre (barra)', 'Leg press 45°', 'Cadeira extensora',
        'Agachamento búlgaro (halteres)', 'Elevação de quadril (ponte)', 'Esteira (caminhada)',
      ]),
      rotina('Superiores', [
        'Supino reto (halteres)', 'Remada curvada (halteres)', 'Desenvolvimento (halteres)',
        'Rosca alternada (halteres)', 'Tríceps coice (halter)', 'Bicicleta ergométrica',
      ]),
      rotina('Posterior e Glúteo', [
        'Stiff (halteres)', 'Cadeira flexora', 'Cadeira abdutora',
        'Coice de glúteo (peso corporal)', 'Agachamento (halteres)', 'Caminhada (ao ar livre)',
      ]),
    ];
    expect(validatePlan(routines, CAMILA_SKELETON, CATALOGO)).toEqual([]);
  });

  it('GT03 dia de quadríceps sem quadríceps é apontado', () => {
    const routines = [
      rotina('Quadríceps e Glúteo', [
        'Stiff (halteres)', 'Agachamento búlgaro (halteres)', 'Elevação de quadril (ponte)',
        'Cadeira abdutora', 'Coice de glúteo (peso corporal)', 'Esteira (caminhada)',
      ]),
    ];
    const erros = validatePlan(routines, CAMILA_SKELETON, CATALOGO);
    expect(erros.some((e) => /Quadríceps e Glúteo.*quadríceps/.test(e))).toBe(true);
  });

  it('GT03 dia de posterior sem posterior de coxa é apontado e reparado', () => {
    const routines = [
      rotina('Quadríceps e Glúteo', []),
      rotina('Superiores', []),
      rotina('Posterior e Glúteo', [
        'Agachamento livre (barra)', 'Leg press 45°', 'Elevação de quadril (ponte)',
        'Cadeira abdutora', 'Coice de glúteo (peso corporal)', 'Esteira (caminhada)',
      ]),
    ];
    const erros = validatePlan(routines, CAMILA_SKELETON, CATALOGO);
    expect(erros.some((e) => /Posterior e Glúteo.*posterior de coxa/.test(e))).toBe(true);
    const reparado = repairPlan(routines, CAMILA_SKELETON, CATALOGO);
    expect(reparado[2].exercises.filter((e) => isPosteriorExercise(e.exercise_name)).length).toBeGreaterThanOrEqual(2);
    expect(validatePlan(reparado, CAMILA_SKELETON, CATALOGO)).toEqual([]);
  });

  it('GT03 rotina fora do mínimo de exercícios é apontada', () => {
    const routines = [
      rotina('Quadríceps e Glúteo', ['Agachamento livre (barra)']),
      rotina('Superiores', []),
      rotina('Posterior e Glúteo', []),
    ];
    const erros = validatePlan(routines, CAMILA_SKELETON, CATALOGO);
    expect(erros.some((e) => /Quadríceps e Glúteo.*mínimo é 5/.test(e))).toBe(true);
  });

  it('GT02 exigência cai ao que existe no catálogo (sem cárdio no catálogo, não cobra cárdio)', () => {
    const semCardio = CATALOGO.filter((e) => e.group_slug !== 'cardio');
    const reparado = repairPlan([], CAMILA_SKELETON, semCardio);
    expect(validatePlan(reparado, CAMILA_SKELETON, semCardio)).toEqual([]);
  });
});

describe('repairPlan', () => {
  it('GT04 conserta o plano da Camila: perna, glúteo e cárdio garantidos', () => {
    const reparado = repairPlan(PLANO_CAMILA_ORIGINAL, CAMILA_SKELETON, CATALOGO);
    expect(validatePlan(reparado, CAMILA_SKELETON, CATALOGO)).toEqual([]);
    expect(reparado.map((r) => r.name)).toEqual(['Quadríceps e Glúteo', 'Superiores', 'Posterior e Glúteo']);

    const quad = reparado[0];
    expect(nomesDoGrupo(quad, 'legs').length).toBeGreaterThanOrEqual(4);
    expect(quad.exercises.filter((e) => isQuadExercise(e.exercise_name)).length).toBeGreaterThanOrEqual(2);
    expect(quad.exercises.filter((e) => isGluteExercise(e.exercise_name)).length).toBeGreaterThanOrEqual(2);
    // GT03: cárdio é o último da rotina
    for (const r of reparado) {
      const ultimo = r.exercises[r.exercises.length - 1];
      expect(CATALOGO.find((c) => c.id === ultimo.exercise_id)?.group_slug).toBe('cardio');
    }
  });

  it('GT04 aproveita os exercícios válidos que a IA escolheu', () => {
    const reparado = repairPlan(PLANO_CAMILA_ORIGINAL, CAMILA_SKELETON, CATALOGO);
    const superiores = reparado[1].exercises.map((e) => e.exercise_name);
    expect(superiores).toContain('Supino declinado (barra)');
    expect(superiores).toContain('Puxada frontal (pulley)');
  });

  it('GT04 monta o plano inteiro a partir do catálogo quando a IA não entrega nada', () => {
    const reparado = repairPlan([], CAMILA_SKELETON, CATALOGO);
    expect(reparado).toHaveLength(3);
    expect(validatePlan(reparado, CAMILA_SKELETON, CATALOGO)).toEqual([]);
  });

  it('GT04 corta o excesso sem quebrar exigência', () => {
    const muitos = rotina('Quadríceps e Glúteo', [
      'Agachamento livre (barra)', 'Leg press 45°', 'Cadeira extensora', 'Cadeira flexora',
      'Agachamento (halteres)', 'Stiff (halteres)', 'Agachamento búlgaro (halteres)',
      'Cadeira abdutora', 'Prancha (frontal)', 'Abdominal supra', 'Esteira (caminhada)',
    ]);
    const reparado = repairPlan([muitos], CAMILA_SKELETON, CATALOGO);
    const forca = reparado[0].exercises.filter(
      (e) => CATALOGO.find((c) => c.id === e.exercise_id)?.group_slug !== 'cardio',
    );
    expect(forca.length).toBeLessThanOrEqual(8);
    expect(validatePlan(reparado, CAMILA_SKELETON, CATALOGO)).toEqual([]);
  });

  it('GT04 remove exercício repetido na mesma rotina', () => {
    const repetido = rotina('Superiores', [
      'Supino reto (halteres)', 'Supino reto (halteres)', 'Remada curvada (halteres)',
      'Desenvolvimento (halteres)', 'Rosca alternada (halteres)',
    ]);
    const reparado = repairPlan([rotina('Quadríceps e Glúteo', []), repetido], CAMILA_SKELETON, CATALOGO);
    const nomes = reparado[1].exercises.map((e) => e.exercise_name);
    expect(new Set(nomes).size).toBe(nomes.length);
  });

  it('GT04 encaixa a rotina da IA pelo nome mesmo fora de ordem', () => {
    const fora = [
      rotina('Posterior e Glúteo', ['Stiff (halteres)']),
      rotina('Quadríceps e Glúteo', ['Leg press 45°']),
    ];
    const reparado = repairPlan(fora, CAMILA_SKELETON, CATALOGO);
    expect(reparado[0].exercises.map((e) => e.exercise_name)).toContain('Leg press 45°');
    expect(reparado[2].exercises.map((e) => e.exercise_name)).toContain('Stiff (halteres)');
  });

  it('GT04 reparo prefere exercícios básicos e não repete o mesmo movimento', () => {
    const sk = buildSkeleton({
      sex: 'm',
      sports: ['musculacao'],
      weekly_frequency: '2-3',
      practices_sport: true,
      goal_type: 'gain_muscle',
      restrictions: { blockLowerLimbs: false },
    });
    const reparado = repairPlan([], sk, CATALOGO);
    expect(validatePlan(reparado, sk, CATALOGO)).toEqual([]);
    const inferiores = reparado[0].exercises.map((e) => e.exercise_name);
    expect(inferiores).toContain('Agachamento livre (barra)');
    expect(inferiores).toContain('Leg press 45°');
    expect(inferiores).not.toContain('AGACHAMENTO PÊNDULO');
    const familias = inferiores.map((n) => n.split(/[\s(]/)[0].toLowerCase());
    // no máximo 2 variações do mesmo movimento (antes saíam 3 afundos)
    expect(familias.filter((f) => f === 'agachamento').length).toBeLessThanOrEqual(2);
    const superiores = reparado[1].exercises.map((e) => e.exercise_name);
    expect(superiores).toContain('Supino reto (halteres)');
    expect(superiores).not.toContain('Supino declinado (barra)');
  });

  it('GT04 reparo do zero: dia de quadríceps começa no composto de quadríceps e o de posterior tem stiff', () => {
    const reparado = repairPlan([], CAMILA_SKELETON, CATALOGO);
    expect(reparado[0].exercises[0].exercise_name).toBe('Agachamento livre (barra)');
    expect(reparado[2].exercises.map((e) => e.exercise_name)).toContain('Stiff (halteres)');
  });

  it('GT04 reparo de corrida escolhe o treino pelo nome da rotina', () => {
    const cat = [
      ...CATALOGO,
      ex('Fartlek', 'cardio', { modality: 'corrida', equipment: 'pista/rua' }),
      ex('Longão (long run)', 'cardio', { modality: 'corrida', equipment: 'rua' }),
      ex('Regenerativo', 'cardio', { modality: 'corrida', equipment: 'rua' }),
      ex('Treino intervalado', 'cardio', { modality: 'corrida', equipment: 'pista/rua' }),
    ];
    const sk = buildSkeleton({
      sex: 'm',
      sports: ['musculacao', 'corrida'],
      weekly_frequency: '5-6',
      practices_sport: true,
      goal_type: 'maintain',
      restrictions: { blockLowerLimbs: false },
    });
    const reparado = repairPlan([], sk, cat);
    const intervalado = reparado.find((r) => r.name === 'Corrida — Intervalado');
    const longao = reparado.find((r) => r.name === 'Corrida — Longão');
    expect(intervalado?.exercises[0].exercise_name).toBe('Treino intervalado');
    expect(intervalado?.exercises[0].notes).not.toMatch(/conversar/);
    expect(longao?.exercises[0].exercise_name).toBe('Longão (long run)');
  });

  it('GT06 hold de força não vira minutos; cárdio mantém a duração', () => {
    const r = rotina('Quadríceps e Glúteo', []);
    r.exercises = [
      item('Prancha (frontal)', { duration_min: 60, notes: 'Segurar 60s' }),
      item('Esteira (caminhada)', { duration_min: 20 }),
    ];
    const reparado = repairPlan([r], CAMILA_SKELETON, CATALOGO);
    const prancha = reparado[0].exercises.find((e) => e.exercise_name === 'Prancha (frontal)');
    const esteira = reparado[0].exercises.find((e) => e.exercise_name === 'Esteira (caminhada)');
    expect(prancha?.duration_min).toBeNull();
    expect(esteira?.duration_min).toBe(20);
  });

  it('GT03 cárdio de finalização vira 1 série, mesmo se a IA mandar várias', () => {
    const r = rotina('Quadríceps e Glúteo', []);
    r.exercises = [item('Esteira (caminhada)', { sets: 3, reps_min: 30, reps_max: 30, duration_min: 20 })];
    const reparado = repairPlan([r], CAMILA_SKELETON, CATALOGO);
    const esteira = reparado[0].exercises.find((e) => e.exercise_name === 'Esteira (caminhada)');
    expect(esteira).toMatchObject({ sets: 1, reps_min: 1, reps_max: 1, duration_min: 20 });
  });

  it('GT06 cárdio sai marcado como cárdio (o app mostra tempo, não séries); força como força', () => {
    const reparado = repairPlan(PLANO_CAMILA_ORIGINAL, CAMILA_SKELETON, CATALOGO);
    for (const r of reparado) {
      for (const e of r.exercises) {
        const grupo = CATALOGO.find((c) => c.id === e.exercise_id)?.group_slug;
        expect(e.metric_type, e.exercise_name).toBe(grupo === 'cardio' ? 'cardio' : 'strength');
      }
    }
  });

  it('GT03 cárdio adicionado no reparo vem com duração', () => {
    const reparado = repairPlan([], CAMILA_SKELETON, CATALOGO);
    const ultimo = reparado[0].exercises[reparado[0].exercises.length - 1];
    expect(ultimo.duration_min).toBeGreaterThan(0);
  });
});

describe('catalogForSkeleton', () => {
  it('GT07 sem academia tira aparelho, barra e cabo — inclusive o pêndulo', () => {
    const soLuta = buildSkeleton({
      sex: 'f',
      sports: ['luta'],
      weekly_frequency: '3-4',
      practices_sport: true,
      goal_type: 'lose_fat',
      restrictions: { blockLowerLimbs: false },
    });
    const cat = catalogForSkeleton(CATALOGO, soLuta);
    const nomes = cat.map((e) => e.name);
    expect(nomes).not.toContain('AGACHAMENTO PÊNDULO');
    expect(nomes).not.toContain('Leg press 45°');
    expect(nomes).not.toContain('Agachamento livre (barra)');
    expect(nomes).not.toContain('Puxada frontal (pulley)');
    expect(nomes).not.toContain('Esteira (caminhada)');
    expect(nomes).toContain('Elevação de quadril (ponte)');
    expect(nomes).toContain('Caminhada (ao ar livre)');

    const reparado = repairPlan([], soLuta, cat);
    expect(validatePlan(reparado, soLuta, cat)).toEqual([]);
    for (const r of reparado) {
      for (const e of r.exercises) expect(nomes).toContain(e.exercise_name);
    }
  });

  it('GT03 finalização aeróbica só com cárdio simples (sem prowler, HIIT, tabata)', () => {
    const cat = [
      ...CATALOGO,
      ex('Prowler sprint (trenó)', 'cardio', { equipment: 'equipamento' }),
      ex('Tabata', 'cardio', { equipment: 'peso corporal' }),
      ex('HIIT', 'cardio', { equipment: 'peso corporal' }),
    ];
    const nomes = catalogForSkeleton(cat, CAMILA_SKELETON).map((e) => e.name);
    expect(nomes).not.toContain('Prowler sprint (trenó)');
    expect(nomes).not.toContain('Tabata');
    expect(nomes).not.toContain('HIIT');
    expect(nomes).toContain('Esteira (caminhada)');
    expect(nomes).toContain('Bicicleta ergométrica');
  });

  it('GT01 só entram as modalidades do esqueleto (sem generico)', () => {
    const nomes = catalogForSkeleton(CATALOGO, CAMILA_SKELETON).map((e) => e.name);
    expect(nomes).not.toContain('Alongamento de peito no batente');
    expect(nomes).toContain('AGACHAMENTO PÊNDULO');
  });
});

describe('classificação por coluna (gestão de exercícios)', () => {
  const MASC_2_3 = buildSkeleton({
    sex: 'm',
    sports: ['musculacao'],
    weekly_frequency: '2-3',
    practices_sport: true,
    goal_type: 'gain_muscle',
    restrictions: { blockLowerLimbs: false },
  });

  it('GE-FOCO posterior pela coluna: nome sem "stiff" conta como posterior; stiff classificado só como glúteo não', () => {
    const semRegex = CATALOGO.filter(
      (e) => !['Stiff (halteres)', 'Cadeira flexora'].includes(e.name),
    );
    const cat = [
      ...semRegex,
      ex('Levantamento romeno unilateral', 'legs', {
        is_compound: true,
        muscle_focus: ['posterior', 'gluteo'],
        needs_gym: false,
      }),
      ex('Deslizamento de calcanhar (slider)', 'legs', { muscle_focus: ['posterior'], needs_gym: false }),
      ex('Stiff (halteres)', 'legs', { is_compound: true, muscle_focus: ['gluteo'], needs_gym: false }),
    ];
    const reparado = repairPlan([], CAMILA_SKELETON, cat);
    expect(validatePlan(reparado, CAMILA_SKELETON, cat)).toEqual([]);
    const posterior = reparado[2].exercises.map((e) => e.exercise_name);
    expect(posterior).toContain('Levantamento romeno unilateral');
    expect(posterior).toContain('Deslizamento de calcanhar (slider)');

    // Só o stiff (glúteo pela coluna) não cumpre o dia de posterior.
    const soStiff = [
      rotina('Quadríceps e Glúteo', []),
      rotina('Superiores', []),
      { ...rotina('Posterior e Glúteo', []), exercises: [] as RoutineOut['exercises'] },
    ];
    const stiff = cat.find((e) => e.name === 'Stiff (halteres)')!;
    soStiff[2].exercises = [
      { exercise_id: stiff.id, exercise_name: stiff.name, sets: 3, reps_min: 8, reps_max: 12 },
    ];
    const erros = validatePlan(soStiff, CAMILA_SKELETON, cat);
    expect(erros.some((e) => /Posterior e Glúteo": faltam 2 exercício\(s\) de posterior/.test(e))).toBe(true);
  });

  it('GE-ACADEMIA sem academia segue a coluna: pêndulo com needs_gym fica fora mesmo como "peso corporal"', () => {
    const soLuta = buildSkeleton({
      sex: 'f',
      sports: ['luta'],
      weekly_frequency: '3-4',
      practices_sport: true,
      goal_type: 'lose_fat',
      restrictions: { blockLowerLimbs: false },
    });
    const cat = [
      ex('AGACHAMENTO PÊNDULO (classificado)', 'legs', { equipment: 'peso corporal', needs_gym: true }),
      ex('Agachamento sissy', 'legs', { equipment: 'peso corporal', needs_gym: true }),
      ex('Tríceps no banco', 'triceps', { equipment: 'peso corporal', needs_gym: false }),
      ex('Elevação de quadril (ponte)', 'legs', { equipment: 'peso corporal', needs_gym: false }),
    ];
    const nomes = catalogForSkeleton(cat, soLuta).map((e) => e.name);
    expect(nomes).not.toContain('AGACHAMENTO PÊNDULO (classificado)');
    expect(nomes).not.toContain('Agachamento sissy');
    expect(nomes).toContain('Tríceps no banco');
    expect(nomes).toContain('Elevação de quadril (ponte)');
  });

  it('GE-FINALIZACAO finalização da musculação segue a coluna finisher_ok quando classificado', () => {
    const cat = [
      ...CATALOGO,
      ex('Sprint leve na bike', 'cardio', { equipment: 'máquina', needs_gym: true, finisher_ok: true }),
      ex('Remo ergômetro', 'cardio', { equipment: 'máquina', needs_gym: true, finisher_ok: false }),
      // Sem classificação: continua valendo a regex (HIIT fora).
      ex('HIIT', 'cardio', { equipment: 'peso corporal', needs_gym: null, finisher_ok: false }),
    ];
    const nomes = catalogForSkeleton(cat, CAMILA_SKELETON).map((e) => e.name);
    expect(nomes).toContain('Sprint leve na bike');
    expect(nomes).not.toContain('Remo ergômetro');
    expect(nomes).not.toContain('HIIT');
    expect(nomes).toContain('Esteira (caminhada)');
  });

  it('GE-PRIORIDADE priority ordena o reparo: menor primeiro, 900 só se não houver outro', () => {
    const cat = CATALOGO.map((e) => {
      if (e.name === 'Supino reto (halteres)') return { ...e, needs_gym: false, priority: 900 };
      if (e.name === 'Supino declinado (barra)') return { ...e, needs_gym: true, priority: 2 };
      return e;
    });
    const reparado = repairPlan([], MASC_2_3, cat);
    const superiores = reparado[1].exercises.map((e) => e.exercise_name);
    expect(superiores).toContain('Supino declinado (barra)');
    expect(superiores).not.toContain('Supino reto (halteres)');
  });

  it('GE-PRIORIDADE exercício classificado com priority null é neutro (não herda a lista de básicos)', () => {
    const cat = CATALOGO.map((e) => {
      if (e.name === 'Supino reto (halteres)') return { ...e, needs_gym: false, priority: null };
      if (e.name === 'Supino declinado (barra)') return { ...e, needs_gym: true, priority: 5 };
      return e;
    });
    const reparado = repairPlan([], MASC_2_3, cat);
    const superiores = reparado[1].exercises.map((e) => e.exercise_name);
    expect(superiores.indexOf('Supino declinado (barra)')).toBeGreaterThanOrEqual(0);
    expect(superiores).not.toContain('Supino reto (halteres)');
  });

  it('GE-PADRAO movement_pattern da coluna limita a 2 variações do mesmo movimento no dia', () => {
    // Leg press e hack não começam com "agachamento", mas a coluna diz que são.
    const cat = CATALOGO.map((e) =>
      ['Agachamento livre (barra)', 'Leg press 45°', 'Agachamento (halteres)', 'Agachamento búlgaro (halteres)'].includes(e.name)
        ? { ...e, needs_gym: e.name !== 'Agachamento (halteres)', movement_pattern: 'agachamento' }
        : e,
    );
    const reparado = repairPlan([], MASC_2_3, cat);
    const inferiores = reparado[0].exercises
      .map((e) => cat.find((c) => c.id === e.exercise_id)!)
      .filter((c) => c.movement_pattern === 'agachamento');
    expect(inferiores.length).toBeLessThanOrEqual(2);
  });
});

describe('movementPatternFromName', () => {
  it.each([
    ['Leg press 45°', 'leg press'],
    ['Leg press horizontal', 'leg press'],
    ['Leg raise no banco', 'leg raise'],
    ['Pular corda', 'pular corda'],
    ['Elevação de quadril (ponte)', 'elevação quadril'],
    ['ELEVAÇÃO DE QUADRIL (PONTE)', 'elevação quadril'],
    ['Elevação lateral (halteres)', 'elevação lateral'],
    ['Agachamento búlgaro (halteres)', 'agachamento'],
    ['Cadeira extensora', 'cadeira extensora'],
    ['Levantamento terra (barra)', 'levantamento terra'],
    ['Prancha (frontal)', 'prancha'],
    ['Barra fixa (pronada)', 'barra fixa'],
    ['Alongamento de isquiotibiais 90/90', 'alongamento isquiotibiais'],
    ['Panturrilha em pé (máquina)', 'panturrilha'],
    ['Flexão de braço', 'flexão'],
    ['Rosca 21 (barra)', 'rosca'],
    ['Row 500m', 'row'],
    ['  Supino   reto(halteres) ', 'supino'],
    ['(sem nome antes)', ''],
  ])('GE-PADRAO %s → %s', (nome, esperado) => {
    expect(movementPatternFromName(nome)).toBe(esperado);
  });

  it('GE-PADRAO sem movement_pattern na coluna, o nome agrupa as variações do leg press', () => {
    // "Leg press 45°" e "Leg press horizontal" são o mesmo movimento; antes
    // viravam "leg" junto com "Leg raise" (abdominal).
    expect(movementPatternFromName('Leg press 45°')).toBe(movementPatternFromName('Leg press horizontal'));
    expect(movementPatternFromName('Leg press 45°')).not.toBe(movementPatternFromName('Leg raise no banco'));
  });
});
