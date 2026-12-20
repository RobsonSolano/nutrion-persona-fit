import { Pressable, Text, View } from 'react-native';
import { useCardioPendentes, useTentarEnviarFila } from '@/hooks/useCardioEnvio';

/** Linha "N cárdios aguardando envio" com "Tentar agora"; some quando a fila está vazia. */
export default function CardioPendentesLinha() {
  const total = useCardioPendentes().data ?? 0;
  const { tentar, tentando } = useTentarEnviarFila();
  if (total <= 0) return null;
  return (
    <View
      testID="cardio-pendentes"
      className="flex-row items-center justify-between rounded-xl border border-border bg-surface-muted px-4 py-2.5"
    >
      <Text className="text-text-dim text-xs flex-1">
        {total === 1 ? '1 cárdio aguardando envio' : `${total} cárdios aguardando envio`}
      </Text>
      <Pressable
        onPress={tentar}
        disabled={tentando}
        hitSlop={10}
        testID="cardio-pendentes-tentar"
        className="active:opacity-70"
      >
        <Text className="text-accent text-xs font-semibold">
          {tentando ? 'Enviando…' : 'Tentar agora'}
        </Text>
      </Pressable>
    </View>
  );
}
