import { useEffect, useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { FolhaInferior } from '@/components/ui';

/** Tempo de a folha sair: o iOS não apresenta um Modal enquanto outro está fechando. */
const ESPERA_FECHAR_FOLHA_MS = 350;

export type AcaoFolha = {
  rotulo: string;
  Icone: LucideIcon;
  cor: string;
  testID: string;
  /** Chamada depois que a folha fecha: já pode abrir outro Modal. */
  onPress: () => void;
};

type Props = {
  title: string;
  visible: boolean;
  onClose: () => void;
  acoes: AcaoFolha[];
};

/** Folha inferior com uma linha (ícone e rótulo) por ação. */
export default function FolhaAcoes({ title, visible, onClose, acoes }: Props) {
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(espera.current), []);

  function escolher(acao: AcaoFolha) {
    onClose();
    clearTimeout(espera.current);
    espera.current = setTimeout(acao.onPress, ESPERA_FECHAR_FOLHA_MS);
  }

  return (
    <FolhaInferior visible={visible} onClose={onClose} title={title}>
      <View className="gap-2 px-6 pt-2 pb-4">
        {acoes.map((acao) => (
          <Pressable
            key={acao.testID}
            onPress={() => escolher(acao)}
            testID={acao.testID}
            accessibilityRole="button"
            className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface-raised px-4 py-3.5 active:opacity-70"
          >
            <acao.Icone size={18} color={acao.cor} />
            <Text className="text-sm font-semibold" style={{ color: acao.cor }}>
              {acao.rotulo}
            </Text>
          </Pressable>
        ))}
      </View>
    </FolhaInferior>
  );
}
