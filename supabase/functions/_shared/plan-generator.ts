// Helper compartilhado entre onboarding-plan e coach-generate-plan.
// Encapsula a lógica de IA (Groq) que recebe a ficha de um usuário e
// devolve um plano estruturado (metas + rotinas com exercícios).
//
// As edge functions ficam responsáveis só por: auth, cota, persistência
// de log, e formatação da resposta HTTP. Toda a "inteligência" do plano
// vive aqui.

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  fetchReferences,
  formatReferencesForPrompt,
} from './references.ts';
import {
  avisoRestricaoDetectada,
  resolveBodyRestrictions,
  type BodyRestrictions,
} from './bodyRestrictions.ts';
import { groqFetchWithFailover, textModelChain } from './groqRetry.ts';
import {
  computeGoals,
  describeGoalAdjustment,
  type PlanGoals,
} from './planGoals.ts';
import {
  buildSkeleton,
  classifySports,
  FOCUS,
  GRUPO_LABEL,
  hasFocus,
  skeletonModalities,
  type Focus,
  type GroupSlug,
  type RoutineSlot,
  type Skeleton,
} from './planSkeleton.ts';
import {
  catalogForSkeleton,
  compareTuples,
  exerciseRank,
  repairPlan,
  validatePlan,
} from './planValidation.ts';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

export type Sex = 'm' | 'f' | 'o';
export type GoalType =
  | 'lose_fat'
  | 'maintain'
  | 'gain_muscle'
  | 'reduce_body_fat';
export type Modality =
  | 'musculacao'
  | 'calistenia'
  | 'crossfit'
  | 'corrida'
  | 'generico';

export const MODALITY_LABEL: Record<Modality, string> = {
  musculacao: 'Musculação',
  calistenia: 'Calistenia',
  crossfit: 'CrossFit',
  corrida: 'Corrida',
  generico: 'Genérico (mobilidade/complementar)',
};

export type PlanInput = {
  full_name?: string | null;
  sex?: Sex | null;
  birth_year?: number | null;
  weight_kg?: number | null;
  height_cm?: number | null;
  goal_type?: GoalType | null;
  goal_weight_kg?: number | null;
  goal_target_date?: string | null;
  practices_sport?: boolean | null;
  sports?: string[] | null;
  weekly_frequency?: string | null;
  water_goal_ml?: number | null;
  allergies?: string | null;
  physical_limitations?: string | null;
  bio?: string | null;
  /** Bloco formatado pela anamnese clínica (formatAnamneseForPrompt). */
  anamnese_summary?: string | null;
  /** Condição declarada. Vira bloqueio determinístico de catálogo em
   *  resolveBodyRestrictions() — não é só texto pro prompt. */
  has_disability?: boolean | null;
  disability_types?: string[] | null;
  disability_notes?: string | null;
  /**
   * Professor cujos exercícios exclusivos este plano pode usar (o coach do
   * aluno). Null = só catálogo público.
   *
   * Existe porque `generatePlan` não recebe id de usuário e não tem como
   * descobrir isso sozinho — quem sabe são os callers. Service role ignora
   * RLS, então sem este filtro a IA de um professor recomendaria o
   * exercício exclusivo de outro.
   */
  visible_owner_id?: string | null;
};

export type CatalogExercise = {
  id: string;
  name: string;
  group_slug: string;
  group_name: string;
  equipment: string | null;
  is_compound: boolean | null;
  modality: Modality;
  // Classificação (colunas de `exercises`, curadas no painel). Opcionais: sem
  // elas (null/vazio), planSkeleton/planValidation deduzem pelo nome.
  /** Foco dentro de perna. */
  muscle_focus?: Focus[] | null;
  /** Padrão de movimento: no máximo 2 variações do mesmo no dia. */
  movement_pattern?: string | null;
  /** Precisa de aparelho de academia; null = não classificado. */
  needs_gym?: boolean | null;
  /** Cárdio simples que serve de finalização da musculação. */
  finisher_ok?: boolean | null;
  /** 1..N = básico (menor = mais básico); 900 = incomum; null = neutro. */
  priority?: number | null;
};

export type RoutineExerciseOut = {
  exercise_id: string;
  exercise_name: string;
  equipment?: string | null;
  sets: number;
  reps_min: number;
  reps_max: number;
  weight_min_kg?: number | null;
  weight_max_kg?: number | null;
  duration_min?: number | null;
  notes?: string | null;
  /** Vem do grupo do exercício (repairPlan). App antigo ignora e grava força. */
  metric_type?: 'strength' | 'cardio';
};

export type RoutineOut = {
  name: string;
  modality: Modality;
  group_slug: string | null;
  description?: string | null;
  exercises: RoutineExerciseOut[];
};

export type PlanOut = {
  calorie_goal: number;
  protein_goal_g: number;
  water_goal_ml: number;
  routines: RoutineOut[];
  rationale: string;
};

const BASE_SYSTEM_PROMPT = `Você é um personal trainer + nutricionista esportivo.
Recebe o perfil de um usuário e devolve um plano COMPLETO em JSON estrito
(sem texto antes/depois do JSON, sem markdown, sem explicações).

Regras gerais (siga com rigor):
- Metas: se o perfil trouxer "Metas já calculadas", devolva EXATAMENTE esses
  números em calorie_goal, protein_goal_g e water_goal_ml. Senão, calcule:
  calorias por Mifflin-St Jeor x fator de atividade + ajuste por objetivo
  (déficit 15-20% para perda; superávit 10-15% para ganho; manutenção =
  TMB*fator); proteína 1.6-2.2 g/kg; água 35 ml/kg (+500ml se treina >= 3x/semana).
- Use APENAS exercícios do catálogo fornecido; cada item DEVE ter
  "exercise_name" IDÊNTICO ao "name" do catálogo (é por esse nome que casamos
  com a base — nome diferente = exercício descartado).
- Respeite limitações físicas declaradas: não prescreva movimentos que piorem
  a condição (ex: joelho instável → evitar agachamento profundo/pliometria).
- TODO texto livre do usuário ("Limitações físicas" e "Contexto declarado")
  pode conter restrição de saúde, não só preferência de rotina. Leia como
  restrição.
- Restrição de saúde SEMPRE vence preferência, objetivo e modalidade
  selecionada. Se o usuário pedir treino de perna E declarar paraplegia, a
  paraplegia vence — sem exceção e sem "versão adaptada" do movimento
  impossível.
- Respeite o objetivo: perda de gordura → compostos + finalização aeróbica;
  ganho de massa → volume moderado com cargas pesadas.
- "weight_min_kg" / "weight_max_kg" podem ser null se não for sensato sugerir
  carga (ex: peso corporal, cardio). Use null em vez de 0.
- "duration_min" é em MINUTOS e só vale para cárdio/funcional baseado em tempo;
  caso contrário null. Tempo de prancha, isometria ou alongamento vai em
  SEGUNDOS no "notes" (ex: "segurar 30-45s"), nunca em duration_min.
- "group_slug" da rotina deve ser o slug do grupo principal (ou null para
  rotinas livres/full-body).
- O "rationale" é lido pela própria pessoa. Fale direto com ela ("você"), em
  3-5 frases simples, sem jargão técnico nem termos internos (nunca escreva
  "monomodal", "catálogo", "esqueleto", "conforme calculado"). Explique:
  1) por que a semana foi dividida assim, ligando ao objetivo dela;
  2) como encaixar os treinos na semana (ex: alternar com os dias de luta,
     descanso entre treinos do mesmo grupo);
  3) o que as metas significam (ex: "1.620 kcal é um déficit moderado para
     perder peso sem perder músculo").

REGRA CRÍTICA — modalidades:
- Cada rotina DEVE declarar "modality" (uma das modalidades disponíveis).
- Os exercícios escolhidos pra essa rotina DEVEM ter exatamente a mesma
  "modality" no catálogo. NUNCA misture musculação com calistenia/crossfit/etc
  na mesma rotina.
- Se o usuário pratica múltiplas modalidades, distribua as rotinas entre elas.
- Cada rotina é monomodal.

Formato de saída obrigatório (somente JSON válido, nada mais):
{
  "calorie_goal": 2200,
  "protein_goal_g": 160,
  "water_goal_ml": 3500,
  "routines": [
    {
      "name": "<nome EXATO da rotina pedida>",
      "modality": "musculacao",
      "group_slug": "chest",
      "description": "Uma frase sobre o foco da rotina",
      "exercises": [
        {
          "exercise_name": "Supino reto (barra)",
          "sets": 4,
          "reps_min": 6,
          "reps_max": 10,
          "weight_min_kg": null,
          "weight_max_kg": null,
          "duration_min": null,
          "notes": "Aumentar carga quando bater 4x10"
        }
      ]
    }
  ],
  "rationale": "3-5 frases para a pessoa, em linguagem simples (ver regras acima)."
}`;

function modalityGuidelines(m: Modality): string {
  switch (m) {
    case 'musculacao':
      return `MUSCULAÇÃO:
- 5-8 exercícios por rotina, 3-5 séries, 6-12 reps (8-15 para emagrecer).
- Comece pelos compostos e termine nos isolados.
- Use cargas progressivas (barra/halter/máquina).`;
    case 'calistenia':
      return `CALISTENIA:
- Foque progressões de peso corporal (push/pull/legs/core).
- 4-6 exercícios por rotina, 3-5 séries, reps até falha técnica
  (geralmente mais reps que musculação: 8-20).
- Inclua hold isométrico (prancha, L-sit) ocasionalmente — tempo em segundos no
  "notes", duration_min null.
- weight_min_kg/weight_max_kg = null sempre.`;
    case 'crossfit':
      return `CROSSFIT:
- Estruture como WODs: AMRAP (X minutos), EMOM, For Time, ou Strength + Met-Con.
- 3-6 movimentos por rotina, intensidade alta.
- Misture ginástica + halterofilismo + cardio.
- "duration_min" pra duração total do WOD; "sets" = número de rounds.
- Use "notes" pra esquema do WOD (ex: "AMRAP 12min: 10 thrusters + 15 box jumps").`;
    case 'corrida':
      return `CORRIDA:
- Cada rotina é UM tipo de treino (longão, intervalado, fartlek, regenerativo, etc).
- 1 exercício por rotina (o protocolo). Use "duration_min" pra duração total.
- "notes" descreve a estrutura (ex: "5x 800m na faixa 4'15"/km com 2min trote").
- weight_min_kg/weight_max_kg = null sempre.`;
    case 'generico':
      return `GENÉRICO (mobilidade/complementar):
- Foco em mobilidade, alongamento e prevenção de lesão.
- 5-8 exercícios por rotina, holds 30-60s.
- Use "duration_min" pra tempo do hold ou da sessão.`;
  }
}

const ANAMNESE_SAFETY_RULES = `

Regras de segurança a partir da anamnese clínica (quando presente no perfil do usuário):
- Lesão em região X: evitar exercícios que sobrecarreguem X (ex: lesão joelho -> evitar agachamento profundo, leg press unilateral pesado, salto plyo). Sugerir variações seguras (ex: leg curl, extensão isolada, bike).
- Doença cardiovascular sem liberação médica: intensidade moderada (RPE máx 7), priorizar aeróbio leve, evitar valsalva pesado.
- Restrição alimentar (vegano, sem lactose, etc): refletir nas metas e sugestões (ex: sem lactose -> não sugerir whey de leite; vegano -> proteínas vegetais).
- Cirurgia recente (< 12 meses) na região X: tratar como lesão ativa da região.`;

/** Bloco de restrições declaradas. Vem no system prompt (e não só no user
 *  block) porque é a instrução que não pode ser diluída pelo resto. */
function restrictionsBlock(restrictions: BodyRestrictions): string {
  if (restrictions.promptRules.length === 0) return '';
  const rules = restrictions.promptRules.map((r) => `- ${r}`).join('\n');
  return `

RESTRIÇÕES DE SAÚDE DESTE USUÁRIO — PRIORIDADE MÁXIMA:
${rules}`;
}

function slotLine(slot: RoutineSlot, i: number): string {
  const minimos = Object.entries(slot.required)
    .map(([g, n]) => `${n} de ${GRUPO_LABEL[g as GroupSlug]}`)
    .join(', ');
  const partes = [
    `${slot.minExercises}-${slot.maxExercises} exercícios`,
    `mínimo ${minimos}`,
  ];
  for (const [f, n] of Object.entries(slot.focus) as [Focus, number][]) {
    if (n > 0) partes.push(`pelo menos ${n} de ${FOCUS[f].label} (ex: ${FOCUS[f].exemplos})`);
  }
  partes.push(`só exercícios dos grupos: ${slot.allowed.join(', ')}`);
  if (slot.requireCardio) {
    partes.push(
      'termine com 1 exercício do grupo cardio como finalização aeróbica (sets 1, duration_min 15-25)',
    );
  }
  return `${i + 1}. "${slot.name}" (modality ${slot.modality}): ${partes.join('; ')}.`;
}

/** Vagas obrigatórias + contexto de atividade externa, iniciante e sem academia. */
function skeletonBlock(skeleton: Skeleton): string {
  const linhas = [
    `ROTINAS OBRIGATÓRIAS — gere EXATAMENTE estas ${skeleton.slots.length} rotinas, nesta ordem, com estes nomes e modalidades:`,
    ...skeleton.slots.map(slotLine),
  ];
  if (skeleton.external.length > 0) {
    linhas.push(
      '',
      `Atividades que a pessoa faz FORA do app: ${skeleton.external.join(', ')}. NÃO gere rotina para elas; elas já ocupam dias da semana. Cite-as no rationale como parte do plano.`,
    );
  }
  if (skeleton.complementary) {
    linhas.push(
      'A pessoa NÃO faz musculação: as rotinas acima são força complementar para fazer em casa, com peso corporal, halteres e elástico. O catálogo já vem só com esse tipo de exercício. Explique isso no rationale.',
    );
  }
  if (skeleton.beginner) {
    linhas.push(
      'Pessoa iniciante: prefira exercícios simples e seguros (máquinas, halteres, peso corporal) e evite movimentos olímpicos ou técnicos com barra livre.',
    );
  }
  return linhas.join('\n');
}

export function buildSystemPrompt(
  skeleton: Skeleton | null,
  restrictions: BodyRestrictions,
): string {
  const restricoes = restrictionsBlock(restrictions);

  if (!skeleton) {
    return `${BASE_SYSTEM_PROMPT}

MODO ESPECIAL — usuário escolheu NÃO TREINAR:
- Retorne "routines": [] (array vazio).
- Foque o "rationale" 100% em alimentação, hidratação e hábitos.
- NÃO invente rotinas mesmo se houver exercícios no catálogo.${ANAMNESE_SAFETY_RULES}${restricoes}`;
  }

  const modalities = skeletonModalities(skeleton);
  const labels = modalities.map((m) => MODALITY_LABEL[m]).join(', ');
  const guidelines = modalities.map(modalityGuidelines).join('\n\n');

  return `${BASE_SYSTEM_PROMPT}

Modalidades das rotinas: ${labels}

Diretrizes específicas por modalidade:

${guidelines}

${skeletonBlock(skeleton)}${ANAMNESE_SAFETY_RULES}${restricoes}`;
}

/** Não treina e não marcou esporte: plano só de alimentação. */
export function isOnlyFood(input: PlanInput): boolean {
  if (input.practices_sport !== false) return false;
  const { modalities, external } = classifySports(input.sports ?? []);
  return modalities.length === 0 && external.length === 0;
}

/** Esqueleto da semana pelo perfil, ou null para quem só cuida da
 *  alimentação. Único lugar que decide isso (IA e plano reserva). */
export function defaultSkeleton(
  input: PlanInput,
  restrictions: BodyRestrictions,
): Skeleton | null {
  return isOnlyFood(input) ? null : buildSkeleton({ ...input, restrictions });
}

/**
 * Carrega o catálogo já FILTRADO pelas restrições do usuário.
 *
 * O filtro mora aqui de propósito: `sanitizePlan` descarta qualquer
 * exercício ausente do catálogo que recebe, então tirar os bloqueados neste
 * ponto fecha as duas pontas — o modelo não vê o exercício pra escolher, e
 * se ele inventar o nome mesmo assim a saída é descartada.
 */
export async function fetchCatalog(
  // deno-lint-ignore no-explicit-any
  supabase: SupabaseClient<any, 'public', any>,
  modalities: Modality[],
  restrictions?: BodyRestrictions,
  visibleOwnerId?: string | null,
): Promise<CatalogExercise[]> {
  if (modalities.length === 0) return [];

  const { data: groups, error: gErr } = await supabase
    .from('exercise_groups')
    .select('id, slug, name');
  if (gErr) throw gErr;

  const groupMap = new Map<string, { slug: string; name: string }>(
    (groups ?? []).map((g: { id: string; slug: string; name: string }) => [
      g.id,
      { slug: g.slug, name: g.name },
    ]),
  );

  let query = supabase
    .from('exercises')
    .select(
      'id, group_id, name, equipment, is_compound, modality, muscle_focus, movement_pattern, needs_gym, finisher_ok, priority',
    )
    .in('modality', modalities)
    // Oculto no painel: some do catálogo do gerador (treinos antigos seguem).
    .is('archived_at', null);

  if (restrictions?.blockLowerLimbs) {
    query = query.eq('requires_lower_limbs', false);
  }

  // Visibilidade: service role IGNORA RLS, então a policy do banco não
  // protege aqui. Sem este filtro explícito, o exercício exclusivo de um
  // professor entraria no plano do aluno de outro. Compõe com o filtro
  // acima — PostgREST faz AND entre os operadores.
  query = visibleOwnerId
    ? query.or(`visibility.eq.publico,owner_id.eq.${visibleOwnerId}`)
    : query.eq('visibility', 'publico');

  const { data: exercises, error: exErr } = await query;
  if (exErr) throw exErr;

  return (exercises ?? [])
    .map(
      (e: {
        id: string;
        group_id: string;
        name: string;
        equipment: string | null;
        is_compound: boolean | null;
        modality: Modality;
        muscle_focus: Focus[] | null;
        movement_pattern: string | null;
        needs_gym: boolean | null;
        finisher_ok: boolean | null;
        priority: number | null;
      }) => {
        const g = groupMap.get(e.group_id);
        if (!g) return null;
        return {
          id: e.id,
          name: e.name,
          group_slug: g.slug,
          group_name: g.name,
          equipment: e.equipment,
          is_compound: e.is_compound,
          modality: e.modality,
          muscle_focus: e.muscle_focus ?? [],
          movement_pattern: e.movement_pattern,
          needs_gym: e.needs_gym,
          finisher_ok: e.finisher_ok,
          priority: e.priority,
        } as CatalogExercise;
      },
    )
    .filter((x): x is CatalogExercise => x !== null);
}

export function buildUserBlock(
  input: PlanInput,
  catalog: CatalogExercise[],
  skeleton: Skeleton | null,
  restrictions: BodyRestrictions,
  goals: PlanGoals | null,
): string {
  const age =
    input.birth_year != null
      ? new Date().getFullYear() - input.birth_year
      : null;

  const sexLabel =
    input.sex === 'm' ? 'masculino' : input.sex === 'f' ? 'feminino' : 'outro';

  const sportsLabel = !skeleton
    ? 'NENHUM (foco apenas em alimentação — não gerar rotinas)'
    : [
        ...skeletonModalities(skeleton).map((m) => MODALITY_LABEL[m]),
        ...skeleton.external.map((e) => `${e} (fora do app)`),
      ].join(', ');

  const goalLabel = goalToLabel(input.goal_type);

  const lines: string[] = [];

  // No topo, não no fim: a restrição precisa ser a primeira coisa que o
  // modelo lê. Antes o dado de saúde chegava como última linha do perfil.
  if (restrictions.promptRules.length > 0) {
    lines.push('RESTRIÇÕES DE SAÚDE — LEIA ANTES DE QUALQUER COISA:');
    for (const rule of restrictions.promptRules) lines.push(`- ${rule}`);
    lines.push('');
  }

  lines.push(
    'Perfil do usuário:',
    `- Nome: ${input.full_name ?? 'não informado'}`,
    `- Sexo: ${sexLabel}${age != null ? `, ${age} anos` : ''}`,
    `- Peso atual: ${input.weight_kg ?? '?'} kg, Altura: ${input.height_cm ?? '?'} cm`,
    `- Objetivo: ${goalLabel}${input.goal_weight_kg ? `, meta de peso ${input.goal_weight_kg} kg` : ''}${input.goal_target_date ? ` até ${input.goal_target_date}` : ''}`,
    `- Modalidades: ${sportsLabel}`,
    `- Frequência semanal: ${input.weekly_frequency ?? 'não informado'}`,
    `- Água atual/desejada: ${input.water_goal_ml ?? '?'} ml/dia`,
    `- Alergias: ${input.allergies ?? 'nenhuma relatada'}`,
    `- Limitações físicas declaradas: ${input.physical_limitations ?? 'nenhuma relatada'}`,
    // Rótulo era "Bio", e o modelo lia como contexto de rotina/sono — foi
    // assim que uma declaração de paraplegia virou treino de perna.
    `- Contexto declarado pelo usuário (texto livre — PODE CONTER RESTRIÇÃO DE SAÚDE, leia como restrição e não como preferência): ${input.bio ?? 'não informado'}`,
  );

  if (goals) {
    lines.push(
      '',
      `Metas já calculadas (use exatamente estes números): ${goals.calorie_goal} kcal/dia (${describeGoalAdjustment(input.goal_type)}), ${goals.protein_goal_g} g de proteína/dia, ${goals.water_goal_ml} ml de água/dia.`,
    );
  }

  if (input.anamnese_summary) {
    lines.push('', 'Anamnese clínica:', input.anamnese_summary);
  }

  if (skeleton) {
    lines.push(
      '',
      'Catálogo de exercícios, agrupado por modality e depois por grupo — use EXATAMENTE estes NOMES no campo "exercise_name", e em cada rotina só exercícios da modality dela:',
      JSON.stringify(slimCatalog(catalog, skeleton)),
    );
  }

  return lines.join('\n');
}

/**
 * Enxuga o catálogo pro prompt caber no TPM da Groq (~8k tokens/min; cada
 * plano gasta ~5k). Antes mandava os 269 exercícios com UUID+equipment+
 * is_compound (~14k tokens só de catálogo → estourava). Agora: só os nomes
 * (o sanitizador casa por NOME), agrupados em {modality: {grupo: [nomes]}}
 * para não repetir chave por exercício, só dos grupos que alguma rotina
 * aceita, no máximo N por grupo. Ordem: glúteo primeiro em pernas quando
 * alguma rotina exige glúteo, depois os básicos, depois compostos.
 */
function slimCatalog(
  catalog: CatalogExercise[],
  skeleton: Skeleton,
): Record<string, Record<string, string[]>> {
  const PER_GROUP = 8;
  const PER_GROUP_LEGS = 12;
  const querGluteo = skeleton.slots.some((s) => (s.focus.gluteo ?? 0) > 0);
  const aceitos = new Set(
    skeleton.slots.flatMap((s) =>
      [...s.allowed, ...(s.requireCardio ? ['cardio'] : [])].map(
        (g) => `${s.modality}:${g}`,
      ),
    ),
  );
  const gluteo = (e: CatalogExercise) =>
    querGluteo && e.group_slug === 'legs' && hasFocus(e, 'gluteo') ? 0 : 1;
  const ordem = (e: CatalogExercise) => [
    gluteo(e),
    Number.isFinite(exerciseRank(e)) ? 0 : 1,
    e.is_compound ? 0 : 1,
  ];
  const out: Record<string, Record<string, string[]>> = {};
  const ordenado = catalog
    .filter((e) => aceitos.has(`${e.modality}:${e.group_slug}`))
    .map((e) => ({ e, k: ordem(e) }))
    .sort((a, b) => compareTuples(a.k, b.k));
  for (const { e } of ordenado) {
    const grupos = (out[e.modality] ??= {});
    const nomes = (grupos[e.group_slug] ??= []);
    if (nomes.length < (e.group_slug === 'legs' ? PER_GROUP_LEGS : PER_GROUP)) {
      nomes.push(e.name);
    }
  }
  return out;
}

function goalToLabel(g: GoalType | null | undefined): string {
  switch (g) {
    case 'lose_fat':
      return 'perda de peso/emagrecimento';
    case 'maintain':
      return 'manter o peso';
    case 'gain_muscle':
      return 'ganho de massa muscular';
    case 'reduce_body_fat':
      return 'redução de gordura corporal';
    default:
      return 'não informado';
  }
}

function parseJsonFromText(text: string): unknown {
  if (!text) return null;
  const cleaned = text.trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    // fallthrough
  }

  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    try {
      return JSON.parse(fenced[1]);
    } catch {
      // fallthrough
    }
  }

  const first = cleaned.indexOf('{');
  const last = cleaned.lastIndexOf('}');
  if (first >= 0 && last > first) {
    try {
      return JSON.parse(cleaned.slice(first, last + 1));
    } catch {
      return null;
    }
  }

  return null;
}

export function sanitizePlan(
  plan: PlanOut,
  catalog: CatalogExercise[],
  modalities: Modality[],
  onlyFood: boolean,
): PlanOut {
  if (onlyFood) {
    return {
      calorie_goal: clampInt(plan.calorie_goal, 800, 6000, 2200),
      protein_goal_g: clampInt(plan.protein_goal_g, 40, 400, 140),
      water_goal_ml: clampInt(plan.water_goal_ml, 1000, 8000, 3000),
      routines: [],
      rationale: (plan.rationale ?? '').slice(0, 1000),
    };
  }

  const allowedModalities = new Set(modalities);
  const byId = new Map(catalog.map((e) => [e.id, e]));
  const byName = new Map(
    catalog.map((e) => [e.name.toLowerCase(), e] as const),
  );

  const routines = (plan.routines ?? [])
    .map((r) => {
      const modality = isModality(r.modality) ? r.modality : null;
      if (!modality || !allowedModalities.has(modality)) return null;

      const exercises = (r.exercises ?? [])
        .map((ex) => {
          const hit =
            byId.get(ex.exercise_id) ??
            byName.get(ex.exercise_name?.toLowerCase() ?? '');
          if (!hit || hit.modality !== modality) return null;
          return {
            exercise_id: hit.id,
            exercise_name: hit.name,
            equipment: hit.equipment ?? null,
            sets: clampInt(ex.sets, 1, 10, 3),
            reps_min: clampInt(ex.reps_min, 1, 100, 8),
            reps_max: clampInt(ex.reps_max, 1, 100, 12),
            weight_min_kg: nullableNum(ex.weight_min_kg),
            weight_max_kg: nullableNum(ex.weight_max_kg),
            duration_min: nullableInt(ex.duration_min),
            notes: ex.notes ?? null,
          } as RoutineExerciseOut;
        })
        .filter((e): e is RoutineExerciseOut => e !== null);

      return {
        name: (r.name ?? 'Treino').slice(0, 60),
        modality,
        group_slug: r.group_slug ?? null,
        description: r.description ?? null,
        exercises,
      } as RoutineOut;
    })
    .filter((r): r is RoutineOut => r !== null && r.exercises.length > 0);

  return {
    calorie_goal: clampInt(plan.calorie_goal, 800, 6000, 2200),
    protein_goal_g: clampInt(plan.protein_goal_g, 40, 400, 140),
    water_goal_ml: clampInt(plan.water_goal_ml, 1000, 8000, 3000),
    routines,
    rationale: (plan.rationale ?? '').slice(0, 1000),
  };
}

function isModality(v: unknown): v is Modality {
  return (
    v === 'musculacao' ||
    v === 'calistenia' ||
    v === 'crossfit' ||
    v === 'corrida' ||
    v === 'generico'
  );
}

function clampInt(
  v: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  const n = typeof v === 'number' ? Math.round(v) : Number.parseInt(String(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function nullableNum(v: unknown): number | null {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function nullableInt(v: unknown): number | null {
  if (v == null) return null;
  const n = typeof v === 'number' ? Math.round(v) : Number.parseInt(String(v));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export type GeneratePlanError =
  | { kind: 'empty_catalog' }
  | { kind: 'rate_limit'; retryAfterSeconds: number | null }
  | { kind: 'groq_api_error'; status: number; detail: string }
  | { kind: 'parse_failed'; raw: string };

/** Extrai segundos de espera do header Retry-After (RFC 7231).
 *  Aceita formato em segundos (ex: "60") ou data HTTP. */
export function parseRetryAfter(header: string | null): number | null {
  if (!header) return null;
  const asInt = Number(header);
  if (Number.isFinite(asInt) && asInt > 0) return Math.ceil(asInt);
  const asDate = Date.parse(header);
  if (!Number.isFinite(asDate)) return null;
  const diff = Math.ceil((asDate - Date.now()) / 1000);
  return diff > 0 ? diff : null;
}

/**
 * Gera um plano completo via Groq. Pure function: não toca em RLS, não
 * loga, não persiste. Caller decide cota, log e save. As referências
 * bibliográficas são injetadas no system prompt automaticamente.
 *
 * Retorna { plan } em sucesso, { error } em falhas previsíveis. Lança
 * exceção pra erros inesperados (network, etc).
 */
export type GeneratePlanResponse =
  | { plan: PlanOut; totalTokens: number | null; error?: undefined; context?: undefined }
  | {
      error: GeneratePlanError;
      /** Só quando a IA falhou (rate_limit, groq_api_error): o que já foi
       *  calculado, para o plano reserva não refazer nem buscar de novo. */
      context?: PlanContext;
      plan?: undefined;
      totalTokens?: undefined;
    };

/** Esqueleto, catálogo (já filtrado para o esqueleto) e restrições de um
 *  plano. generatePlan devolve no erro da IA; buildFallbackPlan aceita. */
export type PlanContext = {
  skeleton: Skeleton | null;
  catalog: CatalogExercise[];
  restrictions: BodyRestrictions;
};

/**
 * Gera um plano completo via Groq. Pure function: não toca em RLS, não
 * loga, não persiste. Caller decide cota, log e save. As referências
 * bibliográficas são injetadas no system prompt automaticamente.
 *
 * O código manda na estrutura: o esqueleto (planSkeleton) diz quais rotinas
 * existem e o que cada uma exige; as metas vêm de planGoals. A IA escolhe os
 * exercícios numa chamada só; o que faltar ou vier errado, repairPlan
 * completa com o catálogo. O plano devolvido sempre cumpre o esqueleto.
 */
export async function generatePlan(
  // deno-lint-ignore no-explicit-any
  supabase: SupabaseClient<any, 'public', any>,
  groqApiKey: string,
  model: string,
  input: PlanInput,
  /** Esqueleto pronto (ex.: 1 rotina de alvo específico). Omitido = o
   *  padrão do input (defaultSkeleton); null = plano só de alimentação. */
  skeletonIn?: Skeleton | null,
): Promise<GeneratePlanResponse> {
  const restrictions = resolveBodyRestrictions(input);
  const skeleton =
    skeletonIn === undefined ? defaultSkeleton(input, restrictions) : skeletonIn;
  const onlyFood = skeleton === null;
  const modalities = skeleton ? skeletonModalities(skeleton) : [];

  const [fullCatalog, references] = await Promise.all([
    skeleton
      ? fetchCatalog(
          supabase,
          modalities,
          restrictions,
          input.visible_owner_id ?? null,
        )
      : Promise.resolve([]),
    fetchReferences(supabase, ['nutricao', 'treino', 'geral']),
  ]);
  const catalog = skeleton ? catalogForSkeleton(fullCatalog, skeleton) : [];

  if (skeleton && catalog.length === 0) {
    return { error: { kind: 'empty_catalog' } };
  }

  const goals = computeGoals(input);
  const systemPrompt = buildSystemPrompt(skeleton, restrictions);
  const userBlock = buildUserBlock(input, catalog, skeleton, restrictions, goals);
  const referencesBlock = formatReferencesForPrompt(references, {
    mode: 'json_field',
    jsonField: 'rationale',
  });
  const resposta = await callGroq(
    groqApiKey,
    model,
    `${systemPrompt}${referencesBlock}`,
    userBlock,
  );
  if ('error' in resposta) {
    return { error: resposta.error, context: { skeleton, catalog, restrictions } };
  }

  const parsed = parseJsonFromText(resposta.text) as PlanOut | null;
  if (!parsed) {
    return { error: { kind: 'parse_failed', raw: resposta.text.slice(0, 500) } };
  }

  let plan = sanitizePlan(parsed, catalog, modalities, onlyFood);

  if (skeleton) {
    // Sem nova chamada à IA: ela gastaria a cota de tokens/minuto da Groq e
    // jogaria outras pessoas no plano reserva. O reparo cobre o que faltar.
    const erros = validatePlan(plan.routines, skeleton, catalog);
    if (erros.length > 0) {
      console.warn(`[plan-generator] reparando plano fora do esqueleto:\n${erros.join('\n')}`);
    }
    plan.routines = repairPlan(plan.routines, skeleton, catalog);
    plan.rationale = withExternalNote(plan.rationale, skeleton);
  }

  if (goals) plan = { ...plan, ...goals };

  // Bloqueio vindo de palavra-chave em texto livre pode ser falso positivo.
  // Avisa depois do slice de 1000 chars pra o aviso nunca ser truncado.
  const aviso = avisoRestricaoDetectada(restrictions);
  if (aviso) {
    plan.rationale = `${plan.rationale}\n\n${aviso}`;
  }

  return { plan, totalTokens: resposta.tokens };
}

type GroqCall =
  | { text: string; tokens: number | null }
  | { error: GeneratePlanError };

async function callGroq(
  groqApiKey: string,
  model: string,
  system: string,
  user: string,
): Promise<GroqCall> {
  const payload = {
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    temperature: 0.4,
    // Espaço p/ o plano completo (rotinas + exercícios + rationale) sem
    // truncar, mas contido: prompt + max_tokens tem que caber no TPM de 8k
    // do free tier (com o catálogo enxuto, o prompt agora é pequeno).
    max_tokens: 3500,
    top_p: 0.9,
    response_format: { type: 'json_object' },
  };

  // Failover compartilhado: repete o json_validate_failed (o gpt-oss gera JSON
  // inválido em ~1 de cada 4 planos; antes isso virava plano de segurança),
  // troca de modelo no 429 e quando o modelo sai do ar.
  const { res } = await groqFetchWithFailover(
    GROQ_URL,
    groqApiKey,
    textModelChain(model),
    payload,
  );

  if (!res.ok) {
    const errText = await res.text();
    let detail = errText;
    try {
      const parsed = JSON.parse(errText);
      detail = parsed?.error?.message ?? errText;
    } catch {
      // raw
    }
    if (res.status === 429) {
      const retryAfterSeconds = parseRetryAfter(res.headers.get('Retry-After'));
      return { error: { kind: 'rate_limit', retryAfterSeconds } };
    }
    return { error: { kind: 'groq_api_error', status: res.status, detail } };
  }

  const json = await res.json();
  return {
    text: json?.choices?.[0]?.message?.content ?? '',
    tokens:
      typeof json?.usage?.total_tokens === 'number'
        ? json.usage.total_tokens
        : null,
  };
}

/** Garante que a explicação cita o que a pessoa faz fora do app, mesmo que
 *  a IA esqueça. Não repete o que ela já disse. */
export function withExternalNote(rationale: string, skeleton: Skeleton): string {
  const esquecidas = () =>
    skeleton.external.filter((e) => !rationale.toLowerCase().includes(e.toLowerCase()));
  const nota = skeleton.complementary
    ? `**Força complementar:** como você não marcou musculação, os treinos abaixo usam só peso corporal, halteres e elástico, para fazer em casa e complementar ${skeleton.external.join(', ').toLowerCase()}.`
    : esquecidas().length > 0
      ? `**${esquecidas().join(', ')}:** fica fora do app e já conta como dia de treino na sua semana; os treinos abaixo complementam.`
      : null;
  return nota ? `${rationale}\n\n${nota}` : rationale;
}
