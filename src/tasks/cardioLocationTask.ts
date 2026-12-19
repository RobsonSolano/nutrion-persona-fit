// Task de localização do cárdio GPS. Importada cedo em app/_layout.tsx: o TaskManager precisa
// conhecer a task no escopo de módulo, antes de o app montar (inclusive em segundo plano).
import * as TaskManager from 'expo-task-manager';
import type { LocationObject } from 'expo-location';
import { CARDIO_TASK, deLocationObject } from '@/services/cardioTracking';
import { useCardioGpsStore } from '@/stores/useCardioGpsStore';
import { captureError } from '@/lib/sentry';

const CONTEXTO = { onde: 'cardioLocationTask' };

type CorpoTask = { locations?: LocationObject[] };

TaskManager.defineTask<CorpoTask>(CARDIO_TASK, async ({ data, error }) => {
  try {
    if (error) {
      captureError(error, CONTEXTO);
      return;
    }
    const locs = data?.locations;
    if (!Array.isArray(locs) || locs.length === 0) return;
    await useCardioGpsStore.getState().receberLote(locs.map(deLocationObject));
  } catch (e) {
    captureError(e, CONTEXTO);
  }
});
