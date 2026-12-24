import { Image, Modal, Pressable, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { ESCALA_MIN, limitarDeslocamento, limitarEscala } from '@/lib/desafioZoom';

type Props = {
  uri: string;
  onFechar: () => void;
};

/** Folga abaixo de 1× durante a pinça; ao soltar, volta. */
const ESCALA_PINCA_MIN = 0.6;

/** Foto ampliável: pinça (até 4×), arrasto com zoom e toque duplo para voltar a 1×. */
function FotoComZoom({ uri }: { uri: string }) {
  const { width, height } = useWindowDimensions();
  const escala = useSharedValue(ESCALA_MIN);
  const x = useSharedValue(0);
  const y = useSharedValue(0);

  function voltar() {
    'worklet';
    escala.value = withTiming(ESCALA_MIN);
    x.value = withTiming(0);
    y.value = withTiming(0);
  }

  /** Ao soltar: abaixo de 1× volta ao início; senão, traz a foto para dentro da tela. */
  function acomodar() {
    'worklet';
    if (escala.value <= ESCALA_MIN) {
      voltar();
      return;
    }
    x.value = withTiming(limitarDeslocamento(x.value, escala.value, width));
    y.value = withTiming(limitarDeslocamento(y.value, escala.value, height));
  }

  const pinca = Gesture.Pinch()
    .onChange((e) => {
      escala.value = limitarEscala(escala.value * e.scaleChange, ESCALA_PINCA_MIN);
    })
    .onEnd(acomodar);

  const arrasto = Gesture.Pan()
    .averageTouches(true)
    .onChange((e) => {
      x.value = limitarDeslocamento(x.value + e.changeX, escala.value, width);
      y.value = limitarDeslocamento(y.value + e.changeY, escala.value, height);
    })
    .onEnd(acomodar);

  const toqueDuplo = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      voltar();
    });

  const estilo = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: escala.value }],
  }));

  return (
    <GestureDetector gesture={Gesture.Simultaneous(pinca, arrasto, toqueDuplo)}>
      <Animated.View testID="foto-tela-cheia-zoom" style={[{ flex: 1 }, estilo]}>
        <Image source={{ uri }} resizeMode="contain" style={{ flex: 1 }} />
      </Animated.View>
    </GestureDetector>
  );
}

/** Foto do lançamento em tela cheia, sobre fundo preto. */
export default function FotoTelaCheia({ uri, onFechar }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onFechar}
    >
      {/* No Android, gesto dentro de Modal só funciona com uma raiz própria. */}
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#000000' }}>
        <FotoComZoom uri={uri} />
        <Pressable
          onPress={onFechar}
          hitSlop={8}
          testID="foto-tela-cheia-fechar"
          accessibilityRole="button"
          accessibilityLabel="Fechar"
          className="absolute right-4 h-10 w-10 items-center justify-center rounded-full active:opacity-60"
          style={{ top: insets.top + 8, backgroundColor: 'rgba(0,0,0,0.6)' }}
        >
          <X size={22} color="#FFFFFF" />
        </Pressable>
      </GestureHandlerRootView>
    </Modal>
  );
}
