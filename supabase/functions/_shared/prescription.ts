/**
 * Leitura do texto de prescrição de uma ficha de treino ("4x10-8", "3xF",
 * "1'30\"", "20 min esteira") e composição das notas do exercício.
 *
 * Módulo puro, sem import: roda no Deno e no vitest. Não entende nome de
 * exercício, só os números e as palavras de técnica/cárdio.
 */

export type Technique =
  | 'normal'
  | 'bi_set'
  | 'tri_set'
  | 'circuito'
  | 'drop_set'
  | 'rest_pause'
  | 'piramide'
  | 'isometria'
  | 'falha'
  | 'outro';

export type Prescription = {
  sets: number | null;
  reps_min: number | null;
  reps_max: number | null;
  duration_sec: number | null;
  rest_sec: number | null;
  cadence: string | null;
  technique: Technique | null;
  is_cardio: boolean;
  superset_label: string | null;
  pyramid_text: string | null;
};

/** Minúsculas e sem acento, um caractere para um: os índices continuam valendo
 *  no texto original (usado para recortar o `superset_label`). */
function fold(text: string): string {
  return text.replace(/[\s\S]/g, (c) =>
    c.normalize('NFD').charAt(0).toLowerCase().charAt(0),
  );
}

/** Apaga o trecho já lido sem deslocar o resto. */
function blank(text: string, start: number, length: number): string {
  return text.slice(0, start) + ' '.repeat(length) + text.slice(start + length);
}

// Tempo: "1min30" / "1'30\"" | "15 min" / "15'" | "45s" / "45\"". 5 grupos.
const TIME = [
  // minutos + segundos (segundos com 2 dígitos ou com unidade)
  String.raw`(\d{1,3})\s*(?:min(?:utos?)?\.?|'(?!'))\s*(?:e\s*)?`,
  String.raw`(?:(\d{1,2})\s*(?:segundos?|segs?|s(?![a-z])|"|'')|(\d{2})(?!\s*(?:\d|x|rep|min|[-\/]\s*\d|a\s+\d)))`,
  // só minutos
  String.raw`|(\d{1,3}(?:[.,]\d)?)\s*(?:min(?:utos?|s)?(?![a-z])|'(?!'))`,
  // só segundos
  String.raw`|(\d{1,4})\s*(?:segundos?|segs?(?![a-z])|sec(?![a-z])|s(?![a-z])|"|'')`,
].join('');

/** Converte os 5 grupos de `TIME` a partir de `i`. */
function toSeconds(m: RegExpMatchArray, i: number) {
  const [min, secUnit, secBare, onlyMin, onlySec] = m.slice(i, i + 5);
  if (min) {
    return { seconds: Number(min) * 60 + Number(secUnit ?? secBare), compound: true, minutes: true };
  }
  if (onlyMin) {
    return { seconds: Math.round(Number(onlyMin.replace(',', '.')) * 60), compound: false, minutes: true };
  }
  return { seconds: Number(onlySec), compound: false, minutes: false };
}

const REST_WORD = String.raw`(?:descanso|intervalo|desc\.|rest(?![\s-]*pause))`;
// "descanso: 1 min", "descanso 60 a 90s" (vale o primeiro), "desc. 90"
const REST_BEFORE = new RegExp(
  String.raw`${REST_WORD}\s*[:=-]?\s*(?:de\s+)?(?:(\d{1,3})\s*(?:a|-)\s*)?(?:${TIME}|(\d{2,3})(?![\d]|\s*x))`,
);
// "60s de descanso"
const REST_AFTER = new RegExp(
  String.raw`(?:(\d{1,3})\s*(?:a|-)\s*)?(?:${TIME})\s*(?:de\s+)?(?:descanso|intervalo)`,
);

const CADENCE_WORD = /cadencia\s*[:=]?\s*(?:de\s+)?(\d(?:[ -]?\d){2,3})(?!\d)/;
const CADENCE_DASHES = /(?<![\d/-])\d-\d-\d-\d(?![\d/-])/;

const SUPERSET_WITH =
  /(?:bi[\s-]?set|tri[\s-]?set|super[\s-]?set|conjugado|circuito)\s*(?:com\s+|c\/\s*)/;
// Onde o nome do parceiro termina.
const LABEL_END = /[,;|()\n·+]|\.(?:\s|$)|\s-\s|\d+\s*x|descanso|intervalo|cadencia/;

const CARDIO =
  /\b(?:esteira|bike|bicicleta|eliptico|transport|escada|corrida|caminhada|spinning|hiit|cardio|pular corda|remo (?:ergometro|indoor))\b/;

const PYRAMID =
  /(?:(\d{1,2})\s*x\s*)?(?<![\d/.,-])(\d{1,3}(?:\s*[-/]\s*\d{1,3}){2,})(?![\d/-])/;
const SETS =
  /(?<!\d)(\d{1,3})\s*(?:x|series?(?![a-z])(?:\s*(?:de|x))?)(?:\s*(\d{1,4})(?:\s*(?:-|\/|a)\s*(\d{1,4}))?)?/;
const REPS_WORD = /(?<!\d)(\d{1,4})(?:\s*(?:-|\/|a)\s*(\d{1,4}))?\s*rep/;
const BARE_RANGE = /^\s*(\d{1,3})\s*(?:-|a)\s*(\d{1,3})\s*$/;

const within = (n: number, max: number): number | null => (n >= 1 && n <= max ? n : null);

function repsRange(values: number[]) {
  return { min: within(Math.min(...values), 100), max: within(Math.max(...values), 100) };
}

/** Campo não identificado vem null. Nunca lança. */
export function parsePrescription(texto: string): Prescription {
  const out: Prescription = {
    sets: null,
    reps_min: null,
    reps_max: null,
    duration_sec: null,
    rest_sec: null,
    cadence: null,
    technique: null,
    is_cardio: false,
    superset_label: null,
    pyramid_text: null,
  };
  const original = String(texto ?? '')
    .normalize('NFC')
    .replace(/[’‘′´]/g, "'")
    .replace(/[“”″]/g, '"')
    .replace(/×/g, 'x')
    .replace(/[–—]/g, '-')
    // "3x0:40" (relógio) vira "3x 40s".
    .replace(/(\d\s*x\s*)(\d{1,2}):([0-5]\d)(?!\d)/gi, (_, sets, min, sec) =>
      `${sets}${Number(min) * 60 + Number(sec)}s`,
    );
  const full = fold(original);
  let rest = full; // o que ainda não foi lido

  const partner = SUPERSET_WITH.exec(rest);
  if (partner) {
    const start = partner.index + partner[0].length;
    const tail = full.slice(start);
    const end = LABEL_END.exec(tail)?.index ?? tail.length;
    out.superset_label = original.slice(start, start + end).trim() || null;
    rest = blank(rest, start, end);
  }

  const cadenceWord = CADENCE_WORD.exec(rest);
  const cadence = cadenceWord ?? CADENCE_DASHES.exec(rest);
  if (cadence) {
    out.cadence = (cadenceWord ? cadenceWord[1] : cadence[0]).replace(/\D/g, '');
    rest = blank(rest, cadence.index, cadence[0].length);
  }

  const restMatch = REST_BEFORE.exec(rest) ?? REST_AFTER.exec(rest);
  if (restMatch) {
    const first = restMatch[1];
    const bare = restMatch[7]; // número sem unidade (só em REST_BEFORE)
    const time = bare ? { seconds: Number(bare), minutes: false } : toSeconds(restMatch, 2);
    // Em faixa ("60 a 90s"), o primeiro número herda a unidade do segundo.
    const seconds = first ? Number(first) * (time.minutes ? 60 : 1) : time.seconds;
    out.rest_sec = seconds || null;
    rest = blank(rest, restMatch.index, restMatch[0].length);
  }

  const cardioWord = CARDIO.test(rest);
  const isometricWord = /isometri/.test(rest);
  const plank = /\bprancha/.test(rest);

  // Tempos que sobraram: "3x30s" é duração por série; solto, depende do resto.
  const times = [...rest.matchAll(new RegExp(String.raw`(?:(?<!\d)(\d{1,2})\s*x\s*)?(?:${TIME})`, 'g'))];
  for (const m of times) rest = blank(rest, m.index, m[0].length);
  const hasRepScheme = SETS.test(rest) || PYRAMID.test(rest) || REPS_WORD.test(rest);
  // Isometria e cárdio contam tempo. Palavra de cárdio em nome de força
  // ("abdominal bicicleta 3x20 40s") não transforma os segundos em duração.
  const timed = (minutes: boolean) =>
    isometricWord || plank || (cardioWord && (minutes || !hasRepScheme));
  for (const m of times) {
    const time = toSeconds(m, 2);
    if (m[1]) {
      out.sets ??= within(Number(m[1]), 20);
      out.duration_sec ??= time.seconds || null;
    } else if (!timed(time.minutes) && (hasRepScheme || time.compound)) {
      out.rest_sec ??= time.seconds || null;
    } else {
      out.duration_sec ??= time.seconds || null;
    }
  }

  const pyramid = PYRAMID.exec(rest);
  const setsMatch = SETS.exec(rest);
  let reps: number[] = [];
  if (pyramid) {
    reps = pyramid[2].split(/[-/]/).map(Number);
    out.pyramid_text = reps.join('-');
    out.sets ??= within(Number(pyramid[1] ?? reps.length), 20);
  } else {
    if (setsMatch) out.sets ??= within(Number(setsMatch[1]), 20);
    const groups = setsMatch?.[2]
      ? setsMatch.slice(2)
      : (REPS_WORD.exec(rest) ?? BARE_RANGE.exec(rest))?.slice(1);
    reps = groups?.filter(Boolean).map(Number) ?? [];
  }
  if (reps.length) {
    const { min, max } = repsRange(reps);
    out.reps_min = min;
    out.reps_max = max;
  }

  out.is_cardio = cardioWord && !reps.length;

  // A ordem é a prioridade quando o texto cita mais de uma.
  const techniques: [Technique, boolean][] = [
    ['tri_set', /tri[\s-]?set/.test(full)],
    ['bi_set', /bi[\s-]?set|super[\s-]?set|conjugado/.test(full)],
    ['circuito', /circuito/.test(full)],
    ['drop_set', /drop[\s-]?set/.test(full)],
    ['rest_pause', /rest[\s-]?pause/.test(full)],
    ['piramide', !!pyramid || /piramide/.test(full)],
    ['isometria', isometricWord || (plank && out.duration_sec !== null)],
    ['falha', /falha|\d\s*x\s*f(?![a-z])/.test(full)],
  ];
  out.technique = techniques.find(([, found]) => found)?.[0] ?? null;

  return out;
}

const TECHNIQUE_LABEL: Partial<Record<Technique, string>> = {
  bi_set: 'Bi-set',
  tri_set: 'Tri-set',
  circuito: 'Circuito',
  drop_set: 'Drop set',
  rest_pause: 'Rest-pause',
  piramide: 'Pirâmide',
  isometria: 'Isometria',
  falha: 'Até a falha',
};

/** Tempo que o campo de minutos inteiros não guarda (40s, 1min30). */
export function isPartialMinute(seconds: number | null | undefined): seconds is number {
  return !!seconds && seconds % 60 !== 0;
}

function formatSeconds(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const min = Math.floor(seconds / 60);
  const sec = seconds % 60;
  return sec ? `${min}min${String(sec).padStart(2, '0')}` : `${min}min`;
}

export type NotesParts = {
  technique?: Technique | null;
  pyramid_text?: string | null;
  rest_sec?: number | null;
  sets?: number | null;
  duration_sec?: number | null;
  cadence?: string | null;
  load_text?: string | null;
  notes?: string | null;
};

/** Notas do exercício: técnica · tempo quebrado · descanso · cadência · carga · observação. */
export function composeNotes(parts: NotesParts): string | null {
  const { technique, pyramid_text, rest_sec, sets, duration_sec } = parts;
  let label = technique ? TECHNIQUE_LABEL[technique] : undefined;
  if (technique === 'piramide' && pyramid_text?.trim()) label = `${label} ${pyramid_text.trim()}`;
  const cadence = parts.cadence?.trim();
  const load = parts.load_text?.trim();

  let duration: string | null = null;
  if (isPartialMinute(duration_sec)) {
    const time = formatSeconds(duration_sec);
    duration = sets && sets > 1 ? `${time} por série` : `Duração ${time}`;
  }

  const list = [
    label,
    duration,
    rest_sec && rest_sec > 0 ? `Descanso ${formatSeconds(rest_sec)}` : null,
    cadence ? `Cadência ${cadence}` : null,
    load ? `Carga: ${load}` : null,
    parts.notes?.trim(),
  ].filter(Boolean);
  return list.length ? list.join(' · ') : null;
}
