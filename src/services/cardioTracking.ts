// Rastreio de localização do cárdio GPS: liga e desliga as atualizações em segundo plano
// (task do expo-task-manager) e converte o formato do expo-location para o da sessão.
import * as Location from 'expo-location';
import { colors } from '@/lib/theme';
import { rotuloModalidade, type CardioActivityType } from '@/lib/cardioActivity';
import type { LeituraGps } from '@/lib/cardioSessao';

export const CARDIO_TASK = 'cardio-location';

/** Precisão assumida quando o sistema não informa (acima de qualquer limite de aceitação). */
export const PRECISAO_DESCONHECIDA_M = 999;

/**
 * Liga as atualizações em segundo plano. Só chamar com o app em primeiro plano (toque na tela):
 * o Android recusa iniciar o foreground service com o app em segundo plano.
 */
export async function iniciarRastreio(tipo: CardioActivityType): Promise<void> {
  await Location.startLocationUpdatesAsync(CARDIO_TASK, {
    accuracy: Location.Accuracy.BestForNavigation,
    timeInterval: 2000,
    // No iOS só o distanceInterval dispara leituras: 2 m mantém ~3 s entre leituras caminhando.
    // A parada é detectada pelo relógio do store.
    distanceInterval: 2,
    activityType: Location.ActivityType.Fitness,
    // Com true o iOS pausa no semáforo e, com permissão "Ao usar", não retoma em segundo plano.
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: `${rotuloModalidade(tipo)} em andamento`,
      notificationBody: 'Registrando seu trajeto. Toque para voltar.',
      notificationColor: colors.accent,
      killServiceOnDestroy: false,
    },
  });
}

/** Desliga o rastreio se estiver ligado; nunca lança. */
export async function pararRastreio(): Promise<void> {
  try {
    if (await Location.hasStartedLocationUpdatesAsync(CARDIO_TASK)) {
      await Location.stopLocationUpdatesAsync(CARDIO_TASK);
    }
  } catch {
    // Melhor esforço: a task ignora lotes quando não há gravação ativa.
  }
}

export function deLocationObject(loc: Location.LocationObject): LeituraGps {
  const c = loc.coords;
  return {
    ts: loc.timestamp,
    lat: c.latitude,
    lng: c.longitude,
    acc: c.accuracy ?? PRECISAO_DESCONHECIDA_M,
    alt: c.altitude ?? null,
    speed: typeof c.speed === 'number' && c.speed >= 0 ? c.speed : null,
  };
}
