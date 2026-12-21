import { useEffect, useMemo } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Button, Card } from '@/components/ui';
import { useFeedDesafio } from '@/hooks/useDesafioDetalhe';
import { agruparPorDia } from '@/lib/challengePeriods';
import { friendlyMessage } from '@/lib/friendlyError';
import { colors } from '@/lib/theme';
import ItemAtividade from './ItemAtividade';

type Props = {
  challengeId: string;
  meuUserId: string;
  /** Hoje no fuso do desafio ('AAAA-MM-DD'), para "Hoje"/"Ontem". */
  hojeIso: string;
  /** A tela chama a função registrada quando a rolagem chega perto do fim. */
  registrarFim: (carregarMais: (() => void) | null) => void;
};

export default function AbaAtividades({ challengeId, meuUserId, hojeIso, registrarFim }: Props) {
  const feed = useFeedDesafio(challengeId);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = feed;

  useEffect(() => {
    registrarFim(() => {
      if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
    });
    return () => registrarFim(null);
  }, [registrarFim, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const grupos = useMemo(
    () => agruparPorDia((feed.data?.pages ?? []).flat(), hojeIso),
    [feed.data, hojeIso],
  );

  if (feed.isLoading) {
    return (
      <View className="py-8 items-center" testID="desafio-atividades-carregando">
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  if (feed.isError) {
    return (
      <Card padding="md">
        <View className="items-center gap-3 py-4" testID="desafio-atividades-erro">
          <Text className="text-text text-sm font-semibold">Não deu para carregar</Text>
          <Text className="text-text-muted text-xs text-center">{friendlyMessage(feed.error)}</Text>
          <Button label="Tentar de novo" variant="secondary" onPress={() => void feed.refetch()} />
        </View>
      </Card>
    );
  }
  if (grupos.length === 0) {
    return (
      <View className="py-10 items-center" testID="desafio-atividades-vazio">
        <Text className="text-text-muted text-sm">Nenhuma atividade ainda.</Text>
      </View>
    );
  }

  return (
    <View className="gap-2.5" testID="desafio-atividades">
      {grupos.map((g) => (
        <View key={g.dia} className="gap-2.5">
          <Text className="text-text-muted text-[11px] font-bold uppercase tracking-widest mt-2">
            {g.rotulo}
          </Text>
          {g.itens.map((item) => (
            <ItemAtividade
              key={item.entry_id}
              item={item}
              challengeId={challengeId}
              meuUserId={meuUserId}
            />
          ))}
        </View>
      ))}
      {isFetchingNextPage && (
        <View className="py-4 items-center">
          <ActivityIndicator color={colors.accent} />
        </View>
      )}
    </View>
  );
}
