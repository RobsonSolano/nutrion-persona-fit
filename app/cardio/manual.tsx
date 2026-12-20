import { useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Constants from 'expo-constants';
import * as Haptics from 'expo-haptics';
import { ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { Button, Card, Input, Screen } from '@/components/ui';
import { useAlert } from '@/components/GlobalAlertProvider';
import { useLogCardio } from '@/hooks/useCardio';
import { useGuardaCardioLiberado } from '@/hooks/useGuardaCardio';
import { useProfile } from '@/hooks/useProfile';
import { colors } from '@/lib/theme';
import { diaLocalIso, somarDias } from '@/lib/diaLocal';
import {
  MSG_CARDIO,
  estimarCalorias,
  modalidade,
  montarInicio,
  montarPayloadManual,
  notaEstimativa,
  novoUuidV4,
  parseDistanciaKm,
  parseHora,
  validarLancamentoManual,
  tipoDoParametro,
} from '@/lib/cardioActivity';
import {
  formatHora,
  formatRitmo,
  formatTempo,
  formatVelocidade,
  rotuloDia,
} from '@/lib/cardioFormat';

/** Inteiro digitado ("", "40") → número; vazio = 0; inválido = NaN. */
function inteiro(t: string): number {
  const s = t.trim();
  if (!s) return 0;
  return /^\d+$/.test(s) ? Number(s) : NaN;
}

export default function CardioManualScreen() {
  const router = useRouter();
  const alert = useAlert();
  const profileQ = useProfile();
  const log = useLogCardio();
  const params = useLocalSearchParams<{ tipo?: string }>();
  useGuardaCardioLiberado();

  const tipo = tipoDoParametro(params.tipo) ?? 'corrida';
  const mod = modalidade(tipo);

  // Chave de idempotência: uma por abertura da tela; reenviar reaproveita.
  const clientId = useRef(novoUuidV4());
  const enviando = useRef(false);

  const hoje = diaLocalIso();
  const [dia, setDia] = useState(hoje);
  const [hora, setHora] = useState(() => formatHora(new Date()));
  const [horas, setHoras] = useState('');
  const [minutos, setMinutos] = useState('');
  const [distancia, setDistancia] = useState('');
  const [rpm, setRpm] = useState('');
  const [caloriasTxt, setCaloriasTxt] = useState('');
  const [notas, setNotas] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const elapsedS = (inteiro(horas) * 60 + inteiro(minutos)) * 60;
  const duracaoOk = Number.isFinite(elapsedS) && elapsedS > 0;
  const dist = mod.temDistancia
    ? parseDistanciaKm(distancia)
    : { metros: null, erro: null };
  const distanciaM = dist.metros && dist.metros > 0 ? dist.metros : null;

  const pesoKg = profileQ.data?.weight_kg ?? null;
  const estimativa = useMemo(
    () =>
      duracaoOk
        ? estimarCalorias({ tipo, elapsedS, distanceM: distanciaM, pesoKg })
        : null,
    [duracaoOk, tipo, elapsedS, distanciaM, pesoKg],
  );
  const caloriasEditadas = caloriasTxt.trim() !== '';

  // Prévia (ritmo/velocidade + duração) só com distância e tempo.
  const previa =
    duracaoOk && distanciaM
      ? {
          rotulo: mod.usaKmh ? 'Velocidade média' : 'Ritmo médio',
          valor: mod.usaKmh
            ? formatVelocidade(distanciaM / elapsedS)
            : formatRitmo(elapsedS / (distanciaM / 1000)),
        }
      : null;

  async function salvar() {
    if (enviando.current) return;
    setErro(null);

    const horaParse = parseHora(hora);
    if (!horaParse) {
      setErro('Hora inválida. Use o formato HH:MM, como 07:30.');
      return;
    }
    if (!Number.isFinite(elapsedS)) {
      setErro('Duração inválida. Use só números inteiros.');
      return;
    }
    if (dist.erro) {
      setErro(dist.erro);
      return;
    }
    const rpmNum = mod.temRpm ? inteiro(rpm) : 0;
    if (!Number.isFinite(rpmNum)) {
      setErro(MSG_CARDIO.rpm);
      return;
    }
    let calorias: number | null = estimativa?.kcal ?? null;
    if (caloriasEditadas) {
      const c = caloriasTxt.trim();
      if (!/^\d+$/.test(c)) {
        setErro(MSG_CARDIO.calorias);
        return;
      }
      calorias = Number(c);
    }

    const form = {
      tipo,
      inicio: montarInicio(dia, horaParse),
      elapsedS,
      distanciaM,
      rpm: mod.temRpm && rpmNum > 0 ? rpmNum : null,
      calorias,
      notas,
    };
    const msg = validarLancamentoManual(form, new Date());
    if (msg) {
      setErro(msg);
      return;
    }

    enviando.current = true;
    try {
      await log.mutateAsync(
        montarPayloadManual({
          ...form,
          clientId: clientId.current,
          devicePlatform: Platform.OS === 'android' ? 'android' : 'ios',
          appVersion: Constants.expoConfig?.version ?? null,
          caloriasEditadas,
        }),
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      alert.showAlert({
        title: 'Cárdio salvo 💪',
        message: 'Conta como treino de hoje e entra na sua sequência.',
        type: 'success',
      });
      router.back();
    } catch (err) {
      alert.showError(err);
    } finally {
      enviando.current = false;
    }
  }

  return (
    <Screen variant="hero" edges={['top', 'bottom']}>
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <View className="flex-row items-center justify-between px-5 py-3 border-b border-border-subtle">
          <Pressable
            onPress={() => router.back()}
            hitSlop={12}
            testID="cardio-manual-fechar"
            className="h-10 w-10 rounded-2xl bg-surface-raised border border-border items-center justify-center active:opacity-70"
          >
            <X size={18} color={colors.textDim} />
          </Pressable>
          <Text className="text-text font-semibold">Lançar cárdio</Text>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView
          contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 40 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View>
            <Text
              className="text-text text-2xl font-bold"
              testID="cardio-manual-titulo"
            >
              Lançar {mod.rotulo.toLowerCase()}
            </Text>
            <Text className="text-text-dim text-sm mt-1">
              Manual · conta como treino de hoje
            </Text>
          </View>

          <View className="flex-row gap-3">
            <View style={{ flex: 3 }}>
              <Text className="text-text-dim text-xs uppercase tracking-widest mb-2">
                Data
              </Text>
              <View className="flex-row items-center justify-between rounded-2xl border border-border bg-surface px-2 py-2.5">
                <Pressable
                  testID="cardio-dia-anterior"
                  hitSlop={8}
                  onPress={() => setDia((d) => somarDias(d, -1))}
                  className="h-8 w-8 items-center justify-center active:opacity-60"
                >
                  <ChevronLeft size={18} color={colors.textDim} />
                </Pressable>
                <Text
                  className="text-text text-sm font-semibold"
                  testID="cardio-dia-rotulo"
                >
                  {rotuloDia(dia, hoje)}
                </Text>
                <Pressable
                  testID="cardio-dia-proximo"
                  hitSlop={8}
                  disabled={dia >= hoje}
                  onPress={() => setDia((d) => somarDias(d, 1))}
                  className={`h-8 w-8 items-center justify-center ${
                    dia >= hoje ? 'opacity-30' : 'active:opacity-60'
                  }`}
                >
                  <ChevronRight size={18} color={colors.textDim} />
                </Pressable>
              </View>
            </View>
            <View style={{ flex: 2 }}>
              <Input
                label="Hora"
                value={hora}
                onChangeText={setHora}
                placeholder="07:30"
                keyboardType="numbers-and-punctuation"
                maxLength={5}
                testID="cardio-hora"
              />
            </View>
          </View>

          <View className="flex-row gap-3">
            <View className="flex-1">
              <Input
                label="Horas"
                value={horas}
                onChangeText={setHoras}
                placeholder="0"
                keyboardType="number-pad"
                maxLength={2}
                testID="cardio-horas"
              />
            </View>
            <View className="flex-1">
              <Input
                label="Minutos"
                value={minutos}
                onChangeText={setMinutos}
                placeholder="0"
                keyboardType="number-pad"
                maxLength={3}
                testID="cardio-minutos"
              />
            </View>
          </View>

          {mod.temDistancia && (
            <Input
              label="Distância (km)"
              value={distancia}
              onChangeText={setDistancia}
              placeholder="0,0"
              keyboardType="decimal-pad"
              testID="cardio-distancia"
            />
          )}

          {mod.temRpm && (
            <Input
              label="RPM médio (painel da bike)"
              value={rpm}
              onChangeText={setRpm}
              placeholder="Opcional"
              keyboardType="number-pad"
              maxLength={3}
              testID="cardio-rpm"
            />
          )}

          {duracaoOk && (
            <Card padding="md">
              <View className="flex-row">
                {previa && (
                  <View className="flex-1">
                    <Text className="text-text-dim text-xs">{previa.rotulo}</Text>
                    <Text
                      className="text-text text-lg font-bold mt-0.5"
                      testID="cardio-previa-ritmo"
                    >
                      {previa.valor}
                    </Text>
                  </View>
                )}
                <View className="flex-1">
                  <Text className="text-text-dim text-xs">Duração</Text>
                  <Text
                    className="text-text text-lg font-bold mt-0.5"
                    testID="cardio-previa-duracao"
                  >
                    {formatTempo(elapsedS)}
                  </Text>
                </View>
              </View>
            </Card>
          )}

          <View>
            <Input
              label="Calorias"
              value={caloriasTxt}
              onChangeText={setCaloriasTxt}
              placeholder={estimativa ? `≈ ${estimativa.kcal}` : 'Opcional'}
              keyboardType="number-pad"
              maxLength={5}
              testID="cardio-calorias"
            />
            <View className="flex-row items-center justify-between mt-2 gap-3">
              <Text
                className="text-text-muted text-xs flex-1"
                testID="cardio-calorias-nota"
              >
                {caloriasEditadas
                  ? 'Valor informado por você'
                  : estimativa
                    ? `Estimativa: ${estimativa.kcal} kcal (${notaEstimativa(estimativa)}). Digite para usar o valor do relógio.`
                    : 'Informe a duração para ver a estimativa.'}
              </Text>
              {caloriasEditadas && (
                <Pressable
                  testID="cardio-calorias-estimar"
                  onPress={() => setCaloriasTxt('')}
                  hitSlop={8}
                  className="rounded-full border border-border px-3 py-1.5 active:opacity-70"
                >
                  <Text className="text-accent text-xs font-semibold">
                    Estimar
                  </Text>
                </Pressable>
              )}
            </View>
          </View>

          <Input
            label="Notas"
            value={notas}
            onChangeText={setNotas}
            placeholder="Opcional"
            multiline
            maxLength={500}
            testID="cardio-notas"
          />

          {erro && (
            <Text className="text-danger text-sm" testID="cardio-erro">
              {erro}
            </Text>
          )}

          <Button
            label="Salvar como treino"
            onPress={salvar}
            loading={log.isPending}
            testID="cardio-salvar"
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
