import { Text, View } from 'react-native';
import type { BarraParcial } from '@/lib/cardioResumo';

type Props = {
  barras: BarraParcial[];
  testID?: string;
};

/** Parciais por km em barras: a mais rápida em verde e com a barra cheia. */
export default function ParciaisBarras({ barras, testID }: Props) {
  if (barras.length === 0) return null;
  return (
    <View testID={testID} className="gap-2">
      {barras.map((b, i) => (
        <View key={`${b.rotulo}-${i}`} className="flex-row items-center gap-3">
          <Text className="text-text-dim text-xs w-12">{b.rotulo}</Text>
          <View className="flex-1 h-2.5 rounded-full bg-surface-muted overflow-hidden">
            <View
              className={`h-full rounded-full ${b.melhor ? 'bg-accent' : 'bg-text-muted'}`}
              style={{ width: `${Math.round(b.proporcao * 100)}%` }}
            />
          </View>
          <Text
            className={`text-xs w-16 text-right ${b.melhor ? 'text-accent font-bold' : 'text-text font-semibold'}`}
          >
            {b.valor}
          </Text>
        </View>
      ))}
    </View>
  );
}
