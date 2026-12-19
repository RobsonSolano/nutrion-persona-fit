import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { colors } from '@/lib/theme';

type Props = {
  titulo: string;
  subtitulo?: string;
  voltarTestID?: string;
};

/** Cabeçalho das telas de cárdio: botão voltar + título. */
export default function CardioTelaHeader({ titulo, subtitulo, voltarTestID }: Props) {
  const router = useRouter();
  return (
    <View className="flex-row items-center gap-3 px-5 py-3 border-b border-border-subtle">
      <Pressable
        onPress={() => router.back()}
        hitSlop={12}
        testID={voltarTestID}
        accessibilityLabel="Voltar"
        className="h-10 w-10 rounded-2xl bg-surface-raised border border-border items-center justify-center active:opacity-70"
      >
        <ArrowLeft size={18} color={colors.textDim} />
      </Pressable>
      <View className="flex-1">
        <Text className="text-text font-semibold text-base" numberOfLines={1}>
          {titulo}
        </Text>
        {subtitulo ? (
          <Text className="text-text-muted text-[11px]">{subtitulo}</Text>
        ) : null}
      </View>
    </View>
  );
}
