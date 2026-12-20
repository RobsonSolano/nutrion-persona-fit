import { useLocalSearchParams } from 'expo-router';
import CardioDetalheScreen from '@/components/cardio/CardioDetalheScreen';
import { useCardioDetail } from '@/hooks/useCardio';

// Somente leitura: o professor não exclui nem lança cárdio do aluno.
export default function CardioDoAlunoDetalhe() {
  const { cardioId } = useLocalSearchParams<{ cardioId: string }>();
  const cardioQ = useCardioDetail(cardioId);

  return (
    <CardioDetalheScreen
      testIDPrefix="aluno-cardio-detalhe"
      cardio={cardioQ.data ?? null}
      isLoading={cardioQ.isLoading}
      isError={cardioQ.isError}
      error={cardioQ.error}
      onRetry={() => void cardioQ.refetch()}
    />
  );
}
