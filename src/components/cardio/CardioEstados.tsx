import type { ReactNode } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Activity } from 'lucide-react-native';
import { Button, Card } from '@/components/ui';
import { friendlyMessage } from '@/lib/friendlyError';
import { colors } from '@/lib/theme';

export function CardioCarregando({ testID }: { testID?: string }) {
  return (
    <View className="py-8 items-center" testID={testID}>
      <ActivityIndicator color={colors.accent} />
    </View>
  );
}

export function CardioErro({
  erro,
  onRetry,
  testID,
}: {
  erro: unknown;
  onRetry: () => void;
  testID?: string;
}) {
  return (
    <Card padding="md">
      <View className="items-center gap-3 py-6" testID={testID}>
        <Text className="text-text text-sm font-semibold">Não deu para carregar</Text>
        <Text className="text-text-muted text-xs text-center px-4 leading-relaxed">
          {friendlyMessage(erro)}
        </Text>
        <Button label="Tentar de novo" variant="secondary" onPress={onRetry} />
      </View>
    </Card>
  );
}

export function CardioVazio({
  titulo,
  texto,
  testID,
  children,
}: {
  titulo: string;
  texto: string;
  testID?: string;
  children?: ReactNode;
}) {
  return (
    <Card padding="md">
      <View className="items-center gap-2 py-8" testID={testID}>
        <View className="h-12 w-12 rounded-2xl bg-info/10 border border-info/30 items-center justify-center">
          <Activity size={20} color={colors.info} />
        </View>
        <Text className="text-text text-sm font-semibold">{titulo}</Text>
        <Text className="text-text-muted text-xs text-center px-4 leading-relaxed">{texto}</Text>
        {children}
      </View>
    </Card>
  );
}
