import type { RefObject } from 'react';
import { PixelRatio, type View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { opcoesCaptura, type FormatoCard } from '@/lib/cardioCompartilhar';

// Captura do card e envio pelo compartilhamento do sistema.
// Tudo no aparelho: nenhuma chamada de rede, o PNG fica no diretório temporário.

/** Captura o card (renderizado na largura real) em PNG 1080×1920 ou 1080×1350. Devolve o uri do arquivo. */
export async function capturarCard(ref: RefObject<View | null>, formato: FormatoCard): Promise<string> {
  if (!ref.current) throw new Error('card_indisponivel');
  return captureRef(ref, opcoesCaptura(formato, PixelRatio.get()));
}

/** Abre o menu de compartilhar do sistema. Devolve 'indisponivel' se o aparelho não suporta. */
export async function compartilharImagem(uri: string): Promise<'ok' | 'indisponivel'> {
  if (!(await Sharing.isAvailableAsync())) return 'indisponivel';
  await Sharing.shareAsync(uri, {
    mimeType: 'image/png',
    dialogTitle: 'Compartilhar atividade',
    UTI: 'public.png',
  });
  return 'ok';
}
