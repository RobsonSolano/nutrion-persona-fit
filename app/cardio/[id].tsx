import { Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useAlert } from '@/components/GlobalAlertProvider';
import CardioDetalheScreen from '@/components/cardio/CardioDetalheScreen';
import { useAuth } from '@/hooks/useAuth';
import { useAbrirCompartilharCardio } from '@/hooks/useAbrirCompartilharCardio';
import { useCardioDetail, useDeleteCardio } from '@/hooks/useCardio';

export default function DetalheCardio() {
  const router = useRouter();
  const alert = useAlert();
  const { user } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const detailQ = useCardioDetail(id);
  const deleteM = useDeleteCardio();
  const cardio = detailQ.data ?? null;
  const abrirTelaCompartilhar = useAbrirCompartilharCardio();
  const ehDono = !!cardio && !!user?.id && cardio.user_id === user.id;

  function abrirCompartilhar() {
    if (!cardio) return;
    abrirTelaCompartilhar({
      tipo: cardio.activity_type,
      distanceM: cardio.distance_m,
      elapsedS: cardio.elapsed_s,
      movingS: cardio.moving_s,
      kcal: cardio.calories_kcal,
      polyline: cardio.route_polyline,
      quebras: cardio.route_breaks,
    });
  }

  function confirmarExclusao() {
    if (!cardio) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    Alert.alert(
      'Excluir este cárdio?',
      'Ele sai do histórico, da sequência e da atividade da semana. Essa ação não pode ser desfeita.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteM.mutateAsync({ id: cardio.id, session_id: cardio.session_id });
              void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              router.back();
            } catch (err) {
              alert.showError(err);
            }
          },
        },
      ],
    );
  }

  return (
    <CardioDetalheScreen
      testIDPrefix="cardio-detalhe"
      cardio={cardio}
      isLoading={detailQ.isLoading}
      isError={detailQ.isError}
      error={detailQ.error}
      onRetry={() => void detailQ.refetch()}
      onDelete={ehDono ? confirmarExclusao : undefined}
      onCompartilhar={ehDono ? abrirCompartilhar : undefined}
      deleting={deleteM.isPending}
    />
  );
}
