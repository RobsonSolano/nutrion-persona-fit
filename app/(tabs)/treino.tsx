import { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  Text,
  View,
} from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import {
  Dumbbell,
  Plus,
  ChevronRight,
  BookOpen,
  Activity,
  GraduationCap,
  Play,
  Sparkles,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useDeleteRoutine, useRoutines } from '@/hooks/useRoutines';
import { useGenerateWorkout } from '@/hooks/useGenerateWorkout';
import { useDailyWorkoutUsage } from '@/hooks/useAiUsage';
import { useStartWorkoutFlow } from '@/hooks/useStartWorkoutFlow';
import { useIniciarCardioGps } from '@/hooks/useIniciarCardioGps';
import { useExerciseGroups } from '@/hooks/useExercises';
import { queryKeys } from '@/lib/queryKeys';
import { shouldShowPlanRationale } from '@/lib/planRationale';
import { Button, Card, Screen } from '@/components/ui';
import { useAlert } from '@/components/GlobalAlertProvider';
import GenerateWorkoutModal from '@/components/routine/GenerateWorkoutModal';
import StartCardioSheet from '@/components/cardio/StartCardioSheet';
import CardioActivityCard from '@/components/cardio/CardioActivityCard';
import type { CardioExibivel } from '@/components/cardio/types';
import { useLastCardio } from '@/hooks/useCardio';
import CardioEmAndamentoCard from '@/components/cardio/CardioEmAndamentoCard';
import CardioPendentesLinha from '@/components/cardio/CardioPendentesLinha';
import { DailyLimitError } from '@/lib/dailyLimit';
import {
  canGenerateWorkout,
  needsReplaceConfirm,
  workoutLimitAlert,
} from '@/lib/generateWorkout';
import type { GenerateWorkoutRequest } from '@/services/workoutGenerator';
import { PlanRationaleCard } from '@/components/routine/PlanRationaleCard';
import { colors } from '@/lib/theme';
import type { WorkoutRoutineListItem, ExerciseGroup } from '@/types/database';

export default function TreinoScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const profileQ = useProfile();
  const qc = useQueryClient();
  const tabBarHeight = useBottomTabBarHeight();
  const [refreshing, setRefreshing] = useState(false);

  const routinesQ = useRoutines();
  const lastCardio = useLastCardio().data ?? null;
  const groupsQ = useExerciseGroups();
  const { requestStart } = useStartWorkoutFlow();
  const { iniciar: iniciarGps } = useIniciarCardioGps();

  const isStudent = profileQ.data?.role === 'aluno';
  const alert = useAlert();
  const { mutateAsync: deleteRoutine } = useDeleteRoutine();
  const canGenerate = canGenerateWorkout(profileQ.data?.role);
  const generations = useDailyWorkoutUsage(canGenerate);
  const generate = useGenerateWorkout();
  const [generateOpen, setGenerateOpen] = useState(false);
  const [cardioOpen, setCardioOpen] = useState(false);

  const routines = routinesQ.data ?? [];
  const groupsById = useMemo(
    () =>
      new Map<string, ExerciseGroup>(
        (groupsQ.data ?? []).map((g) => [g.id, g]),
      ),
    [groupsQ.data],
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (!user?.id) return;
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.routines(user.id) }),
        qc.invalidateQueries({ queryKey: queryKeys.cardioLast(user.id) }),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [qc, user?.id]);

  function openNew() {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push('/rotina/nova' as Href);
  }

  function openCardio() {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setCardioOpen(true);
  }

  // GN-02: abre a escolha; com a cota do dia esgotada, avisa antes (o 429 do
  // servidor continua sendo a autoridade).
  function openGenerate() {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (generations.limitReached) {
      alert.showAlert(workoutLimitAlert(generations.limit));
      return;
    }
    setGenerateOpen(true);
  }

  async function runGenerate(req: GenerateWorkoutRequest) {
    try {
      const created = await generate.mutateAsync(req);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (req.mode === 'target' && created[0]) {
        router.push(`/rotina/${created[0].id}` as Href);
        return;
      }
      alert.showAlert({
        title: 'Treino novo pronto 💪',
        message: `${created.length} treino${created.length > 1 ? 's' : ''} montado${created.length > 1 ? 's' : ''} pelo seu objetivo. Os anteriores saíram da lista, e o histórico continua salvo.`,
        type: 'success',
      });
    } catch (err) {
      if (err instanceof DailyLimitError) {
        alert.showAlert(workoutLimitAlert(err.limit ?? generations.limit));
        return;
      }
      alert.showError(err);
    } finally {
      setGenerateOpen(false);
    }
  }

  // GN-03: o completo substitui os treinos atuais → confirma antes.
  function onPickGenerate(req: GenerateWorkoutRequest) {
    if (needsReplaceConfirm(req.mode, routines.length)) {
      Alert.alert(
        'Criar um treino novo?',
        'Seu treino atual será removido. Deseja criar um novo?',
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Sim, criar novo', onPress: () => void runGenerate(req) },
        ],
      );
      return;
    }
    void runGenerate(req);
  }

  // GN-06: segurar o card exclui (mesma regra da tela de detalhe).
  const confirmDelete = useCallback(
    (item: WorkoutRoutineListItem) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      Alert.alert(
        `Excluir "${item.name}"?`,
        'Essa ação não pode ser desfeita. As sessões antigas mantêm o nome salvo.',
        [
          { text: 'Cancelar', style: 'cancel' },
          {
            text: 'Excluir',
            style: 'destructive',
            onPress: async () => {
              try {
                await deleteRoutine(item.id);
                void Haptics.notificationAsync(
                  Haptics.NotificationFeedbackType.Success,
                );
              } catch (err) {
                alert.showError(err);
              }
            },
          },
        ],
      );
    },
    [deleteRoutine, alert],
  );

  const renderItem = useCallback(
    ({ item }: { item: WorkoutRoutineListItem }) => (
      <RoutineCard
        routine={item}
        group={item.group_id ? (groupsById.get(item.group_id) ?? null) : null}
        onPress={() => {
          void Haptics.selectionAsync();
          router.push(`/rotina/${item.id}` as Href);
        }}
        onStart={() => requestStart({ id: item.id, name: item.name })}
        onLongPress={isStudent ? undefined : () => confirmDelete(item)}
      />
    ),
    [groupsById, router, requestStart, isStudent, confirmDelete],
  );

  const abrirUltimoCardio = useCallback(() => {
    if (!lastCardio) return;
    void Haptics.selectionAsync();
    router.push(`/cardio/${lastCardio.id}` as Href);
  }, [lastCardio, router]);

  const abrirCardioAtivo = useCallback(() => {
    void Haptics.selectionAsync();
    router.push('/cardio/ativo' as Href);
  }, [router]);

  const abrirHistoricoCardio = useCallback(() => {
    void Haptics.selectionAsync();
    router.push('/cardio' as Href);
  }, [router]);

  const ultimoCardio = lastCardio ? (
    <UltimoCardioSecao
      cardio={lastCardio}
      onOpen={abrirUltimoCardio}
      onHistory={abrirHistoricoCardio}
    />
  ) : null;

  const isEmpty = !routinesQ.isLoading && routines.length === 0;
  const planRationale = profileQ.data?.plan_rationale ?? null;

  return (
    <Screen variant="hero">
      <View className="flex-row items-center justify-between px-5 pt-3 pb-2">
        <View className="flex-row items-center gap-3 flex-1">
          <View className="h-12 w-12 rounded-2xl bg-accent/10 border border-accent/30 items-center justify-center">
            <Dumbbell size={22} color={colors.accent} />
          </View>
          <View className="flex-1">
            <Text className="text-text text-2xl font-bold">Meus Treinos</Text>
            <Text className="text-text-dim text-xs">
              {routines.length > 0
                ? `${routines.length} treino${routines.length > 1 ? 's' : ''} salvo${routines.length > 1 ? 's' : ''}`
                : 'monte seus treinos'}
            </Text>
          </View>
        </View>
        {canGenerate && (
          <Pressable
            onPress={openGenerate}
            className="flex-row items-center gap-1.5 rounded-full border border-violet/40 bg-violet/10 px-3 py-2 active:opacity-70"
          >
            <Sparkles size={14} color={colors.violetSoft} />
            <Text className="text-violet-soft text-xs font-semibold">
              Gerar novo treino
            </Text>
          </Pressable>
        )}
      </View>

      {/* Bloco próprio (fora do FlatList): vale também nos estados vazios. */}
      <View className="px-5 pt-3 pb-1 gap-2">
        <CardioEmAndamentoCard onOpen={abrirCardioAtivo} />
        <CardioPendentesLinha />
        <Pressable
          onPress={openCardio}
          testID="iniciar-cardio"
          className="flex-row items-center justify-center gap-2 rounded-2xl border border-accent/40 bg-accent/10 py-3 active:opacity-70"
        >
          <Activity size={18} color={colors.accent} />
          <Text className="text-accent text-sm font-bold">Iniciar cárdio</Text>
        </Pressable>
      </View>

      {isEmpty ? (
        <>
          {ultimoCardio ? <View className="px-5 pt-3">{ultimoCardio}</View> : null}
          {isStudent ? (
            <EmptyStudentState />
          ) : (
            <EmptyState
              onCreate={openNew}
              onGenerate={canGenerate ? openGenerate : undefined}
            />
          )}
        </>
      ) : (
        <FlatList
          data={routines}
          keyExtractor={(r) => r.id}
          renderItem={renderItem}
          ListHeaderComponent={
            planRationale &&
            shouldShowPlanRationale(planRationale, routines.length) ? (
              <PlanRationaleCard
                rationale={planRationale}
                generatedAt={profileQ.data?.plan_rationale_at ?? null}
              />
            ) : null
          }
          ListFooterComponent={ultimoCardio}
          contentContainerStyle={{
            padding: 20,
            gap: 12,
            paddingBottom: tabBarHeight + 100,
          }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.accent}
              colors={[colors.accent]}
            />
          }
        />
      )}

      {!isStudent && (
        <Pressable
          onPress={openNew}
          className="absolute right-6 h-14 w-14 rounded-full bg-accent items-center justify-center active:opacity-80"
          style={{
            bottom: tabBarHeight + 16,
            shadowColor: colors.accent,
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: 0.6,
            shadowRadius: 18,
            elevation: 12,
          }}
        >
          <Plus size={26} color={colors.textInverse} strokeWidth={3} />
        </Pressable>
      )}

      <StartCardioSheet
        visible={cardioOpen}
        onClose={() => setCardioOpen(false)}
        onManual={(tipo) => {
          setCardioOpen(false);
          router.push(`/cardio/manual?tipo=${tipo}` as Href);
        }}
        onGps={(tipo) => {
          setCardioOpen(false);
          void iniciarGps(tipo);
        }}
      />

      <GenerateWorkoutModal
        visible={generateOpen}
        onClose={() => setGenerateOpen(false)}
        remaining={generations.isSuccess ? generations.remaining : null}
        loading={generate.isPending}
        onPick={onPickGenerate}
      />
    </Screen>
  );
}

function UltimoCardioSecao({
  cardio,
  onOpen,
  onHistory,
}: {
  cardio: CardioExibivel;
  onOpen: () => void;
  onHistory: () => void;
}) {
  return (
    <View className="mt-2">
      <View className="flex-row items-center justify-between mb-2">
        <Text className="text-text-dim text-xs font-semibold uppercase tracking-wider">
          Último cárdio
        </Text>
        <Pressable
          onPress={onHistory}
          hitSlop={10}
          testID="ver-historico-cardio"
          className="active:opacity-70"
        >
          <Text className="text-accent text-xs font-semibold">Ver histórico</Text>
        </Pressable>
      </View>
      <CardioActivityCard cardio={cardio} onPress={onOpen} testID="ultimo-cardio" />
    </View>
  );
}

function RoutineCard({
  routine,
  group,
  onPress,
  onStart,
  onLongPress,
}: {
  routine: WorkoutRoutineListItem;
  group: ExerciseGroup | null;
  onPress: () => void;
  onStart: () => void;
  onLongPress?: () => void;
}) {
  const exercisesLabel =
    routine.exercises_count === 1
      ? '1 exercício'
      : `${routine.exercises_count} exercícios`;
  const fromCoach = !!routine.created_by_coach;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      className="active:opacity-80"
    >
      <Card padding="md">
        <View className="flex-row items-center gap-3">
          <View className="h-11 w-11 rounded-2xl bg-accent/10 border border-accent/30 items-center justify-center">
            <Text className="text-lg">{group?.icon ?? '💪'}</Text>
          </View>
          <View className="flex-1">
            <Text
              className="text-text text-base font-semibold"
              numberOfLines={1}
            >
              {routine.name}
            </Text>
            <Text className="text-text-dim text-xs mt-0.5" numberOfLines={1}>
              {group?.name ?? 'Treino livre'} · {exercisesLabel}
              {routine.description ? ` · ${routine.description}` : ''}
            </Text>
            {fromCoach && (
              <View className="flex-row items-center gap-1 mt-1.5">
                <View className="rounded-full border border-violet/40 bg-violet/10 px-2 py-0.5 flex-row items-center gap-1">
                  <GraduationCap size={9} color={colors.violetSoft} />
                  <Text className="text-violet-soft text-[10px] font-semibold">
                    do seu professor
                  </Text>
                </View>
              </View>
            )}
          </View>
          <Pressable
            onPress={onStart}
            hitSlop={10}
            className="h-10 w-10 rounded-full bg-accent/15 border border-accent/40 items-center justify-center active:opacity-70"
          >
            <Play size={16} color={colors.accent} fill={colors.accent} />
          </Pressable>
          <ChevronRight size={16} color={colors.textMuted} />
        </View>
      </Card>
    </Pressable>
  );
}

function EmptyStudentState() {
  return (
    <View className="flex-1 items-center justify-center px-8 pb-20 gap-4">
      <View className="h-16 w-16 rounded-full bg-violet/10 border border-violet/30 items-center justify-center">
        <GraduationCap size={26} color={colors.violetSoft} />
      </View>
      <Text className="text-text text-xl font-semibold text-center">
        Aguardando seu professor
      </Text>
      <Text className="text-text-dim text-sm text-center leading-relaxed">
        Seu professor ainda não criou treinos pra você. Quando ele montar o
        plano, eles aparecem aqui. Se quiser pedir algo, abre uma solicitação
        no perfil.
      </Text>
    </View>
  );
}

function EmptyState({
  onCreate,
  onGenerate,
}: {
  onCreate: () => void;
  onGenerate?: () => void;
}) {
  return (
    <View className="flex-1 items-center justify-center px-8 pb-20 gap-4">
      <View className="h-16 w-16 rounded-full bg-accent/10 border border-accent/30 items-center justify-center">
        <BookOpen size={26} color={colors.accent} />
      </View>
      <Text className="text-text text-xl font-semibold text-center">
        Nenhum treino ainda
      </Text>
      <Text className="text-text-dim text-sm text-center leading-relaxed">
        Crie treinos reutilizáveis (ex: &quot;Peito A&quot;, &quot;Cardio 30min&quot;) com
        os exercícios prescritos. No log diário você só precisa marcar qual
        fez — sem cadastrar exercício por exercício toda vez.
      </Text>
      <View className="mt-2 w-full">
        <Button
          label="Criar primeiro treino"
          onPress={onCreate}
          icon={<Activity size={18} color={colors.textInverse} />}
        />
      </View>
      {onGenerate && (
        <View className="w-full">
          <Button
            label="Gerar com IA"
            onPress={onGenerate}
            variant="secondary"
            icon={<Sparkles size={18} color={colors.violetSoft} />}
          />
        </View>
      )}
    </View>
  );
}
