import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { ChevronLeft, Lock } from 'lucide-react-native';
import { Avatar, Button, Input, Screen } from '@/components/ui';
import PaywallNotice from '@/components/ui/PaywallNotice';
import { useAlert } from '@/components/GlobalAlertProvider';
import CapaDesafio from '@/components/desafios/CapaDesafio';
import DesafiosEmBreve from '@/components/desafios/DesafiosEmBreve';
import TermosConvivenciaModal from '@/components/desafios/TermosConvivenciaModal';
import { useDesafiosLiberado } from '@/hooks/useDesafiosLiberado';
import { useMeusDesafios } from '@/hooks/useMeusDesafios';
import { useTermosDesafios } from '@/hooks/useTermosDesafios';
import { usePedirEntradaDesafio, usePreviaDesafio } from '@/hooks/useConviteDesafio';
import { useEntitlement } from '@/hooks/useEntitlement';
import {
  TAMANHO_CODIGO,
  codigoCompleto,
  codigoDoParametro,
  formatarCodigo,
  normalizarCodigo,
} from '@/lib/challengeCodigo';
import { rotuloPeriodoDesafio } from '@/lib/challengePeriods';
import { pontuaPor } from '@/lib/desafioResumoPontuacao';
import { MAX_MEMBROS_DESAFIO } from '@/lib/meusDesafios';
import { precisaPremiumParaNovo } from '@/lib/desafioLimite';
import { voltarOuIr } from '@/lib/voltarOuIr';
import { estadoEntradaDesafios } from '@/lib/desafiosLiberacao';
import { friendlyMessage } from '@/lib/friendlyError';
import { handleNeedsUpgrade } from '@/lib/paywall';
import { captureError } from '@/lib/sentry';
import { colors } from '@/lib/theme';

// Exceção do deep link: esta rota NÃO usa useGuardaDesafios (quem não está
// liberado vê "Em breve", não é mandado para a Home).
export default function EntrarDesafioScreen() {
  const estado = estadoEntradaDesafios(useDesafiosLiberado());
  if (estado === 'em-breve') return <DesafiosEmBreve />;
  if (estado === 'carregando') {
    return (
      <Screen edges={['top', 'bottom']}>
        <View className="flex-1 items-center justify-center" testID="entrar-carregando">
          <ActivityIndicator color={colors.accent} />
        </View>
      </Screen>
    );
  }
  return <FluxoEntrar />;
}

function FluxoEntrar() {
  const router = useRouter();
  const alert = useAlert();
  const params = useLocalSearchParams<{ c?: string | string[] }>();
  const [codigo, setCodigo] = useState(() => codigoDoParametro(params.c));
  const [termosAbertos, setTermosAbertos] = useState(false);
  const enviando = useRef(false);

  // Link aberto de novo com outro código (tela já montada): atualiza o campo.
  const paramC = codigoDoParametro(params.c);
  useEffect(() => {
    if (paramC) setCodigo(paramC);
  }, [paramC]);

  const completo = codigoCompleto(codigo);
  const previaQ = usePreviaDesafio(codigo, true);
  const previa = completo ? previaQ.data : undefined;
  const pontua = previa?.scoring ? pontuaPor(previa.scoring) : null;
  const { aceitos, aceitar, aceitando } = useTermosDesafios();
  const { pedir, pedindo } = usePedirEntradaDesafio();
  const meusQ = useMeusDesafios();
  const entitlementQ = useEntitlement();

  const precisaPremium = precisaPremiumParaNovo({
    tier: entitlementQ.data?.tier,
    desafios: meusQ.data ?? [],
  });

  // Erro da prévia: só registra; o texto aparece no campo (sem alerta duplicado).
  useEffect(() => {
    if (previaQ.isError) {
      captureError(previaQ.error, { tela: 'desafio-entrar-previa' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previaQ.error]);

  const erroCampo = completo && previaQ.isError ? friendlyMessage(previaQ.error) : undefined;
  const indisponivel = !!previa && (previa.lotado || previa.estado === 'encerrado');

  async function enviarPedido() {
    if (enviando.current) return;
    enviando.current = true;
    try {
      await pedir(codigo);
      alert.showAlert({
        type: 'success',
        title: 'Pedido enviado',
        message: 'Pedido enviado. Você entra quando o organizador aprovar.',
        onConfirm: () => router.replace('/(tabs)/desafios' as Href),
      });
    } catch (e) {
      if (!handleNeedsUpgrade(e)) {
        captureError(e, { tela: 'desafio-entrar-pedir' });
        alert.showError(e);
      }
    } finally {
      enviando.current = false;
    }
  }

  function aoPedir() {
    if (aceitos !== true) {
      setTermosAbertos(true);
      return;
    }
    void enviarPedido();
  }

  async function aoAceitarTermos() {
    try {
      await aceitar();
      setTermosAbertos(false);
      await enviarPedido();
    } catch (e) {
      setTermosAbertos(false);
      captureError(e, { tela: 'desafio-entrar-termos' });
      alert.showError(e);
    }
  }

  function botao() {
    if (!previa) return null;
    if (previa.my_status === 'active') {
      return (
        <Button
          label="Abrir desafio"
          fullWidth
          testID="entrar-abrir"
          onPress={() => router.replace(`/desafio/${previa.challenge_id}` as Href)}
        />
      );
    }
    if (previa.my_status === 'pending') {
      return <Button label="Pedido já enviado" fullWidth disabled testID="entrar-ja-pediu" />;
    }
    return (
      <Button
        label="Pedir para entrar"
        fullWidth
        testID="entrar-pedir"
        loading={pedindo || aceitando}
        disabled={indisponivel}
        onPress={aoPedir}
      />
    );
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <View className="flex-row items-center gap-3 px-5 py-3">
          <Pressable
            onPress={() => voltarOuIr(router, '/(tabs)')}
            hitSlop={12}
            testID="entrar-voltar"
            className="h-10 w-10 rounded-2xl bg-surface-raised border border-border items-center justify-center active:opacity-70"
          >
            <ChevronLeft size={20} color={colors.text} />
          </Pressable>
          <View className="flex-1">
            <Text className="text-text text-[18px] font-bold">Entrar</Text>
            <Text className="text-text-dim text-[13px]">Código ou link do convite</Text>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 40 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Input
            label="Código"
            testID="entrar-codigo"
            size="lg"
            center
            value={formatarCodigo(codigo)}
            onChangeText={(t) => setCodigo(normalizarCodigo(t).slice(0, TAMANHO_CODIGO))}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            maxLength={TAMANHO_CODIGO + 3}
            placeholder="XXXX XXXX"
            returnKeyType="done"
            error={erroCampo}
          />

          {completo && previaQ.isFetching && !previa && (
            <View className="items-center py-4" testID="entrar-buscando">
              <ActivityIndicator color={colors.accent} />
            </View>
          )}

          {previa && (
            <View
              testID="entrar-previa"
              className="rounded-2xl border border-border bg-surface overflow-hidden"
            >
              <CapaDesafio preset={previa.cover_preset} nome={previa.name} altura={96} raio={0} />
              <View className="p-4 gap-3">
                <View className="flex-row items-center gap-2">
                  <Avatar url={previa.owner_avatar_url} name={previa.owner_name} size={32} />
                  <View className="flex-1">
                    <Text className="text-text-muted text-[12px]">Organizado por</Text>
                    <Text className="text-text text-[14px] font-semibold" numberOfLines={1}>
                      {previa.owner_name}
                    </Text>
                  </View>
                </View>
                <View className="flex-row gap-6">
                  <View>
                    <Text className="text-text-muted text-[12px]">Período</Text>
                    <Text className="text-text text-[14px] font-semibold">
                      {rotuloPeriodoDesafio(previa.starts_on, previa.ends_on)}
                    </Text>
                  </View>
                  <View>
                    <Text className="text-text-muted text-[12px]">Pessoas</Text>
                    <Text className="text-text text-[14px] font-semibold">
                      {previa.members_count}/{previa.max_members}
                    </Text>
                  </View>
                  {pontua && (
                    <View className="flex-1" testID="entrar-pontua-por">
                      <Text className="text-text-muted text-[12px]">Pontua por</Text>
                      <Text className="text-text text-[14px] font-semibold" numberOfLines={1}>
                        {pontua.titulo}
                      </Text>
                    </View>
                  )}
                </View>
                {!!pontua?.detalhe && (
                  <Text className="text-text-dim text-[13px]" testID="entrar-pontua-detalhe">
                    {pontua.detalhe}
                  </Text>
                )}
                {previa.description ? (
                  <Text className="text-text-dim text-[13px] leading-relaxed">
                    {previa.description}
                  </Text>
                ) : null}
              </View>
            </View>
          )}

          {indisponivel && previa && !previa.my_status && (
            <Text testID="entrar-indisponivel" className="text-warn text-[13px] text-center">
              {previa.estado === 'encerrado'
                ? 'Este desafio já foi encerrado.'
                : `Este desafio já está com ${MAX_MEMBROS_DESAFIO} participantes.`}
            </Text>
          )}

          {previa && !previa.my_status && precisaPremium && (
            <PaywallNotice
              feature="challenge_multi"
              title="Participe de vários desafios com o Premium"
              description="No plano grátis é 1 desafio por vez. Toque para conhecer o Premium."
            />
          )}

          {botao()}

          {previa && !previa.my_status && (
            <View className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3">
              <Lock size={16} color={colors.textDim} />
              <Text className="flex-1 text-text-dim text-[13px] leading-relaxed">
                {previa.owner_name.split(' ')[0]} vê seu nome e foto e decide. Você recebe um
                aviso quando for aprovado.
              </Text>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <TermosConvivenciaModal
        visivel={termosAbertos}
        carregando={aceitando || pedindo}
        onAceitar={aoAceitarTermos}
        onFechar={() => setTermosAbertos(false)}
      />
    </Screen>
  );
}
