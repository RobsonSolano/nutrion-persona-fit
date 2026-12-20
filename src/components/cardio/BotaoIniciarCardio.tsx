import { Pressable, Text, View } from 'react-native';
import { Activity } from 'lucide-react-native';
import { useCardioLiberado } from '@/hooks/useCardioLiberado';
import { estadoBotaoCardio } from '@/lib/cardioLiberacao';
import { colors } from '@/lib/theme';

/** Botão "Iniciar cárdio" da aba Treino; vira "Em breve" enquanto a flag não libera (CA-30). */
export default function BotaoIniciarCardio({ onPress }: { onPress: () => void }) {
  const estado = estadoBotaoCardio(useCardioLiberado());
  if (estado === 'carregando') return null;
  if (estado === 'liberado') {
    return (
      <Pressable
        onPress={onPress}
        testID="iniciar-cardio"
        className="flex-row items-center justify-center gap-2 rounded-2xl border border-accent/40 bg-accent/10 py-3 active:opacity-70"
      >
        <Activity size={18} color={colors.accent} />
        <Text className="text-accent text-sm font-bold">Iniciar cárdio</Text>
      </Pressable>
    );
  }
  return (
    <View
      testID="cardio-em-breve"
      accessibilityRole="button"
      accessibilityState={{ disabled: true }}
      accessibilityLabel="Iniciar cárdio, em breve"
      className="flex-row items-center justify-center gap-2 rounded-2xl border border-border bg-surface py-3 opacity-60"
    >
      <Activity size={18} color={colors.textMuted} />
      <Text className="text-text-muted text-sm font-bold">Iniciar cárdio</Text>
      <View className="rounded-full bg-accent/15 px-2 py-0.5">
        <Text className="text-accent text-[11px] font-bold">Em breve</Text>
      </View>
    </View>
  );
}
