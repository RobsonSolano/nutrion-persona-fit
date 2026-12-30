import { Text, View } from 'react-native';
import { Card } from '@/components/ui';
import { linhasRegras } from '@/lib/desafioRegrasTexto';
import type { DesafioDetalhe } from '@/types/desafios';

export default function AbaRegras({ desafio }: { desafio: DesafioDetalhe }) {
  const { linhas, atividades } = linhasRegras(desafio);
  return (
    <View className="gap-3" testID="desafio-regras">
      {!!desafio.description && (
        <Card padding="sm">
          <Text className="text-text-dim text-sm leading-relaxed">{desafio.description}</Text>
        </Card>
      )}
      <Card padding="sm">
        <Text className="text-text-muted text-[11px] font-bold uppercase tracking-widest mb-2">
          Regras do desafio
        </Text>
        <View className="gap-2">
          {linhas.map((l) => (
            <Text key={l.chave} className="text-text text-sm" testID={`desafio-regra-${l.chave}`}>
              {l.texto}
            </Text>
          ))}
        </View>
      </Card>
      {atividades.length > 0 && (
        <Card padding="sm">
          <Text className="text-text-muted text-[11px] font-bold uppercase tracking-widest mb-2">
            Pontos por atividade
          </Text>
          <View className="gap-2">
            {atividades.map((a) => (
              <View key={a.rotulo} className="flex-row justify-between">
                <Text className="text-text text-sm">{a.rotulo}</Text>
                <Text className="text-text-dim text-sm">{a.texto}</Text>
              </View>
            ))}
          </View>
        </Card>
      )}
      <Text className="text-text-muted text-xs text-center">Organizador: {desafio.owner_name}</Text>
    </View>
  );
}
