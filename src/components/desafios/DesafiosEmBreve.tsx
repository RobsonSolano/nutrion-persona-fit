import { Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Trophy } from 'lucide-react-native';
import { Button, Screen } from '@/components/ui';
import { colors } from '@/lib/theme';

/** Deep link de convite para quem ainda não está liberado nos Desafios (DS-01). */
export default function DesafiosEmBreve() {
  const router = useRouter();
  return (
    <Screen edges={['top', 'bottom']}>
      <View
        testID="desafios-em-breve"
        className="flex-1 items-center justify-center px-8 gap-3"
      >
        <View className="h-16 w-16 rounded-full bg-accent/10 border border-accent/30 items-center justify-center">
          <Trophy size={28} color={colors.accent} />
        </View>
        <Text className="text-text text-[22px] font-bold text-center">
          Desafios chegam em breve
        </Text>
        <Text className="text-text-dim text-[14px] text-center leading-relaxed">
          Estamos liberando os Desafios aos poucos. Você será avisado quando chegar a sua vez.
        </Text>
        <View className="w-full mt-4">
          <Button
            label="Voltar"
            variant="secondary"
            fullWidth
            testID="desafios-em-breve-voltar"
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace('/(tabs)' as Href)
            }
          />
        </View>
      </View>
    </Screen>
  );
}
