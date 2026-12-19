import { Platform } from 'react-native';
import { Pedometer } from 'expo-sensors';
import {
  traduzirPermissaoPedometro,
  type PermissaoPedometro,
} from '@/lib/cardioPedometroRegra';

// Wrapper do pedômetro do expo-sensors. Nunca lança: falha vira valor neutro
// (sem sensor, permissão negada, sem observador, sem contagem).

/** Há sensor de passos? No Simulador do iOS devolve false. */
export async function pedometroDisponivel(): Promise<boolean> {
  try {
    return await Pedometer.isAvailableAsync();
  } catch {
    return false;
  }
}

/** Lê a permissão sem abrir diálogo. */
export async function statusPermissaoPedometro(): Promise<PermissaoPedometro> {
  try {
    return traduzirPermissaoPedometro(await Pedometer.getPermissionsAsync());
  } catch {
    return 'nao_perguntada';
  }
}

/** Abre o diálogo do sistema (Movimento no iOS, "Atividade física" no Android). */
export async function pedirPermissaoPedometro(): Promise<PermissaoPedometro> {
  try {
    return traduzirPermissaoPedometro(await Pedometer.requestPermissionsAsync());
  } catch {
    return 'negada';
  }
}

/** Passos desde a assinatura; só chega com o app em primeiro plano. */
export function observarPassos(
  cb: (passosDesdeAssinatura: number) => void,
): { remove(): void } | null {
  try {
    const sub = Pedometer.watchStepCount((r) => {
      if (Number.isFinite(r.steps)) cb(r.steps);
    });
    return { remove: () => sub.remove() };
  } catch {
    return null;
  }
}

/** Passos na janela (só iOS, lê o histórico do sistema). Nunca lança: sem dado devolve null. */
export async function passosEntre(inicio: Date, fim: Date): Promise<number | null> {
  if (Platform.OS !== 'ios') return null;
  try {
    const r = await Pedometer.getStepCountAsync(inicio, fim);
    return Number.isFinite(r.steps) && r.steps > 0 ? r.steps : null;
  } catch {
    return null;
  }
}
