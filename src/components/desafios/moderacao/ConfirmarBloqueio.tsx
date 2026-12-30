import { useAlert } from '@/components/GlobalAlertProvider';
import { ConfirmModal } from '@/components/ui';
import { useBloquear } from '@/hooks/useModeracaoDesafio';
import { captureError } from '@/lib/sentry';

type Props = {
  visible: boolean;
  onClose: () => void;
  userId: string;
  nome: string | null;
  onBloqueado: () => void;
};

export default function ConfirmarBloqueio({ visible, onClose, userId, nome, onBloqueado }: Props) {
  const alert = useAlert();
  const bloquear = useBloquear();

  async function confirmar() {
    try {
      await bloquear.mutateAsync(userId);
      onClose();
      onBloqueado();
    } catch (e) {
      onClose();
      captureError(e, { tela: 'desafio-bloquear' });
      alert.showError(e);
    }
  }

  return (
    <ConfirmModal
      visible={visible}
      onClose={onClose}
      dismissable={!bloquear.isPending}
      title={`Bloquear ${nome?.trim() || 'essa pessoa'}?`}
      message="Você deixa de ver os lançamentos dessa pessoa em todos os desafios. No ranking, ela aparece só com nome e pontos. Para desfazer, vá em Ajustes do desafio > Pessoas bloqueadas."
      actions={[
        { label: 'Bloquear', variant: 'danger', onPress: confirmar, loading: bloquear.isPending },
        { label: 'Cancelar', variant: 'ghost', onPress: onClose, disabled: bloquear.isPending },
      ]}
    />
  );
}
