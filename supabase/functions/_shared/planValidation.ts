// Confere e conserta as rotinas que a IA devolveu contra o esqueleto
// (planSkeleton.ts). A IA escolhe os exercícios; este módulo garante que o
// plano final tem o que cada rotina exige: grupos certos, foco de perna
// (glúteo, quadríceps, posterior), cárdio, quantidade de exercícios, e tempo
// de hold que não vira minutos.
//
// validatePlan → lista de erros em português (log e testes). repairPlan →
// plano final que SEMPRE cumpre o esqueleto, aproveitando o que a IA
// escolheu e completando com o catálogo. Com zero rotinas da IA, monta o
// plano inteiro (é o plano reserva).
//
// Lógica pura, sem imports Deno: roda no vitest.

import type {
  CatalogExercise,
  RoutineExerciseOut,
  RoutineOut,
} from './plan-generator.ts';
import {
  FOCUS,
  GRUPO_LABEL,
  hasFocus,
  isClassified,
  isNoGymExercise,
  skeletonModalities,
  type Focus,
  type GroupSlug,
  type RoutineSlot,
  type RunKind,
  type Skeleton,
} from './planSkeleton.ts';

// Cárdio de finalização é para soltar e gastar um pouco mais, não um treino à
// parte: fora o que é intenso ou técnico demais para o fim da musculação. A IA
// escolheu "Prowler sprint (trenó)" 3x30 como finalização no teste real.
// Vem da coluna `exercises.finisher_ok`; a regex é o fallback para exercício
// não classificado (needs_gym null).
const CARDIO_INTENSO_RE =
  /prowler|tabata|hiit|sprint|alta intensidade|versaclimber|patina|trekking|nata[çc]|spinning|aero jump/i;

/** Cárdio simples que serve de finalização da musculação. */
export function isFinisherOk(e: CatalogExercise): boolean {
  if (isClassified(e) && e.finisher_ok != null) return e.finisher_ok;
  return !CARDIO_INTENSO_RE.test(e.name);
}

/** Só as modalidades do esqueleto; sem academia, só o que dá pra fazer em
 *  casa; e, na musculação, só cárdio simples (vira finalização). */
export function catalogForSkeleton(
  catalog: CatalogExercise[],
  skeleton: Skeleton,
): CatalogExercise[] {
  const modalidades = new Set(skeletonModalities(skeleton));
  return catalog.filter(
    (e) =>
      modalidades.has(e.modality) &&
      (!skeleton.noGym || isNoGymExercise(e)) &&
      !(
        e.modality === 'musculacao' &&
        e.group_slug === 'cardio' &&
        !isFinisherOk(e)
      ),
  );
}

/** Ordem lexicográfica de tuplas numéricas (menor primeiro). */
export function compareTuples(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

// ---------------------------------------------------------------------------
// Contexto compartilhado

type Ctx = {
  byId: Map<string, CatalogExercise>;
  byName: Map<string, CatalogExercise>;
  catalog: CatalogExercise[];
};

function makeCtx(catalog: CatalogExercise[]): Ctx {
  return {
    byId: new Map(catalog.map((e) => [e.id, e])),
    byName: new Map(catalog.map((e) => [e.name.toLowerCase(), e])),
    catalog,
  };
}

type Item = { ex: RoutineExerciseOut; cat: CatalogExercise };

/** Exercício da IA resolvido no catálogo (id e nome canônicos). */
function toItem(ctx: Ctx, ex: RoutineExerciseOut): Item | null {
  const cat =
    ctx.byId.get(ex.exercise_id) ??
    ctx.byName.get(ex.exercise_name?.toLowerCase() ?? '');
  return cat ? { ex: { ...ex, exercise_id: cat.id, exercise_name: cat.name }, cat } : null;
}

function isCardioFinal(slot: RoutineSlot, e: CatalogExercise): boolean {
  return e.group_slug === 'cardio' && !slot.cardioIsMain;
}

const FOCOS = Object.keys(FOCUS) as Focus[];

const ehFoco = (f: Focus, c: CatalogExercise) =>
  c.group_slug === 'legs' && hasFocus(c, f);

const contaGrupo = (itens: Item[], g: string) =>
  itens.filter((i) => i.cat.group_slug === g).length;
const contaFoco = (itens: Item[], f: Focus) =>
  itens.filter((i) => ehFoco(f, i.cat)).length;

/** Exigências reduzidas ao que o catálogo tem — nunca trava o plano. */
function effective(slot: RoutineSlot, ctx: Ctx) {
  const daModalidade = ctx.catalog.filter((e) => e.modality === slot.modality);
  const conta = (pred: (e: CatalogExercise) => boolean) => daModalidade.filter(pred).length;
  const required: Partial<Record<GroupSlug, number>> = {};
  for (const [g, n] of Object.entries(slot.required)) {
    required[g as GroupSlug] = Math.min(n ?? 0, conta((e) => e.group_slug === g));
  }
  const focus: Partial<Record<Focus, number>> = {};
  for (const f of FOCOS) {
    const n = slot.focus[f] ?? 0;
    if (n > 0 && slot.allowed.includes('legs')) {
      focus[f] = Math.min(n, conta((e) => ehFoco(f, e)));
    }
  }
  return {
    required,
    focus,
    minExercises: Math.min(
      slot.minExercises,
      conta((e) => slot.allowed.includes(e.group_slug as GroupSlug) && !isCardioFinal(slot, e)),
    ),
    requireCardio: slot.requireCardio && conta((e) => e.group_slug === 'cardio') > 0,
  };
}

// ---------------------------------------------------------------------------
// Encaixe: qual rotina da IA vai para qual vaga

/** Vagas → rotina da IA. Primeiro pelo nome; depois pela rotina cujos
 *  exercícios mais cabem na vaga (empate: a de menor índice). */
function matchRoutines(
  routines: RoutineOut[],
  skeleton: Skeleton,
  ctx: Ctx,
): (RoutineOut | null)[] {
  const result: (RoutineOut | null)[] = skeleton.slots.map(() => null);
  const usadas = new Set<number>();

  skeleton.slots.forEach((slot, si) => {
    const ri = routines.findIndex(
      (r, i) =>
        !usadas.has(i) &&
        r.modality === slot.modality &&
        r.name?.trim().toLowerCase() === slot.name.toLowerCase(),
    );
    if (ri >= 0) {
      result[si] = routines[ri];
      usadas.add(ri);
    }
  });

  const score = (slot: RoutineSlot, r: RoutineOut) =>
    r.modality !== slot.modality
      ? -1
      : r.exercises.filter((ex) => {
          const c = toItem(ctx, ex)?.cat;
          return c && c.group_slug !== 'cardio' && slot.allowed.includes(c.group_slug as GroupSlug);
        }).length;

  for (;;) {
    let melhor: { si: number; ri: number; s: number } | null = null;
    skeleton.slots.forEach((slot, si) => {
      if (result[si]) return;
      routines.forEach((r, ri) => {
        if (usadas.has(ri)) return;
        const s = score(slot, r);
        if (s > 0 && (!melhor || s > melhor.s)) melhor = { si, ri, s };
      });
    });
    if (!melhor) break;
    const { si, ri } = melhor as { si: number; ri: number; s: number };
    result[si] = routines[ri];
    usadas.add(ri);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Classificação de uma rotina contra a vaga

type Analise = {
  main: Item[];
  cardio: Item[];
  /** Válidos no catálogo mas no grupo errado para esta vaga. */
  foraDoGrupo: Item[];
  repetidos: Item[];
};

/** GT-06: hold de força não vira minutos; cárdio mantém a duração.
 *  Cárdio de finalização é 1 bloco só (1 série), com 10-30 min. */
function normalizeDuration(slot: RoutineSlot, it: Item): RoutineExerciseOut {
  const forca =
    it.cat.group_slug !== 'cardio' &&
    (slot.modality === 'musculacao' || slot.modality === 'calistenia');
  if (forca) return { ...it.ex, duration_min: null };
  if (isCardioFinal(slot, it.cat)) {
    const min = it.ex.duration_min ?? 20;
    return {
      ...it.ex,
      sets: 1,
      reps_min: 1,
      reps_max: 1,
      duration_min: Math.min(30, Math.max(10, min)),
    };
  }
  if (it.cat.group_slug === 'cardio' && it.ex.duration_min != null) {
    return { ...it.ex, duration_min: Math.min(90, Math.max(5, it.ex.duration_min)) };
  }
  return it.ex;
}

function analisar(slot: RoutineSlot, r: RoutineOut | null, ctx: Ctx): Analise {
  const out: Analise = { main: [], cardio: [], foraDoGrupo: [], repetidos: [] };
  const vistos = new Set<string>();
  for (const ex of r?.exercises ?? []) {
    const it = toItem(ctx, ex);
    if (!it || it.cat.modality !== slot.modality) continue;
    it.ex = normalizeDuration(slot, it);
    if (vistos.has(it.cat.id)) {
      out.repetidos.push(it);
      continue;
    }
    vistos.add(it.cat.id);
    if (isCardioFinal(slot, it.cat)) out.cardio.push(it);
    else if (slot.allowed.includes(it.cat.group_slug as GroupSlug)) out.main.push(it);
    else out.foraDoGrupo.push(it);
  }
  return out;
}

// ---------------------------------------------------------------------------

export function validatePlan(
  routines: RoutineOut[],
  skeleton: Skeleton,
  catalog: CatalogExercise[],
): string[] {
  const ctx = makeCtx(catalog);
  const encaixe = matchRoutines(routines, skeleton, ctx);
  const erros: string[] = [];

  skeleton.slots.forEach((slot, si) => {
    const rotulo = `Rotina "${slot.name}"`;
    const r = encaixe[si];
    if (!r) erros.push(`${rotulo}: não veio na resposta`);
    const a = analisar(slot, r, ctx);
    const eff = effective(slot, ctx);

    for (const it of a.foraDoGrupo) {
      const grupo = GRUPO_LABEL[it.cat.group_slug as GroupSlug] ?? it.cat.group_slug;
      erros.push(`${rotulo}: "${it.cat.name}" é de ${grupo} e não entra nesta rotina`);
    }
    for (const it of a.repetidos) {
      erros.push(`${rotulo}: "${it.cat.name}" aparece repetido`);
    }
    for (const [g, n] of Object.entries(eff.required)) {
      const falta = (n ?? 0) - contaGrupo(a.main, g);
      if (falta > 0) {
        erros.push(`${rotulo}: faltam ${falta} exercício(s) de ${GRUPO_LABEL[g as GroupSlug]}`);
      }
    }
    for (const [f, n] of Object.entries(eff.focus) as [Focus, number][]) {
      const falta = n - contaFoco(a.main, f);
      if (falta > 0) {
        erros.push(
          `${rotulo}: faltam ${falta} exercício(s) de ${FOCUS[f].label} (ex: ${FOCUS[f].exemplos})`,
        );
      }
    }
    if (a.main.length < eff.minExercises) {
      erros.push(`${rotulo}: tem ${a.main.length} exercício(s), o mínimo é ${eff.minExercises}`);
    }
    if (a.main.length > slot.maxExercises) {
      erros.push(`${rotulo}: tem ${a.main.length} exercício(s), o máximo é ${slot.maxExercises}`);
    }
    if (eff.requireCardio && a.cardio.length === 0) {
      erros.push(`${rotulo}: falta 1 cárdio de finalização no fim`);
    }
    if (a.cardio.length > 1) {
      erros.push(`${rotulo}: use só 1 cárdio de finalização`);
    }
  });
  return erros;
}

// ---------------------------------------------------------------------------
// Reparo

/**
 * Exercícios básicos, na ordem de preferência. Quando o reparo completa uma
 * rotina com o catálogo, escolhe daqui primeiro — sem isso ele pegava por
 * ordem alfabética ("Anti-gravity press", três afundos no mesmo dia). Também
 * vão na frente do catálogo que a IA recebe.
 * Fallback de `exercises.priority` para exercício não classificado: o
 * classify_exercise do banco grava esta mesma ordem (posição + 1).
 */
const BASICOS = [
  // Glúteo sem flexão de quadril (ponte, búlgaro) antes do stiff: assim o dia
  // de quadríceps pega esses e o stiff sobra para o dia de posterior.
  'Agachamento livre (barra)',
  'Leg press 45°',
  'Cadeira extensora',
  'Elevação de quadril (ponte)',
  'Agachamento búlgaro (halteres)',
  'Stiff (halteres)',
  'Mesa flexora',
  'Cadeira abdutora',
  'Afundo (halteres)',
  'Agachamento (halteres)',
  'Cadeira flexora',
  'Agachamento sumô (halter)',
  'Panturrilha em pé (máquina)',
  'Supino reto (halteres)',
  'Supino inclinado (halteres)',
  'Flexão de braço',
  'Supino reto (barra)',
  'Crucifixo reto (halteres)',
  'Puxada frontal (pulley)',
  'Remada baixa (pulley)',
  'Remada curvada (halteres)',
  'Remada unilateral (halter)',
  'Desenvolvimento (halteres)',
  'Elevação lateral (halteres)',
  'Face pull (cabo)',
  'Rosca direta (halteres)',
  'Rosca alternada (halteres)',
  'Rosca martelo (halteres)',
  'Tríceps corda (pulley)',
  'Tríceps testa (halter)',
  'Tríceps francês (halter)',
  'Tríceps coice (halter)',
  'Prancha (frontal)',
  'Abdominal supra',
  'Prancha lateral',
  'Esteira (caminhada)',
  'Bicicleta ergométrica',
  'Elíptico',
  'Caminhada (ao ar livre)',
  'Pular corda',
];
const BASICO_RANK = new Map(BASICOS.map((n, i) => [n.toLowerCase(), i]));

/** Posição na lista de básicos (menor = mais básico); fora da lista = ∞. */
export function basicRank(name: string): number {
  return BASICO_RANK.get(name.toLowerCase()) ?? Number.POSITIVE_INFINITY;
}

/** priority 900 = incomum/evitar (contrato da coluna). */
const PRIORIDADE_INCOMUM = 900;

/** Quão básico é (menor = mais básico; ∞ = neutro). Coluna `priority`
 *  primeiro; classificado sem prioridade é neutro; sem classificação, a lista
 *  BASICOS. */
export function exerciseRank(e: CatalogExercise): number {
  if (e.priority != null) {
    return e.priority >= PRIORIDADE_INCOMUM ? Number.POSITIVE_INFINITY : e.priority;
  }
  if (isClassified(e)) return Number.POSITIVE_INFINITY;
  return basicRank(e.name) + 1;
}

/** Aparelho pouco comum ou técnico: só entra se não houver outra opção. */
const INCOMUM_RE = /p[êe]ndulo|smith|kettlebell|trenó|bola suíça/i;

function isIncomum(e: CatalogExercise): boolean {
  if (e.priority != null) return e.priority >= PRIORIDADE_INCOMUM;
  if (isClassified(e)) return false;
  return INCOMUM_RE.test(e.name) || INCOMUM_RE.test(e.equipment ?? '');
}

// Primeira palavra que não diz o movimento sozinha: aparelho, verbo ou região
// cujo complemento é que define o exercício ("Cadeira extensora" × "Cadeira
// flexora"; "Elevação lateral" × "Elevação de quadril"; "Leg press" × "Leg
// raise"). Fora de propósito: "panturrilha" e "flexão" (as variações do
// catálogo são o mesmo movimento — elevação de calcanhar, flexão de braço —
// e separá-las deixaria passar 3+ no mesmo dia).
// ESPELHO de classify_exercise (SQL, 20261203190000): mudar os dois juntos.
const PREFIXO_GENERICO = new Set([
  'cadeira', 'mesa', 'elevação', 'elevacao', 'leg', 'pular', 'levantamento',
  'abdominal', 'prancha', 'extensão', 'extensao', 'subida', 'step', 'esteira',
  'bicicleta', 'alongamento', 'mobilidade', 'círculos', 'circulos', 'rotação',
  'rotacao', 'barra', 'hip', 'wall', 'power', 'split', 'dead', 'standing',
  'kettlebell',
]);

const PALAVRA_DE_LIGACAO = new Set([
  'de', 'da', 'do', 'das', 'dos', 'com', 'no', 'na', 'nos', 'nas', 'em', 'e', 'a', 'o',
]);

// Minúsculas só do ASCII e das letras acentuadas do português, letra a letra:
// o SQL faz o mesmo com translate(), sem depender do locale do banco (lower()
// com LC_CTYPE=C não mexe em "Ç"). Qualquer outra letra fica como está nos dois.
const MAIUSCULAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ';
const MINUSCULAS = 'abcdefghijklmnopqrstuvwxyzáàâãäéèêëíìîïóòôõöúùûüçñ';

/** Padrão de movimento pelo nome: "Agachamento livre (barra)" → "agachamento",
 *  "Leg press 45°" → "leg press", "Elevação de quadril (ponte)" → "elevação
 *  quadril". Sem parênteses, números, "°" e palavras de ligação; primeira
 *  palavra, ou as duas primeiras se a primeira é genérica. '' se não sobra nada.
 *  Fallback de `exercises.movement_pattern`; mesma regra do classify_exercise. */
export function movementPatternFromName(name: string): string {
  const minusculo = Array.from(name.normalize('NFC'), (c) => {
    const i = MAIUSCULAS.indexOf(c);
    return i >= 0 ? MINUSCULAS[i] : c;
  }).join('');
  const palavras = minusculo
    .replace(/\([^)]*\)?/g, ' ')
    .replace(/[0-9°º]/g, '')
    .split(/[ \t\n\r ]+/)
    .filter((p) => /[a-zà-öø-ÿ]/.test(p) && !PALAVRA_DE_LIGACAO.has(p));
  if (palavras.length === 0) return '';
  return PREFIXO_GENERICO.has(palavras[0]) ? palavras.slice(0, 2).join(' ') : palavras[0];
}

/** Padrão de movimento: coluna; vazia, sai do nome. */
function movementPattern(e: CatalogExercise): string {
  const coluna = e.movement_pattern?.trim().toLowerCase();
  return coluna ? coluna : movementPatternFromName(e.name);
}

const CORRIDA: Record<RunKind, { prefer: RegExp[]; duration: number; notes: string }> = {
  intervalado: {
    prefer: [/intervalado/i, /tiros/i, /fartlek/i],
    duration: 40,
    notes: 'Aqueça 10 min trotando, alterne 1 min forte com 2 min leve e desaqueça 5 min',
  },
  longao: {
    prefer: [/long/i],
    duration: 50,
    notes: 'Ritmo confortável e contínuo; aumente o tempo aos poucos a cada semana',
  },
  regenerativo: {
    prefer: [/regenerativo/i, /long/i],
    duration: 30,
    notes: 'Ritmo confortável, em que dá para conversar',
  },
};

function novoItem(slot: RoutineSlot, cat: CatalogExercise): RoutineExerciseOut {
  const base = {
    exercise_id: cat.id,
    exercise_name: cat.name,
    equipment: cat.equipment ?? null,
    weight_min_kg: null,
    weight_max_kg: null,
  };
  if (cat.group_slug === 'cardio') {
    const corrida = slot.run ? CORRIDA[slot.run] : null;
    return {
      ...base,
      sets: 1,
      reps_min: 1,
      reps_max: 1,
      duration_min: corrida?.duration ?? 20,
      notes: corrida?.notes ?? 'Finalização aeróbica em ritmo moderado',
    };
  }
  const composto = cat.is_compound === true;
  return {
    ...base,
    sets: 3,
    reps_min: composto ? 8 : 10,
    reps_max: composto ? 12 : 15,
    duration_min: null,
    notes: null,
  };
}

export function repairPlan(
  routines: RoutineOut[],
  skeleton: Skeleton,
  catalog: CatalogExercise[],
): RoutineOut[] {
  const ctx = makeCtx(catalog);
  const encaixe = matchRoutines(routines, skeleton, ctx);
  const analises = skeleton.slots.map((slot, si) => analisar(slot, encaixe[si], ctx));

  // Exercícios que a IA escolheu mas que não couberam onde ela pôs — inclusive
  // os de rotinas que não encaixaram em vaga nenhuma. Têm preferência sobre o
  // catálogo na hora de completar.
  const sobra: Item[] = analises.flatMap((a) => a.foraDoGrupo);
  const encaixadas = new Set(encaixe.filter(Boolean));
  for (const r of routines) {
    if (encaixadas.has(r)) continue;
    for (const ex of r.exercises) {
      const it = toItem(ctx, ex);
      if (it) sobra.push(it);
    }
  }

  const usadosNoPlano = new Set(
    analises.flatMap((a) => [...a.main, ...a.cardio].map((i) => i.cat.id)),
  );

  return skeleton.slots.map((slot, si) => {
    const a = analises[si];
    const eff = effective(slot, ctx);
    const main = [...a.main];
    let cardio = a.cardio.slice(0, 1);
    const naRotina = new Set([...main, ...cardio].map((i) => i.cat.id));
    const preferCorrida = slot.run ? CORRIDA[slot.run].prefer : [];

    const pegar = (filtro: (c: CatalogExercise) => boolean): Item | null => {
      const ok = (c: CatalogExercise) =>
        c.modality === slot.modality && !naRotina.has(c.id) && filtro(c);
      const iSobra = sobra.findIndex((i) => ok(i.cat));
      let it: Item | null = null;
      if (iSobra >= 0) {
        const s = sobra.splice(iSobra, 1)[0];
        it = { ...s, ex: normalizeDuration(slot, s) };
      } else {
        // Ordem: não repetir entre dias → no máximo 2 variações do mesmo
        // movimento no dia (agachamento livre + búlgaro é normal; três afundos
        // não) → treino de corrida certo → básico → aparelho comum → composto.
        const porFamilia = new Map<string, number>();
        for (const i of [...main, ...cardio]) {
          const f = movementPattern(i.cat);
          porFamilia.set(f, (porFamilia.get(f) ?? 0) + 1);
        }
        const nota = (c: CatalogExercise): number[] => {
          const iPrefer = preferCorrida.findIndex((re) => re.test(c.name));
          return [
            Number(usadosNoPlano.has(c.id)),
            Number((porFamilia.get(movementPattern(c)) ?? 0) >= 2),
            iPrefer < 0 ? preferCorrida.length : iPrefer,
            exerciseRank(c),
            Number(isIncomum(c)),
            Number(c.is_compound !== true),
          ];
        };
        let melhor: { c: CatalogExercise; n: number[] } | null = null;
        for (const c of ctx.catalog) {
          if (!ok(c)) continue;
          const n = nota(c);
          if (!melhor || compareTuples(n, melhor.n) < 0) melhor = { c, n };
        }
        if (melhor) it = { ex: novoItem(slot, melhor.c), cat: melhor.c };
      }
      if (it) {
        naRotina.add(it.cat.id);
        usadosNoPlano.add(it.cat.id);
      }
      return it;
    };

    const ehForca = (c: CatalogExercise) => !isCardioFinal(slot, c);
    const completar = (alvo: number, atual: () => number, filtro: (c: CatalogExercise) => boolean) => {
      while (atual() < alvo) {
        const it = pegar(filtro);
        if (!it) break;
        main.push(it);
      }
    };

    // 1) foco de perna (conta também como perna) e grupos obrigatórios
    for (const [f, n] of Object.entries(eff.focus) as [Focus, number][]) {
      completar(n, () => contaFoco(main, f), (c) => ehFoco(f, c));
    }
    for (const [g, n] of Object.entries(eff.required)) {
      completar(n ?? 0, () => contaGrupo(main, g), (c) => c.group_slug === g && ehForca(c));
    }
    // 2) excesso: tira do fim o que não derruba exigência
    for (let i = main.length - 1; i >= 0 && main.length > slot.maxExercises; i--) {
      const c = main[i].cat;
      const sobraGrupo =
        contaGrupo(main, c.group_slug) > (eff.required[c.group_slug as GroupSlug] ?? 0);
      const sobraFoco = (Object.entries(eff.focus) as [Focus, number][]).every(
        ([f, n]) => !ehFoco(f, c) || contaFoco(main, f) > n,
      );
      if (sobraGrupo && sobraFoco) main.splice(i, 1);
    }
    // 3) falta: completa pelos grupos da vaga, em rodízio
    const ordem = [
      ...Object.keys(slot.required),
      ...slot.allowed.filter((g) => !(g in slot.required)),
    ];
    let travado = false;
    while (main.length < eff.minExercises && !travado) {
      travado = true;
      for (const g of ordem) {
        if (main.length >= eff.minExercises) break;
        const it = pegar((c) => c.group_slug === g && ehForca(c));
        if (it) {
          main.push(it);
          travado = false;
        }
      }
    }
    // 4) cárdio de finalização
    if (eff.requireCardio && cardio.length === 0) {
      const it = pegar((c) => c.group_slug === 'cardio');
      if (it) cardio = [it];
    }

    // O que a IA escolheu fica na ordem dela; o que o reparo acrescentou vem
    // depois, compostos primeiro e os mais básicos na frente.
    const daIa = new Set(a.main.map((i) => i.cat.id));
    const acrescentados = main
      .filter((i) => !daIa.has(i.cat.id))
      .sort(
        (x, y) =>
          Number(y.cat.is_compound === true) - Number(x.cat.is_compound === true) ||
          compareTuples([exerciseRank(x.cat)], [exerciseRank(y.cat)]),
      );
    const ordenados = [...main.filter((i) => daIa.has(i.cat.id)), ...acrescentados];

    const r = encaixe[si];
    const mesmoNome = r?.name?.trim().toLowerCase() === slot.name.toLowerCase();
    return {
      name: slot.name,
      modality: slot.modality,
      group_slug: slot.group_slug,
      description: (mesmoNome && r?.description) || descricaoPadrao(slot, eff.requireCardio),
      // Mesma regra do app (metricTypeFromGroup): o tipo vem do grupo. Cárdio
      // gravado como força aparecia como "1 série · 1 reps · 20 min".
      exercises: [...ordenados, ...cardio].map((i) => ({
        ...i.ex,
        metric_type: i.cat.group_slug === 'cardio' ? ('cardio' as const) : ('strength' as const),
      })),
    };
  });
}

function descricaoPadrao(slot: RoutineSlot, comCardio: boolean): string {
  const grupos = Object.keys(slot.required).map((g) => GRUPO_LABEL[g as GroupSlug]);
  const focos = (Object.keys(slot.focus) as Focus[])
    .filter((f) => (slot.focus[f] ?? 0) > 0)
    .map((f) => FOCUS[f].label.charAt(0).toUpperCase() + FOCUS[f].label.slice(1));
  const texto = `Foco em ${[...grupos, ...focos].join(', ')}`;
  return comCardio ? `${texto}, com cárdio no final` : texto;
}
