import { Text, View } from 'react-native';
import { ShieldCheck } from 'lucide-react-native';
import ConfirmModal from '@/components/ui/ConfirmModal';
import { colors } from '@/lib/theme';

type Props = {
  visivel: boolean;
  carregando?: boolean;
  onAceitar: () => void | Promise<void>;
  onFechar: () => void;
};

const PONTOS = [
  'Trate todo mundo com respeito.',
  'Tolerância zero a conteúdo ofensivo, nudez e assédio.',
  'Quem desrespeitar pode ser denunciado, removido e banido do desafio.',
];

export default function TermosConvivenciaModal({
  visivel,
  carregando = false,
  onAceitar,
  onFechar,
}: Props) {
  return (
    <ConfirmModal
      visible={visivel}
      onClose={onFechar}
      dismissable={!carregando}
      title="Regras de convivência"
      icon={<ShieldCheck size={26} color={colors.accent} />}
      message="Para criar ou entrar em um desafio, combine com estas regras:"
      content={
        <View className="w-full mt-4 gap-3">
          {PONTOS.map((t) => (
            <View key={t} className="flex-row gap-2">
              <Text className="text-accent text-sm">•</Text>
              <Text className="text-text text-sm flex-1 leading-relaxed">{t}</Text>
            </View>
          ))}
        </View>
      }
      actions={[
        {
          label: 'Aceito as regras',
          variant: 'primary',
          loading: carregando,
          disabled: carregando,
          onPress: onAceitar,
        },
        {
          label: 'Agora não',
          variant: 'ghost',
          disabled: carregando,
          onPress: onFechar,
        },
      ]}
    />
  );
}
