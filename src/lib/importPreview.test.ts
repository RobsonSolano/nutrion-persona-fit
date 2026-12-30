import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import type { ImportedExercise, ImportResult } from '@/services/workoutImport';
import {
  buildSavePayload,
  savedImportMessage,
  segmentTargetId,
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
  addSegmentAsExercise,
  applyGeneralNotes,
  hasPreviewContent,
  ignoreSegment,
  toSegments,
  unpairExercise,
  newLocalWorkout,
  sourcePagesLabel,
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
  pair_key: null,
  pair_role: null,
  ...patch,
});

const treino = (exercises: LocalExercise[], patch: Partial<LocalWorkout> = {}): LocalWorkout => ({
  id: 'w-1',
  name: 'Treino A',
  modality: 'musculacao',
  group_slug: 'legs',
  description: null,
  source_pages: [],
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

  it('leva o par completo e deixa os soltos sem par', () => {
    const [w] = buildSavePayload([
      treino([
        exercicio({ pair_key: 'k', pair_role: 'principal' }),
        exercicio({ id: 'e-2', pair_key: 'k', pair_role: 'conjunto' }),
        exercicio({ id: 'e-3' }),
      ]),
    ]);
    expect(w.exercises[0]).toMatchObject({ pair_key: 'k', pair_role: 'principal' });
    expect(w.exercises[1]).toMatchObject({ pair_key: 'k', pair_role: 'conjunto' });
    expect(w.exercises[2]).not.toHaveProperty('pair_key');
    expect(w.exercises[2]).not.toHaveProperty('pair_role');
  });

  it('par incompleto (irmã removida ou sem nome) não vai', () => {
    const [w] = buildSavePayload([
      treino([
        exercicio({ pair_key: 'k', pair_role: 'principal' }),
        exercicio({ id: 'e-2', name: ' ', pair_key: 'k', pair_role: 'conjunto' }),
      ]),
    ]);
    expect(w.exercises).toHaveLength(1);
    expect(w.exercises[0]).not.toHaveProperty('pair_key');
  });

  it('leva a descrição aparada, ou null', () => {
    const [a, b] = buildSavePayload([
      treino([exercicio()], { description: '  aquecer antes  ' }),
      treino([exercicio()], { id: 'w-2', description: '   ' }),
    ]);
    expect(a.description).toBe('aquecer antes');
    expect(b.description).toBeNull();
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
    { id: 'w-0', name: 'Treino A', modality: 'musculacao' as const, group_slug: null, description: null, source_pages: [], exercises },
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
      pair_key: null,
      pair_role: null,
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

describe('descrição do treino', () => {
  const base = (notes?: string | null): ImportResult => ({
    workouts: [{ name: 'A', modality: 'musculacao', group_slug: null, notes, exercises: [] }],
  });

  it('nasce das observações do treino', () => {
    expect(toLocalWorkouts(base(' Cadência lenta '))[0].description).toBe('Cadência lenta');
    expect(toLocalWorkouts(base())[0].description).toBeNull();
  });

  it('applyGeneralNotes copia e desfaz sem duplicar', () => {
    const inicial = [
      treino([], { description: 'Do treino' }),
      treino([], { id: 'w-2', description: null }),
    ];
    const copiado = applyGeneralNotes(inicial, ' Beber água ', true);
    expect(copiado.map((w) => w.description)).toEqual(['Do treino\n\nBeber água', 'Beber água']);
    expect(applyGeneralNotes(copiado, 'Beber água', true)).toEqual(copiado);
    expect(applyGeneralNotes(copiado, 'Beber água', false).map((w) => w.description)).toEqual([
      'Do treino',
      null,
    ]);
    expect(inicial[0].description).toBe('Do treino');
  });

  it('desfazer mantém o que o professor escreveu depois', () => {
    const [w] = applyGeneralNotes(
      [treino([], { description: 'Antes\n\nBeber água\nDepois' })],
      'Beber água',
      false,
    );
    expect(w.description).toBe('Antes\nDepois');
  });

  it('sem observações gerais não muda nada', () => {
    const lista = [treino([], { description: 'x' })];
    expect(applyGeneralNotes(lista, null, true)).toBe(lista);
    expect(applyGeneralNotes(lista, '  ', true)).toBe(lista);
  });
});

describe('trechos que a IA não entendeu', () => {
  const trecho = { text: `  ${'rosca '.repeat(30)}  `, page: 2, reason: 'ilegível' };

  it('vira exercício novo Privado no treino indicado', () => {
    const lista = [treino([]), treino([], { id: 'w-2', group_slug: 'back' })];
    const depois = addSegmentAsExercise(lista, trecho, { exerciseId: 'e-t1', workoutId: 'w-2' });
    expect(depois[0].exercises).toHaveLength(0);
    const [e] = depois[1].exercises;
    expect(e).toMatchObject({
      matched_exercise_id: null,
      visibility: 'privado',
      group_slug: 'back',
      notes: trecho.text.trim(),
    });
    expect(e.name).toBe(trecho.text.trim().slice(0, 80).trim());
    expect(e.name.length).toBeLessThanOrEqual(80);
    expect(lista[1].exercises).toHaveLength(0);
  });

  it('sem indicação vai para o último treino, com o id recebido', () => {
    const depois = addSegmentAsExercise([treino([]), treino([], { id: 'w-2' })], trecho, {
      exerciseId: 'e-t1',
    });
    expect(depois[1].exercises.map((e) => e.id)).toEqual(['e-t1']);
  });

  it('sem treino nenhum cria o Treino A', () => {
    const [w, ...resto] = addSegmentAsExercise(
      [],
      { text: 'prancha 3x', page: null, reason: '' },
      { exerciseId: 'e-t1' },
    );
    expect(resto).toHaveLength(0);
    expect(w).toMatchObject({ name: 'Treino A', modality: 'musculacao', description: null });
    expect(w.exercises[0]).toMatchObject({ name: 'prancha 3x', group_slug: 'full_body' });
  });

  it('o treino criado pelo trecho nasce com a descrição recebida', () => {
    const [w] = addSegmentAsExercise([], trecho, {
      exerciseId: 'e-t1',
      newWorkoutDescription: 'Beber água',
    });
    expect(w.description).toBe('Beber água');
    const [existente] = addSegmentAsExercise([treino([])], trecho, {
      exerciseId: 'e-t2',
      newWorkoutDescription: 'Beber água',
    });
    expect(existente.description).toBeNull();
  });

  it('newLocalWorkout nasce vazio, com a letra da posição', () => {
    expect(newLocalWorkout('w-9', 2)).toEqual({
      id: 'w-9',
      name: 'Treino C',
      modality: 'musculacao',
      group_slug: null,
      description: null,
      source_pages: [],
      exercises: [],
    });
  });

  it('ignorar tira só o trecho escolhido', () => {
    const a = { text: 'a', page: null, reason: '' };
    const b = { text: 'b', page: null, reason: '' };
    expect(ignoreSegment([a, b], 0)).toEqual([b]);
  });

  it('prévia vazia: sem treino mas com trechos abre; vazio total não', () => {
    const vazio: ImportResult = { workouts: [], unparsed_segments: [trecho] };
    expect(hasPreviewContent(vazio)).toBe(true);
    expect(toLocalWorkouts(vazio)).toEqual([]);
    expect(toSegments(vazio)).toEqual([trecho]);
    expect(hasPreviewContent({ workouts: [] })).toBe(false);
    expect(
      hasPreviewContent({ workouts: [], unparsed_segments: [{ text: ' ', page: null, reason: '' }] }),
    ).toBe(false);
    expect(hasPreviewContent({} as ImportResult)).toBe(false);
  });
});

describe('unpairExercise', () => {
  it('solta os dois do par, sem mexer nos outros pares', () => {
    const [w] = unpairExercise(
      [
        treino([
          exercicio({ pair_key: 'k', pair_role: 'principal' }),
          exercicio({ id: 'e-2', pair_key: 'k', pair_role: 'conjunto' }),
          exercicio({ id: 'e-3', pair_key: 'z', pair_role: 'principal' }),
        ]),
      ],
      'k',
    );
    expect(w.exercises.map((e) => [e.pair_key, e.pair_role])).toEqual([
      [null, null],
      [null, null],
      ['z', 'principal'],
    ]);
  });
});

describe('savedImportMessage', () => {
  const msg = (created: number, novos: number, publicos?: number) =>
    savedImportMessage(created, {
      created_exercises_count: novos,
      requested_public_count: publicos,
    });

  it('separa os privados dos que foram para análise', () => {
    expect(msg(2, 4, 3)).toBe(
      '2 treinos criados. 1 exercício novo ficou só com você e 3 foram para análise antes de entrar na base comum.',
    );
    expect(msg(1, 3, 1)).toBe(
      '1 treino criado. 2 exercícios novos ficaram só com você e 1 foi para análise antes de entrar na base comum.',
    );
  });

  it('um grupo só', () => {
    expect(msg(1, 1, 0)).toBe('1 treino criado. 1 exercício novo ficou só com você.');
    expect(msg(1, 3, 3)).toBe(
      '1 treino criado. 3 exercícios novos foram para análise antes de entrar na base comum.',
    );
    expect(msg(1, 1, 1)).toBe(
      '1 treino criado. 1 exercício novo foi para análise antes de entrar na base comum.',
    );
  });

  it('sem novos, ou função antiga sem a contagem de públicos', () => {
    expect(msg(1, 0, 0)).toBe('1 treino criado.');
    expect(msg(1, 2)).toBe('1 treino criado. 2 exercícios novos ficaram só com você.');
  });
});

describe('segmentTargetId', () => {
  const list = [newLocalWorkout('w-0', 0), newLocalWorkout('w-1', 1), newLocalWorkout('w-2', 2)];
  const seg = { text: 'x', page: null, reason: '' };

  it('usa o treino de onde o trecho veio', () => {
    expect(segmentTargetId(list, { ...seg, workout_index: 1 })).toBe('w-1');
  });

  it('a escolha do professor vale mais', () => {
    expect(segmentTargetId(list, { ...seg, workout_index: 1 }, 'w-0')).toBe('w-0');
  });

  it('sem origem, ou com o treino removido, vai para o último', () => {
    expect(segmentTargetId(list, seg)).toBe('w-2');
    expect(segmentTargetId(list, { ...seg, workout_index: 9 }, 'w-9')).toBe('w-2');
    expect(segmentTargetId([], seg)).toBeUndefined();
  });
});

describe('página de origem do treino', () => {
  const comPaginas = (source_pages?: number[]): ImportResult => ({
    workouts: [{ name: 'A', modality: 'musculacao', group_slug: null, source_pages, exercises: [] }],
  });

  it('vem da resposta; sem o campo ou em treino novo, fica vazia', () => {
    expect(toLocalWorkouts(comPaginas([2]))[0].source_pages).toEqual([2]);
    expect(toLocalWorkouts(comPaginas())[0].source_pages).toEqual([]);
    expect(newLocalWorkout('w-1', 0).source_pages).toEqual([]);
  });

  it.each([
    [[], null],
    [[2], 'página 2'],
    [[3, 2], 'páginas 2 e 3'],
    [[2, 3, 4], 'páginas 2 a 4'],
    [[4, 2, 3, 2], 'páginas 2 a 4'],
    [[2, 2], 'página 2'],
    [[1, 3, 5], 'páginas 1, 3 e 5'],
  ])('rótulo de %j', (pages, rotulo) => {
    expect(sourcePagesLabel(pages)).toBe(rotulo);
  });

  it('não altera a lista recebida', () => {
    const pages = [3, 1];
    sourcePagesLabel(pages);
    expect(pages).toEqual([3, 1]);
  });

  it('rotula cada treino da resposta salva', () => {
    const resposta = JSON.parse(
      readFileSync(
        resolve(__dirname, '../../supabase/functions/_shared/fixtures/import-resposta-mock.json'),
        'utf8',
      ),
    ) as ImportResult;
    expect(toLocalWorkouts(resposta).map((w) => sourcePagesLabel(w.source_pages))).toEqual([
      'página 1',
      'página 2',
    ]);
  });
});
