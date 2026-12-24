import { useState } from 'react';
import { View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Button, ConfirmModal } from '@/components/ui';
import { useAlert } from '@/components/GlobalAlertProvider';
import { useApagarLancamento } from '@/hooks/useLancarDesafio';
import { captureError } from '@/lib/sentry';

type Props = {
  challengeId: string;
  entryId: string;
  photoPath: string | null;
  onRemovido: () => void;
};

/** "Editar" e "Remover" do próprio lançamento; a tela só monta quando o servidor deixa. */
export default function AcoesDoLancamento({ challengeId, entryId, photoPath, onRemovido }: Props) {
  const router = useRouter();
  const alert = useAlert();
  const apagar = useApagarLancamento(challengeId);
  const [confirmando, setConfirmando] = useState(false);

  async function remover() {
    try {
      await apagar.mutateAsync({ entryId, photoPath });
      setConfirmando(false);
      onRemovido();
    } catch (e) {
      setConfirmando(false);
      captureError(e, { tela: 'desafio-apagar-lancamento' });
      alert.showError(e);
    }
  }

  return (
    <View className="flex-row gap-2">
      <Button
        testID="lancamento-editar"
        label="Editar"
        variant="secondary"
        fullWidth={false}
        onPress={() => router.push(`/desafio/${challengeId}/lancar?editar=${entryId}` as Href)}
      />
      <Button
        testID="lancamento-remover"
        label="Remover"
        variant="danger"
        fullWidth={false}
        onPress={() => setConfirmando(true)}
      />
      <ConfirmModal
        visible={confirmando}
        onClose={() => setConfirmando(false)}
        dismissable={!apagar.isPending}
        title="Remover este lançamento?"
        message="Os pontos e a foto saem do desafio."
        actions={[
          { label: 'Remover', variant: 'danger', onPress: remover, loading: apagar.isPending },
          {
            label: 'Cancelar',
            variant: 'ghost',
            onPress: () => setConfirmando(false),
            disabled: apagar.isPending,
          },
        ]}
      />
    </View>
  );
}
