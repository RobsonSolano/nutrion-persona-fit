import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { ConfirmModal, Screen } from '@/components/ui';
import { useAlert } from '@/components/GlobalAlertProvider';
import CardDenuncia from '@/components/desafios/moderacao/CardDenuncia';
import { useDesafio } from '@/hooks/useDesafioDetalhe';
import { useGuardaDesafios } from '@/hooks/useGuardaDesafios';
import { useDenunciasDesafio, useResolverDenuncia } from '@/hooks/useModeracaoDesafio';
import { varianteDaConfirmacao } from '@/lib/desafioDenunciasTela';
import { confirmacaoAcao } from '@/lib/desafioModeracao';
import { voltarOuIr } from '@/lib/voltarOuIr';
import { captureError } from '@/lib/sentry';
import { colors } from '@/lib/theme';
import type { AcaoOrganizador, DenunciaOrganizador } from '@/types/desafios';

type Confirmacao = { item: DenunciaOrganizador; acao: AcaoOrganizador };

export default function DenunciasDesafioScreen() {
  useGuardaDesafios();
  const router = useRouter();
  const alert = useAlert();
  const { id } = useLocalSearchParams<{ id: string }>();
  const desafio = useDesafio(id);
  const denunciasQ = useDenunciasDesafio(id);
  const resolver = useResolverDenuncia(id);
  const [confirmacao, setConfirmacao] = useState<Confirmacao | null>(null);
  const ocupado = useRef(false);

  const voltar = () => voltarOuIr(router, '/(tabs)/desafios');

  // Não dono (ou desafio inexistente): mostra o erro traduzido e volta.
  const erro = denunciasQ.error;
  useEffect(() => {
    if (!erro) return;
    captureError(erro, { tela: 'desafio-denuncias' });
    alert.showError(erro);
    voltar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [erro]);

  async function confirmar() {
    if (!confirmacao || ocupado.current) return;
    ocupado.current = true;
    try {
      await resolver.mutateAsync({ entryId: confirmacao.item.entry_id, acao: confirmacao.acao });
    } catch (e) {
      captureError(e, { tela: 'desafio-denuncias-resolver' });
      alert.showError(e);
      // Outra pessoa pode ter resolvido antes: recarrega a fila.
      void denunciasQ.refetch();
    } finally {
      setConfirmacao(null);
      ocupado.current = false;
    }
  }

  const texto = confirmacao
    ? confirmacaoAcao(confirmacao.acao, confirmacao.item.full_name)
    : null;
  const hojeIso = desafio.data?.today_local ?? '';

  return (
    <Screen edges={['top', 'bottom']}>
      <View className="flex-row items-center gap-3 px-5 py-3">
        <Pressable
          onPress={voltar}
          hitSlop={12}
          testID="denuncias-voltar"
          accessibilityLabel="Voltar"
          className="h-10 w-10 rounded-2xl bg-surface-raised border border-border items-center justify-center active:opacity-70"
        >
          <ChevronLeft size={20} color={colors.text} />
        </Pressable>
        <View className="flex-1">
          <Text className="text-text text-[18px] font-bold">Denúncias</Text>
          {!!desafio.data?.name && (
            <Text className="text-text-muted text-[12px]" numberOfLines={1}>
              {desafio.data.name}
            </Text>
          )}
        </View>
      </View>

      {denunciasQ.isLoading || erro ? (
        <View className="flex-1 items-center justify-center" testID="denuncias-carregando">
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <FlatList
          data={denunciasQ.data ?? []}
          keyExtractor={(d) => d.entry_id}
          contentContainerStyle={{ padding: 20, gap: 12, paddingBottom: 40 }}
          showsVerticalScrollIndicator={false}
          onRefresh={() => void denunciasQ.refetch()}
          refreshing={denunciasQ.isRefetching}
          ListEmptyComponent={
            <Text testID="denuncias-vazio" className="text-text-dim text-[14px] text-center py-10">
              Nenhuma denúncia para revisar.
            </Text>
          }
          renderItem={({ item }) => (
            <CardDenuncia
              item={item}
              hojeIso={hojeIso}
              desabilitado={resolver.isPending}
              onAcao={(acao) => setConfirmacao({ item, acao })}
            />
          )}
        />
      )}

      <ConfirmModal
        visible={!!confirmacao}
        onClose={() => !resolver.isPending && setConfirmacao(null)}
        dismissable={!resolver.isPending}
        title={texto?.titulo ?? ''}
        message={texto?.mensagem}
        actions={[
          {
            label: texto?.rotulo ?? '',
            variant: confirmacao ? varianteDaConfirmacao(confirmacao.acao) : 'danger',
            loading: resolver.isPending,
            onPress: confirmar,
          },
          {
            label: 'Cancelar',
            variant: 'ghost',
            disabled: resolver.isPending,
            onPress: () => setConfirmacao(null),
          },
        ]}
      />
    </Screen>
  );
}
