import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

/** Cartão de opção dos modais de escolha (ícone com cor de destaque, título,
 *  descrição e selo opcional). */
export default function ChoiceCard({
  icon,
  accent,
  title,
  description,
  onPress,
  badge,
}: {
  icon: ReactNode;
  accent: string;
  title: string;
  description: string;
  onPress: () => void;
  badge?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      className="rounded-2xl border border-border bg-surface-muted px-4 py-3.5 active:opacity-70"
    >
      <View className="flex-row items-start gap-3">
        <View
          className="h-12 w-12 rounded-2xl items-center justify-center border"
          style={{
            backgroundColor: `${accent}15`,
            borderColor: `${accent}40`,
          }}
        >
          {icon}
        </View>
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <Text className="text-text text-base font-semibold">{title}</Text>
            {badge && (
              <View
                className="rounded-full px-2 py-0.5 border"
                style={{
                  backgroundColor: `${accent}15`,
                  borderColor: `${accent}50`,
                }}
              >
                <Text
                  className="text-[10px] font-bold uppercase tracking-widest"
                  style={{ color: accent }}
                >
                  {badge}
                </Text>
              </View>
            )}
          </View>
          <Text className="text-text-dim text-[12px] mt-1 leading-relaxed">
            {description}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}
