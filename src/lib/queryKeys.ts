export const queryKeys = {
  profile: (userId: string) => ['profile', userId] as const,
  dailyTotals: (userId: string, day: string) =>
    ['daily-totals', userId, day] as const,
  lastWorkout: (userId: string) => ['last-workout', userId] as const,
  workoutHistory: (userId: string) => ['workout-history', userId] as const,
  todayFoodLogs: (userId: string, day: string) =>
    ['today-food-logs', userId, day] as const,
  waterToday: (userId: string, day: string) =>
    ['water-today', userId, day] as const,
  exerciseGroups: () => ['exercise-groups'] as const,
  exercisesByGroup: (groupId: string, modality: string) =>
    ['exercises-by-group', groupId, modality] as const,
  allExercises: () => ['all-exercises'] as const,
  weeklyActivity: (userId: string, anchor: string) =>
    ['weekly-activity', userId, anchor] as const,
  routines: (userId: string) => ['routines', userId] as const,
  routineDetail: (routineId: string) => ['routine-detail', routineId] as const,
  templates: (coachId: string, archived: boolean) =>
    ['templates', coachId, archived ? 'archived' : 'active'] as const,
  templateDetail: (templateId: string) =>
    ['template-detail', templateId] as const,
  todaySessions: (userId: string, day: string) =>
    ['today-sessions', userId, day] as const,
  chatMessages: (userId: string) => ['chat-messages', userId] as const,
  chatDailyCount: (userId: string, day: string) =>
    ['chat-daily-count', userId, day] as const,
  aiUsage: (userId: string, feature: string, day: string) =>
    ['ai-usage', userId, feature, day] as const,
  coachContact: (coachId: string) => ['coach-contact', coachId] as const,
  studentContracts: (studentId: string) =>
    ['student-contracts', studentId] as const,
  activeContract: (studentId: string) =>
    ['active-contract', studentId] as const,
  progressEntries: (userId: string) =>
    ['progress-entries', userId] as const,
  physicalAssessments: (studentId: string) =>
    ['physical-assessments', studentId] as const,
  physicalAssessmentDetail: (assessmentId: string) =>
    ['physical-assessment-detail', assessmentId] as const,
  latestPhysicalAssessment: (studentId: string) =>
    ['latest-physical-assessment', studentId] as const,
  pushPreferences: (userId: string) =>
    ['push-preferences', userId] as const,
  anamnese: (userId: string) => ['anamnese', userId] as const,
  entitlement: (userId: string) => ['entitlement', userId] as const,
  offerings: () => ['offerings'] as const,
  legalDocuments: () => ['legal-documents'] as const,
  desafiosLiberado: (userId: string) => ['desafios-liberado', userId] as const,
  desafiosTermos: (userId: string) => ['desafios-termos', userId] as const,
  desafiosCatalogo: () => ['desafios-catalogo'] as const,
  meusDesafios: (userId: string) => ['meus-desafios', userId] as const,
  desafiosBadge: (userId: string) => ['desafios-badge', userId] as const,
  desafioDetalhe: (id: string) => ['desafio-detalhe', id] as const,
  desafioFeed: (id: string) => ['desafio-feed', id] as const,
  desafioLancamento: (entryId: string) => ['desafio-lancamento', entryId] as const,
  desafioRankingBase: (id: string) => ['desafio-ranking', id] as const,
  desafioPrevia: (userId: string, codigo: string) => ['desafio-previa', userId, codigo] as const,
  desafioRanking: (id: string, periodo: string, ref?: string | null) =>
    ['desafio-ranking', id, periodo, ref ?? 'hoje'] as const,
  desafioPedidos: (id: string) => ['desafio-pedidos', id] as const,
  desafioMembros: (id: string) => ['desafio-membros', id] as const,
  desafioBanidos: (id: string) => ['desafio-banidos', id] as const,
  desafioCapaUrl: (path: string) => ['desafio-capa-url', path] as const,
  desafioFavoritos: (userId: string) => ['desafio-favoritos', userId] as const,
  cardioLast: (userId: string) => ['cardio-last', userId] as const,
  cardioLiberado: (userId: string) => ['cardio-liberado', userId] as const,
  cardioList: (userId: string) => ['cardio-list', userId] as const,
  cardioDetail: (id: string) => ['cardio-detail', id] as const,
  cardioPendentes: (userId: string) => ['cardio-pendentes', userId] as const,
  studentCardio: (studentId: string) => ['student-cardio', studentId] as const,
};

export function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
