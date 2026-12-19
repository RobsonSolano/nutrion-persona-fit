import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deleteCardio,
  fetchCardio,
  fetchLastCardio,
  listCardio,
  logCardioActivity,
} from '@/services/cardio';
import type { PayloadCardioManual } from '@/lib/cardioActivity';
import type { CardioActivity } from '@/types/database';
import { queryKeys, todayKey } from '@/lib/queryKeys';
import { useAuth } from './useAuth';

export function useLastCardio() {
  const { user } = useAuth();
  const userId = user?.id;
  return useQuery({
    queryKey: queryKeys.cardioLast(userId ?? 'none'),
    queryFn: () => fetchLastCardio(userId!),
    enabled: !!userId,
  });
}

export function useCardioList() {
  const { user } = useAuth();
  const userId = user?.id;
  return useQuery({
    queryKey: queryKeys.cardioList(userId ?? 'none'),
    queryFn: () => listCardio(userId!),
    enabled: !!userId,
  });
}

export function useCardioDetail(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.cardioDetail(id ?? 'none'),
    queryFn: () => fetchCardio(id!),
    enabled: !!id,
  });
}

export function useStudentCardio(studentId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.studentCardio(studentId ?? 'none'),
    // Leitura do professor: política de select do professor no banco.
    queryFn: () => listCardio(studentId!),
    enabled: !!studentId,
    staleTime: 30_000,
  });
}

function useInvalidarCardio() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return () => {
    if (!user?.id) return;
    void qc.invalidateQueries({ queryKey: queryKeys.cardioLast(user.id) });
    void qc.invalidateQueries({ queryKey: queryKeys.cardioList(user.id) });
    void qc.invalidateQueries({
      queryKey: queryKeys.todaySessions(user.id, todayKey()),
    });
    void qc.invalidateQueries({
      queryKey: queryKeys.weeklyActivity(user.id, todayKey()),
    });
  };
}

export function useLogCardio() {
  const invalidar = useInvalidarCardio();
  return useMutation({
    mutationFn: (payload: PayloadCardioManual) => logCardioActivity(payload),
    onSuccess: invalidar,
  });
}

/** Limpa o detalhe do cache e invalida as listas. */
export function useDeleteCardio() {
  const qc = useQueryClient();
  const invalidar = useInvalidarCardio();
  return useMutation({
    mutationFn: (cardio: Pick<CardioActivity, 'id' | 'session_id'>) =>
      deleteCardio(cardio.session_id),
    onSuccess: (_d, cardio) => {
      qc.removeQueries({ queryKey: queryKeys.cardioDetail(cardio.id) });
      invalidar();
    },
  });
}
