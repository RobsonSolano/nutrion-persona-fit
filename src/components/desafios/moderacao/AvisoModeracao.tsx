import { Text, View } from 'react-native';
import { EyeOff } from 'lucide-react-native';
import { colors } from '@/lib/theme';

/** Borda e fundo âmbar dos avisos de moderação e de data. */
export const ESTILO_AVISO = {
  borderColor: 'rgba(245,158,11,0.4)',
  backgroundColor: 'rgba(245,158,11,0.08)',
};

type Props = {
  texto: string;
  /** "aviso" é o destaque para o autor; "neutro" ocupa o lugar do conteúdo escondido. */
  tom?: 'neutro' | 'aviso';
  testID: string;
};

/** Aviso de moderação do lançamento. */
export default function AvisoModeracao({ texto, tom = 'neutro', testID }: Props) {
  if (tom === 'aviso') {
    return (
      <View
        testID={testID}
        className="rounded-2xl border px-4 py-3"
        style={ESTILO_AVISO}
      >
        <Text className="text-xs font-bold leading-relaxed" style={{ color: colors.warn }}>
          {texto}
        </Text>
      </View>
    );
  }

  return (
    <View
      testID={testID}
      className="items-center gap-2 rounded-3xl border border-border bg-surface-raised px-4 py-8"
    >
      <EyeOff size={28} color={colors.textDim} />
      <Text className="text-text-dim text-sm font-semibold italic text-center">{texto}</Text>
    </View>
  );
}
