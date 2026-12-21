// Lançar atividade num desafio (spec 2026-12-20-desafios, T12). Lógica pura, sem RN.
//
// Os limites e a ordem das checagens espelham `add_challenge_entry` (servidor):
// o app só antecipa a mensagem; quem decide e calcula os pontos é o servidor.
import { somarDias } from './diaLocal';
import type { RegraPontuacao } from './challengeScoring';
import type { AtividadeCatalogo, PayloadLancamento, RegraAtividade } from '@/types/desafios';

export const DURACAO_MIN = 1;
export const DURACAO_MAX = 300;
export const CALORIAS_MAX = 2000;
export const CALORIAS_MAX_POR_HORA = 1200;
export const DISTANCIA_MAX_M = 1_000_000;
export const TITULO_MAX = 60;
export const NOME_OUTRO_MAX = 40;
/** Apagar o próprio lançamento: até 24 h depois de criado. */
export const PRAZO_APAGAR_MS = 24 * 60 * 60 * 1000;

export const MSG_LANCAMENTO = {
  duracao: `Informe a duração em minutos, de ${DURACAO_MIN} a ${DURACAO_MAX}.`,
  velocidade: 'Esse ritmo não parece real. Confira a distância e o tempo.',
  distancia: 'Confira a distância informada.',
  calorias: 'Confira as calorias informadas. O máximo é 2.000 kcal e 1.200 kcal por hora.',
  titulo: `O título pode ter até ${TITULO_MAX} caracteres.`,
  outroSemNome: `Dê um nome à atividade (até ${NOME_OUTRO_MAX} caracteres).`,
  outroDesligado: 'Este desafio não aceita a atividade "Outro".',
  atividade: 'Escolha uma atividade.',
  hora: 'Hora inválida. Use o formato HH:MM, como 07:30.',
  futuro: 'Esse horário ainda não chegou. Escolha um horário que já passou.',
} as const;

// ------------------------------------------------------------------ dias

/**
 * Dias em que dá para lançar, do mais antigo ao de hoje:
 * de `max(hoje − janela, início do desafio, dia em que entrei)` até hoje.
 * Datas 'AAAA-MM-DD' comparam como texto. Desafio ainda não iniciado → [].
 */
export function diasPermitidos(p: {
  hojeIso: string;
  backlogDays: number;
  startsOn: string;
  joinedOn: string;
}): string[] {
  const janela = Number.isFinite(p.backlogDays) && p.backlogDays > 0 ? Math.floor(p.backlogDays) : 0;
  const inicio = [somarDias(p.hojeIso, -janela), p.startsOn, p.joinedOn].reduce((a, b) => (a > b ? a : b));
  const dias: string[] = [];
  for (let d = inicio; d <= p.hojeIso; d = somarDias(d, 1)) dias.push(d);
  return dias;
}

// ------------------------------------------------------------ validação

export type AtividadeLancavel = { key: string; kind: string; max_kmh?: number | null };

export type FormLancamento = {
  atividade: AtividadeLancavel;
  duration_min: number;
  /** Metros; null = não informada. Só vale para `kind === 'dist'`. */
  distance_m: number | null;
  /** kcal; null = não informada. Não vale para Outro. */
  calories: number | null;
  titulo: string;
  nomeOutro: string;
  allowOther: boolean;
};

export const ehOutro = (a: { key: string }) => a.key === 'outro';

/** Mesmas regras e limites do servidor. Devolve a mensagem ou null se estiver ok. */
export function validarLancamento(f: FormLancamento): string | null {
  const { atividade } = f;
  if (!atividade?.key) return MSG_LANCAMENTO.atividade;

  if (ehOutro(atividade)) {
    if (!f.allowOther) return MSG_LANCAMENTO.outroDesligado;
    const nome = f.nomeOutro.trim();
    if (nome.length < 1 || nome.length > NOME_OUTRO_MAX) return MSG_LANCAMENTO.outroSemNome;
  }

  if (f.titulo.trim().length > TITULO_MAX) return MSG_LANCAMENTO.titulo;

  const dur = f.duration_min;
  if (!Number.isInteger(dur) || dur < DURACAO_MIN || dur > DURACAO_MAX) return MSG_LANCAMENTO.duracao;

  if (atividade.kind === 'dist' && f.distance_m != null) {
    const d = f.distance_m;
    if (!Number.isFinite(d) || d < 0 || d > DISTANCIA_MAX_M) return MSG_LANCAMENTO.distancia;
    // km/h = (m / 1000) / (min / 60) > máximo  ⇔  m × 60 > máx × 1000 × min (sem float)
    if (atividade.max_kmh != null && d * 60 > atividade.max_kmh * 1000 * dur) {
      return MSG_LANCAMENTO.velocidade;
    }
  }

  if (!ehOutro(atividade) && f.calories != null) {
    const c = f.calories;
    if (!Number.isFinite(c) || c < 0 || c > CALORIAS_MAX || c * 60 > CALORIAS_MAX_POR_HORA * dur) {
      return MSG_LANCAMENTO.calorias;
    }
  }
  return null;
}

/** Calorias digitadas: vazio = null (opcional), inteiro = número, qualquer outra coisa = NaN. */
export function parseCalorias(texto: string): number | null {
  const t = texto.trim();
  if (t === '') return null;
  return /^\d+$/.test(t) ? Number(t) : NaN;
}

// -------------------------------------------------------------- payload

/** Formato de `add_challenge_entry` (distância só para `dist`; Outro leva o nome e não leva kcal). */
export function montarPayloadLancamento(f: {
  challengeId: string;
  atividade: { key: string; kind: string };
  occurredAtIso: string;
  duration_min: number;
  distance_m: number | null;
  calories: number | null;
  titulo: string;
  nomeOutro: string;
}): PayloadLancamento {
  const p: PayloadLancamento = {
    challenge_id: f.challengeId,
    activity_key: f.atividade.key,
    occurred_at: f.occurredAtIso,
    duration_min: f.duration_min,
  };
  const outro = ehOutro(f.atividade);
  if (outro) p.activity_label = f.nomeOutro.trim();
  if (f.atividade.kind === 'dist' && f.distance_m != null && f.distance_m > 0) {
    p.distance_m = Math.round(f.distance_m);
  }
  if (!outro && f.calories != null && f.calories > 0) p.calories = Math.round(f.calories);
  const titulo = f.titulo.trim();
  if (titulo) p.title = titulo;
  return p;
}

// -------------------------------------------------------------- catálogo

/** Ordem das categorias na spec (DS-13). */
export const ORDEM_CATEGORIAS = [
  'Musculação',
  'Corrida e caminhada',
  'Ciclismo',
  'Funcional',
  'Máquinas de cárdio',
  'Mente e corpo',
  'Lutas',
  'Esportes',
  'Outro',
] as const;

export function semAcento(t: string): string {
  return t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/** Busca sem acento e sem caixa. Bons hábitos nunca entram; Outro só se o desafio aceita. */
export function filtrarCatalogo(
  catalogo: AtividadeCatalogo[],
  busca: string,
  allowOther: boolean,
): AtividadeCatalogo[] {
  const q = semAcento(busca);
  return catalogo.filter((a) => {
    if (a.kind === 'habito') return false;
    if (a.key === 'outro' && !allowOther) return false;
    return !q || semAcento(a.label).includes(q);
  });
}

export type GrupoCategoria = { categoria: string; itens: AtividadeCatalogo[] };

/** Agrupa por categoria na ordem da spec (desconhecidas no fim); dentro, por `sort`. */
export function agruparPorCategoria(catalogo: AtividadeCatalogo[]): GrupoCategoria[] {
  const mapa = new Map<string, AtividadeCatalogo[]>();
  for (const a of [...catalogo].sort((x, y) => x.sort - y.sort)) {
    mapa.set(a.category, [...(mapa.get(a.category) ?? []), a]);
  }
  const ordem = (c: string) => {
    const i = (ORDEM_CATEGORIAS as readonly string[]).indexOf(c);
    return i === -1 ? ORDEM_CATEGORIAS.length : i;
  };
  return [...mapa.entries()]
    .sort(([a], [b]) => ordem(a) - ordem(b))
    .map(([categoria, itens]) => ({ categoria, itens }));
}

/** Chaves mais lançadas → atividades do catálogo, na mesma ordem; chave fora do catálogo some. */
export function favoritosDoCatalogo(chaves: string[], catalogo: AtividadeCatalogo[]): AtividadeCatalogo[] {
  const porChave = new Map(catalogo.map((a) => [a.key, a]));
  return chaves.flatMap((k) => {
    const a = porChave.get(k);
    return a ? [a] : [];
  });
}

// --------------------------------------------------------------- apagar

/** Só o autor, e só até 24 h depois de criado (o servidor confere de novo). */
export function podeApagar(p: { autorId: string; meuId: string; createdAtIso: string; agora: Date }): boolean {
  if (!p.meuId || p.autorId !== p.meuId) return false;
  const criado = new Date(p.createdAtIso).getTime();
  if (!Number.isFinite(criado)) return false;
  return p.agora.getTime() - criado < PRAZO_APAGAR_MS;
}

// -------------------------------------------------------------- prévia

/** Regra de pontuação (T02) a partir do `challenge_detail`, para a prévia. */
export function regraDoDesafio(d: {
  points_per_entry: number;
  points_per_time: number;
  time_step_min: number | null;
  points_per_km: number;
  points_per_100kcal: number;
  daily_points_cap: number | null;
  activity_rules: RegraAtividade[];
}): RegraPontuacao {
  return {
    points_per_entry: d.points_per_entry,
    points_per_time: d.points_per_time,
    time_step_min: d.time_step_min,
    points_per_km: d.points_per_km,
    points_per_100kcal: d.points_per_100kcal,
    daily_points_cap: d.daily_points_cap,
    activity_rules: Object.fromEntries(d.activity_rules.map((r) => [r.activity_key, r.points])),
  };
}
