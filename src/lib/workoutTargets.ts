// Alvos do "Gerar novo treino" (alvo específico). ESPELHA WORKOUT_TARGETS de
// supabase/functions/_shared/planSkeleton.ts — o servidor valida o id e o
// teste planTarget.test.ts garante que as duas listas batem.

export const WORKOUT_TARGETS = [
  { id: 'peito', label: 'Peito', hint: 'com tríceps de apoio', emoji: '🏋️' },
  { id: 'costas', label: 'Costas', hint: 'com bíceps de apoio', emoji: '🦾' },
  { id: 'pernas', label: 'Pernas', hint: 'quadríceps e posterior', emoji: '🦵' },
  { id: 'gluteo', label: 'Glúteo', hint: 'foco em glúteo', emoji: '🍑' },
  { id: 'ombros', label: 'Ombros', hint: 'deltoides e core', emoji: '💪' },
  { id: 'bracos', label: 'Braços', hint: 'bíceps e tríceps', emoji: '💪' },
  { id: 'core', label: 'Abdômen e core', hint: 'abdômen e lombar', emoji: '🔥' },
  { id: 'full_body', label: 'Full Body', hint: 'corpo inteiro num treino', emoji: '⚡' },
  { id: 'corrida', label: 'Corrida ao ar livre', hint: 'rodagem na rua', emoji: '🏃' },
  { id: 'aerobico', label: 'Aeróbico', hint: 'esteira, bike, elíptico', emoji: '🚴' },
  { id: 'casa', label: 'Em casa', hint: 'sem academia', emoji: '🏠' },
  { id: 'hiit', label: 'HIIT / Funcional', hint: 'circuito intenso', emoji: '⏱️' },
] as const satisfies readonly { id: string; label: string; hint: string; emoji: string }[];

export type WorkoutTarget = (typeof WORKOUT_TARGETS)[number]['id'];
