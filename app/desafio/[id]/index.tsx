import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Inbox, Pencil, Plus, Settings, ShieldAlert, UserPlus } from 'lucide-react-native';
import { Button, Card, Screen, SegmentedControl } from '@/components/ui';
import { useAlert } from '@/components/GlobalAlertProvider';
import CapaDesafioRemota from '@/components/desafios/CapaDesafioRemota';
import AbaAtividades from '@/components/desafios/detalhe/AbaAtividades';
import AbaRanking from '@/components/desafios/detalhe/AbaRanking';
import AbaRegras from '@/components/desafios/detalhe/AbaRegras';
import FaixaLiderVoce from '@/components/desafios/detalhe/FaixaLiderVoce';
import { ESTILO_AVISO } from '@/components/desafios/moderacao/AvisoModeracao';
import MenuCapa from '@/components/desafios/moderacao/MenuCapa';
import { useAuth } from '@/hooks/useAuth';
import { useDesafio } from '@/hooks/useDesafioDetalhe';
import { useGuardaDesafios } from '@/hooks/useGuardaDesafios';
import { rotuloPeriodoDesafio } from '@/lib/challengePeriods';
import { denunciasARevisar } from '@/lib/desafioDenunciasTela';
import { ehDesafioNaoEncontrado, mensagemDesafio } from '@/lib/desafiosErro';
import { pendentesAcessivel } from '@/lib/desafioTextos';
import { friendlyMessage } from '@/lib/friendlyError';
import { queryKeys } from '@/lib/queryKeys';
import { colors } from '@/lib/theme';

type Aba = 'atividades' | 'ranking' | 'regras';

const ABAS = [
  { value: 'atividades' as const, label: 'Atividades', testID: 'desafio-aba-atividades' },
  { value: 'ranking' as const, label: 'Ranking', testID: 'desafio-aba-ranking' },
  { value: 'regras' as const, label: 'Regras', testID: 'desafio-aba-regras' },
];

const PERTO_DO_FIM = 300;

function Atalho({
  rotulo,
  icone,
  onPress,
  testID,
  contagem,
  metade,
}: {
  rotulo: string;
  icone: React.ReactNode;
  onPress: () => void;
  testID: string;
  contagem?: number;
  /** Com quatro atalhos não cabe uma linha só: dois por linha. */
  metade?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={contagem ? `${rotulo}, ${pendentesAcessivel(contagem)}` : rotulo}
      style={metade ? { flexBasis: '40%' } : undefined}
      className="flex-1 flex-row items-center justify-center gap-1.5 rounded-2xl border border-border bg-surface-raised py-2.5 active:opacity-70"
    >
      {icone}
      <Text className="text-text text-xs font-semibold">{rotulo}</Text>
      {!!contagem && contagem > 0 && (
        <View
          className="rounded-full items-center justify-center px-1.5"
          style={{ backgroundColor: colors.accent, minWidth: 18, height: 18 }}
        >
          <Text className="text-[10px] font-bold" style={{ color: colors.textInverse }}>
            {contagem}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export default function DesafioDetalheScreen() {
  useGuardaDesafios();
  const router = useRouter();
  const alert = useAlert();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const desafioId = Array.isArray(id) ? id[0] : id;
  const meuUserId = user?.id ?? '';

  const desafio = useDesafio(desafioId);
  const [aba, setAba] = useState<Aba>('atividades');
  const carregarMaisRef = useRef<(() => void) | null>(null);
  const registrarFim = useCallback((fn: (() => void) | null) => {
    carregarMaisRef.current = fn;
  }, []);

  // Reflete lançamentos feitos em outras telas ao voltar (pula o primeiro foco).
  const primeiroFoco = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (primeiroFoco.current) {
        primeiroFoco.current = false;
        return;
      }
      if (!desafioId) return;
      void queryClient.invalidateQueries({ queryKey: queryKeys.desafioFeed(desafioId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.desafioRankingBase(desafioId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.desafioDetalhe(desafioId) });
    }, [desafioId, queryClient]),
  );

  const naoEncontrado = desafio.isError && ehDesafioNaoEncontrado(desafio.error);
  const avisou = useRef(false);
  useEffect(() => {
    if (!naoEncontrado || avisou.current) return;
    avisou.current = true;
    const m = mensagemDesafio('desafio_nao_encontrado');
    alert.showAlert({
      title: m?.title ?? 'Desafio',
      message: m?.message ?? 'Não encontramos este desafio.',
      type: 'error',
      onConfirm: () => router.replace('/(tabs)/desafios' as Href),
    });
  }, [naoEncontrado, alert, router]);

  const aoRolar = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
    if (layoutMeasurement.height + contentOffset.y >= contentSize.height - PERTO_DO_FIM) {
      carregarMaisRef.current?.();
    }
  }, []);

  const d = desafio.data;
  const rotaDe = (sufixo: string) => `/desafio/${desafioId}/${sufixo}` as Href;
  const ehDono = d?.my_role === 'owner';
  const denuncias = denunciasARevisar(d);
  const emGrade = denuncias > 0;

  return (
    <Screen variant="hero" edges={['top', 'bottom']}>
      <View className="flex-row items-center gap-3 px-5 py-3 border-b border-border-subtle">
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          testID="desafio-voltar"
          accessibilityLabel="Voltar"
          className="h-10 w-10 rounded-2xl bg-surface-raised border border-border items-center justify-center active:opacity-70"
        >
          <ArrowLeft size={18} color={colors.textDim} />
        </Pressable>
        <View className="flex-1">
          <Text className="text-text font-semibold text-base" numberOfLines={1}>
            {d?.name ?? 'Desafio'}
          </Text>
          {d && (
            <Text className="text-text-muted text-[11px]">
              {rotuloPeriodoDesafio(d.starts_on, d.ends_on)} · {d.members_count}/{d.max_members} pessoas
            </Text>
          )}
        </View>
        {d?.estado === 'encerrado' && (
          <View
            testID="desafio-selo-encerrado"
            className="rounded-full border border-border px-2.5 py-1"
          >
            <Text className="text-text-dim text-[11px] font-bold">Encerrado</Text>
          </View>
        )}
      </View>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 120 }}
        showsVerticalScrollIndicator={false}
        onScroll={aoRolar}
        scrollEventThrottle={200}
        testID="desafio-detalhe"
      >
        {desafio.isLoading || (desafio.isError && naoEncontrado) ? (
          <View className="py-10 items-center" testID="desafio-carregando">
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : desafio.isError || !d ? (
          <Card padding="md">
            <View className="items-center gap-3 py-6" testID="desafio-erro">
              <Text className="text-text text-sm font-semibold">Não deu para carregar</Text>
              <Text className="text-text-muted text-xs text-center px-4">
                {friendlyMessage(desafio.error)}
              </Text>
              <Button label="Tentar de novo" variant="secondary" onPress={() => void desafio.refetch()} />
            </View>
          </Card>
        ) : (
          <View className="gap-3">
            <View className="rounded-3xl border border-border bg-surface overflow-hidden">
              <View>
                <CapaDesafioRemota
                  coverPath={d.cover_path}
                  preset={d.cover_preset}
                  nome={d.name}
                  altura={110}
                  raio={0}
                />
                {ehDono && d.estado !== 'encerrado' && (
                  <Pressable
                    testID="desafio-editar-lapis"
                    onPress={() => router.push(rotaDe('ajustes'))}
                    accessibilityRole="button"
                    accessibilityLabel="Editar desafio"
                    hitSlop={8}
                    className="absolute top-2.5 right-2.5 w-9 h-9 rounded-full items-center justify-center"
                    style={{ backgroundColor: 'rgba(0,0,0,0.55)' }}
                  >
                    <Pencil size={16} color="#FFFFFF" />
                  </Pressable>
                )}
                <MenuCapa desafio={d} />
              </View>
              <FaixaLiderVoce desafio={d} meuUserId={meuUserId} />
            </View>

            {ehDono && d.capa_em_revisao && (
              <View
                testID="desafio-capa-em-revisao"
                className="rounded-2xl border px-4 py-3"
                style={ESTILO_AVISO}
              >
                <Text className="text-sm font-semibold" style={{ color: colors.warn }}>
                  Sua capa recebeu denúncias e está em revisão. Enquanto isso, o grupo vê a capa pronta.
                </Text>
              </View>
            )}

            {d.estado === 'futuro' && (
              <View
                testID="desafio-aviso-futuro"
                className="rounded-2xl border px-4 py-3"
                style={ESTILO_AVISO}
              >
                <Text className="text-sm font-semibold" style={{ color: colors.warn }}>
                  Começa em {rotuloPeriodoDesafio(d.starts_on, d.starts_on)}
                </Text>
              </View>
            )}

            <View className="flex-row flex-wrap gap-2">
              {ehDono && (
                <>
                  <Atalho
                    testID="desafio-atalho-convidar"
                    metade={emGrade}
                    rotulo="Convidar"
                    icone={<UserPlus size={14} color={colors.accent} />}
                    onPress={() => router.push(rotaDe('convite'))}
                  />
                  <Atalho
                    testID="desafio-atalho-pedidos"
                    metade={emGrade}
                    rotulo="Pedidos"
                    contagem={d.pending_requests}
                    icone={<Inbox size={14} color={colors.accent} />}
                    onPress={() => router.push(rotaDe('pedidos'))}
                  />
                  {denuncias > 0 && (
                    <Atalho
                      testID="desafio-atalho-denuncias"
                      metade={emGrade}
                      rotulo="Denúncias"
                      contagem={denuncias}
                      icone={<ShieldAlert size={14} color={colors.accent} />}
                      onPress={() => router.push(rotaDe('denuncias'))}
                    />
                  )}
                </>
              )}
              <Atalho
                testID="desafio-atalho-ajustes"
                metade={emGrade}
                rotulo="Ajustes"
                icone={<Settings size={14} color={colors.accent} />}
                onPress={() => router.push(rotaDe('ajustes'))}
              />
            </View>

            <SegmentedControl options={ABAS} value={aba} onChange={setAba} />

            {aba === 'atividades' && (
              <AbaAtividades
                challengeId={d.id}
                meuUserId={meuUserId}
                hojeIso={d.today_local}
                registrarFim={registrarFim}
              />
            )}
            {aba === 'ranking' && <AbaRanking desafio={d} meuUserId={meuUserId} />}
            {aba === 'regras' && <AbaRegras desafio={d} />}
          </View>
        )}
      </ScrollView>

      {d?.estado === 'andamento' && (
        <Pressable
          testID="desafio-lancar"
          onPress={() => router.push(rotaDe('lancar'))}
          accessibilityRole="button"
          accessibilityLabel="Lançar"
          className="absolute right-5 flex-row items-center gap-2 rounded-full px-5 py-3.5 active:opacity-80"
          style={{
            bottom: 28,
            backgroundColor: colors.accent,
            shadowColor: colors.accent,
            shadowOpacity: 0.4,
            shadowRadius: 14,
            shadowOffset: { width: 0, height: 4 },
            elevation: 6,
          }}
        >
          <Plus size={18} color={colors.textInverse} strokeWidth={3} />
          <Text className="font-bold text-sm" style={{ color: colors.textInverse }}>
            Lançar
          </Text>
        </Pressable>
      )}
    </Screen>
  );
}
