import { useCallback } from 'react';
import { useRouter, type Href } from 'expo-router';
import { dadosParaCompartilhar } from '@/lib/cardioCompartilhar';
import { useCompartilharCardioStore } from '@/stores/useCompartilharCardioStore';

const ROTA_COMPARTILHAR = '/cardio/compartilhar' as Href;

/** Devolve a função que abre a tela de compartilhar o card do cárdio com a entrada informada. */
export function useAbrirCompartilharCardio() {
  const router = useRouter();
  return useCallback(
    (entrada: Parameters<typeof dadosParaCompartilhar>[0]) => {
      useCompartilharCardioStore.getState().abrir(dadosParaCompartilhar(entrada));
      router.push(ROTA_COMPARTILHAR);
    },
    [router],
  );
}
