import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { ChevronLeft, RefreshCw, Share2 } from 'lucide-react-native';
import { Button, Card, ConfirmModal, Screen } from '@/components/ui';
import { useAlert } from '@/components/GlobalAlertProvider';
import { useGuardaDesafios } from '@/hooks/useGuardaDesafios';
import { useConviteDesafio } from '@/hooks/useConviteDesafio';
import { formatarCodigo, textoConvite } from '@/lib/challengeCodigo';
import { colors } from '@/lib/theme';
import { captureError } from '@/lib/sentry';

export default function ConviteDesafioScreen() {
  const router = useRouter();
  const alert = useAlert();
  const { id } = useLocalSearchParams<{ id: string }>();
  useGuardaDesafios();
  const { detalhe, gerarNovo, gerando } = useConviteDesafio(id);
  const [confirmando, setConfirmando] = useState(false);

  const d = detalhe.data;
  const codigo = d?.invite_code ?? null;

  // Só o organizador vê o código: quem não é volta ao desafio.
  useEffect(() => {
    if (d && !d.invite_code) router.replace(`/desafio/${id}` as Href);
  }, [d, id, router]);

  // Erro ao carregar (ex.: desafio inexistente): avisa e volta.
  useEffect(() => {
    if (detalhe.isError) {
      captureError(detalhe.error, { tela: 'desafio-convite' });
      alert.showError(detalhe.error);
      router.back();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detalhe.isError]);

  async function convidar() {
    if (!d || !codigo) return;
    try {
      await Share.share({ message: textoConvite({ nomeDesafio: d.name, codigo }) });
    } catch (e) {
      captureError(e, { tela: 'desafio-convite-share' });
      alert.showError(e);
    }
  }

  async function confirmarNovo() {
    try {
      await gerarNovo();
      setConfirmando(false);
    } catch (e) {
      setConfirmando(false);
      captureError(e, { tela: 'desafio-convite-novo' });
      alert.showError(e);
    }
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <View className="flex-row items-center gap-3 px-5 py-3">
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace(`/desafio/${id}` as Href))}
          hitSlop={12}
          testID="convite-voltar"
          className="h-10 w-10 rounded-2xl bg-surface-raised border border-border items-center justify-center active:opacity-70"
        >
          <ChevronLeft size={20} color={colors.text} />
        </Pressable>
        <View className="flex-1">
          <Text className="text-text text-[18px] font-bold">Convide a galera</Text>
          {d && (
            <Text className="text-text-dim text-[13px]" numberOfLines={1}>
              {d.name}
            </Text>
          )}
        </View>
      </View>

      {!d || !codigo ? (
        <View className="flex-1 items-center justify-center" testID="convite-carregando">
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 40 }}
          showsVerticalScrollIndicator={false}
        >
          <Card glow>
            <Text className="text-text-muted text-[11px] font-semibold uppercase tracking-widest">
              Código do convite
            </Text>
            <Text
              testID="convite-codigo"
              selectable
              className="text-accent text-center font-bold my-4"
              style={{ fontSize: 40, letterSpacing: 6, fontFamily: 'Menlo' }}
              adjustsFontSizeToFit
              numberOfLines={1}
            >
              {formatarCodigo(codigo)}
            </Text>
            <Text className="text-text-dim text-[13px] leading-relaxed">
              Quem usar o código ou o link pede para entrar e você aprova.
            </Text>
            <View className="flex-row gap-2 mt-4">
              <View className="flex-1">
                <Button
                  label="Convidar"
                  size="sm"
                  fullWidth
                  testID="convite-convidar"
                  icon={<Share2 size={16} color={colors.textInverse} />}
                  onPress={convidar}
                />
              </View>
              <Button
                label="Novo"
                size="sm"
                variant="ghost"
                fullWidth={false}
                testID="convite-novo"
                icon={<RefreshCw size={16} color={colors.textDim} />}
                onPress={() => setConfirmando(true)}
              />
            </View>
          </Card>

          <Button
            label="Ir para o desafio"
            variant="secondary"
            fullWidth
            testID="convite-ir-desafio"
            onPress={() => router.replace(`/desafio/${id}` as Href)}
          />
        </ScrollView>
      )}

      <ConfirmModal
        visible={confirmando}
        onClose={() => !gerando && setConfirmando(false)}
        dismissable={!gerando}
        title="Gerar um novo código?"
        message="O código atual para de funcionar. Pedidos já feitos continuam."
        actions={[
          { label: 'Gerar novo código', onPress: confirmarNovo, loading: gerando },
          { label: 'Cancelar', variant: 'ghost', onPress: () => setConfirmando(false), disabled: gerando },
        ]}
      />
    </Screen>
  );
}
