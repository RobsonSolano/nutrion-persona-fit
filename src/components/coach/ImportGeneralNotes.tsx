import { Text, View } from 'react-native';
import { Card } from '@/components/ui';
import Checkbox from '@/components/ui/Checkbox';

type Props = {
  notes: string;
  copy: boolean;
  onChangeCopy: (copy: boolean) => void;
  disabled?: boolean;
};

/** Observações gerais da ficha, com a escolha de copiá-las para cada treino. */
export default function ImportGeneralNotes({ notes, copy, onChangeCopy, disabled }: Props) {
  return (
    <Card padding="md">
      <Text className="text-text-dim text-[11px] uppercase tracking-widest mb-2">
        Observações gerais da ficha
      </Text>
      <Text className="text-text text-[13px] leading-relaxed mb-3">{notes}</Text>
      <View testID="import-copiar-obs-gerais">
        <Checkbox checked={copy} onChange={(v) => !disabled && onChangeCopy(v)}>
          <Text className="text-text-dim text-[12px]">
            Copiar para a descrição de cada treino
          </Text>
        </Checkbox>
      </View>
    </Card>
  );
}
