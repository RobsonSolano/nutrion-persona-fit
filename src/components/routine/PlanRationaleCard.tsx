import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChevronDown, ChevronUp, Lightbulb } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { Card, MarkdownText } from '@/components/ui';
import { colors } from '@/lib/theme';
import { rationalePreview } from '@/lib/planRationale';

/**
 * "Por que esse plano" (spec .specs/features/2026-12-03-por-que-esse-plano):
 * a explicação que a IA escreveu ao gerar o plano. Fechado mostra uma linha;
 * aberto, o texto completo.
 */
export function PlanRationaleCard({
  rationale,
  generatedAt,
}: {
  rationale: string;
  generatedAt: string | null;
}) {
  const [aberto, setAberto] = useState(false);
  const data = generatedAt
    ? new Date(generatedAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
    : null;
  const Chevron = aberto ? ChevronUp : ChevronDown;

  return (
    <Pressable
      onPress={() => {
        void Haptics.selectionAsync();
        setAberto((v) => !v);
      }}
      accessibilityRole="button"
      accessibilityState={{ expanded: aberto }}
      accessibilityLabel="Por que esse plano"
      className="active:opacity-80"
    >
      <Card padding="md" accent="violet">
        <View className="flex-row items-center gap-3">
          <View className="h-9 w-9 rounded-xl bg-violet/10 border border-violet/30 items-center justify-center">
            <Lightbulb size={16} color={colors.violetSoft} />
          </View>
          <View className="flex-1">
            <Text className="text-text text-sm font-semibold">Por que esse plano</Text>
            {data && (
              <Text className="text-text-dim text-[11px]">plano gerado em {data}</Text>
            )}
          </View>
          <Chevron size={16} color={colors.textMuted} />
        </View>
        {aberto ? (
          <View className="mt-2">
            <MarkdownText value={rationale} textColor={colors.textDim} fontSize={13} />
          </View>
        ) : (
          <Text className="text-text-dim text-xs mt-2" numberOfLines={2}>
            {rationalePreview(rationale)}
          </Text>
        )}
      </Card>
    </Pressable>
  );
}
