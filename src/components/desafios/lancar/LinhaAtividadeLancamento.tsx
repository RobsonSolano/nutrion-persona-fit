import { Pressable, Text, View } from 'react-native';
import { Trash2 } from 'lucide-react-native';
import SeloLivre from '@/components/desafios/SeloLivre';
import { ehOutro } from '@/lib/challengeLancamento';
import { resumoAtividade } from '@/lib/desafioAtividadeForm';
import type { AtividadeRascunho } from '@/lib/desafioCheckin';
import { colors } from '@/lib/theme';

type Props = {
  a: AtividadeRascunho;
  onEditar: () => void;
  onRemover: () => void;
};

/** Atividade já adicionada ao lançamento: toque edita, lixeira remove. */
export default function LinhaAtividadeLancamento({ a, onEditar, onRemover }: Props) {
  const outro = ehOutro(a.atividade);
  const nome = outro ? a.nomeOutro : a.atividade.label;

  return (
    <View className="flex-row items-center rounded-2xl border border-border bg-surface">
      <Pressable
        onPress={onEditar}
        accessibilityRole="button"
        accessibilityHint="Editar atividade"
        testID={`lancamento-atividade-${a.uid}`}
        className="flex-1 px-4 py-3 active:opacity-70"
      >
        <View className="flex-row items-center gap-2">
          <Text className="text-text text-sm font-semibold shrink" numberOfLines={1}>
            {nome}
          </Text>
          {outro && <SeloLivre />}
        </View>
        <Text className="text-text-muted text-xs mt-0.5">{resumoAtividade(a)}</Text>
      </Pressable>
      <Pressable
        onPress={onRemover}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={`Remover ${nome}`}
        testID={`lancamento-atividade-remover-${a.uid}`}
        className="px-4 py-3 active:opacity-60"
      >
        <Trash2 size={16} color={colors.danger} />
      </Pressable>
    </View>
  );
}
