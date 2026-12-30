// =====================================================================
// Casamento do nome lido na ficha com o catálogo visível ao professor.
// Módulo puro e determinístico (CA-13). O escopo (público + do professor,
// sem ocultos) é da consulta que monta o catálogo, não daqui.
// =====================================================================
import {
  ABBREVIATIONS,
  DEFAULT_VARIATIONS,
  DISCRIMINANTS,
  EQUIPMENT_WORDS,
  QUALIFIER_WORDS,
  STOPWORDS,
  SYNONYMS,
  UNCOMMON_EQUIPMENT,
} from './exerciseSynonyms.ts';

export type CatalogItem = {
  id: string;
  name: string;
  group_slug: string | null;
  equipment: string | null;
  owner_id: string | null;
};

export type MatchInput = {
  name: string;
  name_raw?: string | null;
  equipment?: string | null;
  group_slug?: string | null;
};

export type MatchResult = {
  matched_exercise_id: string | null;
  match_confidence: 'high' | 'medium' | 'low';
  matched_name: string | null;
  match_candidates: { id: string; name: string }[];
  score: number;
};

/** Sustentado por "nome idêntico é high" e "grupo divergente rebaixa a nota". */
export const HIGH_THRESHOLD = 0.85;
/** Sustentado pelos testes de "falsos positivos" e pelo "hip thrust" (sinônimos). */
export const MEDIUM_THRESHOLD = 0.6;
/** Piso dos candidatos: "rosca zottman" sugere roscas, "xyzw qqq" não sugere nada. */
export const CANDIDATE_FLOOR = 0.3;

// Notas quando o miolo do nome é igual e só o equipamento varia.
const SAME_EQUIPMENT = 0.95;
const UNKNOWN_ITEM_EQUIPMENT = 0.9;
const AMBIGUOUS_EQUIPMENT = 0.8;
/** Acima das outras variações do mesmo nome, mas ainda medium: o professor confere. */
const DEFAULT_VARIATION = 0.82;
const OTHER_EQUIPMENT = 0.7;
/** Teto quando uma palavra que muda o exercício só aparece em um dos nomes. */
const DISCRIMINANT_CAP = 0.55;
/** 1 - 0,16 = 0,84: nome igual em outro grupo cai para medium. */
const GROUP_PENALTY = 0.16;
const MAX_CANDIDATES = 3;

const STOP = new Set(STOPWORDS);
/** Acompanham um sinônimo de nome inteiro sem descaracterizá-lo. */
const QUALIFIERS = new Set([...Object.keys(EQUIPMENT_WORDS), ...QUALIFIER_WORDS]);

/** Plural simples; aplicado igual aos dois lados, então "biceps" → "bicep" não atrapalha. */
function singular(token: string): string {
  if (token.length <= 3 || token.endsWith('ss')) return token;
  if (token.endsWith('oes')) return `${token.slice(0, -3)}ao`;
  if (token.endsWith('ais')) return `${token.slice(0, -3)}al`;
  return token.endsWith('s') ? token.slice(0, -1) : token;
}

/** Caixa, acento, pontuação, abreviação, plural e stopwords (sem sinônimos). */
function baseTokens(name: string): string[] {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\bc\//g, ' com ')
    .replace(/\bs\//g, ' sem ')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .flatMap((raw) => {
      const token = ABBREVIATIONS[raw] ? raw : singular(raw);
      return (ABBREVIATIONS[token] ?? token).split(' ');
    })
    .filter((t) => !STOP.has(t));
}

// Os dados passam pela mesma normalização. `gemeos` → `gemeo`, `atras` → `atra` etc.
const RULES = SYNONYMS.map((s) => ({
  from: baseTokens(s.from),
  to: baseTokens(s.to),
  whole: s.whole ?? false,
})).sort((a, b) => b.from.length - a.from.length);

const DISCRIMINANT_SET = new Set(DISCRIMINANTS.flatMap(baseTokens));
const UNCOMMON = new Set(UNCOMMON_EQUIPMENT);

const startsAt = (tokens: string[], part: string[], i: number) =>
  part.every((t, k) => tokens[i + k] === t);

function applySynonyms(tokens: string[]): string[] {
  const nucleus = tokens.filter((t) => !QUALIFIERS.has(t)).join(' ');
  const whole = RULES.find((r) => r.whole && r.from.join(' ') === nucleus);
  if (whole) {
    const kept = tokens.filter((t) => QUALIFIERS.has(t) && !whole.to.includes(t));
    return [...whole.to, ...kept];
  }

  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const rule = RULES.find(
      (r) => !r.whole && (startsAt(tokens, r.from, i) || startsAt(tokens, r.to, i)),
    );
    if (!rule) {
      out.push(tokens[i++]);
      continue;
    }
    out.push(...rule.to);
    i += startsAt(tokens, rule.to, i) ? rule.to.length : rule.from.length;
  }
  return out;
}

/** Chave normalizada: também serve para juntar exercícios novos repetidos. */
export function normalizeExerciseName(nome: string): string {
  return applySynonyms(baseTokens(nome)).join(' ');
}

type Parsed = {
  core: string[];
  coreKey: string;
  equipment: Set<string>;
  bigrams: Map<string, number>;
  /** Nome sem sinônimos, para preferir quem foi escrito igual. */
  literal: string;
  rewritten: boolean;
};

const sortedKey = (tokens: Iterable<string>) => [...tokens].sort().join(' ');

function equipmentClasses(tokens: string[]): Set<string> {
  return new Set(tokens.map((t) => EQUIPMENT_WORDS[t]).filter(Boolean));
}

function bigramsOf(tokens: string[]): Map<string, number> {
  const grams = new Map<string, number>();
  for (const t of tokens) {
    for (let i = 0; i < Math.max(1, t.length - 1); i++) {
      const g = t.slice(i, i + 2);
      grams.set(g, (grams.get(g) ?? 0) + 1);
    }
  }
  return grams;
}

/** `equipment` (campo) só vale quando o próprio nome não diz o equipamento. */
function parse(name: string, equipment: string | null | undefined): Parsed | null {
  const base = baseTokens(name);
  const tokens = applySynonyms(base);
  if (tokens.length === 0) return null;
  const withoutEquipment = tokens.filter((t) => !EQUIPMENT_WORDS[t]);
  const core = [...new Set(withoutEquipment.length ? withoutEquipment : tokens)];
  const fromName = equipmentClasses(tokens);
  return {
    core,
    coreKey: sortedKey(core),
    equipment: fromName.size ? fromName : equipmentClasses(baseTokens(equipment ?? '')),
    bigrams: bigramsOf(core),
    literal: sortedKey(base),
    rewritten: tokens.join(' ') !== base.join(' '),
  };
}

function jaccard(a: string[], b: string[]): number {
  const inter = a.filter((t) => b.includes(t)).length;
  return inter / (a.length + b.length - inter);
}

function dice(a: Map<string, number>, b: Map<string, number>): number {
  let inter = 0;
  let total = 0;
  for (const [g, n] of a) {
    inter += Math.min(n, b.get(g) ?? 0);
    total += n;
  }
  for (const n of b.values()) total += n;
  return (2 * inter) / total;
}

// Por miolo do nome digitado → chave normalizada do item padrão.
const DEFAULT_KEYS = new Map(
  Object.entries(DEFAULT_VARIATIONS).map(([from, to]) => [
    sortedKey(baseTokens(from)),
    normalizeExerciseName(to),
  ]),
);

const intersects = (a: Set<string>, b: Set<string>) => [...a].some((x) => b.has(x));

function similarity(query: Parsed, item: Parsed, ambiguous: boolean): number {
  const q = query.equipment;
  const i = item.equipment;

  if (query.coreKey === item.coreKey) {
    if (sortedKey(q) === sortedKey(i)) return 1;
    if (q.size && i.size) return intersects(q, i) ? SAME_EQUIPMENT : OTHER_EQUIPMENT;
    if (q.size) return UNKNOWN_ITEM_EQUIPMENT;
    // Uma palavra só ("remada") é genérica demais para high sem o equipamento.
    return ambiguous || query.core.length < 2 ? AMBIGUOUS_EQUIPMENT : SAME_EQUIPMENT;
  }

  let score = (jaccard(query.core, item.core) + dice(query.bigrams, item.bigrams)) / 2;
  if (q.size && i.size) score += intersects(q, i) ? 0.03 : -0.1;
  // Uma palavra só ("abdominal") não escolhe entre as variações.
  const differs =
    query.core.length < 2 ||
    query.core.some((t) => DISCRIMINANT_SET.has(t) && !item.core.includes(t)) ||
    item.core.some((t) => DISCRIMINANT_SET.has(t) && !query.core.includes(t));
  return differs ? Math.min(score, DISCRIMINANT_CAP) : Math.min(score, SAME_EQUIPMENT);
}

/** Linha em CAIXA ALTA do import antigo: perde no empate para o nome bem escrito. */
const isShouting = (name: string) => name === name.toUpperCase();

export function buildMatcher(catalogo: CatalogItem[], opts: { coachId: string }) {
  const entries = catalogo.flatMap((item) => {
    const parsed = parse(item.name, item.equipment);
    const key = normalizeExerciseName(item.name);
    return parsed ? [{ item, parsed, key, shouting: isShouting(item.name) }] : [];
  });

  // Miolos que existem com mais de um equipamento ("supino reto" com barra, halter...).
  const variants = new Map<string, Set<string>>();
  for (const { parsed, shouting } of entries) {
    if (shouting) continue;
    const set = variants.get(parsed.coreKey) ?? new Set<string>();
    variants.set(parsed.coreKey, set.add(sortedKey(parsed.equipment)));
  }

  const ownerRank = (owner: string | null) =>
    owner === opts.coachId ? 0 : owner === null ? 1 : 2;

  function rank(query: Parsed, groupSlug: string | null | undefined) {
    const ambiguous = (variants.get(query.coreKey)?.size ?? 0) > 1;
    const generic = query.equipment.size === 0;
    const standard = generic ? DEFAULT_KEYS.get(query.coreKey) : undefined;
    // Há o que preferir: várias variações, ou um padrão presente no catálogo.
    const choosing = generic && (ambiguous || entries.some((e) => e.key === standard));
    return entries
      .map(({ item, parsed, key, shouting }) => {
        let score = similarity(query, parsed, ambiguous);
        const literal = parsed.literal === query.literal;
        if (key === standard) score = Math.max(score, DEFAULT_VARIATION);
        else if (choosing && !literal && [...parsed.equipment].some((e) => UNCOMMON.has(e))) {
          score = Math.min(score, DISCRIMINANT_CAP);
        }
        if (groupSlug && item.group_slug && groupSlug !== item.group_slug) score -= GROUP_PENALTY;
        return { item, score, shouting, literal, rewritten: parsed.rewritten };
      })
      .filter((r) => r.score >= CANDIDATE_FLOOR)
      // Empate total mantém a ordem do catálogo (sort estável).
      .sort(
        (a, b) =>
          b.score - a.score ||
          ownerRank(a.item.owner_id) - ownerRank(b.item.owner_id) ||
          Number(a.shouting) - Number(b.shouting) ||
          Number(b.literal) - Number(a.literal) ||
          Number(a.rewritten) - Number(b.rewritten),
      );
  }

  function match(entrada: MatchInput): MatchResult {
    let ranked: ReturnType<typeof rank> = [];
    // `name_raw` só entra quando o nome normalizado pela IA não casou: assim o
    // texto cru, menos específico, nunca passa na frente de um bom resultado.
    for (const name of [entrada.name, entrada.name_raw]) {
      const query = parse(name ?? '', entrada.equipment);
      if (!query) continue;
      const attempt = rank(query, entrada.group_slug);
      if ((attempt[0]?.score ?? 0) > (ranked[0]?.score ?? 0)) ranked = attempt;
      if ((ranked[0]?.score ?? 0) >= MEDIUM_THRESHOLD) break;
    }

    const best = ranked[0];
    const score = best?.score ?? 0;
    const confidence =
      score >= HIGH_THRESHOLD ? 'high' : score >= MEDIUM_THRESHOLD ? 'medium' : 'low';

    const seen = new Set<string>();
    const candidates: MatchResult['match_candidates'] = [];
    for (const { item } of ranked) {
      const key = item.name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push({ id: item.id, name: item.name });
      if (candidates.length === MAX_CANDIDATES) break;
    }

    return {
      matched_exercise_id: confidence === 'low' ? null : best.item.id,
      match_confidence: confidence,
      matched_name: confidence === 'low' ? null : best.item.name,
      match_candidates: candidates,
      score,
    };
  }

  return { match };
}
