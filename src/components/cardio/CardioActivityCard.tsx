import { Pressable, Text, View } from 'react-native';
import { Activity } from 'lucide-react-native';
import { Card } from '@/components/ui';
import { colors } from '@/lib/theme';
import { rotuloModalidade } from '@/lib/cardioActivity';
import { quandoFoi, resumoCardio } from '@/lib/cardioFormat';
import MiniRota from './MiniRota';
import type { CardioExibivel } from './types';

type Props = {
  cardio: CardioExibivel;
  onPress?: () => void;
  agora?: Date;
  testID?: string;
};

export default function CardioActivityCard({ cardio, onPress, agora, testID }: Props) {
  const gps = cardio.source === 'gps';
  const temRota = gps && !!cardio.route_polyline;
  const resumo = resumoCardio(cardio);
  const inicio = new Date(cardio.started_at);
  const quando = Number.isNaN(inicio.getTime())
    ? ''
    : quandoFoi(inicio, agora ?? new Date());

  const conteudo = (
    <Card padding="md">
      <View className="flex-row items-center gap-3">
        {temRota ? (
          <MiniRota polyline={cardio.route_polyline as string} size={44} />
        ) : (
          <View className="h-11 w-11 rounded-2xl bg-info/10 border border-info/30 items-center justify-center">
            <Activity size={20} color={colors.info} />
          </View>
        )}
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <Text className="text-text text-base font-semibold shrink" numberOfLines={1}>
              {rotuloModalidade(cardio.activity_type)}
            </Text>
            <View
              className={`rounded-full border px-2 py-0.5 ${
                gps ? 'border-accent/40 bg-accent/10' : 'border-info/40 bg-info/10'
              }`}
            >
              <Text
                className={`text-[10px] font-semibold ${gps ? 'text-accent' : 'text-info'}`}
              >
                {gps ? 'GPS' : 'MANUAL'}
              </Text>
            </View>
          </View>
          {resumo !== '' && (
            <Text className="text-text-dim text-xs mt-0.5" numberOfLines={1}>
              {resumo}
            </Text>
          )}
        </View>
        {quando !== '' && (
          <Text className="text-text-muted text-xs">{quando}</Text>
        )}
      </View>
    </Card>
  );

  if (!onPress) return <View testID={testID}>{conteudo}</View>;
  return (
    <Pressable
      onPress={onPress}
      className="active:opacity-80"
      testID={testID}
      accessibilityRole="button"
    >
      {conteudo}
    </Pressable>
  );
}
