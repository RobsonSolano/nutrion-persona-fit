import { describe, it, expect } from 'vitest';
import {
  buildExerciseInsert,
  buildExerciseRows,
  collectExistingIds,
  collectNewExercises,
  newExerciseKey,
  parseSaveBody,
  type SavedExercise,
  type SavedWorkout,
} from './saveImport.ts';

const UUID = '11111111-1111-4111-8111-111111111111';

const novo = (name: string, extra: { public_request?: boolean; group_slug?: string } = {}): SavedExercise => ({
  ref: { kind: 'new', name, group_slug: 'legs', modality: 'musculacao', ...extra },
  exercise_name: name,
  equipment: null,
  sets: 3,
  reps_min: 8,
  reps_max: 12,
  duration_min: null,
  notes: null,
});

const existente: SavedExercise = {
  ...novo('SUPINO onda4'),
  ref: { kind: 'existing', exercise_id: UUID },
};

const treino = (exercises: SavedExercise[]): SavedWorkout => ({
  name: 'Treino onda4',
  modality: 'musculacao',
  group_slug: 'legs',
  exercises,
});

describe('collectNewExercises', () => {
  it('o mesmo novo em vários treinos vira um só, com nome em capitalização de frase', () => {
    const novos = collectNewExercises([
      treino([novo('CADEIRA EXTENSORA'), existente]),
      treino([novo('  cadeira   extensora ')]),
    ]);
    expect(novos.size).toBe(1);
    expect([...novos.values()][0]).toMatchObject({
      name: 'Cadeira extensora',
      public_request: false,
    });
  });

  it('basta um pedir Público', () => {
    const novos = collectNewExercises([
      treino([novo('Cadeira extensora')]),
      treino([novo('CADEIRA EXTENSORA', { public_request: true })]),
    ]);
    expect([...novos.values()][0].public_request).toBe(true);
  });

  it('grupo diferente não junta; nome sem miolo ainda tem chave', () => {
    const novos = collectNewExercises([
      treino([novo('Remada', { group_slug: 'back' }), novo('Remada'), novo('de')]),
    ]);
    expect(novos.size).toBe(3);
    expect(newExerciseKey({ group_slug: 'legs', name: 'de' })).toBe('legs::de');
  });
});

describe('buildExerciseInsert', () => {
  const dados = { group_slug: 'legs', name: 'Cadeira extensora', modality: 'musculacao', equipment: null };

  it('nasce do professor, exclusivo, sem pedido quando Privado', () => {
    const row = buildExerciseInsert({ ...dados, public_request: false }, 'g1', 'coach');
    expect(row).toMatchObject({
      group_id: 'g1',
      owner_id: 'coach',
      created_by: 'coach',
      visibility: 'exclusivo',
    });
    expect(row).not.toHaveProperty('public_request_status');
  });

  it('Público vira pedido pendente, ainda exclusivo', () => {
    expect(buildExerciseInsert({ ...dados, public_request: true }, 'g1', 'coach')).toMatchObject({
      visibility: 'exclusivo',
      public_request_status: 'pendente',
    });
  });
});

describe('buildExerciseRows', () => {
  const ids = new Map([[newExerciseKey({ group_slug: 'legs', name: 'CADEIRA EXTENSORA' }), 'novo-id']]);

  it('nome do novo em capitalização de frase; o casado fica como veio', () => {
    const rows = buildExerciseRows([novo('CADEIRA EXTENSORA'), existente], ids);
    expect(rows[0]).toMatchObject({
      exercise_id: 'novo-id',
      exercise_name: 'Cadeira extensora',
      sort_order: 0,
      pair_key: null,
      pair_role: null,
    });
    expect(rows[1]).toMatchObject({ exercise_id: UUID, exercise_name: 'SUPINO onda4', sort_order: 1 });
  });

  it('grava o par completo e solta o órfão', () => {
    const rows = buildExerciseRows(
      [
        { ...existente, pair_key: 'a', pair_role: 'principal' },
        { ...existente, pair_key: 'a', pair_role: 'conjunto' },
        { ...existente, pair_key: 'b', pair_role: 'principal' },
      ],
      ids,
    );
    expect(rows.map((r) => [r.pair_key, r.pair_role])).toEqual([
      ['a', 'principal'],
      ['a', 'conjunto'],
      [null, null],
    ]);
  });
});

describe('parseSaveBody', () => {
  const body = { destination: 'template', workouts: [treino([novo('X'), existente])] };

  it('aceita o corpo do cliente antigo (sem os campos novos)', () => {
    expect(parseSaveBody(body)).not.toBeNull();
    expect(collectExistingIds(body.workouts)).toEqual([UUID]);
  });

  it('aceita destino aluno com id válido', () => {
    expect(parseSaveBody({ ...body, destination: 'aluno', student_id: UUID })).not.toBeNull();
  });

  it.each([
    ['nulo', null],
    ['destino desconhecido', { ...body, destination: 'outro' }],
    ['aluno sem id', { ...body, destination: 'aluno' }],
    ['sem treinos', { ...body, workouts: [] }],
    ['treinos demais', { ...body, workouts: Array(61).fill(treino([])) }],
    ['treino sem lista', { ...body, workouts: [{ name: 'A', modality: 'musculacao' }] }],
    ['exercício nulo', { ...body, workouts: [treino([null as never])] }],
    ['ref desconhecida', { ...body, workouts: [treino([{ ...existente, ref: { kind: 'x' } as never }])] }],
    ['id que não é uuid', { ...body, workouts: [treino([{ ...existente, ref: { kind: 'existing', exercise_id: '1' } }])] }],
    ['novo sem nome', { ...body, workouts: [treino([novo('   ')])] }],
    ['nome grande demais', { ...body, workouts: [treino([novo('a'.repeat(201))])] }],
    ['public_request não booleano', { ...body, workouts: [treino([novo('X', { public_request: 'sim' as never })])] }],
    ['séries em texto', { ...body, workouts: [treino([{ ...existente, sets: '3' as never }])] }],
  ])('recusa: %s', (_, raw) => {
    expect(parseSaveBody(raw)).toBeNull();
  });
});
