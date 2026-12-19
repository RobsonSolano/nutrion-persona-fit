import { useRef } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';
import { Square } from 'lucide-react-native';
import { colors } from '@/lib/theme';

const TAMANHO = 64; // h-16 / w-16

type Props = {
  onConcluir: () => void;
  /** Soltou antes de completar. */
  onSoltouCedo?: () => void;
  duracaoMs?: number;
  testID?: string;
};

/** Botão quadrado que só dispara depois de segurar (evita toque acidental no bolso). */
export default function BotaoSegurar({
  onConcluir,
  onSoltouCedo,
  duracaoMs = 900,
  testID,
}: Props) {
  const progresso = useRef(new Animated.Value(0)).current;
  const concluiu = useRef(false);

  const comecar = () => {
    concluiu.current = false;
    progresso.setValue(0);
    Animated.timing(progresso, {
      toValue: 1,
      duration: duracaoMs,
      easing: Easing.linear,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !concluiu.current) {
        concluiu.current = true;
        onConcluir();
      }
    });
  };

  const soltar = () => {
    if (concluiu.current) return;
    progresso.stopAnimation();
    progresso.setValue(0);
    onSoltouCedo?.();
  };

  // translateY (driver nativo): a camada de preenchimento sobe de baixo para cima.
  const deslocamento = progresso.interpolate({ inputRange: [0, 1], outputRange: [TAMANHO, 0] });

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel="Parar (segure)"
      onPressIn={comecar}
      onPressOut={soltar}
      className="h-16 w-16 rounded-2xl border border-danger items-center justify-center overflow-hidden bg-surface-raised"
    >
      <Animated.View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          height: TAMANHO,
          transform: [{ translateY: deslocamento }],
          backgroundColor: 'rgba(244,63,94,0.45)',
        }}
      />
      <View pointerEvents="none">
        <Square size={20} color={colors.danger} fill={colors.danger} />
      </View>
    </Pressable>
  );
}
