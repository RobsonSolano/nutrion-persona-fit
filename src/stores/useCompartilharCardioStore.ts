import { create } from 'zustand';
import type { CardioParaCompartilhar } from '@/lib/cardioCompartilhar';

type CompartilharCardioState = {
  dados: CardioParaCompartilhar | null;
  abrir: (dados: CardioParaCompartilhar) => void;
  limpar: () => void;
};

/**
 * Leva os dados do resumo/detalhe do cárdio até a tela de compartilhar.
 * Só memória: nada é persistido nem enviado pela rede.
 */
export const useCompartilharCardioStore = create<CompartilharCardioState>((set) => ({
  dados: null,
  abrir: (dados) => set({ dados }),
  limpar: () => set({ dados: null }),
}));
