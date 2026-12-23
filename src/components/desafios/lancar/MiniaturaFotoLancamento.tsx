import { Image, Pressable, Text, View } from 'react-native';

type Props = {
  uri: string;
  /** Ausente = a foto não pode mais ser trocada. */
  onTrocar?: () => void;
  desabilitado?: boolean;
};

/** Foto já aceita, no topo do formulário, com o link para trocar. */
export default function MiniaturaFotoLancamento({ uri, onTrocar, desabilitado }: Props) {
  return (
    <View className="flex-row items-center" style={{ gap: 14 }}>
      <View className="rounded-2xl border border-border bg-surface overflow-hidden">
        <Image
          source={{ uri }}
          accessibilityLabel="Foto do lançamento"
          resizeMode="cover"
          style={{ width: 72, height: 72 }}
        />
      </View>
      {onTrocar && (
        <Pressable
          testID="lancar-foto-trocar"
          accessibilityRole="button"
          accessibilityState={{ disabled: desabilitado }}
          hitSlop={8}
          disabled={desabilitado}
          onPress={onTrocar}
          className={desabilitado ? 'opacity-50' : 'active:opacity-60'}
        >
          <Text className="text-accent text-sm font-semibold">Trocar foto</Text>
        </Pressable>
      )}
    </View>
  );
}
