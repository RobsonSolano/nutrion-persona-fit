import { describe, expect, it } from 'vitest';
import {
  buildMatcher,
  HIGH_THRESHOLD,
  MEDIUM_THRESHOLD,
  normalizeExerciseName,
  type CatalogItem,
} from './exerciseMatch.ts';
import { DEFAULT_VARIATIONS, SYNONYMS } from './exerciseSynonyms.ts';
import catalogo from './fixtures/catalogo-amostra.json';

const catalog = catalogo as CatalogItem[];
const matcher = buildMatcher(catalog, { coachId: 'prof-2' });
const byId = new Map(catalog.map((c) => [c.id, c]));

const item = (id: string, name: string, extra: Partial<CatalogItem> = {}): CatalogItem => ({
  id,
  name,
  group_slug: null,
  equipment: null,
  owner_id: null,
  ...extra,
});

/** Casou (high ou medium) com o nome esperado. */
function expectMatch(entrada: string, esperado: string) {
  const r = matcher.match({ name: entrada });
  expect([entrada, r.matched_name]).toEqual([entrada, esperado]);
  expect(r.match_confidence).not.toBe('low');
}

describe('normalizeExerciseName', () => {
  it('unifica caixa, acento, pontuação, stopword e abreviação', () => {
    expect(normalizeExerciseName('SUPINO  RETO c/ HBC')).toBe(
      normalizeExerciseName('supino reto com halter'),
    );
    expect(normalizeExerciseName('Supino reto (halteres)')).toBe(
      normalizeExerciseName('supino reto hal'),
    );
  });

  it('trata plural simples', () => {
    expect(normalizeExerciseName('Elevações laterais')).toBe(
      normalizeExerciseName('elevação lateral'),
    );
    expect(normalizeExerciseName('Agachamentos')).toBe(normalizeExerciseName('agachamento'));
  });

  it.each([
    ['rosca c/ barra', 'rosca com barra'],
    ['rosca hal', 'rosca halter'],
    ['rosca HBC', 'rosca halter'],
    ['rosca BB', 'rosca barra'],
    ['remada maq', 'remada máquina'],
    ['remada máq.', 'remada máquina'],
    ['extensora uni', 'extensora unilateral'],
    ['remada curvada pron.', 'remada curvada pronada'],
    ['rosca sup.', 'rosca supinada'],
    ['rosca alt.', 'rosca alternado'],
    ['supino inc.', 'supino inclinado'],
    ['supino dec.', 'supino declinado'],
    ['remada cav.', 'remada cavalinho'],
    ['tríceps pol.', 'tríceps polia'],
  ])('abreviação: %s = %s', (curto, longo) => {
    expect(normalizeExerciseName(curto)).toBe(normalizeExerciseName(longo));
  });

  it('nome vazio ou só pontuação vira chave vazia', () => {
    expect(normalizeExerciseName('')).toBe('');
    expect(normalizeExerciseName('  - / ')).toBe('');
  });

  it('é idempotente para todo o catálogo', () => {
    for (const c of catalog) {
      const chave = normalizeExerciseName(c.name);
      expect([c.name, normalizeExerciseName(chave)]).toEqual([c.name, chave]);
    }
  });
});

describe('sinônimos', () => {
  it.each([
    ['Pulldown', 'Puxada frontal (pulley)'],
    ['pulley frente', 'Puxada frontal (pulley)'],
    ['puxada alta', 'Puxada frontal (pulley)'],
    ['leg 45', 'Leg press 45°'],
    ['Leg press 45º', 'Leg press 45°'],
    ['extensora', 'Cadeira extensora'],
    ['flexora', 'Mesa flexora'],
    ['mesa', 'Mesa flexora'],
    ['peck deck', 'Peck deck (máquina)'],
    ['voador', 'Peck deck (máquina)'],
    ['crucifixo máquina', 'Peck deck (máquina)'],
    ['voador inverso', 'Crucifixo inverso (máquina)'],
    ['hip thrust', 'Elevação pélvica solo'],
    ['gêmeos sentado máquina', 'Panturrilha sentado (máquina)'],
    ['remada T', 'Remada cavalinho'],
    ['stiff', 'Stiff (barra)'],
    ['terra', 'Levantamento terra (barra)'],
    ['supino com barra', 'Supino reto (barra)'],
    ['sup. reto halter', 'Supino reto (halteres)'],
    ['crunch', 'Abdominal supra'],
    ['extensora uni', 'Cadeira extensora unilateral'],
    ['cadeira flexora', 'Cadeira flexora'],
  ])('%s casa com %s', expectMatch);

  it('todo destino de sinônimo existe como termo no catálogo-amostra', () => {
    const chaves = catalog.map((c) => ` ${normalizeExerciseName(c.name)} `);
    for (const { to } of SYNONYMS) {
      const tokens = normalizeExerciseName(to).split(' ');
      const achou = chaves.some((chave) => tokens.every((t) => chave.includes(` ${t} `)));
      expect([to, achou]).toEqual([to, true]);
    }
  });
});

describe('linhas em CAIXA ALTA do import antigo', () => {
  it.each([
    ['ABDUÇÃO', 'Cadeira abdutora'],
    ['ADUÇÃO', 'Cadeira adutora'],
    ['EXTENSÃO', 'Cadeira extensora'],
    ['FLEXÃO CADEIRA', 'Cadeira flexora'],
    ['FLEXÃO MESA', 'Mesa flexora'],
    ['ELEVAÇÃO PÉLVICA SOLO UNI', 'Elevação de quadril unilateral'],
    ['ROSCA DIRETA POLIA', 'Rosca no cabo (pulley)'],
    ['REMADA CURVADA PRON.', 'Remada curvada (barra)'],
    ['PULLEY FRENTE', 'Puxada frontal (pulley)'],
  ])('%s prefere o bom equivalente %s', expectMatch);

  it.each(['AGACHAMENTO PÊNDULO', 'GÊMEOS PÊNDULO', 'GLÚTEO MÁQUINA', 'REMADA BAIXA ABERTA'])(
    '%s sem equivalente casa consigo mesma',
    (nome) => expectMatch(nome, nome),
  );
});

describe('falsos positivos', () => {
  it.each([
    ['rosca direta', 'Rosca martelo'],
    ['rosca direta (halteres)', 'Rosca martelo (halteres)'],
    ['supino reto', 'Supino inclinado'],
    ['supino reto (barra)', 'Supino inclinado (barra)'],
    ['cadeira extensora', 'Cadeira flexora'],
    ['leg press', 'Leg press horizontal'],
    ['leg press 45', 'Leg press horizontal'],
    ['cadeira abdutora', 'Cadeira adutora'],
    ['elevação frontal', 'Elevação lateral'],
    ['rosca martelo', 'Rosca martelo inclinada'],
  ])('%s não casa com %s', (entrada, outro) => {
    const r = buildMatcher([item('x', outro)], { coachId: 'prof-2' }).match({ name: entrada });
    expect(r.match_confidence).toBe('low');
    expect(r.matched_exercise_id).toBeNull();
    expect(r.matched_name).toBeNull();
    expect(r.score).toBeLessThan(MEDIUM_THRESHOLD);
  });
});

describe('nomes soltos de ficha contra o catálogo inteiro', () => {
  it.each([
    ['Rosca direta', 'Rosca direta (barra)'],
    ['Tríceps testa barra W', 'Tríceps testa (barra)'],
    ['Agachamento hack', 'Hack squat'],
  ])('%s casa com %s', expectMatch);

  it.each(['leg press', 'abdominal', 'crucifixo'])(
    '%s é genérico demais: low com candidatos',
    (name) => {
      const r = matcher.match({ name });
      expect([name, r.matched_name]).toEqual([name, null]);
      expect(r.match_candidates.length).toBeGreaterThan(0);
    },
  );
});

describe('nome sem equipamento: variação padrão', () => {
  it.each([
    ['Supino reto', 'Supino reto (barra)'],
    ['Supino inclinado', 'Supino inclinado (barra)'],
    ['Supino declinado', 'Supino declinado (barra)'],
    ['Desenvolvimento', 'Desenvolvimento (halteres)'],
    ['Desenvolvimento militar', 'Desenvolvimento militar em pé (barra)'],
    ['Rosca direta', 'Rosca direta (barra)'],
    ['Remada curvada', 'Remada curvada (barra)'],
    ['Agachamento', 'Agachamento livre (barra)'],
    ['Stiff', 'Stiff (barra)'],
    ['Elevação lateral', 'Elevação lateral (halteres)'],
  ])('%s casa com %s', expectMatch);

  it('a ordem do catálogo não muda o padrão', () => {
    const invertido = buildMatcher([...catalog].reverse(), { coachId: 'prof-2' });
    expect(invertido.match({ name: 'Supino reto' }).matched_name).toBe('Supino reto (barra)');
    expect(invertido.match({ name: 'Desenvolvimento' }).matched_name).toBe('Desenvolvimento (halteres)');
  });

  it('todo padrão existe no catálogo-amostra', () => {
    const chaves = new Set(catalog.map((c) => normalizeExerciseName(c.name)));
    for (const nome of Object.values(DEFAULT_VARIATIONS)) {
      expect([nome, chaves.has(normalizeExerciseName(nome))]).toEqual([nome, true]);
    }
  });

  it.each(['elástico', 'no cabo', 'no Smith', '(kettlebell)', 'no TRX'])(
    'sem padrão definido não casa com variação incomum (%s)',
    (sufixo) => {
      const m = buildMatcher(
        [
          item('a', `Avanço lateral ${sufixo}`),
          item('b', `Avanço lateral ${sufixo === 'elástico' ? 'no cabo' : 'com elástico'}`),
        ],
        { coachId: 'prof-2' },
      );
      const r = m.match({ name: 'Avanço lateral' });
      expect(r.matched_exercise_id).toBeNull();
      expect(r.match_confidence).toBe('low');
      expect(r.match_candidates.map((c) => c.id)).toContain('a');
    },
  );

  it('equipamento citado continua valendo para a variação incomum', () => {
    expect(matcher.match({ name: 'Supino reto com elástico' }).match_confidence).toBe('high');
    expect(matcher.match({ name: 'Desenvolvimento no cabo' }).matched_name).toBe(
      'Desenvolvimento no cabo',
    );
  });

  it('variação única no catálogo continua casando', () => {
    expectMatch('Remada baixa', 'Remada baixa (pulley)');
  });

  it('nome idêntico do professor passa na frente do padrão', () => {
    const m = buildMatcher([...catalog, item('meu', 'Supino reto', { owner_id: 'prof-2' })], {
      coachId: 'prof-2',
    });
    expect(m.match({ name: 'Supino reto' }).matched_exercise_id).toBe('meu');
  });
});

describe('confiança e desempate', () => {
  it('nome idêntico é high', () => {
    const r = matcher.match({ name: 'Supino reto (halteres)' });
    expect(r.match_confidence).toBe('high');
    expect(r.score).toBeGreaterThanOrEqual(HIGH_THRESHOLD);
  });

  it('sem equipamento e com várias variações fica medium, com candidatos', () => {
    const r = matcher.match({ name: 'Supino reto' });
    expect(r.match_confidence).toBe('medium');
    expect(r.match_candidates).toHaveLength(3);
    expect(r.match_candidates[0].id).toBe(r.matched_exercise_id);
  });

  it('equipamento da entrada desempata', () => {
    const r = matcher.match({ name: 'Supino reto', equipment: 'máquina' });
    expect(r.matched_name).toBe('Supino reto (máquina)');
    expect(r.match_confidence).toBe('high');
  });

  it('name_raw também é considerado', () => {
    const r = matcher.match({ name: 'voo peitoral', name_raw: 'VOADOR' });
    expect(r.matched_name).toBe('Peck deck (máquina)');
  });

  it('grupo divergente rebaixa a nota', () => {
    const certo = matcher.match({ name: 'Leg press 45', group_slug: 'legs' });
    const errado = matcher.match({ name: 'Leg press 45', group_slug: 'chest' });
    expect(errado.score).toBeLessThan(certo.score);
    expect(certo.match_confidence).toBe('high');
    expect(errado.match_confidence).toBe('medium');
  });

  it('grupo decide entre nomes iguais', () => {
    const m = buildMatcher(
      [
        item('a', 'Pullover', { group_slug: 'back' }),
        item('b', 'Pullover', { group_slug: 'chest' }),
      ],
      { coachId: 'prof-1' },
    );
    expect(m.match({ name: 'pullover', group_slug: 'chest' }).matched_exercise_id).toBe('b');
  });

  it('empate prefere o exercício do próprio professor', () => {
    const r = buildMatcher(catalog, { coachId: 'prof-1' }).match({ name: 'cadeira extensora' });
    expect(byId.get(r.matched_exercise_id!)?.owner_id).toBe('prof-1');
  });

  it('empate entre global e de outro professor prefere o global', () => {
    const r = matcher.match({ name: 'cadeira extensora' });
    expect(byId.get(r.matched_exercise_id!)?.owner_id).toBeNull();
  });

  it('low traz até 3 candidatos e nenhum id', () => {
    const r = matcher.match({ name: 'rosca zottman' });
    expect(r.match_confidence).toBe('low');
    expect(r.matched_exercise_id).toBeNull();
    expect(r.match_candidates.length).toBeGreaterThan(0);
    expect(r.match_candidates.length).toBeLessThanOrEqual(3);
  });

  it('nome sem parentesco nenhum não traz candidatos', () => {
    expect(matcher.match({ name: 'xyzw qqq' }).match_candidates).toEqual([]);
  });

  it('nome vazio é low sem candidatos', () => {
    expect(matcher.match({ name: '  ' })).toEqual({
      matched_exercise_id: null,
      match_confidence: 'low',
      matched_name: null,
      match_candidates: [],
      score: 0,
    });
  });

  it('casa 30 exercícios contra o catálogo inteiro em menos de 200 ms', () => {
    const nomes = catalog.slice(0, 30).map((c) => c.name);
    const inicio = performance.now();
    const m = buildMatcher(catalog, { coachId: 'prof-1' });
    for (const name of nomes) m.match({ name, name_raw: name.toUpperCase() });
    expect(performance.now() - inicio).toBeLessThan(200);
  });
});
