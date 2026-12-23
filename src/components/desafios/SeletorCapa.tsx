import { ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Image as ImageIcon } from 'lucide-react-native';
import CapaDesafio from '@/components/desafios/CapaDesafio';
import { CAPAS, rotuloCapa, type CapaPreset } from '@/lib/desafioCapas';
import { colors } from '@/lib/theme';

type Props = {
  /** Prefixo dos testIDs: `<prefixo>-capa-<preset>` e `<prefixo>-capa-foto`. */
  prefixo: 'desafio' | 'ajustes';
  preset: CapaPreset;
  /** A capa em uso é uma foto: nenhuma miniatura fica marcada. */
  fotoSelecionada: boolean;
  onPreset: (preset: CapaPreset) => void;
  onFoto: () => void;
  /** Foto sendo preparada ou verificada. */
  ocupado?: boolean;
  desabilitado?: boolean;
};

function Opcao({
  ativa,
  rotulo,
  testID,
  desabilitada,
  onPress,
  children,
}: {
  ativa: boolean;
  rotulo: string;
  testID: string;
  desabilitada?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      accessibilityState={{ selected: ativa, disabled: desabilitada }}
      disabled={desabilitada}
      onPress={onPress}
      className="flex-1 active:opacity-80"
      style={{
        borderRadius: 14,
        borderWidth: 2,
        borderColor: ativa ? colors.accent : 'transparent',
        padding: 2,
      }}
    >
      {children}
    </Pressable>
  );
}

/** Selo sobre a prévia da capa enquanto o filtro olha a foto. */
export function SeloVerificandoFoto({ testID }: { testID: string }) {
  return (
    <View testID={testID} pointerEvents="none" className="absolute inset-0 items-center justify-center">
      <View
        className="flex-row items-center rounded-full bg-surface border border-border px-3 py-1.5"
        style={{ gap: 8 }}
      >
        <ActivityIndicator size="small" color={colors.accent} />
        <Text className="text-text text-xs font-semibold">Verificando foto…</Text>
      </View>
    </View>
  );
}

/** Linha da capa: as 3 prontas e o chip "Foto". Controlado. */
export default function SeletorCapa({
  prefixo,
  preset,
  fotoSelecionada,
  onPreset,
  onFoto,
  ocupado,
  desabilitado,
}: Props) {
  return (
    <View className="flex-row" style={{ gap: 10 }}>
      {CAPAS.map((c: CapaPreset) => (
        <Opcao
          key={c}
          testID={`${prefixo}-capa-${c}`}
          rotulo={rotuloCapa(c)}
          ativa={!fotoSelecionada && c === preset}
          desabilitada={desabilitado}
          onPress={() => onPreset(c)}
        >
          <CapaDesafio preset={c} altura={44} raio={11} mostrarIcone={false} />
        </Opcao>
      ))}
      <Opcao
        testID={`${prefixo}-capa-foto`}
        rotulo="Foto"
        ativa={fotoSelecionada}
        desabilitada={desabilitado || ocupado}
        onPress={onFoto}
      >
        <View
          className="flex-row items-center justify-center bg-surface-raised border border-border"
          style={{ height: 44, borderRadius: 11, gap: 6 }}
        >
          {ocupado ? (
            <ActivityIndicator size="small" color={colors.accent} />
          ) : (
            <ImageIcon size={16} color={colors.textDim} />
          )}
          <Text className="text-text-dim text-xs font-semibold">Foto</Text>
        </View>
      </Opcao>
    </View>
  );
}
