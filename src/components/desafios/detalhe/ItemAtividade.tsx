import { memo } from 'react';
import { Text, View } from 'react-native';
import { Avatar } from '@/components/ui';
import { dois, valido, virgula } from '@/lib/cardioFormat';
import { colors } from '@/lib/theme';
import type { LancamentoFeed } from '@/types/desafios';

type Props = {
  item: LancamentoFeed;
  challengeId: string;
  meuUserId: string;
};

function numeros(item: LancamentoFeed): string {
  const partes: string[] = [];
  if (valido(item.distance_m) && item.distance_m > 0) {
    partes.push(`${virgula(item.distance_m / 1000, 1)} km`);
  }
  if (valido(item.duration_min) && item.duration_min > 0) partes.push(`${item.duration_min} min`);
  if (valido(item.calories) && item.calories > 0) partes.push(`${Math.round(item.calories)} kcal`);
  return partes.join(' · ');
}

function horaLocal(iso: string): string {
  const d = new Date(iso);
  return `${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

/** Um lançamento do feed. A ação "Apagar" (T12) entra aqui dentro, usando `challengeId` (já nas props) e `meuUserId`. */
function ItemAtividade({ item, meuUserId }: Props) {
  const meu = item.user_id === meuUserId;
  const nums = numeros(item);
  return (
    <View
      testID={`atividade-${item.entry_id}`}
      className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface px-3 py-2.5"
    >
      <Avatar url={item.avatar_url} name={item.full_name} size={40} accent={meu ? 'green' : 'violet'} />
      <View className="flex-1">
        <View className="flex-row items-center gap-1.5">
          <Text className="text-text font-bold text-sm flex-shrink" numberOfLines={1}>
            {item.activity_label}
          </Text>
          {item.is_outro && (
            <View
              className="rounded-full px-2 py-0.5"
              style={{ backgroundColor: 'rgba(139,92,246,0.18)' }}
            >
              <Text className="text-[10px] font-bold" style={{ color: colors.violetSoft }}>
                LIVRE
              </Text>
            </View>
          )}
        </View>
        {!!item.title && (
          <Text className="text-text-dim text-xs" numberOfLines={1}>
            {item.title}
          </Text>
        )}
        {!!nums && <Text className="text-text-dim text-xs">{nums}</Text>}
        <View className="flex-row items-center gap-2 mt-1">
          <Text className="text-text text-xs flex-shrink" numberOfLines={1}>
            {meu ? 'Você' : item.full_name ?? 'Participante'}
          </Text>
          <Text className="text-text-muted text-xs ml-auto">{horaLocal(item.occurred_at)}</Text>
        </View>
      </View>
      <View
        className="rounded-full px-2.5 py-1"
        style={{ backgroundColor: 'rgba(57,255,20,0.14)' }}
      >
        <Text className="text-xs font-bold" style={{ color: colors.accent }}>
          +{item.points_raw} pts
        </Text>
      </View>
    </View>
  );
}

export default memo(ItemAtividade);
