import { Linking } from 'react-native';
import * as Location from 'expo-location';
import type { PermissaoLocalizacao } from '@/lib/cardioInicio';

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

export function abrirAjustes(): Promise<void> {
  return Linking.openSettings();
}
