import { Modal, Pressable, Text, View } from 'react-native';
import { ChoiceCard } from '@/components/ui';
import { Pencil, Sparkles, X } from 'lucide-react-native';
import { colors } from '@/lib/theme';

type Props = {
  visible: boolean;
  destination: 'aluno' | 'template';
  onClose: () => void;
  onCreateFromScratch: () => void;
  onImportViaAi: () => void;
};

export default function CreateRoutineChoiceModal({
  visible,
  destination,
  onClose,
  onCreateFromScratch,
  onImportViaAi,
}: Props) {
  const targetLabel =
    destination === 'aluno' ? 'pra esse aluno' : 'na biblioteca';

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
        }}
      >
        <Pressable
          onPress={() => {}}
          className="rounded-3xl border border-border bg-surface overflow-hidden"
        >
          <View className="px-6 pt-6 pb-2">
            <View className="flex-row items-center justify-between mb-1">
              <Text className="text-text text-lg font-bold">
                Como criar o treino?
              </Text>
              <Pressable
                onPress={onClose}
                hitSlop={12}
                className="h-8 w-8 rounded-2xl bg-surface-muted border border-border items-center justify-center active:opacity-70"
              >
                <X size={14} color={colors.textDim} />
              </Pressable>
            </View>
            <Text className="text-text-dim text-sm leading-relaxed">
              Escolha como quer adicionar esse treino {targetLabel}.
            </Text>
          </View>

          <View className="px-5 pt-4 pb-5 gap-3">
            <ChoiceCard
              icon={<Pencil size={22} color={colors.accent} />}
              accent={colors.accent}
              title="Criar do zero"
              description="Monte o treino selecionando exercícios da base."
              onPress={() => {
                onClose();
                onCreateFromScratch();
              }}
            />
            <ChoiceCard
              icon={<Sparkles size={22} color={colors.violetSoft} />}
              accent={colors.violetSoft}
              title="Importar via IA"
              description="Envie fotos da ficha ou cole a descrição. A IA monta o treino e você revisa antes de salvar."
              onPress={() => {
                onClose();
                onImportViaAi();
              }}
              badge="Novo"
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
