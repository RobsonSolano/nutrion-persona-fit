import { Text, View } from 'react-native';
import { Trophy } from 'lucide-react-native';
import { Button } from '@/components/ui';
import { colors } from '@/lib/theme';

type Props = {
  onCriar: () => void;
  onEntrar: () => void;
};

/** Estado vazio da aba Desafios: explica o recurso e oferece criar ou entrar com código. */
export default function DesafiosVazio({ onCriar, onEntrar }: Props) {
  return (
    <View testID="desafios-vazio" className="items-center px-6 pt-10">
      <View className="h-16 w-16 items-center justify-center rounded-3xl border border-accent/30 bg-accent/10">
        <Trophy size={30} color={colors.accent} />
      </View>
      <Text className="text-text mt-4 text-xl font-bold">Desafios</Text>
      <Text className="text-text-dim mt-2 text-center text-sm leading-5">
        Crie um desafio com amigos, lancem as atividades e disputem o ranking.
      </Text>
      <View className="mt-6 w-full gap-3">
        <Button label="Criar desafio" onPress={onCriar} fullWidth testID="desafios-vazio-criar" />
        <Button
          label="Entrar com código"
          variant="secondary"
          onPress={onEntrar}
          fullWidth
          testID="desafios-vazio-entrar"
        />
      </View>
    </View>
  );
}
