import { describe, expect, it } from 'vitest';
import {
  buildSkeleton,
  classifySports,
  hasFocus,
  isGluteExercise,
  isNoGymExercise,
  isPosteriorExercise,
  isQuadExercise,
} from './planSkeleton.ts';

const SEM_RESTRICAO = { blockLowerLimbs: false };

function nomes(s: ReturnType<typeof buildSkeleton>) {
  return s.slots.map((x) => x.name);
}

describe('classifySports', () => {
  it('GT01 luta, dança, natação, ciclismo e outro viram atividade externa', () => {
    const r = classifySports(['musculacao', 'luta', 'danca', 'natacao', 'ciclismo', 'outro']);
    expect(r.modalities).toEqual(['musculacao']);
    expect(r.external).toEqual(['Luta', 'Dança', 'Natação', 'Ciclismo', 'Outra atividade']);
  });

  it('GT01 powerlifting conta como musculação', () => {
    expect(classifySports(['powerlifting']).modalities).toEqual(['musculacao']);
  });

  it('GT01 nunca gera modalidade generico a partir de esporte', () => {
    const r = classifySports(['luta', 'qualquer-coisa']);
    expect(r.modalities).toEqual([]);
    expect(r.external).toEqual(['Luta', 'qualquer-coisa']);
  });

  it('GT01 ignora "nenhum" e vazio', () => {
    expect(classifySports(['nenhum', ''])).toEqual({ modalities: [], external: [] });
  });
});

describe('buildSkeleton — musculação', () => {
  it('GT02 caso Camila: feminino, 3-4x com luta → 3 rotinas com ênfase em glúteo', () => {
    const s = buildSkeleton({
      sex: 'f',
      sports: ['musculacao', 'luta'],
      weekly_frequency: '3-4',
      practices_sport: true,
      goal_type: 'lose_fat',
      restrictions: SEM_RESTRICAO,
    });
    expect(nomes(s)).toEqual(['Quadríceps e Glúteo', 'Superiores', 'Posterior e Glúteo']);
    expect(s.external).toEqual(['Luta']);
    expect(s.noGym).toBe(false);
    for (const slot of s.slots) expect(slot.modality).toBe('musculacao');
    // GT02: rotina de inferiores feminina exige ≥ 2 de glúteo
    expect(s.slots[0].focus.gluteo).toBe(2);
    expect(s.slots[2].focus.gluteo).toBe(2);
    expect(s.slots[0].required.legs).toBeGreaterThanOrEqual(3);
    // GT02: dia de quadríceps tem quadríceps; dia de posterior tem posterior
    expect(s.slots[0].focus.quadriceps).toBeGreaterThanOrEqual(2);
    expect(s.slots[2].focus.quadriceps ?? 0).toBe(0);
    expect(s.slots[2].focus.posterior).toBeGreaterThanOrEqual(2);
  });

  it('GT03 emagrecer exige cárdio no fim de cada rotina de musculação', () => {
    const s = buildSkeleton({
      sex: 'f',
      sports: ['musculacao'],
      weekly_frequency: '3-4',
      practices_sport: true,
      goal_type: 'lose_fat',
      restrictions: SEM_RESTRICAO,
    });
    expect(s.slots.every((x) => x.requireCardio)).toBe(true);
  });

  it('GT03 ganhar massa não exige cárdio', () => {
    const s = buildSkeleton({
      sex: 'm',
      sports: ['musculacao'],
      weekly_frequency: '3-4',
      practices_sport: true,
      goal_type: 'gain_muscle',
      restrictions: SEM_RESTRICAO,
    });
    expect(s.slots.some((x) => x.requireCardio)).toBe(false);
  });

  it('GT02 masculino com 4 dias → Inferiores/Superiores A e B', () => {
    const s = buildSkeleton({
      sex: 'm',
      sports: ['musculacao'],
      weekly_frequency: '3-4',
      practices_sport: true,
      goal_type: 'gain_muscle',
      restrictions: SEM_RESTRICAO,
    });
    expect(nomes(s)).toEqual(['Inferiores A', 'Superiores A', 'Inferiores B', 'Superiores B']);
    expect(s.slots[0].focus.gluteo ?? 0).toBe(0);
  });

  it('GT02 cada atividade externa desconta 1 dia, mínimo 2', () => {
    const s = buildSkeleton({
      sex: 'm',
      sports: ['musculacao', 'luta', 'natacao', 'danca'],
      weekly_frequency: '3-4',
      practices_sport: true,
      goal_type: 'maintain',
      restrictions: SEM_RESTRICAO,
    });
    expect(nomes(s)).toEqual(['Full Body A', 'Full Body B']);
  });

  it('GT02 sem frequência informada usa 3 dias', () => {
    const s = buildSkeleton({
      sex: 'm',
      sports: ['musculacao'],
      weekly_frequency: null,
      practices_sport: false,
      goal_type: 'maintain',
      restrictions: SEM_RESTRICAO,
    });
    expect(nomes(s)).toEqual(['Inferiores', 'Superiores', 'Full Body']);
  });

  it('GT02 no máximo 5 rotinas', () => {
    const s = buildSkeleton({
      sex: 'f',
      sports: ['musculacao'],
      weekly_frequency: '6-7',
      practices_sport: true,
      goal_type: 'gain_muscle',
      restrictions: SEM_RESTRICAO,
    });
    expect(s.slots).toHaveLength(5);
    expect(nomes(s)).toContain('Glúteo e Core');
  });

  it('GT02 restrição de membro inferior: nenhuma rotina exige perna', () => {
    const s = buildSkeleton({
      sex: 'f',
      sports: ['musculacao'],
      weekly_frequency: '3-4',
      practices_sport: true,
      goal_type: 'lose_fat',
      restrictions: { blockLowerLimbs: true },
    });
    expect(s.slots).toHaveLength(4);
    for (const slot of s.slots) {
      expect(slot.required.legs ?? 0).toBe(0);
      expect(slot.allowed).not.toContain('legs');
      expect(Object.values(slot.focus).every((n) => !n)).toBe(true);
    }
  });
});

describe('buildSkeleton — várias modalidades', () => {
  it('GT02 musculação + corrida: corrida com 1 rotina, musculação com o resto', () => {
    const s = buildSkeleton({
      sex: 'm',
      sports: ['musculacao', 'corrida'],
      weekly_frequency: '3-4',
      practices_sport: true,
      goal_type: 'maintain',
      restrictions: SEM_RESTRICAO,
    });
    expect(s.slots.map((x) => x.modality)).toEqual([
      'musculacao',
      'musculacao',
      'musculacao',
      'corrida',
    ]);
    expect(s.slots[3].maxExercises).toBe(1);
  });

  it('GT02 corrida ganha 2 rotinas com 5 dias ou mais', () => {
    const s = buildSkeleton({
      sex: 'm',
      sports: ['musculacao', 'corrida'],
      weekly_frequency: '5-6',
      practices_sport: true,
      goal_type: 'maintain',
      restrictions: SEM_RESTRICAO,
    });
    expect(s.slots.filter((x) => x.modality === 'corrida')).toHaveLength(2);
    expect(s.slots).toHaveLength(5);
  });

  it('GT02 só calistenia com 3 dias → Empurrar, Puxar, Pernas e Core', () => {
    const s = buildSkeleton({
      sex: 'm',
      sports: ['calistenia'],
      weekly_frequency: '2-3',
      practices_sport: true,
      goal_type: 'maintain',
      restrictions: SEM_RESTRICAO,
    });
    expect(s.slots.map((x) => x.modality)).toEqual(['calistenia', 'calistenia', 'calistenia']);
  });
});

describe('buildSkeleton — só atividade externa', () => {
  it('GT01/GT07 só luta → 2 Full Body de musculação sem academia', () => {
    const s = buildSkeleton({
      sex: 'f',
      sports: ['luta'],
      weekly_frequency: '3-4',
      practices_sport: true,
      goal_type: 'lose_fat',
      restrictions: SEM_RESTRICAO,
    });
    expect(nomes(s)).toEqual(['Full Body A', 'Full Body B']);
    expect(s.complementary).toBe(true);
    expect(s.noGym).toBe(true);
    expect(s.external).toEqual(['Luta']);
  });

  it('GT01 treina mas não marcou esporte nenhum → musculação normal, não complementar', () => {
    const s = buildSkeleton({
      sex: 'm',
      sports: [],
      weekly_frequency: '2-3',
      practices_sport: true,
      goal_type: 'maintain',
      restrictions: SEM_RESTRICAO,
    });
    expect(s.complementary).toBe(false);
    expect(s.noGym).toBe(false);
    expect(s.slots.every((x) => x.modality === 'musculacao')).toBe(true);
  });

  it('GT07 quem já faz musculação não cai no modo sem academia', () => {
    const s = buildSkeleton({
      sex: 'f',
      sports: ['musculacao', 'luta'],
      weekly_frequency: '3-4',
      practices_sport: true,
      goal_type: 'lose_fat',
      restrictions: SEM_RESTRICAO,
    });
    expect(s.noGym).toBe(false);
    expect(s.complementary).toBe(false);
  });

  it('GT07 iniciante: não pratica hoje e escolheu musculação no plano', () => {
    const s = buildSkeleton({
      sex: 'f',
      sports: ['musculacao'],
      weekly_frequency: '2-3',
      practices_sport: false,
      goal_type: 'lose_fat',
      restrictions: SEM_RESTRICAO,
    });
    expect(s.beginner).toBe(true);
  });
});

describe('isGluteExercise', () => {
  it('GT02 reconhece exercícios de glúteo pelo nome', () => {
    for (const n of [
      'Cadeira abdutora',
      'ABDUÇÃO',
      'Agachamento búlgaro (halteres)',
      'Agachamento sumô (halter)',
      'Coice de glúteo (peso corporal)',
      'Elevação de quadril (ponte)',
      'GLÚTEO MÁQUINA',
      'Stiff (halteres)',
      'Levantamento terra no cabo',
      'Pull through (cabo)',
      'Monster walk (caminhada com elástico)',
    ]) {
      expect(isGluteExercise(n), n).toBe(true);
    }
  });

  it('GT02 não confunde adução e flexão de quadril com glúteo', () => {
    for (const n of ['Adução de quadril com elástico', 'Cadeira adutora', 'Flexão de quadril com elástico', 'Leg press 45°']) {
      expect(isGluteExercise(n), n).toBe(false);
    }
  });
});

describe('isQuadExercise', () => {
  it('GT02 reconhece exercícios de quadríceps pelo nome', () => {
    for (const n of ['Agachamento livre (barra)', 'Leg press 45°', 'Cadeira extensora', 'Afundo (halteres)', 'Hack squat', 'Avanço (barra)', 'Goblet squat']) {
      expect(isQuadExercise(n), n).toBe(true);
    }
    for (const n of ['Stiff (halteres)', 'Cadeira abdutora', 'Mesa flexora', 'Agachamento sumô (halter)', 'Panturrilha no leg press']) {
      expect(isQuadExercise(n), n).toBe(false);
    }
  });
});

describe('isPosteriorExercise', () => {
  it('GT02 reconhece posterior de coxa pelo nome', () => {
    for (const n of ['Stiff (halteres)', 'Mesa flexora', 'Cadeira flexora', 'FLEXÃO MESA', 'Levantamento terra (barra)', 'Pull through (cabo)']) {
      expect(isPosteriorExercise(n), n).toBe(true);
    }
    for (const n of ['Leg press 45°', 'Cadeira abdutora', 'Flexão de quadril com elástico', 'Flexão de braço']) {
      expect(isPosteriorExercise(n), n).toBe(false);
    }
  });
});

describe('isNoGymExercise', () => {
  it('GT07 aceita peso corporal, halteres, elástico e corda', () => {
    expect(isNoGymExercise({ name: 'Agachamento (halteres)', equipment: 'halteres' })).toBe(true);
    expect(isNoGymExercise({ name: 'Elevação de quadril (ponte)', equipment: 'peso corporal' })).toBe(true);
    expect(isNoGymExercise({ name: 'Agachamento com elástico', equipment: 'elástico' })).toBe(true);
    expect(isNoGymExercise({ name: 'Pular corda', equipment: 'corda' })).toBe(true);
  });

  it('GT07 recusa aparelho mesmo cadastrado como peso corporal', () => {
    expect(isNoGymExercise({ name: 'AGACHAMENTO PÊNDULO', equipment: 'peso corporal' })).toBe(false);
    expect(isNoGymExercise({ name: 'GÊMEOS PÊNDULO', equipment: 'peso corporal' })).toBe(false);
    expect(isNoGymExercise({ name: 'Mergulho em paralelas', equipment: 'peso corporal' })).toBe(false);
    expect(isNoGymExercise({ name: 'Barra fixa (pronada)', equipment: 'peso corporal' })).toBe(false);
  });

  it('GT07 aceita cárdio ao ar livre e pular corda mesmo com equipamento genérico', () => {
    expect(isNoGymExercise({ name: 'Caminhada (ao ar livre)', equipment: 'equipamento' })).toBe(true);
    expect(isNoGymExercise({ name: 'Corrida (ao ar livre)', equipment: 'equipamento' })).toBe(true);
    expect(isNoGymExercise({ name: 'Pular corda', equipment: 'equipamento' })).toBe(true);
    expect(isNoGymExercise({ name: 'Natação', equipment: 'equipamento' })).toBe(false);
  });

  it('GT07 recusa máquina, barra, cabo e kettlebell', () => {
    expect(isNoGymExercise({ name: 'Leg press 45°', equipment: 'máquina' })).toBe(false);
    expect(isNoGymExercise({ name: 'Agachamento livre (barra)', equipment: 'barra' })).toBe(false);
    expect(isNoGymExercise({ name: 'Pull through (cabo)', equipment: 'cabo' })).toBe(false);
    expect(isNoGymExercise({ name: 'Dead clean (kettlebell)', equipment: 'kettlebell' })).toBe(false);
    expect(isNoGymExercise({ name: 'Esteira (caminhada)', equipment: null })).toBe(false);
  });
});

describe('classificação por coluna (gestão de exercícios)', () => {
  it('GE-FOCO coluna muscle_focus vence a regex do nome', () => {
    // Nome sem "stiff", "flexora" etc., mas classificado como posterior.
    const romeno = { name: 'Levantamento romeno unilateral', muscle_focus: ['posterior' as const], needs_gym: false };
    expect(hasFocus(romeno, 'posterior')).toBe(true);
    expect(hasFocus(romeno, 'gluteo')).toBe(false);
    // Nome que a regex diria posterior, mas a coluna diz só glúteo.
    const stiff = { name: 'Stiff (halteres)', muscle_focus: ['gluteo' as const], needs_gym: false };
    expect(hasFocus(stiff, 'posterior')).toBe(false);
    expect(hasFocus(stiff, 'gluteo')).toBe(true);
  });

  it('GE-FOCO exercício classificado com foco vazio não tem foco (não volta para a regex)', () => {
    expect(hasFocus({ name: 'Stiff (halteres)', muscle_focus: [], needs_gym: false }, 'posterior')).toBe(false);
  });

  it('GE-FOCO sem classificação (needs_gym null e foco vazio) cai na regex do nome', () => {
    expect(hasFocus({ name: 'Stiff (halteres)', muscle_focus: [], needs_gym: null }, 'posterior')).toBe(true);
    expect(hasFocus({ name: 'Stiff (halteres)' }, 'posterior')).toBe(true);
    expect(hasFocus({ name: 'Rosca direta', muscle_focus: [], needs_gym: null }, 'gluteo')).toBe(false);
  });

  it('GE-ACADEMIA coluna needs_gym vence equipamento e nome', () => {
    expect(
      isNoGymExercise({ name: 'AGACHAMENTO PÊNDULO', equipment: 'peso corporal', needs_gym: true }),
    ).toBe(false);
    // A regex diria "sem academia" (peso corporal, nome sem aparelho).
    expect(isNoGymExercise({ name: 'Agachamento sissy', equipment: 'peso corporal', needs_gym: true })).toBe(false);
    // A regex diria "academia" ("banco"), mas a coluna libera.
    expect(isNoGymExercise({ name: 'Tríceps no banco', equipment: 'peso corporal', needs_gym: false })).toBe(true);
  });

  it('GE-ACADEMIA needs_gym null (não classificado) usa a regra antiga', () => {
    expect(isNoGymExercise({ name: 'Agachamento sissy', equipment: 'peso corporal', needs_gym: null })).toBe(true);
    expect(isNoGymExercise({ name: 'Tríceps no banco', equipment: 'peso corporal', needs_gym: null })).toBe(false);
  });
});
