import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VISION_MODEL,
  IMPORT_LIMITS,
  IMPORT_MAX_TOKENS,
  buildImportPayload,
  coachCatalogFilter,
  parseImportInput,
  processImportOutput,
  shouldFallbackToJsonObject,
  toCatalogItem,
  usageOutcome,
  type ImportResponse,
} from './importPipeline.ts';
import { IMPORT_FEW_SHOT, buildImportSystemPrompt } from './importPrompt.ts';
import { IMPORT_RESPONSE_FORMAT, validateImportOutput } from './importSchema.ts';
import type { CatalogItem } from './exerciseMatch.ts';
import catalogo from './fixtures/catalogo-amostra.json';
import mock from './fixtures/import-resposta-mock.json';

const COACH = 'prof-1';
const base = catalogo as CatalogItem[];

function processar(saida: unknown, itens: CatalogItem[] = base): ImportResponse {
  const r = processImportOutput(JSON.stringify(saida), itens, COACH);
  if (!r.ok) throw new Error('esperava ok');
  return r.body;
}

const exercicio = (nome: string, extra: Record<string, unknown> = {}) => ({
  name_raw: nome,
  name: nome,
  ...extra,
});
const treino = (name: string, exercises: unknown[]) => ({ name, exercises });

describe('exemplos do prompt', () => {
  it('cada saída passa pelo validador sem mudar nada', () => {
    for (const e of IMPORT_FEW_SHOT) {
      expect(validateImportOutput(e.saida), e.titulo).toStrictEqual(e.saida);
    }
  });
});

describe('processImportOutput', () => {
  const body = processar(mock);
  const [a, b] = body.workouts;
  const todos = body.workouts.flatMap((w) => w.exercises);
  const por = (nome: string) => todos.find((e) => e.name === nome)!;

  it('devolve todos os campos atuais em cada exercício (app sem OTA)', () => {
    for (const e of todos) {
      for (const campo of [
        'name', 'equipment', 'sets', 'reps_min', 'reps_max', 'duration_min', 'notes',
        'suggested_group_slug', 'matched_exercise_id', 'match_confidence',
      ]) {
        expect(e, `${e.name} sem ${campo}`).toHaveProperty(campo);
        expect((e as Record<string, unknown>)[campo]).not.toBeUndefined();
      }
      expect(e).toHaveProperty('matched_name');
      expect(e.match_candidates.length).toBeLessThanOrEqual(3);
    }
  });

  it('casa com a base e capitaliza o nome em frase', () => {
    const supino = por('Supino reto com barra');
    expect(supino.matched_exercise_id).toBe('cat-0167');
    expect(supino.matched_name).toBe('Supino reto (barra)');
    expect(supino.match_confidence).toBe('high');
    expect(por('RDL com KB sumô xpto').matched_exercise_id).toBeNull();
  });

  it('empate prefere o exercício do próprio professor', () => {
    expect(por('Cadeira extensora').matched_exercise_id).toBe('cat-0522');
  });

  it('o novo repetido em dois treinos vira o mesmo name e group_slug', () => {
    const repetidos = todos.filter((e) => e.name.startsWith('Marcha zercher'));
    expect(repetidos).toHaveLength(2);
    expect(new Set(repetidos.map((e) => e.name))).toEqual(
      new Set(['Marcha zercher com saco de areia']),
    );
    expect(repetidos.map((e) => e.suggested_group_slug)).toEqual(['full_body', 'full_body']);
    expect(repetidos.map((e) => e.group_slug)).toEqual(['full_body', 'full_body']);
    expect(repetidos[0].matched_exercise_id).toBeNull();
  });

  it('bi-set sai com pair_key comum e papéis certos', () => {
    const [principal, conjunto] = a.exercises;
    expect(principal.pair_key).toBeTruthy();
    expect(conjunto.pair_key).toBe(principal.pair_key);
    expect([principal.pair_role, conjunto.pair_role]).toEqual(['principal', 'conjunto']);
  });

  it('tri-set sai com os dois primeiros em par e a nota do grupo nos três', () => {
    const tri = a.exercises.filter((e) => e.superset_group === '2');
    expect(tri.map((e) => e.pair_role)).toEqual(['principal', 'conjunto', null]);
    expect(tri[2].notes).toContain('tri-set com Elevação lateral com halteres e Tríceps corda');
  });

  it('compõe as notas com técnica, descanso, cadência, carga e observação', () => {
    expect(a.exercises[0].notes).toBe(
      'Bi-set · Descanso 1min30 · Cadência 3010 · Carga: 30kg · descer devagar',
    );
    expect(por('Marcha zercher com saco de areia').notes).toContain('Pirâmide 12-10-8');
  });

  it('calcula duration_min e o grupo de reserva', () => {
    expect(por('Esteira').duration_min).toBe(20);
    expect(por('Supino reto com barra').duration_min).toBeNull();
    expect(por('RDL com KB sumô xpto').suggested_group_slug).toBe('legs');
    const solto = processar({
      workouts: [treino('X', [exercicio('Coisa rara', { duration_sec: 20 })])],
    }).workouts[0].exercises[0];
    expect(solto.suggested_group_slug).toBe('full_body');
    expect(solto.duration_min).toBeNull();
    expect(solto.notes).toBe('Duração 20s');
  });

  it('dá nome ao treino sem nome, pela ordem, e mantém os extras da resposta', () => {
    expect(a.name).toBe('Superiores');
    expect(b.name).toBe('Treino B');
    expect(a.day_label).toBe('A');
    expect(a.notes).toBe('Subir carga toda semana');
    expect(a.source_pages).toEqual([1]);
    expect(body.general_notes).toBe('Beber água entre as séries');
    expect(body.unparsed_segments).toHaveLength(1);
  });

  it('conteúdo que não é JSON vira parse_failed', () => {
    expect(processImportOutput('não sou json {', base, COACH)).toEqual({
      ok: false,
      reason: 'parse_failed',
    });
  });

  it('corta o que passa do limite de exercícios e de treinos, com aviso', () => {
    const muitos = Array.from({ length: IMPORT_LIMITS.exercisesPerWorkout + 2 }, (_, i) =>
      exercicio(`Movimento ${i}`),
    );
    const treinos = Array.from({ length: IMPORT_LIMITS.workouts + 1 }, (_, i) =>
      treino(`T${i}`, i === 0 ? muitos : [exercicio('Prancha')]),
    );
    const r = processar({ workouts: treinos }, []);
    expect(r.workouts).toHaveLength(IMPORT_LIMITS.workouts);
    expect(r.workouts[0].exercises).toHaveLength(IMPORT_LIMITS.exercisesPerWorkout);
    const avisos = r.unparsed_segments.map((s) => `${s.reason} | ${s.text}`).join('\n');
    expect(avisos).toContain('limite de 40 exercícios');
    expect(avisos).toContain('Movimento 41');
    expect(avisos).toContain('limite de 14 treinos');
    expect(avisos).toContain('T14');
  });

  it('corta textos longos sem quebrar', () => {
    const longo = 'a'.repeat(5000);
    const r = processar(
      {
        workouts: [{ ...treino(longo, [exercicio(longo, { notes: longo })]), notes: longo }],
        general_notes: longo,
        unparsed_segments: Array.from({ length: 80 }, () => ({ text: longo, reason: longo })),
      },
      [],
    );
    expect(r.workouts[0].name).toHaveLength(IMPORT_LIMITS.workoutName);
    expect(r.workouts[0].exercises[0].name).toHaveLength(IMPORT_LIMITS.exerciseName);
    expect(r.workouts[0].exercises[0].notes!.length).toBeLessThanOrEqual(IMPORT_LIMITS.notes);
    expect(r.general_notes).toHaveLength(IMPORT_LIMITS.generalNotes);
    expect(r.unparsed_segments).toHaveLength(IMPORT_LIMITS.unparsedSegments);
  });
});

describe('usageOutcome (cota)', () => {
  it('resposta com exercício conta como sucesso', () => {
    expect(usageOutcome(processar(mock))).toEqual({ status: 'success', errorCode: null });
  });

  it.each([
    ['sem treino', { workouts: [] }],
    ['só trechos não entendidos', { workouts: [], unparsed_segments: [{ text: 'x' }] }],
    ['treino sem exercício', { workouts: [treino('A', [])] }],
  ])('%s não conta na cota', (_, saida) => {
    expect(usageOutcome(processar(saida))).toEqual({ status: 'error', errorCode: 'empty_result' });
  });
});

describe('buildImportPayload', () => {
  const texto = 'Aluno: ana-onda4@teste.local (11) 98765-4321\nSupino 3x12';

  it('não leva dado pessoal e põe max_tokens, temperatura e response_format', () => {
    const p = buildImportPayload({ text: texto, responseFormat: IMPORT_RESPONSE_FORMAT });
    const json = JSON.stringify(p.messages[1]);
    expect(json).not.toContain('ana-onda4');
    expect(json).not.toContain('98765-4321');
    expect(json).toContain('Supino 3x12');
    expect(p.max_tokens).toBe(IMPORT_MAX_TOKENS);
    expect(p.temperature).toBe(0.2);
    expect(p.response_format).toBe(IMPORT_RESPONSE_FORMAT);
    expect(p).not.toHaveProperty('model');
    expect(p.messages[0]).toEqual({ role: 'system', content: buildImportSystemPrompt() });
    expect(typeof p.messages[1].content).toBe('string');
  });

  it('mascara antes de cortar no limite de texto', () => {
    const p = buildImportPayload({
      text: `${'x'.repeat(IMPORT_LIMITS.inputText - 8)} 98765-4321`,
      responseFormat: { type: 'json_object' },
    });
    expect(p.messages[1].content as string).not.toContain('98765');
  });

  it('com "os primeiros treinos", pede só esses e corta a saída neles', () => {
    const p = buildImportPayload({ text: 'Treino A\nSupino 3x10', maxWorkouts: 5, responseFormat: { type: 'json_object' } });
    expect(p.messages[1].content as string).toMatch(/apenas os 5 primeiros treinos/);
    const sem = buildImportPayload({ text: 'Treino A', responseFormat: { type: 'json_object' } });
    expect(sem.messages[1].content as string).not.toMatch(/primeiros/);

    const seis = { workouts: ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((n) => treino(n, [exercicio('Supino')])) };
    const r = processImportOutput(JSON.stringify(seis), base, COACH, { maxWorkouts: 5 });
    if (!r.ok) throw new Error('esperava ok');
    expect(r.body.workouts.map((w) => w.name)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(r.body.unparsed_segments).toEqual([]);
  });

  it('o padrão de visão é o qwen', () => {
    expect(DEFAULT_VISION_MODEL).toBe('qwen/qwen3.8-27b');
    expect(IMPORT_MAX_TOKENS).toBe(8192);
  });
});

describe('parseImportInput', () => {
  it('aceita o corpo do app e limita a 3 imagens', () => {
    const img = { base64: 'AAA', mime: 'image/webp' };
    expect(parseImportInput({ text: '  oi  ', images: [img, img, img, img] })).toEqual({
      text: 'oi',
      images: [img, img, img],
      maxWorkouts: null,
    });
    expect(parseImportInput({})).toEqual({ text: '', images: [], maxWorkouts: null });
  });

  it('max_workouts vale entre 1 e o limite de treinos; fora disso é ignorado', () => {
    expect(parseImportInput({ max_workouts: 5 })?.maxWorkouts).toBe(5);
    expect(parseImportInput({ max_workouts: 0 })?.maxWorkouts).toBeNull();
    expect(parseImportInput({ max_workouts: 2.5 })?.maxWorkouts).toBeNull();
    expect(parseImportInput({ max_workouts: '5' })?.maxWorkouts).toBeNull();
    expect(parseImportInput({ max_workouts: IMPORT_LIMITS.workouts + 1 })?.maxWorkouts).toBeNull();
  });

  it.each([
    [{ text: 123 }],
    [{ images: 'x' }],
    [{ images: [null] }],
    [{ images: [{ base64: '' }] }],
    [{ images: [{ base64: 5 }] }],
    [{ images: [{ base64: 'AAA', mime: 'text/html' }] }],
  ])('recusa %j', (entrada) => {
    expect(parseImportInput(entrada)).toBeNull();
  });
});

describe('shouldFallbackToJsonObject', () => {
  const erro = (code: string, message = '') => JSON.stringify({ error: { code, message } });

  it('schema recusado (json_validate_failed ou response_format sem suporte)', () => {
    expect(shouldFallbackToJsonObject(400, erro('json_validate_failed'))).toBe(true);
    expect(
      shouldFallbackToJsonObject(400, erro('x', 'This model does not support response format `json_schema`')),
    ).toBe(true);
  });

  it('outros erros não repetem', () => {
    expect(shouldFallbackToJsonObject(400, erro('x', 'bad image'))).toBe(false);
    expect(shouldFallbackToJsonObject(429, erro('json_validate_failed'))).toBe(false);
    expect(shouldFallbackToJsonObject(400, '<html>')).toBe(false);
  });
});

describe('toCatalogItem', () => {
  it('leva o slug do grupo, venha o join como objeto ou lista', () => {
    const linha = { id: '1', name: 'Remada', equipment: null, owner_id: null };
    const esperado = { ...linha, group_slug: 'back' };
    expect(toCatalogItem({ ...linha, exercise_groups: { slug: 'back' } })).toEqual(esperado);
    expect(toCatalogItem({ ...linha, exercise_groups: [{ slug: 'back' }] })).toEqual(esperado);
    expect(toCatalogItem({ ...linha, exercise_groups: null }).group_slug).toBeNull();
  });
});

describe('coachCatalogFilter', () => {
  it('restringe aos públicos e aos do próprio professor', () => {
    expect(coachCatalogFilter('abc')).toBe('visibility.eq.publico,owner_id.eq.abc');
  });
});

describe('isometria por série', () => {
  it('não vira 1 min: mantém os segundos', () => {
    const [ex] = processar({
      workouts: [
        treino('Core', [
          exercicio('Prancha', { sets: 3, duration_sec: 40, technique: 'isometria' }),
        ]),
      ],
    }).workouts[0].exercises;
    expect(ex).toMatchObject({
      sets: 3,
      duration_sec: 40,
      duration_min: null,
      technique: 'isometria',
      notes: 'Isometria · 40s por série',
    });
  });
});

describe('treino de origem do trecho não entendido', () => {
  const material = [
    'TREINO A - Costas e bíceps',
    'Puxada frente 3x12',
    'Pux??? 3x (borrado)',
    'TREINO B',
    'Agachamento 4x10',
    'Leg ??',
  ].join('\n');
  const saida = (unparsed: unknown[]) =>
    JSON.stringify({
      workouts: [
        { ...treino('Costas e bíceps', [exercicio('Puxada', { source_text: 'Puxada frente 3x12' })]), source_pages: [1] },
        { ...treino('Pernas', [exercicio('Agachamento', { source_text: 'Agachamento 4x10' })]), source_pages: [2] },
      ],
      unparsed_segments: unparsed,
    });
  const origem = (unparsed: unknown[], text?: string) => {
    const r = processImportOutput(saida(unparsed), base, COACH, { material: text });
    if (!r.ok) throw new Error('esperava ok');
    return r.body.unparsed_segments.map((s) => s.workout_index);
  };

  it('pela posição no material', () => {
    expect(origem([{ text: 'Pux??? 3x (borrado)' }, { text: 'leg ??' }], material)).toEqual([0, 1]);
  });

  it('pela página quando o trecho não é achado no material', () => {
    expect(origem([{ text: 'rabisco', page: 1 }], material)).toEqual([0]);
  });

  it('sem material nem página, fica sem origem', () => {
    expect(origem([{ text: 'Pux??? 3x (borrado)' }])).toEqual([undefined]);
  });
});
