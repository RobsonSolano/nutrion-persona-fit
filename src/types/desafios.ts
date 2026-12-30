// Tipos do contrato banco <-> app dos Desafios (Fase 1). Grafia fixa: ver
// "Contrato banco ↔ app" em .specs/features/2026-12-20-desafios/tasks.md.
import type { TipoAtividade } from '@/lib/challengeScoring';
import type { CapaPreset } from '@/lib/desafioCapas';

export type { CapaPreset };

/** `date` do Postgres: 'AAAA-MM-DD'. */
export type DataISO = string;

export type EstadoDesafio = 'futuro' | 'andamento' | 'encerrado';
export type PeriodoRanking = 'day' | 'week' | 'month' | 'all';
/** Status da minha linha em `challenge_members`. */
export type StatusMembro = 'active' | 'pending' | 'rejected' | 'removed' | 'banned' | 'left';
export type PapelMembro = 'owner' | 'member';
export type PresetPontuacao = 'presenca' | 'minutos' | 'calorias' | 'distancia' | 'personalizado';

/** Linha de `my_challenges()`. */
export type DesafioResumo = {
  challenge_id: string;
  name: string;
  cover_preset: CapaPreset;
  /** Caminho da capa por foto no storage; ausente ou null = capa pronta. */
  cover_path?: string | null;
  starts_on: DataISO;
  ends_on: DataISO;
  estado: EstadoDesafio;
  my_status: 'active' | 'pending';
  my_role: PapelMembro;
  members_count: number;
  /** Posição de hoje (andamento) ou final (encerrado); null em futuro/pendente. */
  my_rank: number | null;
  /** Só para o dono; 0 para os demais. */
  pending_requests: number;
  /** Até 3 do topo do ranking (mesmo período do `my_rank`), sem quem eu bloqueei; vazio em futuro/pendente. */
  top_members?: TopoMembro[];
  /** Itens (lançamentos) com denúncia a revisar; só para o dono. Ausente no servidor antigo. */
  reports_open?: number;
};

/** Item de `my_challenges().top_members`. */
export type TopoMembro = {
  user_id: string;
  full_name: string | null;
  avatar_url: string | null;
  /** Pontos no período do card; o servidor só devolve quem tem > 0. */
  points?: number;
};

/** `challenge_preview().scoring`: resumo da pontuação para a prévia "Pontua por". */
export type ResumoPontuacao = {
  scoring_preset: PresetPontuacao;
  points_per_entry: number;
  points_per_time: number;
  time_step_min: number | null;
  points_per_km: number;
  points_per_100kcal: number;
  daily_points_cap: number | null;
  activity_rules: RegraAtividade[];
};

export type RegraAtividade = { activity_key: string; label: string; points: number };

/** `challenge_detail(p_challenge_id)`. */
export type DesafioDetalhe = {
  id: string;
  name: string;
  description: string | null;
  cover_preset: CapaPreset;
  /** Caminho da capa por foto no storage; ausente ou null = capa pronta. */
  cover_path?: string | null;
  owner_id: string;
  owner_name: string;
  starts_on: DataISO;
  ends_on: DataISO;
  timezone: string;
  today_local: DataISO;
  estado: EstadoDesafio;
  main_period: PeriodoRanking;
  scoring_preset: PresetPontuacao;
  points_per_entry: number;
  points_per_time: number;
  time_step_min: number | null;
  points_per_km: number;
  points_per_100kcal: number;
  daily_points_cap: number | null;
  max_entries_per_day: number;
  backlog_days: number;
  allow_other: boolean;
  max_members: number;
  members_count: number;
  my_role: PapelMembro;
  my_joined_on: DataISO;
  /** Só para o dono; null para os demais. */
  invite_code: string | null;
  pending_requests: number;
  activity_rules: RegraAtividade[];
  // Moderação: ausentes em respostas do servidor antigo.
  /** A capa por foto foi ocultada e aguarda revisão. */
  capa_em_revisao?: boolean;
  capa_denunciada_por_mim?: boolean;
  pode_denunciar_capa?: boolean;
  /** Só para o dono: não pode trocar nem remover a capa. */
  capa_em_moderacao?: boolean;
  /** Itens (lançamentos) com denúncia a revisar, não o número de denúncias. */
  reports_open?: number;
};

/** `challenge_preview(p_code)`. */
export type DesafioPreview = {
  challenge_id: string;
  name: string;
  description: string | null;
  cover_preset: CapaPreset;
  owner_name: string;
  owner_avatar_url: string | null;
  starts_on: DataISO;
  ends_on: DataISO;
  members_count: number;
  max_members: number;
  estado: EstadoDesafio;
  lotado: boolean;
  my_status: StatusMembro | null;
  scoring?: ResumoPontuacao;
};

/** Linha de `list_join_requests`. */
export type PedidoEntrada = {
  user_id: string;
  full_name: string | null;
  avatar_url: string | null;
  requested_at: string;
};

/** Linha de `list_challenge_members` (e `list_banned_members`, com `decided_at`). */
export type MembroDesafio = {
  user_id: string;
  full_name: string | null;
  avatar_url: string | null;
  role: PapelMembro;
  joined_at: string;
};

export type MembroBanido = {
  user_id: string;
  full_name: string | null;
  avatar_url: string | null;
  decided_at: string;
};

/** Linha de `challenge_leaderboard`. */
export type LinhaRanking = {
  rank: number;
  user_id: string;
  full_name: string | null;
  avatar_url: string | null;
  points: number;
  active_days: number;
  last_entry_at: string | null;
  period_start: DataISO;
  period_end: DataISO;
};

/** Parâmetro `p` de `add_challenge_entry`. */
export type PayloadLancamento = {
  challenge_id: string;
  activity_key: string;
  activity_label?: string;
  title?: string;
  occurred_at: string;
  duration_min: number;
  distance_m?: number;
  calories?: number;
};

/** Atividade dentro do payload de `add_challenge_checkin`. */
export type AtividadeCheckinPayload = {
  activity_key: string;
  /** Só no Outro. */
  activity_label?: string;
  started_at: string;
  duration_min: number;
  distance_m?: number;
  calories?: number;
};

/** Parâmetro `p` de `add_challenge_checkin`. */
export type PayloadCheckin = {
  challenge_id: string;
  /** Gerado no app; é o nome do arquivo da foto. */
  entry_id: string;
  /** Gerado no app; igual nos desafios do mesmo lançamento. */
  checkin_id: string;
  title: string;
  started_at: string;
  total_minutes: number;
  activities: AtividadeCheckinPayload[];
  /** Data do EXIF da foto (ISO); ausente quando não há. */
  photo_taken_at?: string;
  /** Nome do arquivo informado pelo picker; ausente quando não há. */
  photo_original_name?: string;
};

/** Item de `challenge_feed_v2().activities`. */
export type AtividadeDoLancamento = {
  position: number;
  activity_key: string;
  label: string;
  kind: TipoAtividade;
  is_outro: boolean;
  started_at: string;
  duration_min: number;
  distance_m: number | null;
  calories: number | null;
};

/** Linha de `challenge_feed_v2`. */
export type LancamentoFeedV2 = {
  entry_id: string;
  user_id: string;
  full_name: string | null;
  avatar_url: string | null;
  title: string;
  started_at: string;
  local_day: DataISO;
  total_minutes: number;
  points_raw: number;
  /** Null quando o lançamento não tem foto visível. */
  photo_path: string | null;
  created_at: string;
  activities: AtividadeDoLancamento[];
  /** URL assinada, preenchida no app. */
  photo_url?: string | null;
  /** Vem de `challenge_feed_v3`. */
  moderacao?: ModeracaoItem | null;
};

/** Atividade do detalhe, com os pontos da regra da modalidade. */
export type AtividadeDetalheLancamento = AtividadeDoLancamento & { points: number };

/** Parcelas dos pontos de um lançamento; `total` é o `points_raw` gravado. */
export type PontosDoLancamento = {
  lancamento: number;
  atividades: number;
  tempo: number;
  km: number;
  kcal: number;
  total: number;
};

/** Retorno de `challenge_entry_detail`. */
export type DetalheLancamento = {
  entry_id: string;
  challenge_id: string;
  timezone: string;
  user_id: string;
  full_name: string | null;
  avatar_url: string | null;
  title: string;
  local_day: DataISO;
  started_at: string;
  total_minutes: number;
  points_raw: number;
  /** Null quando o lançamento não tem foto visível. */
  photo_path: string | null;
  photo_taken_at: string | null;
  photo_original_name: string | null;
  created_at: string;
  /** Null se nunca editado. */
  updated_at: string | null;
  data_foto_diferente: boolean;
  is_mine: boolean;
  /** Vale para Editar e Remover. */
  pode_editar: boolean;
  activities: AtividadeDetalheLancamento[];
  pontos: PontosDoLancamento;
  /** URL assinada, preenchida no app. */
  photo_url?: string | null;
  moderacao?: ModeracaoItem | null;
  pode_denunciar?: boolean;
  foto_removida?: boolean;
};

/** Parâmetro `p` de `update_challenge_checkin`. */
export type PayloadEdicaoCheckin = Pick<
  PayloadCheckin,
  'title' | 'started_at' | 'total_minutes' | 'activities' | 'photo_taken_at' | 'photo_original_name'
> & {
  /** Só quando trocou a foto; os metadados da foto só vão junto com ele. */
  photo_file_id?: string;
};

/** `points_counted` = o que o lançamento somou no placar do dia após o teto diário. */
export type ResultadoLancamento = { entry_id: string; points_raw: number; points_counted: number; local_day: DataISO };

/** Parâmetro `p` de `create_challenge` / `update_challenge` (no update, tudo opcional). */
export type PayloadDesafio = {
  name: string;
  description?: string;
  cover_preset: CapaPreset;
  starts_on: DataISO;
  ends_on: DataISO;
  scoring_preset: PresetPontuacao;
  points_per_entry?: number;
  points_per_time?: number;
  time_step_min?: number;
  daily_points_cap?: number;
  activity_rules?: { activity_key: string; points: number }[];
  main_period: PeriodoRanking;
  allow_other: boolean;
  backlog_days: number;
  max_entries_per_day: number;
};

/** Linha de `activity_types` lida direto (ativos, por `sort`). */
export type AtividadeCatalogo = {
  key: string;
  label: string;
  category: string;
  kind: string;
  max_kmh: number | null;
  sort: number;
};

/** Como o lançamento aparece para quem está vendo. */
export type ModeracaoItem = 'em_revisao' | 'denunciado' | 'oculto' | 'removido';

export type MotivoDenuncia = 'nudez' | 'violencia' | 'odio_assedio' | 'spam' | 'nao_e_atividade' | 'outro';

export type AlvoDenuncia = 'entry' | 'cover';

/** Retorno de `report_content`. */
export type ResultadoDenuncia = { ocultou: boolean; avisar_organizador: boolean };

/** Linha de `list_blocked_users`. */
export type UsuarioBloqueado = {
  user_id: string;
  full_name: string | null;
  avatar_url: string | null;
  created_at: string;
};

export type AcaoOrganizador = 'manter' | 'remover_foto' | 'remover_participante' | 'banir';

/** Retorno de `resolve_report`. */
export type ResultadoResolucao = { acao: AcaoOrganizador; foto_para_apagar: string | null };

export type ContagemMotivo = { reason: MotivoDenuncia; count: number };

/** Linha de `list_challenge_reports`. */
export type DenunciaOrganizador = {
  entry_id: string;
  user_id: string;
  full_name: string | null;
  avatar_url: string | null;
  title: string;
  started_at: string;
  local_day: DataISO;
  total_minutes: number;
  points_raw: number;
  /** Null quando o lançamento não tem foto visível. */
  photo_path: string | null;
  oculto: boolean;
  /** Pessoas distintas com denúncia aberta. */
  denunciantes: number;
  motivos: ContagemMotivo[];
  detalhes: string[];
  primeira_denuncia_at: string;
  activities: AtividadeDoLancamento[];
  /** URL assinada, preenchida no app. */
  photo_url?: string | null;
};
