import { Text, View } from 'react-native';
import { Card } from '@/components/ui';
import { linhasSobreAFoto } from '@/lib/desafioDetalheLancamento';
import type { DetalheLancamento } from '@/types/desafios';

/** Seção "Sobre a foto": quando foi tirada, arquivo, quando foi lançada e editada. */
export default function SobreAFoto({ detalhe }: { detalhe: DetalheLancamento }) {
  return (
    <Card padding="md">
      <View testID="lancamento-sobre-foto" className="gap-1">
        <Text className="text-text font-semibold text-sm mb-1">Sobre a foto</Text>
        {linhasSobreAFoto(detalhe).map((linha) => (
          <Text key={linha} className="text-text-dim text-xs">
            {linha}
          </Text>
        ))}
      </View>
    </Card>
  );
}
