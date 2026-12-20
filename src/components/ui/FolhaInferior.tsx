import type { ReactNode } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { colors } from '@/lib/theme';

type Props = {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  testID?: string;
  closeTestID?: string;
  children: ReactNode;
};

/** Folha inferior (bottom sheet): presa ao rodapé, cantos de cima arredondados, fundo escuro que fecha ao toque. */
export default function FolhaInferior({
  visible,
  onClose,
  title,
  subtitle,
  testID,
  closeTestID,
  children,
}: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable
        onPress={onClose}
        style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' }}
      >
        <Pressable
          onPress={() => {}}
          className="rounded-t-3xl border border-b-0 border-border bg-surface overflow-hidden"
          style={{ maxHeight: '90%', paddingBottom: insets.bottom }}
          testID={testID}
        >
          <View className="items-center pt-2.5">
            <View className="h-1 w-10 rounded-full bg-border" />
          </View>
          <View className="px-6 pt-4 pb-2">
            <View className="flex-row items-center justify-between mb-1 gap-3">
              <Text className="text-text text-lg font-bold flex-1">{title}</Text>
              <Pressable
                onPress={onClose}
                hitSlop={12}
                testID={closeTestID}
                className="h-8 w-8 rounded-2xl bg-surface-muted border border-border items-center justify-center active:opacity-70"
              >
                <X size={14} color={colors.textDim} />
              </Pressable>
            </View>
            {subtitle ? (
              <Text className="text-text-dim text-sm leading-relaxed">{subtitle}</Text>
            ) : null}
          </View>
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
