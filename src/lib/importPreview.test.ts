import { describe, it, expect } from 'vitest';
import type { ImportedExercise, ImportResult } from '@/services/workoutImport';
import {
  buildSavePayload,
  countNewExercises,
  exerciseFlags,
  keepAsNew,
  newExercisesSummary,
  setAllNewVisibility,
  swapToExisting,
  toLocalWorkouts,
  type LocalExercise,
  type LocalWorkout,
  commonNewVisibility, newLocalExercise,
} from './importPreview';

const exercicio = (patch: Partial<LocalExercise> = {}): LocalExercise => ({
  id: 'e-1',
  name: 'Cadeira extensora onda4',
  equipment: null,
  sets: 3,
  reps_min: 8,
  reps_max: 12,
  duration_min: null,
  notes: null,
  group_slug: 'legs',
  matched_exercise_id: null,
  match_confidence: 'low',
  visibility: 'privado',
  ...patch,
});

const treino = (exercises: LocalExercise[], patch: Partial<LocalWorkout> = {}): LocalWorkout => ({
  id: 'w-1',
  name: 'Treino A',
  modality: 'musculacao',
  group_slug: 'legs',
  exercises,
  ...patch,
});

const refDe = (e: LocalExercise) => buildSavePayload([treino([e])])[0].exercises[0].ref;

describe('toLocalWorkouts', () => {
  const result: ImportResult = {
    workouts: [
      {
        name: '',
        modality: 'musculacao',
        group_slug: null,
        exercises: [
          {
            name: 'Supino reto',
            equipment: 'barra',
            sets: 4,
            reps_min: 8,
            reps_max: 10,
            duration_min: null,
            notes: 'pausa',
            suggested_group_slug: 'chest',
            matched_exercise_id: 'abc',
            match_confidence: 'high',
            pair_key: 'k1',
            pair_role: 'principal',
          },
        ],
      },
    ],
  };

  it('nomeia o treino sem nome, começa Privado e preserva o par', () => {
    const [w] = toLocalWorkouts(result);
    expect(w.name).toBe('Treino A');
    expect(w.exercises[0]).toMatchObject({
      name: 'Supino reto',
      group_slug: 'chest',
      matched_exercise_id: 'abc',
      match_confidence: 'high',
      visibility: 'privado',
      pair_key: 'k1',
      pair_role: 'principal',
    });
  });
});

describe('buildSavePayload', () => {
  it('novo Privado vai sem public_request', () => {
    const ref = refDe(exercicio());
    expect(ref.kind).toBe('new');
    expect(ref).not.toHaveProperty('public_request');
  });

  it('novo Público vai com public_request: true', () => {
    expect(refDe(exercicio({ visibility: 'publico' }))).toMatchObject({
      kind: 'new',
      public_request: true,
      group_slug: 'legs',
      modality: 'musculacao',
    });
  });

  it('casado ignora a escolha', () => {
    expect(refDe(exercicio({ matched_exercise_id: 'abc', visibility: 'publico' }))).toEqual({
      kind: 'existing',
      exercise_id: 'abc',
    });
  });

  it('tira exercício sem nome e treino vazio; apara os nomes', () => {
    const payload = buildSavePayload([
      treino([exercicio({ name: '  ' })]),
      treino([], { id: 'w-2' }),
      treino([exercicio({ name: ' Agachamento ' })], { id: 'w-3', name: '  ' }),
    ]);
    expect(payload).toHaveLength(1);
    expect(payload[0].name).toBe('Treino');
    expect(payload[0].exercises[0].exercise_name).toBe('Agachamento');
  });

  it('leva o par só quando existe', () => {
    const [w] = buildSavePayload([
      treino([exercicio({ pair_key: 'k', pair_role: 'conjunto' }), exercicio({ id: 'e-2' })]),
    ]);
    expect(w.exercises[0]).toMatchObject({ pair_key: 'k', pair_role: 'conjunto' });
    expect(w.exercises[1]).not.toHaveProperty('pair_key');
    expect(w.exercises[1]).not.toHaveProperty('pair_role');
  });
});

describe('countNewExercises e setAllNewVisibility', () => {
  const lista = [
    treino([exercicio(), exercicio({ id: 'e-2', matched_exercise_id: 'abc' })]),
    treino([exercicio({ id: 'e-3' })], { id: 'w-2' }),
  ];

  it('conta só os novos', () => {
    expect(countNewExercises(lista)).toBe(2);
  });

  it('marcar todos só mexe nos novos, sem mutar a entrada', () => {
    const depois = setAllNewVisibility(lista, 'publico');
    expect(depois.flatMap((w) => w.exercises.map((e) => e.visibility))).toEqual([
      'publico',
      'privado',
      'publico',
    ]);
    expect(lista[0].exercises[0].visibility).toBe('privado');
    expect(
      setAllNewVisibility(depois, 'privado').flatMap((w) => w.exercises.map((e) => e.visibility)),
    ).toEqual(['privado', 'privado', 'privado']);
  });
});

describe('commonNewVisibility', () => {
  const exercicio = (visibility: 'privado' | 'publico', matched: string | null = null) => ({
    ...newLocalExercise(`e-${visibility}`, 'chest'),
    visibility,
    matched_exercise_id: matched,
  });
  const treinos = (...exercises: ReturnType<typeof exercicio>[]) => [
    { id: 'w-0', name: 'Treino A', modality: 'musculacao' as const, group_slug: null, exercises },
  ];

  it('devolve a escolha quando todos os novos concordam, ignorando os já casados', () => {
    expect(
      commonNewVisibility(treinos(exercicio('publico'), exercicio('privado', 'id-1'))),
    ).toBe('publico');
  });

  it('devolve null com escolhas diferentes ou sem exercício novo', () => {
    expect(commonNewVisibility(treinos(exercicio('publico'), exercicio('privado')))).toBeNull();
    expect(commonNewVisibility(treinos(exercicio('privado', 'id-1')))).toBeNull();
  });
});

describe('newLocalExercise', () => {
  it('nasce novo, privado e com 3x8-12', () => {
    expect(newLocalExercise('e-1', 'back')).toEqual({
      id: 'e-1',
      name: '',
      equipment: null,
      sets: 3,
      reps_min: 8,
      reps_max: 12,
      duration_min: null,
      notes: null,
      group_slug: 'back',
      matched_exercise_id: null,
      match_confidence: 'low',
      visibility: 'privado',
    });
  });
});

const resposta = (patch: Partial<ImportedExercise> = {}): ImportResult => ({
  workouts: [
    {
      name: 'Treino onda5',
      modality: 'musculacao',
      group_slug: 'back',
      exercises: [
        {
          name: 'Pulldown',
          equipment: null,
          sets: 3,
          reps_min: 12,
          reps_max: 12,
          duration_min: null,
          notes: null,
          suggested_group_slug: 'back',
          matched_exercise_id: 'base-1',
          match_confidence: 'medium',
          ...patch,
        },
      ],
    },
  ],
});
const local = (patch: Partial<ImportedExercise> = {}) =>
  toLocalWorkouts(resposta(patch))[0].exercises[0];

describe('toLocalWorkouts com os campos novos', () => {
  const novos: Partial<ImportedExercise> = {
    name_raw: 'pulldown',
    matched_name: 'Puxada frontal',
    match_candidates: [{ id: 'base-1', name: 'Puxada frontal' }],
    confidence: 'baixa',
  };

  it('casado mostra o nome da base e carrega o que a IA entendeu', () => {
    expect(local(novos)).toMatchObject({
      name: 'Puxada frontal',
      ai_name: 'Pulldown',
      name_raw: 'pulldown',
      match_candidates: [{ id: 'base-1', name: 'Puxada frontal' }],
      confidence: 'baixa',
      match_confidence: 'medium',
    });
  });

  it('resposta sem os campos novos fica como hoje', () => {
    const e = local();
    expect(e).toMatchObject({
      name: 'Pulldown',
      name_raw: null,
      match_candidates: [],
      confidence: null,
    });
    expect(exerciseFlags(e)).toEqual({ confira: true, revise: false, naFicha: null });
  });
});

describe('exerciseFlags', () => {
  it('confira só no casado médio', () => {
    expect(exerciseFlags(exercicio({ matched_exercise_id: 'a', match_confidence: 'medium' })).confira).toBe(true);
    expect(exerciseFlags(exercicio({ matched_exercise_id: 'a', match_confidence: 'high' })).confira).toBe(false);
    expect(exerciseFlags(exercicio({ match_confidence: 'medium' })).confira).toBe(false);
  });

  it('revise só com confiança baixa da IA', () => {
    expect(exerciseFlags(exercicio({ confidence: 'baixa' })).revise).toBe(true);
    expect(exerciseFlags(exercicio({ confidence: 'media' })).revise).toBe(false);
  });

  it('naFicha ignora caixa e acento', () => {
    expect(exerciseFlags(exercicio({ name: 'Elevação pélvica', name_raw: 'ELEVACAO  PELVICA ' })).naFicha).toBeNull();
    expect(exerciseFlags(exercicio({ name: 'Puxada frontal', name_raw: ' pulldown ' })).naFicha).toBe('pulldown');
    expect(exerciseFlags(exercicio({ name_raw: '  ' })).naFicha).toBeNull();
  });
});

describe('swapToExisting e keepAsNew', () => {
  const casado = local({ name_raw: 'pulldown', confidence: 'baixa' });

  it('trocar muda o exercício e o nome, tira o Confira e mantém o resto', () => {
    const e = swapToExisting(casado, { id: 'base-2', name: 'Puxada triângulo' });
    expect(e).toMatchObject({
      matched_exercise_id: 'base-2',
      name: 'Puxada triângulo',
      sets: 3,
      name_raw: 'pulldown',
    });
    expect(exerciseFlags(e)).toMatchObject({ confira: false, revise: true });
    const [w] = buildSavePayload([treino([e])]);
    expect(w.exercises[0].ref).toEqual({ kind: 'existing', exercise_id: 'base-2' });
    expect(w.exercises[0].exercise_name).toBe('Puxada triângulo');
  });

  it('manter como novo volta ao nome da IA, Privado', () => {
    const e = keepAsNew({ ...casado, visibility: 'publico' });
    expect(e).toMatchObject({
      matched_exercise_id: null,
      name: 'Pulldown',
      visibility: 'privado',
    });
    expect(refDe(e)).toMatchObject({ kind: 'new', name: 'Pulldown', group_slug: 'back' });
  });

  it('manter como novo sem nome da IA preserva o nome atual', () => {
    expect(keepAsNew(exercicio({ matched_exercise_id: 'a' })).name).toBe('Cadeira extensora onda4');
  });
});

describe('newExercisesSummary', () => {
  const privado = exercicio();
  const publico = exercicio({ id: 'e-2', visibility: 'publico' });

  it('sem novo não diz nada', () => {
    expect(newExercisesSummary([treino([exercicio({ matched_exercise_id: 'a' })])])).toBeNull();
  });

  it('privado fica com o professor e os alunos', () => {
    expect(newExercisesSummary([treino([privado])])).toBe(
      '1 exercício novo fica só com você e seus alunos',
    );
    expect(newExercisesSummary([treino([privado, privado])])).toBe(
      '2 exercícios novos ficam só com você e seus alunos',
    );
  });

  it('público vai para análise', () => {
    expect(newExercisesSummary([treino([publico])])).toBe(
      '1 exercício novo vai para análise antes de entrar na base comum',
    );
    expect(newExercisesSummary([treino([publico, publico])])).toBe(
      '2 exercícios novos vão para análise antes de entrar na base comum',
    );
  });

  it('mistura as duas frases', () => {
    expect(newExercisesSummary([treino([privado, publico])])).toBe(
      '1 exercício novo fica só com você e seus alunos · 1 exercício novo vai para análise antes de entrar na base comum',
    );
  });
});
