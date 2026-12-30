import { useState } from 'react';
import { ActivityIndicator, FlatList, Text, View } from 'react-native';
import { useAlert } from '@/components/GlobalAlertProvider';
import { CardioErro } from '@/components/cardio/CardioEstados';
import CardioTelaHeader from '@/components/cardio/CardioTelaHeader';
import { Avatar, Button, Screen } from '@/components/ui';
import { useGuardaDesafios } from '@/hooks/useGuardaDesafios';
import { useBloqueados, useDesbloquear } from '@/hooks/useModeracaoDesafio';
import { captureError } from '@/lib/sentry';
import { colors } from '@/lib/theme';

export default function PessoasBloqueadasScreen() {
  useGuardaDesafios();
  const alert = useAlert();
  const bloqueados = useBloqueados();
  const desbloquear = useDesbloquear();
  const [emAcao, setEmAcao] = useState<string | null>(null);

  async function liberar(userId: string) {
    if (emAcao) return;
    setEmAcao(userId);
    try {
      await desbloquear.mutateAsync(userId);
    } catch (e) {
      captureError(e, { tela: 'desafio-desbloquear' });
      alert.showError(e);
    } finally {
      setEmAcao(null);
    }
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <CardioTelaHeader titulo="Pessoas bloqueadas" voltarTestID="bloqueados-voltar" />

      {bloqueados.isPending ? (
        <View className="flex-1 items-center justify-center" testID="bloqueados-carregando">
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : bloqueados.isError ? (
        <View className="px-5 pt-5">
          <CardioErro
            erro={bloqueados.error}
            onRetry={() => void bloqueados.refetch()}
            testID="bloqueados-erro"
          />
        </View>
      ) : (
        <FlatList
          data={bloqueados.data}
          keyExtractor={(p) => p.user_id}
          contentContainerStyle={{ padding: 20, gap: 10, paddingBottom: 40 }}
          showsVerticalScrollIndicator={false}
          onRefresh={() => void bloqueados.refetch()}
          refreshing={bloqueados.isRefetching}
          ListHeaderComponent={
            <Text className="text-text-dim text-[13px] leading-relaxed mb-2">
              Quem você bloqueia não aparece nas suas Atividades, em nenhum desafio. No ranking, aparece só
              com nome e pontos.
            </Text>
          }
          ListEmptyComponent={
            <Text testID="bloqueados-vazio" className="text-text-dim text-[14px] text-center py-10">
              Você não bloqueou ninguém.
            </Text>
          }
          renderItem={({ item }) => {
            const nome = item.full_name?.trim() || 'Participante';
            return (
              <View
                testID={`bloqueados-item-${item.user_id}`}
                className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface px-3 py-2.5"
              >
                <Avatar url={item.avatar_url} name={nome} size={36} />
                <Text className="text-text flex-1 text-[15px] font-semibold" numberOfLines={1}>
                  {nome}
                </Text>
                <Button
                  label="Desbloquear"
                  size="sm"
                  variant="secondary"
                  fullWidth={false}
                  loading={emAcao === item.user_id}
                  disabled={!!emAcao}
                  testID={`bloqueados-desbloquear-${item.user_id}`}
                  onPress={() => void liberar(item.user_id)}
                />
              </View>
            );
          }}
        />
      )}
    </Screen>
  );
}
