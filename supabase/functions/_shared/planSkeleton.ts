// Esqueleto da semana de treino: quantas rotinas, de que modalidade, e o que
// cada uma PRECISA ter. Montado em código, não pela IA.
//
// Por quê: a IA decidia a divisão sozinha e o código aceitava qualquer coisa.
// Uma mulher que queria emagrecer recebeu Peito/Tríceps, Costas/Bíceps e
// alongamento — sem perna, sem cárdio, e "luta" virou mobilidade. Agora a IA
// só escolhe os exercícios de cada vaga; planValidation.ts confere e repara.
//
// Lógica pura, sem imports Deno: roda no vitest.

import type { GoalType, Modality, PlanInput } from './plan-generator.ts';
import { frequencyBounds } from './planGoals.ts';

export type GroupSlug =
  | 'chest'
  | 'back'
  | 'legs'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'core'
  | 'full_body'
  | 'cardio';

export const GRUPO_LABEL: Record<GroupSlug, string> = {
  chest: 'Peito',
  back: 'Costas',
  legs: 'Pernas',
  shoulders: 'Ombros',
  biceps: 'Bíceps',
  triceps: 'Tríceps',
  core: 'Core',
  full_body: 'Full Body',
  cardio: 'Cárdio',
};

// ---------------------------------------------------------------------------
// Foco dentro de perna. O catálogo só tem o grupo `legs`; o subgrupo vem da
// coluna `exercises.muscle_focus` (curada no painel ou preenchida pelo
// classify_exercise do banco). A regex do nome abaixo é só o fallback para
// exercício ainda não classificado (needs_gym null) — ver hasFocus.

export type Focus = 'gluteo' | 'quadriceps' | 'posterior';

const GLUTEO_RE =
  /gl[úu]te|ponte|eleva[çc][ãa]o de quadril|abdu|coice|sum[ôo]|stiff|b[úu]lgaro|terra|pull through|monster walk|hip thrust/i;
const QUADRICEPS_RE =
  /agachamento|squat|leg press|extensora|extens[ãa]o|afundo|avan[çc]o|hack|step-up|passada|pistol/i;
const POSTERIOR_RE =
  /stiff|flexora|flex[ãa]o (mesa|cadeira)|terra|pull through|good morning|n[óo]rdic|leg curl/i;

export const FOCUS: Record<
  Focus,
  { label: string; exemplos: string; test: (name: string) => boolean }
> = {
  gluteo: {
    label: 'glúteo',
    exemplos: 'elevação de quadril, abdução, búlgaro, stiff, sumô',
    test: (n) => GLUTEO_RE.test(n),
  },
  quadriceps: {
    label: 'quadríceps',
    exemplos: 'agachamento, leg press, extensora, afundo',
    // Búlgaro conta como glúteo e quadríceps; sumô (adutor/glúteo) e
    // panturrilha no leg press não.
    test: (n) => QUADRICEPS_RE.test(n) && !/sum[ôo]|panturrilha/i.test(n),
  },
  posterior: {
    label: 'posterior de coxa',
    exemplos: 'stiff, mesa flexora, cadeira flexora, levantamento terra',
    test: (n) => POSTERIOR_RE.test(n),
  },
};

export const isGluteExercise = FOCUS.gluteo.test;
export const isQuadExercise = FOCUS.quadriceps.test;
export const isPosteriorExercise = FOCUS.posterior.test;

/** Colunas de classificação de `exercises` (opcionais: o teste e o catálogo
 *  antigo não as têm). */
export type Classificacao = {
  muscle_focus?: readonly Focus[] | null;
  needs_gym?: boolean | null;
};

/** needs_gym null = ninguém classificou ainda (nem o trigger, nem o painel). */
export function isClassified(e: { needs_gym?: boolean | null }): boolean {
  return e.needs_gym != null;
}

/** Foco de perna: a coluna manda; com ela vazia, o exercício classificado
 *  não tem foco e o não classificado cai na regex do nome. */
export function hasFocus(e: { name: string } & Classificacao, f: Focus): boolean {
  if (e.muscle_focus && e.muscle_focus.length > 0) return e.muscle_focus.includes(f);
  if (isClassified(e)) return false;
  return FOCUS[f].test(e.name);
}

// ---------------------------------------------------------------------------

export type RunKind = 'intervalado' | 'longao' | 'regenerativo';

export type RoutineSlot = {
  name: string;
  modality: Modality;
  /** Grupo principal da rotina (vira group_id) ou null para rotina mista. */
  group_slug: GroupSlug | null;
  /** Mínimo de exercícios por grupo. */
  required: Partial<Record<GroupSlug, number>>;
  /** Mínimo de exercícios por foco dentro de perna (contam também em `legs`). */
  focus: Partial<Record<Focus, number>>;
  /** Grupos aceitos nesta rotina (fora o cárdio de finalização). */
  allowed: GroupSlug[];
  /** Faixa de exercícios principais (sem contar o cárdio de finalização). */
  minExercises: number;
  maxExercises: number;
  /** Cárdio é o próprio treino (corrida, crossfit), não uma finalização. */
  cardioIsMain: boolean;
  /** Exige 1 cárdio de finalização no fim (musculação + emagrecer). */
  requireCardio: boolean;
  /** Tipo do treino de corrida (só modality corrida). */
  run?: RunKind;
};

export type Skeleton = {
  slots: RoutineSlot[];
  /** Esportes sem catálogo, com rótulo legível — feitos fora do app. */
  external: string[];
  /** Só havia atividade externa: as rotinas são força complementar. */
  complementary: boolean;
  /** Só exercício que dá pra fazer sem academia (GT-07). */
  noGym: boolean;
  /** Não pratica hoje: pede exercícios simples. */
  beginner: boolean;
};

export function skeletonModalities(skeleton: Skeleton): Modality[] {
  return [...new Set(skeleton.slots.map((s) => s.modality))];
}

const MAX_ROTINAS = 5;

const EXTERNAL_LABEL: Record<string, string> = {
  luta: 'Luta',
  danca: 'Dança',
  natacao: 'Natação',
  ciclismo: 'Ciclismo',
  outro: 'Outra atividade',
};

/** Separa o que o app tem catálogo (modalidades) do que a pessoa faz fora. */
export function classifySports(sports: string[]): {
  modalities: Modality[];
  external: string[];
} {
  const modalities = new Set<Modality>();
  const external: string[] = [];
  for (const raw of sports) {
    const s = raw.toLowerCase().trim();
    if (s === 'nenhum' || s === '') continue;
    if (s === 'musculacao' || s === 'musculação' || s === 'powerlifting') {
      modalities.add('musculacao');
    } else if (s === 'calistenia') modalities.add('calistenia');
    else if (s === 'crossfit') modalities.add('crossfit');
    else if (s === 'corrida' || s === 'caminhada' || s === 'corrida_caminhada') {
      modalities.add('corrida');
    } else {
      const label = EXTERNAL_LABEL[s] ?? raw.trim();
      if (!external.includes(label)) external.push(label);
    }
  }
  return { modalities: Array.from(modalities), external };
}

// ---------------------------------------------------------------------------
// Sem academia: vem da coluna `exercises.needs_gym`. O que segue (equipamento,
// que é texto livre e sujo, + nome) é o fallback para needs_gym null.

const EQUIPAMENTO_SEM_ACADEMIA = new Set([
  'peso corporal',
  'halteres',
  'halter',
  'elástico',
  'corda',
]);

// O nome também conta: o catálogo tem aparelho cadastrado como "peso
// corporal" (ex.: "AGACHAMENTO PÊNDULO"), então só o equipamento não basta.
const APARELHO_RE =
  /p[êe]ndulo|smith|m[áa]quina|hack|leg press|cadeira|polia|pulley|cabo|esteira|ergom|el[íi]ptico|crosstrainer|stair|versaclimber|remo |spinning|prowler|barra fixa|paralela|banco/i;

// Cárdio ao ar livre e pular corda estão cadastrados com equipamento genérico
// ("equipamento"), então entram pelo nome.
const AR_LIVRE_RE = /\(ao ar livre\)|^pular corda$/i;

/** Dá pra fazer em casa ou ao ar livre, sem aparelho de academia. */
export function isNoGymExercise(e: {
  name: string;
  equipment: string | null;
  needs_gym?: boolean | null;
}): boolean {
  if (e.needs_gym != null) return !e.needs_gym;
  if (AR_LIVRE_RE.test(e.name.trim())) return true;
  if (!e.equipment || !EQUIPAMENTO_SEM_ACADEMIA.has(e.equipment.toLowerCase())) {
    return false;
  }
  return !APARELHO_RE.test(e.name);
}

// ---------------------------------------------------------------------------
// Vagas

type Sexo = PlanInput['sex'];

const FORCA: GroupSlug[] = [
  'legs',
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'core',
  'full_body',
];

/** Faixa de exercícios e papel do cárdio por modalidade. */
const POR_MODALIDADE: Record<
  Modality,
  Pick<RoutineSlot, 'minExercises' | 'maxExercises' | 'cardioIsMain'>
> = {
  musculacao: { minExercises: 5, maxExercises: 8, cardioIsMain: false },
  calistenia: { minExercises: 4, maxExercises: 6, cardioIsMain: false },
  crossfit: { minExercises: 3, maxExercises: 6, cardioIsMain: true },
  corrida: { minExercises: 1, maxExercises: 1, cardioIsMain: true },
  generico: { minExercises: 5, maxExercises: 8, cardioIsMain: false },
};

function slot(
  modality: Modality,
  name: string,
  group_slug: GroupSlug | null,
  required: Partial<Record<GroupSlug, number>>,
  allowed: GroupSlug[],
  extra: Partial<RoutineSlot> = {},
): RoutineSlot {
  return {
    name,
    modality,
    group_slug,
    required,
    allowed,
    focus: {},
    requireCardio: false,
    ...POR_MODALIDADE[modality],
    ...extra,
  };
}

function muscSlots(
  n: number,
  sex: Sexo,
  blockLowerLimbs: boolean,
  requireCardio: boolean,
): RoutineSlot[] {
  const musc = (
    name: string,
    group_slug: GroupSlug | null,
    required: Partial<Record<GroupSlug, number>>,
    allowed: GroupSlug[],
    focus: RoutineSlot['focus'] = {},
  ) => slot('musculacao', name, group_slug, required, allowed, { focus, requireCardio });

  const inferiores = (name: string, focus: RoutineSlot['focus']) =>
    musc(name, 'legs', { legs: 4 }, ['legs', 'core'], focus);
  const superiores = (name: string) =>
    musc(name, null, { chest: 1, back: 1, shoulders: 1 }, [
      'chest',
      'back',
      'shoulders',
      'biceps',
      'triceps',
      'core',
    ]);
  const fullBody = (name: string, focus: RoutineSlot['focus'] = {}) =>
    musc(name, 'full_body', { legs: 1, chest: 1, back: 1 }, FORCA, focus);
  const empurrar = musc(
    'Peito, Ombro e Tríceps',
    'chest',
    { chest: 2, shoulders: 1, triceps: 1 },
    ['chest', 'shoulders', 'triceps', 'core'],
  );
  const puxar = musc('Costas e Bíceps', 'back', { back: 2, biceps: 1 }, [
    'back',
    'biceps',
    'shoulders',
    'core',
  ]);
  const ombrosCore = musc('Ombros e Core', 'shoulders', { shoulders: 2, core: 2 }, [
    'shoulders',
    'core',
    'biceps',
    'triceps',
  ]);

  if (blockLowerLimbs) {
    if (n <= 1) return [superiores('Superiores')];
    if (n === 2) return [superiores('Superiores A'), superiores('Superiores B')];
    const bracos = musc('Braços e Core', 'biceps', { biceps: 1, triceps: 1, core: 1 }, [
      'biceps',
      'triceps',
      'core',
      'shoulders',
    ]);
    return [empurrar, puxar, ombrosCore, superiores('Superiores'), bracos].slice(0, n);
  }

  if (sex === 'f') {
    const fb = { gluteo: 1 };
    if (n <= 1) return [fullBody('Full Body', fb)];
    if (n === 2) return [fullBody('Full Body A', fb), fullBody('Full Body B', fb)];
    const quad = inferiores('Quadríceps e Glúteo', { gluteo: 2, quadriceps: 2 });
    const post = inferiores('Posterior e Glúteo', { gluteo: 2, posterior: 2 });
    if (n === 3) return [quad, superiores('Superiores'), post];
    const quatro = [quad, superiores('Superiores A'), post, superiores('Superiores B')];
    if (n === 4) return quatro;
    const gluteoCore = musc('Glúteo e Core', 'legs', { legs: 2, core: 2 }, ['legs', 'core'], {
      gluteo: 2,
    });
    return [...quatro, gluteoCore];
  }

  if (n <= 1) return [fullBody('Full Body')];
  if (n === 2) return [fullBody('Full Body A'), fullBody('Full Body B')];
  const quad = { quadriceps: 2 };
  if (n === 3) {
    return [inferiores('Inferiores', quad), superiores('Superiores'), fullBody('Full Body')];
  }
  if (n === 4) {
    return [
      inferiores('Inferiores A', quad),
      superiores('Superiores A'),
      inferiores('Inferiores B', quad),
      superiores('Superiores B'),
    ];
  }
  return [
    inferiores('Pernas', quad),
    empurrar,
    puxar,
    inferiores('Posterior e Glúteo', { gluteo: 1, posterior: 2 }),
    ombrosCore,
  ];
}

function calisteniaSlots(n: number, blockLowerLimbs: boolean): RoutineSlot[] {
  const cal = (
    name: string,
    group_slug: GroupSlug | null,
    required: Partial<Record<GroupSlug, number>>,
    allowed: GroupSlug[],
  ) => slot('calistenia', name, group_slug, required, allowed);

  const empurrar = cal('Calistenia Empurrar', 'chest', { chest: 1 }, [
    'chest',
    'shoulders',
    'triceps',
    'core',
  ]);
  const puxar = cal('Calistenia Puxar', 'back', { back: 1 }, ['back', 'biceps', 'core']);
  const superiores = cal('Calistenia Superiores', null, { chest: 1, back: 1 }, [
    'chest',
    'back',
    'shoulders',
    'triceps',
    'core',
  ]);
  const pernasCore = cal('Calistenia Pernas e Core', 'legs', { legs: 1, core: 1 }, [
    'legs',
    'core',
    'full_body',
  ]);
  const full = cal(
    'Calistenia Full Body',
    'full_body',
    { legs: 1, chest: 1, back: 1 },
    FORCA,
  );

  if (blockLowerLimbs) return [empurrar, puxar, superiores].slice(0, n);
  if (n <= 1) return [full];
  if (n === 2) return [superiores, pernasCore];
  return [empurrar, puxar, pernasCore, full].slice(0, n);
}

function crossfitSlots(n: number): RoutineSlot[] {
  return Array.from({ length: n }, (_, i) =>
    slot('crossfit', `WOD ${String.fromCharCode(65 + i)}`, 'full_body', { full_body: 2 }, [
      ...FORCA,
      'cardio',
    ]),
  );
}

function corridaSlots(n: number): RoutineSlot[] {
  const tipos: [string, RunKind][] =
    n <= 1
      ? [['Corrida — Rodagem', 'regenerativo']]
      : [
          ['Corrida — Intervalado', 'intervalado'],
          ['Corrida — Longão', 'longao'],
          ['Corrida — Regenerativo', 'regenerativo'],
        ];
  return tipos
    .slice(0, n)
    .map(([name, run]) => slot('corrida', name, 'cardio', { cardio: 1 }, ['cardio'], { run }));
}

// ---------------------------------------------------------------------------

export type SkeletonInput = Pick<
  PlanInput,
  'sex' | 'sports' | 'weekly_frequency' | 'practices_sport'
> & {
  goal_type?: GoalType | null;
  restrictions: { blockLowerLimbs: boolean };
};

const QUER_PERDER_GORDURA = new Set<GoalType>(['lose_fat', 'reduce_body_fat']);

export function buildSkeleton(input: SkeletonInput): Skeleton {
  const { modalities, external } = classifySports(input.sports ?? []);
  // Treina mas não marcou nada (acontece no fluxo do professor): musculação.
  if (modalities.length === 0 && external.length === 0) modalities.push('musculacao');
  const block = input.restrictions.blockLowerLimbs;
  const requireCardio = QUER_PERDER_GORDURA.has(input.goal_type as GoalType);

  // Só atividade externa: força complementar, que dá pra fazer em casa.
  if (modalities.length === 0) {
    return {
      slots: muscSlots(2, input.sex, block, requireCardio),
      external,
      complementary: true,
      noGym: true,
      beginner: true,
    };
  }

  const maxDias = frequencyBounds(input.weekly_frequency)?.max ?? 3;
  const dias = Math.max(2, maxDias - external.length);
  const total = Math.min(dias, MAX_ROTINAS);

  // Corrida, calistenia e crossfit: 1 rotina cada (2 com 5+ dias).
  // Musculação fica com o resto; sem musculação, as outras dividem os dias.
  const outras = modalities.filter((m) => m !== 'musculacao');
  const temMusc = modalities.includes('musculacao');
  const porOutra = new Map<Modality, number>();
  if (temMusc) {
    for (const m of outras) porOutra.set(m, dias >= 5 ? 2 : 1);
  } else {
    outras.forEach((m, i) => {
      const base = Math.floor(total / outras.length);
      porOutra.set(m, Math.max(1, base + (i < total % outras.length ? 1 : 0)));
    });
  }
  const somaOutras = [...porOutra.values()].reduce((a, b) => a + b, 0);
  const nMusc = temMusc ? Math.max(1, total - somaOutras) : 0;

  const slots: RoutineSlot[] = [
    ...(nMusc > 0 ? muscSlots(nMusc, input.sex, block, requireCardio) : []),
    ...outras.flatMap((m) => {
      const n = porOutra.get(m) ?? 1;
      if (m === 'calistenia') return calisteniaSlots(n, block);
      if (m === 'crossfit') return crossfitSlots(n);
      if (m === 'corrida') return block ? [] : corridaSlots(n);
      return [];
    }),
  ].slice(0, MAX_ROTINAS);

  return {
    slots,
    external,
    complementary: false,
    noGym: false,
    beginner: input.practices_sport === false,
  };
}

// ---------------------------------------------------------------------------
// Alvo específico ("Gerar novo treino" → 1 rotina focada). ESPELHA
// src/lib/workoutTargets.ts (o teste planTarget.test.ts confere).

export const WORKOUT_TARGETS = [
  'peito',
  'costas',
  'pernas',
  'gluteo',
  'ombros',
  'bracos',
  'core',
  'full_body',
  'corrida',
  'aerobico',
  'casa',
  'hiit',
] as const;

export type WorkoutTarget = (typeof WORKOUT_TARGETS)[number];

export function isWorkoutTarget(v: unknown): v is WorkoutTarget {
  return typeof v === 'string' && (WORKOUT_TARGETS as readonly string[]).includes(v);
}

/** Alvos que não existem sem perna: recusados com restrição de membro inferior. */
const PRECISA_PERNA = new Set<WorkoutTarget>(['pernas', 'gluteo', 'corrida']);

/**
 * Esqueleto de 1 rotina focada no alvo. Mesmas regras do plano completo:
 * cárdio de finalização para quem quer perder gordura (alvos de força), foco
 * de glúteo para mulher, troca de perna por superiores com restrição.
 * Devolve null quando o alvo é impossível com a restrição declarada.
 */
export function buildTargetSkeleton(
  target: WorkoutTarget,
  input: SkeletonInput,
): Skeleton | null {
  const block = input.restrictions.blockLowerLimbs;
  if (block && PRECISA_PERNA.has(target)) return null;

  return {
    slots: [targetSlot(target, input)],
    external: [],
    complementary: false,
    noGym: target === 'casa',
    beginner: input.practices_sport === false,
  };
}

function targetSlot(target: WorkoutTarget, input: SkeletonInput): RoutineSlot {
  const block = input.restrictions.blockLowerLimbs;
  const requireCardio = QUER_PERDER_GORDURA.has(input.goal_type as GoalType);
  const forca = (
    name: string,
    group_slug: GroupSlug | null,
    required: Partial<Record<GroupSlug, number>>,
    allowed: GroupSlug[],
    focus: RoutineSlot['focus'] = {},
  ) => slot('musculacao', name, group_slug, required, allowed, { focus, requireCardio });

  switch (target) {
    case 'peito':
      return forca('Peito', 'chest', { chest: 4, triceps: 1 }, ['chest', 'triceps', 'core']);
    case 'costas':
      return forca('Costas', 'back', { back: 4, biceps: 1 }, ['back', 'biceps', 'core']);
    case 'pernas':
      return forca(
        'Pernas',
        'legs',
        { legs: 4 },
        ['legs', 'core'],
        input.sex === 'f' ? { quadriceps: 2, gluteo: 2 } : { quadriceps: 2, posterior: 1 },
      );
    case 'gluteo':
      return forca('Glúteo', 'legs', { legs: 4 }, ['legs', 'core'], { gluteo: 3 });
    case 'ombros':
      return forca('Ombros', 'shoulders', { shoulders: 4 }, ['shoulders', 'triceps', 'core']);
    case 'bracos':
      return forca('Braços', 'biceps', { biceps: 2, triceps: 2 }, ['biceps', 'triceps', 'core']);
    case 'core':
      return {
        ...forca('Abdômen e Core', 'core', { core: 4 }, ['core']),
        minExercises: 4,
        maxExercises: 6,
      };
    case 'full_body':
      return muscSlots(1, input.sex, block, requireCardio)[0];
    case 'corrida':
      return { ...corridaSlots(1)[0], name: 'Corrida ao ar livre' };
    case 'aerobico':
      return slot('musculacao', 'Aeróbico', 'cardio', { cardio: 2 }, ['cardio'], {
        cardioIsMain: true,
        minExercises: 2,
        maxExercises: 3,
      });
    case 'casa':
      return { ...calisteniaSlots(1, block)[0], name: 'Treino em casa' };
    case 'hiit':
      return { ...crossfitSlots(1)[0], name: 'HIIT / Funcional' };
  }
}
