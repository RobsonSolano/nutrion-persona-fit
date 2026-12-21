import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { Avatar, Button, ConfirmModal, Screen } from '@/components/ui';
import { useAlert } from '@/components/GlobalAlertProvider';
import { useGuardaDesafios } from '@/hooks/useGuardaDesafios';
import { useDecidirPedido, usePedidosDesafio } from '@/hooks/usePedidosDesafio';
import { quandoFoiIso } from '@/lib/cardioFormat';
import { voltarOuIr } from '@/lib/voltarOuIr';
import { captureError } from '@/lib/sentry';
import { colors } from '@/lib/theme';
import type { PedidoEntrada } from '@/types/desafios';

export default function PedidosDesafioScreen() {
  useGuardaDesafios();
  const router = useRouter();
  const alert = useAlert();
  const { id } = useLocalSearchParams<{ id: string }>();
  const pedidosQ = usePedidosDesafio(id);
  const { decidir, decidindo } = useDecidirPedido(id);
  const [recusando, setRecusando] = useState<PedidoEntrada | null>(null);
  const [emAcao, setEmAcao] = useState<string | null>(null);
  const ocupado = useRef(false);

  const voltar = () => voltarOuIr(router, '/(tabs)/desafios');

  // Não dono (ou desafio inexistente): mostra o erro traduzido e volta.
  const erro = pedidosQ.error;
  useEffect(() => {
    if (!erro) return;
    captureError(erro, { tela: 'desafio-pedidos' });
    alert.showError(erro);
    voltar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [erro]);

  async function responder(p: PedidoEntrada, aprovar: boolean) {
    if (ocupado.current) return;
    ocupado.current = true;
    setEmAcao(p.user_id);
    try {
      await decidir({ userId: p.user_id, aprovar });
    } catch (e) {
      captureError(e, { tela: 'desafio-pedidos-decidir' });
      alert.showError(e);
    } finally {
      ocupado.current = false;
      setEmAcao(null);
    }
  }

  const pedidos = pedidosQ.data ?? [];
  const agora = new Date();

  return (
    <Screen edges={['top', 'bottom']}>
      <View className="flex-row items-center gap-3 px-5 py-3">
        <Pressable
          onPress={voltar}
          hitSlop={12}
          testID="pedidos-voltar"
          className="h-10 w-10 rounded-2xl bg-surface-raised border border-border items-center justify-center active:opacity-70"
        >
          <ChevronLeft size={20} color={colors.text} />
        </Pressable>
        <Text className="flex-1 text-text text-[18px] font-bold">Pedidos</Text>
      </View>

      {pedidosQ.isLoading || erro ? (
        <View className="flex-1 items-center justify-center" testID="pedidos-carregando">
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <FlatList
          data={pedidos}
          keyExtractor={(p) => p.user_id}
          contentContainerStyle={{ padding: 20, gap: 12, paddingBottom: 40 }}
          showsVerticalScrollIndicator={false}
          onRefresh={() => void pedidosQ.refetch()}
          refreshing={pedidosQ.isRefetching}
          ListEmptyComponent={
            <Text testID="pedidos-vazio" className="text-text-dim text-[14px] text-center py-10">
              Nenhum pedido no momento.
            </Text>
          }
          renderItem={({ item }) => {
            const nome = item.full_name?.trim() || 'Usuário';
            const trabalhando = emAcao === item.user_id;
            return (
              <View
                testID={`pedido-${item.user_id}`}
                className="rounded-2xl border border-border bg-surface p-4 gap-3"
              >
                <View className="flex-row items-center gap-3">
                  <Avatar url={item.avatar_url} name={nome} size={44} />
                  <View className="flex-1">
                    <Text className="text-text text-[15px] font-semibold" numberOfLines={1}>
                      {nome}
                    </Text>
                    <Text className="text-text-muted text-[12px]">
                      Pediu {quandoFoiIso(item.requested_at, agora)}
                    </Text>
                  </View>
                </View>
                <View className="flex-row gap-3">
                  <View className="flex-1">
                    <Button
                      label="Recusar"
                      variant="secondary"
                      fullWidth
                      testID={`pedido-recusar-${item.user_id}`}
                      disabled={decidindo}
                      onPress={() => setRecusando(item)}
                    />
                  </View>
                  <View className="flex-1">
                    <Button
                      label="Aprovar"
                      fullWidth
                      testID={`pedido-aprovar-${item.user_id}`}
                      loading={trabalhando && decidindo}
                      disabled={decidindo}
                      onPress={() => void responder(item, true)}
                    />
                  </View>
                </View>
              </View>
            );
          }}
        />
      )}

      <ConfirmModal
        visible={!!recusando}
        onClose={() => setRecusando(null)}
        title={`Recusar o pedido de ${recusando?.full_name?.trim() || 'Usuário'}?`}
        dismissable={!decidindo}
        actions={[
          {
            label: 'Recusar',
            variant: 'danger',
            loading: decidindo,
            onPress: async () => {
              const alvo = recusando;
              if (!alvo) return;
              await responder(alvo, false);
              setRecusando(null);
            },
          },
          { label: 'Voltar', variant: 'ghost', onPress: () => setRecusando(null) },
        ]}
      />
    </Screen>
  );
}
