import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Camera, Image as ImageIcon } from 'lucide-react-native';
import { SeloVerificandoFoto } from '@/components/desafios/SeletorCapa';
import { Button } from '@/components/ui';
import type { OrigemFoto } from '@/hooks/useFotoLancamento';
import { colors } from '@/lib/theme';

type Props = {
  preparando: boolean;
  verificando: boolean;
  onEscolher: (origem: OrigemFoto) => void;
  onCancelar: () => void;
};

/** Primeiro passo do lançamento: sem foto não há formulário (DS-60). */
export default function EscolhaFotoLancamento({
  preparando,
  verificando,
  onEscolher,
  onCancelar,
}: Props) {
  const ocupada = preparando || verificando;
  return (
    <View style={{ gap: 16 }}>
      <View style={{ gap: 6 }}>
        <Text className="text-text text-xl font-bold">Foto do lançamento</Text>
        <Text className="text-text-dim text-sm">
          Tire uma foto ou escolha da galeria. Quem está no desafio vai ver.
        </Text>
      </View>

      <View className="flex-row" style={{ gap: 10 }}>
        <View className="flex-1">
          <Button
            testID="lancar-foto-camera"
            label="Câmera"
            size="lg"
            icon={<Camera size={20} color={ocupada ? colors.textMuted : colors.textInverse} />}
            disabled={ocupada}
            onPress={() => onEscolher('camera')}
          />
        </View>
        <View className="flex-1">
          <Button
            testID="lancar-foto-galeria"
            label="Galeria"
            variant="secondary"
            size="lg"
            icon={<ImageIcon size={20} color={ocupada ? colors.textMuted : colors.text} />}
            disabled={ocupada}
            onPress={() => onEscolher('galeria')}
          />
        </View>
      </View>

      {/* Altura fixa: o aviso aparece sem empurrar o "Cancelar". */}
      <View className="h-10 items-center justify-center">
        {verificando ? (
          <SeloVerificandoFoto testID="lancar-foto-verificando" />
        ) : (
          preparando && <ActivityIndicator color={colors.accent} />
        )}
      </View>

      <Pressable
        testID="lancar-foto-cancelar"
        accessibilityRole="button"
        hitSlop={8}
        onPress={onCancelar}
        className="self-center active:opacity-60"
      >
        <Text className="text-accent text-sm font-semibold">Cancelar</Text>
      </Pressable>
    </View>
  );
}
