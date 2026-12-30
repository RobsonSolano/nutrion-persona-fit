import { useMutation, useQueryClient } from '@tanstack/react-query';
import { criarDesafio } from '@/services/desafioCriar';
import type { PayloadDesafio } from '@/types/desafios';
import { useAuth } from './useAuth';
import { invalidarMeusDesafios } from './useMeusDesafios';

/** Cria o desafio e atualiza "Meus desafios" e o selo da aba. */
export function useCriarDesafio() {
  const { user } = useAuth();
  const userId = user?.id ?? 'none';
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: PayloadDesafio) => criarDesafio(payload),
    onSuccess: () => {
      void invalidarMeusDesafios(qc, userId);
    },
  });
}
