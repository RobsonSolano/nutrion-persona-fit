import { describe, expect, it } from 'vitest';
import {
  CONFIDENCES,
  GROUP_SLUGS,
  IMPORT_RESPONSE_FORMAT,
  MODALITIES,
  TECHNIQUES,
  validateImportOutput,
} from './importSchema.ts';

type Obj = Record<string, unknown>;

/** Exercício como a IA devolveria, todo nulo menos o nome. */
function ex(over: Obj = {}): Obj {
  return {
    name_raw: 'Sup. reto c/ barra',
    name: 'Supino reto com barra',
    group_slug: 'chest',
    equipment: null,
    sets: null,
    reps_min: null,
    reps_max: null,
    reps_text: null,
    duration_sec: null,
    rest_sec: null,
    load_text: null,
    technique: null,
    superset_group: null,
    cadence: null,
    is_warmup: false,
    is_cardio: false,
    notes: null,
    confidence: 'alta',
    source_text: null,
    ...over,
  };
}

function wk(over: Obj = {}): Obj {
  return {
    name: 'Peito e tríceps',
    day_label: 'A',
    modality: 'musculacao',
    group_slug: 'chest',
    notes: null,
    source_pages: [1],
    exercises: [ex()],
    ...over,
  };
}

const output = (over: Obj = {}) => ({
  workouts: [wk()],
  general_notes: null,
  unparsed_segments: [],
  ...over,
});

const one = (over: Obj) =>
  validateImportOutput(output({ workouts: [wk({ exercises: [ex(over)] })] }))
    .workouts[0].exercises[0];

const EMPTY = { workouts: [], general_notes: null, unparsed_segments: [] };

describe('IMPORT_RESPONSE_FORMAT', () => {
  const { schema } = IMPORT_RESPONSE_FORMAT.json_schema;

  function walk(node: unknown, path: string, objects: string[]) {
    if (!node || typeof node !== 'object') return;
    const n = node as Obj;
    const types = ([] as unknown[]).concat(n.type ?? []);
    if (types.includes('object') || n.properties) {
      objects.push(path);
      expect(n.additionalProperties, path).toBe(false);
      expect([...(n.required as string[])].sort(), path).toEqual(
        Object.keys(n.properties as Obj).sort(),
      );
    }
    if (n.enum && types.includes('null')) expect(n.enum, path).toContain(null);
    if (n.enum && !types.includes('null')) expect(n.enum, path).not.toContain(null);
    for (const [key, child] of Object.entries(n.properties ?? {})) {
      walk(child, `${path}.${key}`, objects);
    }
    walk(n.items, `${path}[]`, objects);
  }

  it('é json_schema strict com o nome esperado', () => {
    expect(IMPORT_RESPONSE_FORMAT.type).toBe('json_schema');
    expect(IMPORT_RESPONSE_FORMAT.json_schema.name).toBe('treinos_importados');
    expect(IMPORT_RESPONSE_FORMAT.json_schema.strict).toBe(true);
  });

  it('todo objeto é fechado e exige todas as propriedades', () => {
    const objects: string[] = [];
    walk(schema, '$', objects);
    expect(objects).toEqual([
      '$',
      '$.workouts[]',
      '$.workouts[].exercises[]',
      '$.unparsed_segments[]',
    ]);
  });

  it('o schema tem os mesmos campos que o validador devolve', () => {
    const props = (node: unknown) => Object.keys((node as { properties: Obj }).properties).sort();
    const s = schema as any;
    const result = validateImportOutput(
      output({ unparsed_segments: [{ text: 'x', page: 1, reason: 'y' }] }),
    );
    expect(props(s)).toEqual(Object.keys(result).sort());
    expect(props(s.properties.workouts.items)).toEqual(Object.keys(result.workouts[0]).sort());
    expect(props(s.properties.workouts.items.properties.exercises.items)).toEqual(
      Object.keys(result.workouts[0].exercises[0]).sort(),
    );
    expect(props(s.properties.unparsed_segments.items)).toEqual(
      Object.keys(result.unparsed_segments[0]).sort(),
    );
  });

  it('exporta as listas fechadas', () => {
    expect(GROUP_SLUGS).toEqual([
      'chest', 'back', 'legs', 'shoulders', 'biceps', 'triceps', 'core', 'full_body', 'cardio',
    ]);
    expect(MODALITIES).toEqual(['musculacao', 'calistenia', 'crossfit', 'corrida', 'generico']);
    expect(TECHNIQUES).toContain('rest_pause');
    expect(TECHNIQUES).toHaveLength(10);
    expect(CONFIDENCES).toEqual(['alta', 'media', 'baixa']);
  });
});

describe('validateImportOutput: estrutura', () => {
  it.each([null, undefined, 'texto', 42, true, []])('entrada %j vira saída vazia', (raw) => {
    expect(validateImportOutput(raw)).toEqual(EMPTY);
  });

  it('listas com tipo errado ou itens que não são objeto não lançam', () => {
    expect(
      validateImportOutput({ workouts: 'a', general_notes: 3, unparsed_segments: {} }),
    ).toEqual(EMPTY);
    expect(
      validateImportOutput({ workouts: [null, 'x', 7], unparsed_segments: [null, 1] }),
    ).toEqual(EMPTY);
  });

  it('saída válida passa sem mudança', () => {
    const raw = output({
      general_notes: 'Aquecer antes',
      unparsed_segments: [{ text: 'obs solta', page: 2, reason: 'não é exercício' }],
    });
    expect(validateImportOutput(raw)).toEqual(raw);
  });

  it('descarta exercício sem nome e aproveita name_raw quando só ele vem', () => {
    const [workout] = validateImportOutput(
      output({
        workouts: [
          wk({
            exercises: [
              ex({ name: '  ', name_raw: null }),
              ex({ name: null, name_raw: 'Remada curv.' }),
              ex({ name: 'Leg press', name_raw: undefined }),
              'lixo',
            ],
          }),
        ],
      }),
    ).workouts;
    expect(workout.exercises.map((e) => [e.name, e.name_raw])).toEqual([
      ['Remada curv.', 'Remada curv.'],
      ['Leg press', 'Leg press'],
    ]);
  });

  it('descarta só o treino sem exercícios e sem nome', () => {
    const result = validateImportOutput(
      output({
        workouts: [
          wk({ name: '', exercises: [] }),
          wk({ name: 'Descanso ativo', exercises: [] }),
          wk({ name: null }),
        ],
      }),
    );
    expect(result.workouts.map((w) => [w.name, w.exercises.length])).toEqual([
      ['Descanso ativo', 0],
      ['', 1],
    ]);
  });

  it('corrige grupo e modalidade inválidos', () => {
    const [workout] = validateImportOutput(
      output({
        workouts: [
          wk({
            group_slug: 'peito',
            modality: 'pilates',
            exercises: [ex({ group_slug: 'gluteos' })],
          }),
        ],
      }),
    ).workouts;
    expect(workout.group_slug).toBeNull();
    expect(workout.modality).toBe('generico');
    expect(workout.exercises[0].group_slug).toBeNull();
  });

  it('technique inválida vira outro e ausente fica null', () => {
    expect(one({ technique: 'super_serie' }).technique).toBe('outro');
    expect(one({ technique: undefined }).technique).toBeNull();
  });

  it('confidence ausente ou inválida vira media', () => {
    expect(one({ confidence: undefined }).confidence).toBe('media');
    expect(one({ confidence: 'total' }).confidence).toBe('media');
  });

  it('limpa source_pages e unparsed_segments', () => {
    const result = validateImportOutput(
      output({
        workouts: [wk({ source_pages: [1, '2', 2.5, 0, 3] })],
        unparsed_segments: [
          { text: '  ', page: 1, reason: 'vazio' },
          { page: 1, reason: 'sem texto' },
          { text: 'rabisco', page: 1.5, reason: null },
        ],
      }),
    );
    expect(result.workouts[0].source_pages).toEqual([1, 3]);
    expect(result.unparsed_segments).toEqual([{ text: 'rabisco', page: null, reason: '' }]);
  });
});

describe('validateImportOutput: faixas', () => {
  it.each([
    ['sets', 0], ['sets', 21], ['sets', 50], ['sets', 3.5],
    ['reps_min', 0], ['reps_max', 101],
    ['duration_sec', 10801], ['duration_sec', -1],
    ['rest_sec', 901], ['rest_sec', -30],
  ])('%s = %s vira null e rebaixa', (field, value) => {
    const result = one({ [field]: value });
    expect(result[field as 'sets']).toBeNull();
    expect(result.confidence).toBe('media');
  });

  it('aceita os limites', () => {
    expect(
      one({ sets: 20, reps_min: 1, reps_max: 100, duration_sec: 10800, rest_sec: 900 }),
    ).toMatchObject({
      sets: 20, reps_min: 1, reps_max: 100, duration_sec: 10800, rest_sec: 900, confidence: 'alta',
    });
  });

  it('zero em duração ou descanso é só ausência', () => {
    expect(one({ duration_sec: 0, rest_sec: 0 })).toMatchObject({
      duration_sec: null, rest_sec: null, confidence: 'alta',
    });
  });

  it('rebaixamentos acumulam até baixa', () => {
    expect(one({ sets: 50, reps_min: 500, rest_sec: 9999 }).confidence).toBe('baixa');
  });

  it('inverte reps_min > reps_max sem rebaixar', () => {
    expect(one({ reps_min: 12, reps_max: 8 })).toMatchObject({
      reps_min: 8, reps_max: 12, confidence: 'alta',
    });
  });
});

describe('validateImportOutput: preenchimento pelo reps_text', () => {
  it('preenche só o que veio null', () => {
    expect(one({ reps_text: '4x10-8 descanso 90s' })).toMatchObject({
      sets: 4, reps_min: 8, reps_max: 10, rest_sec: 90, confidence: 'alta',
    });
    expect(one({ reps_text: "20' esteira", is_cardio: undefined })).toMatchObject({
      duration_sec: 1200, is_cardio: true,
    });
  });

  it('quando concordam, não rebaixa', () => {
    const result = one({
      reps_text: '3x12 cadência 2-0-2-0 drop set',
      sets: 3, reps_min: 12, reps_max: 12, cadence: '2-0-2-0', technique: 'drop_set',
    });
    expect(result).toMatchObject({ cadence: '2-0-2-0', confidence: 'alta' });
  });

  it('quando discordam, mantém o valor da IA e rebaixa um nível', () => {
    expect(one({ reps_text: '3x15', sets: 4 })).toMatchObject({
      sets: 4, reps_min: 15, confidence: 'media',
    });
    expect(one({ reps_text: '3x15', sets: 4, confidence: 'media' }).confidence).toBe('baixa');
    expect(one({ reps_text: '3x15', sets: 4, confidence: 'baixa' }).confidence).toBe('baixa');
  });

  it.each([
    ['3x10', { reps_min: 8 }],
    ['3x10', { reps_max: 15 }],
    ['3x40s', { duration_sec: 60 }],
    ['3x12 60s', { rest_sec: 90 }],
    ['3x8 cadência 3010', { cadence: '2020' }],
    ['3x12 drop set', { technique: 'normal' }],
    ["15' bike", { is_cardio: false }],
  ])('diverge em "%s" contra %j', (reps_text, fields) => {
    const result = one({ reps_text, ...fields });
    expect(result).toMatchObject({ ...fields, confidence: 'media' });
  });

  it('não diverge quando um dos lados não tem valor', () => {
    expect(one({ reps_text: '3x10', technique: 'normal', rest_sec: 60 })).toMatchObject({
      technique: 'normal', rest_sec: 60, confidence: 'alta',
    });
    expect(one({ reps_text: 'leve', is_cardio: true })).toMatchObject({
      is_cardio: true, confidence: 'alta',
    });
  });

  it('nunca preenche superset_group a partir do texto', () => {
    expect(one({ reps_text: '3x12 bi-set com rosca' })).toMatchObject({
      superset_group: null, technique: 'bi_set',
    });
  });

  it('aplica os tetos ao que o parser leu', () => {
    expect(one({ reps_text: '200 min esteira', is_cardio: true })).toMatchObject({
      duration_sec: null, confidence: 'media',
    });
    expect(one({ reps_text: '3x10 descanso 20 min' })).toMatchObject({
      rest_sec: null, confidence: 'media',
    });
  });
});
