import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  generateWorkout,
  saveGeneratedWorkout,
  type GenerateWorkoutRequest,
} from '@/services/workoutGenerator';
import { queryKeys, todayKey } from '@/lib/queryKeys';
import { useAuth } from './useAuth';

/** Gera (IA) e grava o treino; devolve as rotinas criadas. */
export function useGenerateWorkout() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (req: GenerateWorkoutRequest) => {
      if (!user?.id) throw new Error('Sessão expirada. Faça login de novo.');
      const generated = await generateWorkout(req);
      return saveGeneratedWorkout(user.id, req.mode, generated);
    },
    onSettled: (_data, _err, req) => {
      if (!user?.id) return;
      // Também no erro: a cota pode ter sido gasta mesmo se a gravação falhar.
      void qc.invalidateQueries({ queryKey: queryKeys.routines(user.id) });
      void qc.invalidateQueries({
        queryKey: queryKeys.aiUsage(user.id, 'workout_generate', todayKey()),
      });
      // Só o completo troca a explicação "Por que esse plano" do perfil.
      if (req.mode === 'full') {
        void qc.invalidateQueries({ queryKey: queryKeys.profile(user.id) });
      }
    },
  });
}
