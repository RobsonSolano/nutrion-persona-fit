import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Share2 } from 'lucide-react-native';
import Constants from 'expo-constants';
import * as Haptics from 'expo-haptics';
import { Button, Card, Input, Screen } from '@/components/ui';
import { useAlert } from '@/components/GlobalAlertProvider';
import MapaRota from '@/components/cardio/MapaRota';
import ParciaisBarras from '@/components/cardio/ParciaisBarras';
import { useAuth } from '@/hooks/useAuth';
import { useEnviarCardioGps } from '@/hooks/useCardioEnvio';
import { useProfile } from '@/hooks/useProfile';
import { useAbrirCompartilharCardio } from '@/hooks/useAbrirCompartilharCardio';
import { useCadenciaDoResumo } from '@/hooks/useCadenciaDoResumo';
import { useCardioGpsStore } from '@/stores/useCardioGpsStore';
import { modalidade, rotuloModalidade } from '@/lib/cardioActivity';
import { qualidadeGps, type PontoGps } from '@/lib/cardioGps';
import AvisoGpsBateria from '@/components/cardio/AvisoGpsBateria';
import { mediasDoResumo } from '@/lib/cardioMedias';
import { finalizarRota, metricasAoVivo } from '@/lib/cardioSessao';
import { avisoLacunaGps, barrasParciais, montarPayloadResumo, textoQualidadeGps } from '@/lib/cardioResumo';
import {
  formatDistanciaKm,
  formatKcalValor,
  formatRitmo,
  formatTempo,
  formatVelocidade,
  formatVelocidadeValor,
  quandoFoi,
} from '@/lib/cardioFormat';
import { colors } from '@/lib/theme';

const VOLTAR = '/(tabs)/treino' as const;

function Numero({ rotulo, valor, testID }: { rotulo: string; valor: string; testID?: string }) {
  return (
    <View className="w-1/2 p-1.5">
      <View className="rounded-2xl border border-border bg-surface-muted p-3">
        <Text className="text-text text-lg font-bold" testID={testID}>
          {valor}
        </Text>
        <Text className="text-text-muted text-[11px] mt-0.5">{rotulo}</Text>
      </View>
    </View>
  );
}

export default function CardioResumoScreen() {
  const router = useRouter();
  const alert = useAlert();
  const { user } = useAuth();
  const profileQ = useProfile();
  const { enviar, enviando: enviandoRede } = useEnviarCardioGps();

  const fase = useCardioGpsStore((s) => s.fase);
  const sessao = useCardioGpsStore((s) => s.sessao);
  const draftId = useCardioGpsStore((s) => s.draftId);
  const clientId = useCardioGpsStore((s) => s.clientId);

  const [pontos, setPontos] = useState<PontoGps[] | null>(null);
  const [notas, setNotas] = useState('');
  const [salvando, setSalvando] = useState(false);
  const travado = useRef(false);
  // Sem sessão finalizada no store: tenta o rascunho do disco; se não houver, volta para o Treino.
  useEffect(() => {
    if (fase === 'finalizado') return;
    if (!user?.id) return;
    let vivo = true;
    void useCardioGpsStore
      .getState()
      .hidratar(user.id)
      .then((r) => {
        if (vivo && r !== 'finalizado') router.replace(VOLTAR);
      })
      .catch(() => {
        if (vivo) router.replace(VOLTAR);
      });
    return () => {
      vivo = false;
    };
  }, [fase, user?.id, router]);

  useEffect(() => {
    if (fase !== 'finalizado' || !draftId) return;
    let vivo = true;
    void useCardioGpsStore
      .getState()
      .lerPontosDoRascunho()
      .then((p) => {
        if (vivo) setPontos(p);
      })
      .catch(() => {
        if (vivo) setPontos([]);
      });
    return () => {
      vivo = false;
    };
  }, [fase, draftId]);

  const pesoKg = profileQ.data?.weight_kg ?? null;
  const pronto = fase === 'finalizado' && !!sessao && sessao.finalizadoEm !== null && pontos !== null;

  const rota = useMemo(() => (pontos ? finalizarRota(pontos) : null), [pontos]);
  // Mesma linha que vai ser salva (suavizada, simplificada e sem esporas nas pontas).
  const segmentos = rota?.segmentos;
  const metricas = useMemo(
    () => (sessao && sessao.finalizadoEm !== null ? metricasAoVivo(sessao, sessao.finalizadoEm, pesoKg) : null),
    [sessao, pesoKg],
  );

  const medias = useMemo(
    () =>
      metricas
        ? mediasDoResumo({ movimentoS: metricas.movimentoS, distanciaM: metricas.distanciaM, totalS: metricas.totalS })
        : null,
    [metricas],
  );

  // Os hooks ficam acima do retorno antecipado.
  const { cadencia, aguardar } = useCadenciaDoResumo(sessao, metricas, draftId, pronto);
  const abrirTelaCompartilhar = useAbrirCompartilharCardio();

  if (!pronto || !sessao || !metricas) {
    return (
      <Screen variant="hero" edges={['top', 'bottom']}>
        <View className="flex-1 items-center justify-center" testID="cardio-resumo-carregando">
          <ActivityIndicator color={colors.accent} />
        </View>
      </Screen>
    );
  }

  const mod = modalidade(sessao.tipo);
  const comDistancia = metricas.distanciaM > 0;
  const maxMps = sessao.trajeto.maxVelocidadeMps;
  const barras = barrasParciais(metricas.splits, mod.usaKmh);
  const avisoGps = avisoLacunaGps(qualidadeGps(sessao.trajeto), sessao.trajeto.tempoAtivoS);
  const titulo = `Resumo da ${rotuloModalidade(sessao.tipo).toLowerCase()}`;
  const subtitulo = quandoFoi(new Date(sessao.iniciadoEm), new Date());

  function voltarAoTreino() {
    router.replace(VOLTAR);
  }

  async function salvar() {
    if (travado.current || !sessao || !draftId || !clientId) return;
    travado.current = true;
    setSalvando(true);
    try {
      const cad = await aguardar();
      const payload = montarPayloadResumo({
        sessao,
        clientId,
        pontos: pontos ?? [],
        pesoKg,
        notas,
        devicePlatform: Platform.OS === 'android' ? 'android' : 'ios',
        appVersion: Constants.expoConfig?.version ?? null,
        cadencia: cad,
      });
      const r = await enviar(draftId, payload);
      if (r === 'enviado') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        alert.showAlert({
          title: 'Cárdio salvo 💪',
          message: 'Conta como treino de hoje e entra na sua sequência.',
          type: 'success',
        });
      } else {
        alert.showAlert({
          title: 'Sem conexão',
          message: 'Seu cárdio ficou salvo no aparelho e será enviado quando a internet voltar.',
          type: 'warning',
        });
      }
      useCardioGpsStore.getState().limpar();
      voltarAoTreino();
    } catch (err) {
      alert.showError(err);
    } finally {
      travado.current = false;
      setSalvando(false);
    }
  }

  function abrirCompartilhar() {
    if (!sessao || !metricas) return;
    abrirTelaCompartilhar({
      tipo: sessao.tipo,
      distanceM: metricas.distanciaM,
      elapsedS: metricas.totalS,
      movingS: metricas.movimentoS,
      kcal: metricas.kcal,
      polyline: rota?.polyline ?? null,
      quebras: rota?.quebras ?? null,
    });
  }

  function pedirDescarte() {
    if (salvando) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    Alert.alert(
      'Descartar esta atividade?',
      'O trajeto gravado será apagado do aparelho. Essa ação não pode ser desfeita.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Descartar',
          style: 'destructive',
          onPress: async () => {
            if (travado.current) return;
            travado.current = true;
            try {
              await useCardioGpsStore.getState().descartar();
              alert.showAlert({ title: 'Atividade descartada', type: 'info' });
              voltarAoTreino();
            } catch (err) {
              alert.showError(err);
            } finally {
              travado.current = false;
            }
          },
        },
      ],
    );
  }

  return (
    <Screen variant="hero" edges={['top', 'bottom']}>
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <View className="px-5 py-3 border-b border-border-subtle">
          <Text className="text-text font-semibold text-base" testID="cardio-resumo-titulo">
            {titulo}
          </Text>
          <Text className="text-text-muted text-[11px]">{subtitulo}</Text>
        </View>

        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 40, gap: 16 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {rota ? (
            <MapaRota polyline={rota.polyline} segmentos={segmentos} altura={220} testID="cardio-resumo-mapa" />
          ) : null}

          {comDistancia && (
            <View className="flex-row items-end">
              <View className="flex-1">
                <Text className="text-text-muted text-[11px] uppercase tracking-wide">Distância</Text>
                <Text className="text-text text-3xl font-bold" testID="cardio-resumo-distancia">
                  {formatDistanciaKm(metricas.distanciaM)}
                </Text>
              </View>
              <View className="items-end">
                <Text className="text-text-muted text-[11px] uppercase tracking-wide">
                  {mod.usaKmh ? 'Média' : 'Ritmo'}
                </Text>
                <Text className="text-text text-lg font-bold" testID="cardio-resumo-ritmo">
                  {mod.usaKmh
                    ? formatVelocidade(medias?.velocidadeMediaMps ?? null)
                    : formatRitmo(medias?.ritmoMedioSegKm ?? null)}
                </Text>
              </View>
            </View>
          )}

          <View className="flex-row flex-wrap -mx-1.5">
            <Numero rotulo="em movimento" valor={formatTempo(metricas.movimentoS)} />
            <Numero rotulo="tempo total" valor={formatTempo(metricas.totalS)} />
            <Numero rotulo="≈ kcal" valor={formatKcalValor(metricas.kcal)} />
            {comDistancia && <Numero rotulo="km/h máx." valor={formatVelocidadeValor(maxMps)} />}
            {cadencia && (
              <Numero
                rotulo="passos/min"
                valor={String(Math.round(cadencia.mediaSpm))}
                testID="cardio-resumo-cadencia"
              />
            )}
          </View>

          {barras.length > 0 && (
            <Card padding="md">
              <Text className="text-text text-sm font-semibold mb-3">Parciais por km</Text>
              <ParciaisBarras barras={barras} testID="cardio-resumo-parciais" />
              <Text className="text-text-muted text-[11px] mt-3">
                Instante de cada km interpolado entre dois pontos de GPS.
              </Text>
            </Card>
          )}

          <Text className="text-text-muted text-xs" testID="cardio-resumo-qualidade">
            {textoQualidadeGps(sessao.trajeto)}
          </Text>
          {avisoGps ? <AvisoGpsBateria testID="cardio-resumo-aviso-gps" texto={avisoGps} comMargem={false} /> : null}

          <Input
            label="Notas"
            value={notas}
            onChangeText={setNotas}
            placeholder="Opcional"
            multiline
            maxLength={500}
            testID="cardio-gps-notas"
          />

          <View className="gap-3">
            <Button
              label="Salvar como treino"
              onPress={salvar}
              loading={salvando || enviandoRede}
              disabled={salvando || enviandoRede}
              fullWidth
              testID="cardio-gps-salvar"
            />
            <Button
              label="Compartilhar imagem"
              variant="secondary"
              icon={<Share2 size={18} color={colors.text} />}
              onPress={abrirCompartilhar}
              disabled={salvando || enviandoRede}
              fullWidth
              testID="cardio-gps-compartilhar"
            />
            <Button
              label="Descartar"
              variant="danger"
              onPress={pedirDescarte}
              disabled={salvando || enviandoRede}
              fullWidth
              testID="cardio-gps-descartar"
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
