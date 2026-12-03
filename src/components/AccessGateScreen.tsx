import type { ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { Logo, Screen } from '@/components/ui';
import { colors } from '@/lib/theme';

/**
 * Tela cheia de acesso negado (/blocked e /suspended): logo, ícone, título,
 * parágrafos e as ações. Sem tabs nem navegação — a saída é pelas ações.
 */
export function AccessGateScreen({
  icon: Icon,
  title,
  paragraphs,
  children,
}: {
  icon: LucideIcon;
  title: string;
  paragraphs: string[];
  children: ReactNode;
}) {
  return (
    <Screen variant="hero" edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'center',
          paddingHorizontal: 24,
          paddingVertical: 40,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View className="items-center mb-8">
          <Logo size="lg" />
        </View>

        <View className="items-center mb-6">
          <View className="h-16 w-16 rounded-3xl bg-warn/10 border border-warn/40 items-center justify-center mb-5">
            <Icon size={30} color={colors.warn} />
          </View>
          <Text className="text-text text-xl font-bold text-center mb-2">{title}</Text>
          {paragraphs.map((p, i) => (
            <Text
              key={i}
              className={`text-text-dim text-sm text-center leading-relaxed ${i > 0 ? 'mt-3' : ''}`}
            >
              {p}
            </Text>
          ))}
        </View>

        {children}
      </ScrollView>
    </Screen>
  );
}
