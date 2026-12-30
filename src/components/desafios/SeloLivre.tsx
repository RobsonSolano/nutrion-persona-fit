import { Text, View } from 'react-native';
import { colors } from '@/lib/theme';

/** Selo "LIVRE" das atividades do tipo Outro. */
export default function SeloLivre() {
  return (
    <View className="rounded-full px-2 py-0.5" style={{ backgroundColor: 'rgba(139,92,246,0.18)' }}>
      <Text className="text-[10px] font-bold" style={{ color: colors.violetSoft }}>
        LIVRE
      </Text>
    </View>
  );
}
