import { ScrollView } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { Screen } from '@/components/ui';
import CardioActivityCard from '@/components/cardio/CardioActivityCard';
import CardioTelaHeader from '@/components/cardio/CardioTelaHeader';
import { CardioCarregando, CardioErro, CardioVazio } from '@/components/cardio/CardioEstados';
import { useStudentCardio } from '@/hooks/useCardio';

export default function CardioDoAluno() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const cardioQ = useStudentCardio(id);

  if (!id) return null;

  return (
    <Screen variant="hero" edges={['top', 'bottom']}>
      <CardioTelaHeader titulo="Cárdio do aluno" voltarTestID="aluno-cardio-voltar" />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 20,
          paddingBottom: 80,
          gap: 12,
        }}
        showsVerticalScrollIndicator={false}
        testID="aluno-cardio-lista"
      >
        {cardioQ.isLoading ? (
          <CardioCarregando testID="aluno-cardio-carregando" />
        ) : cardioQ.isError ? (
          <CardioErro
            erro={cardioQ.error}
            onRetry={() => void cardioQ.refetch()}
            testID="aluno-cardio-erro"
          />
        ) : cardioQ.data && cardioQ.data.length > 0 ? (
          cardioQ.data.map((c) => (
            <CardioActivityCard
              key={c.id}
              cardio={c}
              testID={`aluno-cardio-item-${c.id}`}
              onPress={() => router.push(`/(coach)/aluno/${id}/cardio/${c.id}` as Href)}
            />
          ))
        ) : (
          <CardioVazio
            titulo="Nenhum cárdio registrado"
            texto="Quando o aluno lançar um cárdio, ele aparece aqui."
            testID="aluno-cardio-vazio"
          />
        )}
      </ScrollView>
    </Screen>
  );
}
