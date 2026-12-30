// Dados do casamento de nomes (exerciseMatch.ts). Revisável sem mexer no algoritmo.
// Tudo é escrito já sem acento e em minúsculas; o módulo normaliza de novo antes de usar.

/** Token abreviado (ou variação de grafia) → forma canônica. */
export const ABBREVIATIONS: Record<string, string> = {
  hal: 'halter',
  hbc: 'halter',
  haltere: 'halter',
  bb: 'barra',
  maq: 'maquina',
  uni: 'unilateral',
  pron: 'pronada',
  pronado: 'pronada',
  sup: 'supinada',
  supinado: 'supinada',
  alt: 'alternado',
  alternada: 'alternado',
  inc: 'inclinado',
  incl: 'inclinado',
  inclinada: 'inclinado',
  dec: 'declinado',
  decl: 'declinado',
  declinada: 'declinado',
  cav: 'cavalinho',
  pol: 'polia',
  legpress: 'leg press',
  peckdeck: 'peck deck',
};

export const STOPWORDS = [
  'com', 'de', 'do', 'da', 'dos', 'das', 'no', 'na', 'nos', 'nas',
  'em', 'e', 'o', 'a', 'os', 'as', 'um', 'uma', 'para', 'pra', 'ao',
];

export type Synonym = {
  from: string;
  to: string;
  /** Só vale quando o nome inteiro é `from` (fora equipamento e `QUALIFIER_WORDS`). */
  whole?: boolean;
};

export const SYNONYMS: Synonym[] = [
  // Puxada
  { from: 'pulley frente', to: 'puxada frontal' },
  { from: 'puxada frente', to: 'puxada frontal' },
  { from: 'puxada alta', to: 'puxada frontal' },
  { from: 'pulldown', to: 'puxada frontal', whole: true },
  { from: 'pull down', to: 'puxada frontal', whole: true },
  // Pernas
  { from: 'leg 45', to: 'leg press 45' },
  { from: 'extensora', to: 'cadeira extensora', whole: true },
  { from: 'extensora perna', to: 'cadeira extensora', whole: true },
  { from: 'extensao', to: 'cadeira extensora', whole: true },
  { from: 'flexora', to: 'mesa flexora', whole: true },
  { from: 'mesa', to: 'mesa flexora', whole: true },
  { from: 'flexao mesa', to: 'mesa flexora' },
  { from: 'flexao cadeira', to: 'cadeira flexora' },
  { from: 'abducao', to: 'cadeira abdutora', whole: true },
  { from: 'abdutora', to: 'cadeira abdutora', whole: true },
  { from: 'aducao', to: 'cadeira adutora', whole: true },
  { from: 'adutora', to: 'cadeira adutora', whole: true },
  { from: 'hip thrust', to: 'elevacao pelvica' },
  { from: 'elevacao pelvica solo unilateral', to: 'elevacao quadril unilateral' },
  { from: 'gemeos', to: 'panturrilha' },
  { from: 'agachamento hack', to: 'hack squat' },
  // Peito
  { from: 'peck deck inverso', to: 'crucifixo inverso maquina' },
  { from: 'voador inverso', to: 'crucifixo inverso maquina' },
  { from: 'voador', to: 'peck deck' },
  { from: 'crucifixo maquina', to: 'peck deck maquina' },
  { from: 'supino', to: 'supino reto', whole: true },
  // "sup." vira "supinada", mas antes de reto/inclinado/declinado é "supino"
  { from: 'supinada reto', to: 'supino reto' },
  { from: 'supinada inclinado', to: 'supino inclinado' },
  { from: 'supinada declinado', to: 'supino declinado' },
  // Costas
  { from: 'remada t bar', to: 'remada cavalinho' },
  { from: 'remada t', to: 'remada cavalinho' },
  { from: 'remada curvada pronada', to: 'remada curvada barra' },
  { from: 'terra', to: 'levantamento terra', whole: true },
  { from: 'deadlift', to: 'levantamento terra', whole: true },
  // Braços e abdômen
  { from: 'rosca direta polia', to: 'rosca cabo' },
  { from: 'rosca direta cabo', to: 'rosca cabo' },
  { from: 'crunch', to: 'abdominal supra', whole: true },
];

/** Palavra de equipamento → classe (fica fora do "miolo" do nome e serve de desempate). */
export const EQUIPMENT_WORDS: Record<string, string> = {
  barra: 'barra',
  halter: 'halter',
  maquina: 'maquina',
  cabo: 'cabo',
  polia: 'cabo',
  pulley: 'cabo',
  smith: 'smith',
  kettlebell: 'kettlebell',
  elastico: 'elastico',
  trx: 'suspensao',
  fita: 'suspensao',
  w: 'barra', // barra W
};

/** Só valem quando a ficha os escreve: com outras variações, não se presumem. */
export const UNCOMMON_EQUIPMENT = ['elastico', 'cabo', 'smith', 'kettlebell', 'suspensao'];

/** Nome sem equipamento → nome no catálogo da variação mais comum da família. */
export const DEFAULT_VARIATIONS: Record<string, string> = {
  'supino reto': 'Supino reto (barra)',
  'supino inclinado': 'Supino inclinado (barra)',
  'supino declinado': 'Supino declinado (barra)',
  desenvolvimento: 'Desenvolvimento (halteres)',
  'desenvolvimento militar': 'Desenvolvimento militar em pé (barra)',
  'rosca direta': 'Rosca direta (barra)',
  'triceps testa': 'Tríceps testa (barra)',
  'remada curvada': 'Remada curvada (barra)',
  agachamento: 'Agachamento livre (barra)',
  'levantamento terra': 'Levantamento terra (barra)',
  stiff: 'Stiff (barra)',
  'elevacao lateral': 'Elevação lateral (halteres)',
};

/** Além do equipamento, acompanham um sinônimo de nome inteiro sem descaracterizá-lo. */
export const QUALIFIER_WORDS = ['unilateral', 'alternado'];

/** Palavras que mudam o exercício: se só um dos nomes tem, não é o mesmo. */
export const DISCRIMINANTS = [
  'reto', 'inclinado', 'declinado', 'horizontal', '45', 'martelo', 'direta',
  'inversa', 'inverso', 'extensora', 'flexora', 'abdutora', 'adutora', 'abducao',
  'aducao', 'frontal', 'lateral', 'posterior', 'unilateral', 'alternado',
  'pronada', 'supinada', 'bulgaro', 'sumo', 'romeno', 'scott', 'concentrada',
  'testa', 'frances', 'coice', 'militar', 'arnold', 'sentado', 'pe', 'deitado',
  'curvada', 'baixa', 'alta', 'articulada', 'frente', 'atras', 'fechada',
  'aberta', 'larga', 'neutra', 'cruzado', 'panturrilha',
];
