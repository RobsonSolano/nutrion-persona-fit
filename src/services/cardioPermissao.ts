import { Linking, Platform } from 'react-native';
import * as Location from 'expo-location';
import type { PermissaoLocalizacao } from '@/lib/cardioInicio';
import { devePedirNotificacaoGps } from '@/lib/cardioNotificacaoRegra';
import { loadNotifications } from '@/services/pushNotifications';

export type ResultadoPermissao = {
  estado: PermissaoLocalizacao;
  /** Localização precisa liberada (Android "fine", iOS "full"). */
  precisa: boolean;
};

function traduzir(r: Location.LocationPermissionResponse): ResultadoPermissao {
  if (r.granted) {
    // expo-location 19 só informa a precisão no Android; no iOS (sem
    // `ios.accuracy` no tipo instalado) assume precisa.
    const precisa = r.android ? r.android.accuracy === 'fine' : true;
    return { estado: 'concedida', precisa };
  }
  const podePerguntar =
    r.status === Location.PermissionStatus.UNDETERMINED || r.canAskAgain;
  return { estado: podePerguntar ? 'nao_perguntada' : 'negada', precisa: false };
}

/** Lê a permissão sem abrir diálogo. Falha → trata como não perguntada. */
export async function statusPermissaoLocalizacao(): Promise<ResultadoPermissao> {
  try {
    return traduzir(await Location.getForegroundPermissionsAsync());
  } catch {
    return { estado: 'nao_perguntada', precisa: false };
  }
}

/** Abre o diálogo do sistema (só "durante o uso"; nunca pede "sempre"). */
export async function pedirPermissaoLocalizacao(): Promise<ResultadoPermissao> {
  try {
    return traduzir(await Location.requestForegroundPermissionsAsync());
  } catch {
    return { estado: 'negada', precisa: false };
  }
}

/**
 * Pede a permissão de notificação ao iniciar o cárdio GPS, sem registrar token de push. Melhor
 * esforço: nunca lança e nunca bloqueia a gravação (ver `devePedirNotificacaoGps`).
 */
export async function pedirPermissaoNotificacaoGps(): Promise<void> {
  const Notifications = loadNotifications();
  if (!Notifications) return;
  try {
    const atual = await Notifications.getPermissionsAsync();
    if (devePedirNotificacaoGps(Platform.OS, atual)) {
      await Notifications.requestPermissionsAsync();
    }
  } catch {
    // Sem a permissão a gravação segue; só a notificação fixa não aparece.
  }
}

export function abrirAjustes(): Promise<void> {
  return Linking.openSettings();
}
