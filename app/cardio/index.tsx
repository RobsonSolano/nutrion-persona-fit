import { RefreshControl, ScrollView } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Screen } from '@/components/ui';
import CardioActivityCard from '@/components/cardio/CardioActivityCard';
import CardioTelaHeader from '@/components/cardio/CardioTelaHeader';
import { CardioCarregando, CardioErro, CardioVazio } from '@/components/cardio/CardioEstados';
import { useCardioList } from '@/hooks/useCardio';
import { colors } from '@/lib/theme';

export default function HistoricoCardio() {
  const router = useRouter();
  const listQ = useCardioList();
  const cardios = listQ.data ?? [];

  return (
    <Screen variant="hero" edges={['top', 'bottom']}>
      <CardioTelaHeader
        titulo="Histórico de cárdio"
        subtitulo="Seus cárdios, do mais recente ao mais antigo."
        voltarTestID="cardio-historico-voltar"
      />

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: 80, gap: 12 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={listQ.isRefetching && !listQ.isLoading}
            onRefresh={() => void listQ.refetch()}
            tintColor={colors.accent}
          />
        }
        testID="cardio-historico-lista"
      >
        {listQ.isLoading ? (
          <CardioCarregando testID="cardio-historico-carregando" />
        ) : listQ.isError ? (
          <CardioErro
            erro={listQ.error}
            onRetry={() => void listQ.refetch()}
            testID="cardio-historico-erro"
          />
        ) : cardios.length > 0 ? (
          cardios.map((c) => (
            <CardioActivityCard
              key={c.id}
              cardio={c}
              testID={`cardio-item-${c.id}`}
              onPress={() => {
                void Haptics.selectionAsync();
                router.push(`/cardio/${c.id}` as Href);
              }}
            />
          ))
        ) : (
          <CardioVazio
            titulo="Nenhum cárdio ainda"
            texto="Seus cárdios lançados aparecem aqui."
            testID="cardio-historico-vazio"
          />
        )}
      </ScrollView>
    </Screen>
  );
}
