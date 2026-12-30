import type { CardioActivityType, CardioSource, CaloriesSource } from '@/lib/cardioActivity';
import type { CardioSplit } from '@/lib/cardioFormat';

/**
 * O que os componentes de exibição do cárdio precisam. Nomes iguais aos da
 * tabela `cardio_activities`, então `CardioActivity` é atribuível a este tipo.
 */
export type CardioExibivel = {
  id: string;
  activity_type: CardioActivityType;
  source: CardioSource;
  started_at: string;
  elapsed_s: number;
  moving_s: number | null;
  distance_m: number | null;
  avg_speed_mps: number | null;
  avg_pace_s_km: number | null;
  calories_kcal: number | null;
  calories_source: CaloriesSource | null;
  avg_rpm: number | null;
  steps: number | null;
  avg_cadence_spm: number | null;
  route_polyline: string | null;
  /** Quebras da rota (ver segmentosDaRota); ausente/null em cárdio antigo. */
  route_breaks?: number[] | null;
  splits: CardioSplit[] | null;
  notes: string | null;
};
