import { Image, Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';

type Props = {
  uri: string;
  onFechar: () => void;
};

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
      <View className="flex-1" style={{ backgroundColor: '#000000' }}>
        <Image source={{ uri }} resizeMode="contain" style={{ flex: 1 }} />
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
      </View>
    </Modal>
  );
}
