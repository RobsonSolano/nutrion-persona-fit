import { Platform, Text, View } from 'react-native';
import { BatteryWarning } from 'lucide-react-native';
import { Button } from '@/components/ui';
import { colors } from '@/lib/theme';
import { abrirAjustes } from '@/services/cardioPermissao';

type Props = {
  texto: string;
  /** Mostra "Entendi" (ao lado de "Ajustar bateria" no Android): dica que some depois de vista. */
  onEntendi?: () => void;
  testID?: string;
  /** Margem lateral própria (telas sem padding). Padrão: true. */
  comMargem?: boolean;
};

/**
 * Aviso de GPS cortado pelo celular (economia de bateria com a tela bloqueada, comum em
 * Samsung e Xiaomi). No Android, o botão abre os ajustes do app, onde fica Bateria → Sem
 * restrições; no iOS esse caminho não existe, então fica só o texto (e "Entendi", se houver).
 */
export default function AvisoGpsBateria({ texto, onEntendi, testID, comMargem = true }: Props) {
  const android = Platform.OS === 'android';
  const ajustar = () => {
    onEntendi?.();
    void abrirAjustes();
  };
  return (
    <View
      testID={testID}
      className={`${comMargem ? 'mx-5 ' : ''}rounded-2xl border border-warn/40 bg-warn/10 p-3 gap-2`}
    >
      <View className="flex-row gap-2">
        <BatteryWarning size={18} color={colors.warn} />
        <Text className="flex-1 text-text text-[13px] leading-snug">{texto}</Text>
      </View>
      {android ? (
        <Text className="text-text-muted text-[12px] leading-snug">
          Nos ajustes do app, toque em Bateria e escolha Sem restrições. Se puder, desligue a economia de
          energia durante a atividade.
        </Text>
      ) : null}
      {android || onEntendi ? (
        <View className="flex-row gap-2">
          {android ? (
            <View className="flex-1">
              <Button label="Ajustar bateria" size="sm" variant="secondary" onPress={ajustar} fullWidth />
            </View>
          ) : null}
          {onEntendi ? (
            <View className="flex-1">
              <Button label="Entendi" size="sm" variant="ghost" onPress={onEntendi} fullWidth />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
