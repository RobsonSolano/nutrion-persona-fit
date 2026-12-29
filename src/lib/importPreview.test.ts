import { describe, it, expect } from 'vitest';
import type { ImportResult } from '@/services/workoutImport';
import {
  buildSavePayload,
  countNewExercises,
  setAllNewVisibility,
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
  confidence: 'low',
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
      confidence: 'high',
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
      confidence: 'low',
      visibility: 'privado',
    });
  });
});
