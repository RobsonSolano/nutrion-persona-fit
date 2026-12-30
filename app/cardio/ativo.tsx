import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { ChevronDown, Pause, Play } from 'lucide-react-native';
import { Button, Screen } from '@/components/ui';
import { useAlert } from '@/components/GlobalAlertProvider';
import AvisoGpsBateria from '@/components/cardio/AvisoGpsBateria';
import BotaoSegurar from '@/components/cardio/BotaoSegurar';
import MapaAoVivo from '@/components/cardio/MapaAoVivo';
import MetricasAoVivo from '@/components/cardio/MetricasAoVivo';
import { useAgoraTick } from '@/hooks/useAgoraTick';
import { useAguardarGps } from '@/hooks/useAguardarGps';
import { useAuth } from '@/hooks/useAuth';
import { useGuardaCardioLiberado } from '@/hooks/useGuardaCardio';
import { useProfile } from '@/hooks/useProfile';
import { modalidade, rotuloModalidade } from '@/lib/cardioActivity';
import {
  dicaPrecisaoAguardando,
  fraseAguardando,
  seloAguardando,
  seloGravando,
  subtituloGravacao,
  tipoGpsDoParametro,
} from '@/lib/cardioAoVivo';
import { PRECISAO_MAX_M, gpsPronto, segundosSemGps } from '@/lib/cardioGps';
import { metricasAoVivo, type SessaoGps } from '@/lib/cardioSessao';
import { colors } from '@/lib/theme';
import { pedirPermissaoNotificacaoGps } from '@/services/cardioPermissao';
import { useCadenciaAoVivo, useCadenciaStore } from '@/stores/useCadenciaStore';
import { gpsEmAndamento, useCardioGpsStore } from '@/stores/useCardioGpsStore';

const TREINO = '/(tabs)/treino' as Href;
const RESUMO = '/cardio/resumo' as Href;

function Selo({ texto, ok }: { texto: string; ok: boolean }) {
  return (
    <View
      className={`self-start rounded-full border px-3 py-1 ${
        ok ? 'border-accent bg-accent/10' : 'border-border bg-surface-raised'
      }`}
    >
      <Text className={`text-[12px] font-semibold ${ok ? 'text-accent' : 'text-text-dim'}`}>
        {texto}
      </Text>
    </View>
  );
}

/** Recalcula as métricas a cada segundo sem re-renderizar a tela inteira. */
function MetricasComTick({
  sessao,
  pesoKg,
  usaKmh,
}: {
  sessao: SessaoGps;
  pesoKg: number | null;
  usaKmh: boolean;
}) {
  const agora = useAgoraTick();
  const cadenciaSpm = useCadenciaAoVivo(agora);
  return (
    <MetricasAoVivo
      metricas={metricasAoVivo(sessao, agora, pesoKg)}
      usaKmh={usaKmh}
      cadenciaSpm={cadenciaSpm}
    />
  );
}

/** Sem leitura boa por 30 s gravando: provável GPS cortado pela economia de bateria. */
const SEM_GPS_AVISO_S = 30;

/** Aviso ao vivo (tique de 1 s próprio): o celular parou de entregar o GPS durante a gravação. */
function AvisoGpsPausado({ sessao }: { sessao: SessaoGps }) {
  const agora = useAgoraTick();
  const semGps = segundosSemGps(sessao.trajeto, agora);
  if (sessao.pausa !== null || semGps === null || semGps < SEM_GPS_AVISO_S) return null;
  return (
    <View className="pt-2">
      <AvisoGpsBateria
        testID="cardio-aviso-gps-pausado"
        texto={`Sem leitura do GPS há ${semGps} s. Se você está em movimento, a economia de bateria do celular pode estar pausando o GPS.`}
      />
    </View>
  );
}

const DICA_BATERIA_KEY = 'cardio:dica-bateria-vista';

/** Dica de bateria (só Android, uma vez): mostrar enquanto não for dispensada. */
function useDicaBateria(): [boolean, () => void] {
  const [mostrar, setMostrar] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    AsyncStorage.getItem(DICA_BATERIA_KEY)
      .then((v) => setMostrar(v === null))
      .catch(() => setMostrar(false));
  }, []);
  const dispensar = () => {
    setMostrar(false);
    void AsyncStorage.setItem(DICA_BATERIA_KEY, '1').catch(() => undefined);
  };
  return [mostrar, dispensar];
}

function LinhaAutoPausa({ valor, onChange }: { valor: boolean; onChange: (v: boolean) => void }) {
  return (
    <View className="flex-row items-center gap-3 px-5 py-3">
      <View className="flex-1">
        <Text className="text-text font-semibold text-sm">Auto-pausa</Text>
        <Text className="text-text-muted text-[12px]">
          Pausa sozinho quando você para por alguns segundos
        </Text>
      </View>
      <Switch
        testID="cardio-auto-pausa"
        value={valor}
        onValueChange={onChange}
        trackColor={{ false: colors.border, true: colors.accentDeep }}
        thumbColor={valor ? colors.accent : colors.textDim}
      />
    </View>
  );
}

export default function CardioAtivoScreen() {
  const router = useRouter();
  const alert = useAlert();
  const { user } = useAuth();
  const profileQ = useProfile();
  const params = useLocalSearchParams<{ tipo?: string }>();
  useGuardaCardioLiberado();

  const fase = useCardioGpsStore((s) => s.fase);
  const tipoStore = useCardioGpsStore((s) => s.tipo);
  const sessao = useCardioGpsStore((s) => s.sessao);
  const rotaDesenho = useCardioGpsStore((s) => s.rotaDesenho);
  const ultimaLeitura = useCardioGpsStore((s) => s.ultimaLeitura);
  const ultimoEvento = useCardioGpsStore((s) => s.ultimoEvento);

  const tipoParam = tipoGpsDoParametro(params.tipo);
  const aguardando = fase === 'ocioso' && tipoParam !== null;
  const gravacao = gpsEmAndamento({ fase });

  const [autoPausa, setAutoPausa] = useState(false);
  const [dicaBateria, dispensarDicaBateria] = useDicaBateria();
  const [iniciando, setIniciando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const iniciandoRef = useRef(false);
  const avisoTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const leitura = useAguardarGps(aguardando && !iniciando);

  // Liga a observação do pedômetro (idempotente).
  useEffect(() => {
    useCadenciaStore.getState().ligarCadencia();
  }, []);

  // Roteamento por fase.
  useEffect(() => {
    if (fase === 'finalizado') router.replace(RESUMO);
    else if (fase === 'recuperacao') router.replace(TREINO);
  }, [fase, router]);

  // Evento de auto-pausa/retomada: haptic leve e aviso curto.
  // Começa com o evento já existente na montagem para não avisar de novo ao reabrir a tela.
  const ultimoEventoVisto = useRef<number | null>(ultimoEvento?.em ?? null);
  useEffect(() => {
    if (!ultimoEvento || ultimoEvento.em === ultimoEventoVisto.current) return;
    ultimoEventoVisto.current = ultimoEvento.em;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    mostrarAviso(ultimoEvento.tipo === 'autoPausou' ? 'Auto-pausa' : 'Retomado');
  }, [ultimoEvento]);

  useEffect(() => () => clearTimeout(avisoTimer.current), []);

  function mostrarAviso(texto: string) {
    clearTimeout(avisoTimer.current);
    setAviso(texto);
    avisoTimer.current = setTimeout(() => setAviso(null), 2500);
  }

  async function comecar() {
    if (!tipoParam || !user || iniciandoRef.current) return;
    iniciandoRef.current = true;
    setIniciando(true); // desliga o observador antes de iniciar o rastreio
    try {
      // Notificação primeiro e aguardada: o diálogo fecha antes do foreground service ligar e
      // não disputa a tela com o de movimento. Nenhum dos dois bloqueia a gravação nem lança.
      await pedirPermissaoNotificacaoGps();
      void useCadenciaStore.getState().prepararCadencia(tipoParam);
      await useCardioGpsStore.getState().iniciar({ tipo: tipoParam, autoPausa, userId: user.id });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      alert.showError(err);
      setIniciando(false);
    } finally {
      iniciandoRef.current = false;
    }
  }

  async function agir(fn: () => Promise<void>) {
    try {
      await fn();
    } catch (err) {
      alert.showError(err);
    }
  }

  function alternarAuto(v: boolean) {
    setAutoPausa(v);
    if (gravacao) void agir(() => useCardioGpsStore.getState().alternarAutoPausa(v));
  }

  async function concluirParar() {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    try {
      await useCardioGpsStore.getState().parar();
      router.replace(RESUMO);
    } catch (err) {
      alert.showError(err);
    }
  }

  const voltar = () => router.replace(TREINO);

  // Sem nada para mostrar.
  if (!aguardando && !gravacao) {
    if (fase === 'finalizado' || fase === 'recuperacao') return <Screen edges={['top', 'bottom']}><View /></Screen>;
    return (
      <Screen variant="hero" edges={['top', 'bottom']}>
        <View className="flex-1 items-center justify-center gap-4 px-8">
          <Text className="text-text-dim text-base text-center">
            Nenhuma atividade em andamento.
          </Text>
          <Button label="Voltar" variant="secondary" onPress={voltar} testID="cardio-gps-voltar" />
        </View>
      </Screen>
    );
  }

  // Aguardando GPS (CA-11).
  if (aguardando && tipoParam) {
    const acc = leitura?.acc ?? null;
    const pronto = gpsPronto(acc);
    const selo = seloAguardando(acc);
    return (
      <Screen variant="hero" edges={['top', 'bottom']}>
        <View className="px-5 py-3 border-b border-border-subtle">
          <Text className="text-text font-semibold text-base">{rotuloModalidade(tipoParam)}</Text>
          <Text className="text-text-muted text-[11px]">Aguardando GPS</Text>
        </View>
        <View className="flex-1">
          <MapaAoVivo
            posicao={leitura}
            segmentos={[]}
            aguardando
          />
        </View>
        <View className="gap-3 pt-3">
          <View className="px-5 gap-1">
            <Selo texto={selo.texto} ok={selo.pronto} />
            <Text className="text-text-dim text-[13px] mt-1">{fraseAguardando(pronto)}</Text>
          </View>
          {dicaBateria ? (
            <AvisoGpsBateria
              testID="cardio-dica-bateria"
              texto="No Android, a economia de bateria pode pausar o GPS com a tela bloqueada e o trajeto fica incompleto."
              onEntendi={dispensarDicaBateria}
            />
          ) : null}
          <LinhaAutoPausa valor={autoPausa} onChange={setAutoPausa} />
          <View className="px-5 pb-4 gap-2">
            <Button
              label="Iniciar"
              testID="cardio-gps-iniciar"
              disabled={!pronto || iniciando}
              loading={iniciando}
              onPress={comecar}
              fullWidth
            />
            {pronto ? null : (
              <>
                <Text className="text-text-muted text-[12px] text-center">
                  {dicaPrecisaoAguardando}
                </Text>
                <Button
                  label="Começar assim mesmo"
                  variant="ghost"
                  testID="cardio-gps-comecar-assim"
                  disabled={iniciando}
                  onPress={comecar}
                  fullWidth
                />
              </>
            )}
          </View>
        </View>
      </Screen>
    );
  }

  // Gravando / pausado (CA-13).
  if (!sessao) return <Screen edges={['top', 'bottom']}><View /></Screen>;
  const tipo = tipoStore ?? sessao.tipo;
  const usaKmh = modalidade(tipo).usaKmh;
  const pausado = fase === 'pausado';
  const descartado = ultimaLeitura !== null && ultimaLeitura.acc > PRECISAO_MAX_M;

  return (
    <Screen variant="hero" edges={['top', 'bottom']}>
      <View className="flex-row items-center gap-3 px-5 py-3 border-b border-border-subtle">
        <View className="flex-1">
          <Text className="text-text font-semibold text-base">{rotuloModalidade(tipo)}</Text>
          <Text className="text-text-muted text-[11px]">{subtituloGravacao(sessao.pausa)}</Text>
        </View>
        {sessao.pausa === 'auto' ? (
          <View className="rounded-full bg-warn/20 px-2.5 py-1">
            <Text className="text-warn text-[11px] font-bold">AUTO-PAUSA</Text>
          </View>
        ) : null}
        <Pressable
          testID="cardio-gps-minimizar"
          accessibilityLabel="Minimizar"
          onPress={voltar}
          hitSlop={12}
          className="h-10 w-10 rounded-2xl bg-surface-raised border border-border items-center justify-center active:opacity-70"
        >
          <ChevronDown size={18} color={colors.textDim} />
        </Pressable>
      </View>

      <View style={{ height: 220 }}>
        <MapaAoVivo posicao={ultimaLeitura} segmentos={rotaDesenho} altura={220} />
      </View>
      <View className="flex-row items-center gap-2 px-5 pt-2">
        <Selo texto={seloGravando(ultimaLeitura?.acc ?? null, descartado)} ok={!descartado} />
        {aviso ? <Text className="text-warn text-[12px] font-semibold">{aviso}</Text> : null}
      </View>
      <AvisoGpsPausado sessao={sessao} />

      <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
        <MetricasComTick sessao={sessao} pesoKg={profileQ.data?.weight_kg ?? null} usaKmh={usaKmh} />
        <LinhaAutoPausa valor={sessao.autoPausaLigada} onChange={alternarAuto} />
      </ScrollView>

      <View className="px-5 pb-4 pt-2 gap-2 items-center">
        <View className="flex-row items-center justify-center gap-6">
          {pausado ? (
            <Pressable
              testID="cardio-gps-retomar"
              accessibilityLabel="Retomar"
              onPress={() => agir(() => useCardioGpsStore.getState().retomar())}
              className="h-20 w-20 rounded-full bg-accent items-center justify-center active:opacity-80"
            >
              <Play size={30} color={colors.bgDeep} fill={colors.bgDeep} />
            </Pressable>
          ) : (
            <Pressable
              testID="cardio-gps-pausar"
              accessibilityLabel="Pausar"
              onPress={() => agir(() => useCardioGpsStore.getState().pausar())}
              className="h-20 w-20 rounded-full bg-surface-raised border border-border-strong items-center justify-center active:opacity-80"
            >
              <Pause size={30} color={colors.text} fill={colors.text} />
            </Pressable>
          )}
          {pausado ? (
            <BotaoSegurar
              testID="cardio-gps-parar"
              onConcluir={concluirParar}
              onSoltouCedo={() => mostrarAviso('Segure o botão para parar')}
            />
          ) : null}
        </View>
        <Text className="text-text-muted text-[12px] text-center">
          {pausado ? 'Segure o quadrado para parar (evita toque acidental no bolso).' : 'Pause para ver o botão Parar.'}
        </Text>
      </View>
    </Screen>
  );
}
