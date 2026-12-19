import type { ReactNode } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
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

/** Modal central: fundo escuro (toque fecha), cartão com título e botão X. */
export default function ModalCentral({
  visible,
  onClose,
  title,
  subtitle,
  testID,
  closeTestID,
  children,
}: Props) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable
        onPress={onClose}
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
          testID={testID}
        >
          <View className="px-6 pt-6 pb-2">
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
