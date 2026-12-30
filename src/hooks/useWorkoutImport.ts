import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  importWorkoutFromAi,
  saveImportedWorkout,
  type SavedWorkout,
} from '@/services/workoutImport';
import { queryKeys, todayKey } from '@/lib/queryKeys';
import { useAuth } from './useAuth';
import { studentDetailKey } from './useStudents';

export function useImportWorkoutAi() {
  const qc = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: importWorkoutFromAi,
    // As variáveis levam o base64 do PDF: não ficam no cache depois do uso.
    gcTime: 0,
    onSuccess: () => {
      if (!user?.id) return;
      void qc.invalidateQueries({
        queryKey: queryKeys.aiUsage(user.id, 'coach_import_workout', todayKey()),
      });
    },
  });
}

export function useSaveImportedWorkout() {
  const qc = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: (params: {
      destination: 'aluno' | 'template';
      studentId?: string;
      workouts: SavedWorkout[];
    }) => saveImportedWorkout(params),
    onSuccess: (_data, vars) => {
      if (vars.destination === 'aluno' && vars.studentId) {
        void qc.invalidateQueries({
          queryKey: studentDetailKey(vars.studentId),
        });
        void qc.invalidateQueries({
          queryKey: queryKeys.routines(vars.studentId),
        });
      } else if (vars.destination === 'template' && user?.id) {
        void qc.invalidateQueries({
          queryKey: queryKeys.templates(user.id, false),
        });
      }
    },
  });
}
