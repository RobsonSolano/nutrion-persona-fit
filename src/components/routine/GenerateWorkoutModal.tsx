import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import {
  ArrowLeft,
  CalendarRange,
  Crosshair,
  Sparkles,
  X,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { ChoiceCard } from '@/components/ui';
import { colors } from '@/lib/theme';
import { WORKOUT_TARGETS } from '@/lib/workoutTargets';
import type { GenerateWorkoutRequest } from '@/services/workoutGenerator';

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Gerações que restam hoje (GN-02). null = ainda carregando. */
  remaining: number | null;
  /** Gerando: troca o conteúdo por um aviso de espera e trava o fechar. */
  loading: boolean;
  onPick: (req: GenerateWorkoutRequest) => void;
};

/** "Gerar novo treino" (GN-02): treino completo ou alvo específico. */
export default function GenerateWorkoutModal({
  visible,
  onClose,
  remaining,
  loading,
  onPick,
}: Props) {
  const [step, setStep] = useState<'choose' | 'targets'>('choose');

  useEffect(() => {
    if (visible) setStep('choose');
  }, [visible]);

  const close = () => {
    if (!loading) onClose();
  };

  const pick = (req: GenerateWorkoutRequest) => {
    void Haptics.selectionAsync();
    onPick(req);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={close}
      statusBarTranslucent
    >
      <Pressable
        onPress={close}
        style={{
          flex: 1,
          backgroundColor: 'rgba(0,0,0,0.65)',
          justifyContent: 'center',
          paddingHorizontal: 24,
          paddingVertical: 48,
        }}
      >
        <Pressable
          onPress={() => {}}
          className="rounded-3xl border border-border bg-surface overflow-hidden"
          style={{ maxHeight: '100%' }}
        >
          {loading ? (
            <View className="px-6 py-10 items-center gap-4">
              <ActivityIndicator color={colors.accent} size="large" />
              <Text className="text-text text-lg font-bold text-center">
                Montando seu treino…
              </Text>
              <Text className="text-text-dim text-sm text-center leading-relaxed">
                A IA está escolhendo os exercícios pelo seu objetivo. Leva uns
                segundos.
              </Text>
            </View>
          ) : (
            <>
              <View className="px-6 pt-6 pb-2">
                <View className="flex-row items-center justify-between mb-1 gap-3">
                  {step === 'targets' && (
                    <Pressable
                      onPress={() => setStep('choose')}
                      hitSlop={12}
                      className="h-8 w-8 rounded-2xl bg-surface-muted border border-border items-center justify-center active:opacity-70"
                    >
                      <ArrowLeft size={14} color={colors.textDim} />
                    </Pressable>
                  )}
                  <Text className="text-text text-lg font-bold flex-1">
                    {step === 'choose' ? 'Gerar novo treino' : 'Qual o alvo?'}
                  </Text>
                  <Pressable
                    onPress={close}
                    hitSlop={12}
                    className="h-8 w-8 rounded-2xl bg-surface-muted border border-border items-center justify-center active:opacity-70"
                  >
                    <X size={14} color={colors.textDim} />
                  </Pressable>
                </View>
                <Text className="text-text-dim text-sm leading-relaxed">
                  {step === 'choose'
                    ? 'A IA monta o treino com base no seu perfil e objetivo.'
                    : 'O treino novo entra junto com os que você já tem.'}
                </Text>
                {remaining != null && (
                  <View className="flex-row items-center gap-1.5 mt-2">
                    <Sparkles size={12} color={colors.violetSoft} />
                    <Text className="text-violet-soft text-xs font-semibold">
                      {remaining === 1
                        ? 'Resta 1 geração hoje'
                        : `Restam ${remaining} gerações hoje`}
                    </Text>
                  </View>
                )}
              </View>

              {step === 'choose' ? (
                <View className="px-5 pt-4 pb-5 gap-3">
                  <ChoiceCard
                    icon={<CalendarRange size={22} color={colors.accent} />}
                    accent={colors.accent}
                    title="Treino completo"
                    description="Monta a semana inteira de novo, pelo seu objetivo e frequência. Substitui os treinos atuais."
                    onPress={() => pick({ mode: 'full' })}
                  />
                  <ChoiceCard
                    icon={<Crosshair size={22} color={colors.violetSoft} />}
                    accent={colors.violetSoft}
                    title="Alvo específico"
                    description="Um treino focado num grupo muscular ou num tipo de cárdio. Adiciona aos atuais."
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setStep('targets');
                    }}
                  />
                </View>
              ) : (
                <ScrollView
                  contentContainerStyle={{ padding: 20, paddingTop: 16 }}
                  showsVerticalScrollIndicator={false}
                >
                  <View className="flex-row flex-wrap" style={{ gap: 10 }}>
                    {WORKOUT_TARGETS.map((t) => (
                      <Pressable
                        key={t.id}
                        onPress={() => pick({ mode: 'target', target: t.id })}
                        className="rounded-2xl border border-border bg-surface-muted px-3 py-3 active:opacity-70"
                        style={{ width: '48%' }}
                      >
                        <Text className="text-xl">{t.emoji}</Text>
                        <Text
                          className="text-text text-sm font-semibold mt-1"
                          numberOfLines={1}
                        >
                          {t.label}
                        </Text>
                        <Text
                          className="text-text-dim text-[11px] mt-0.5"
                          numberOfLines={1}
                        >
                          {t.hint}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </ScrollView>
              )}
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
