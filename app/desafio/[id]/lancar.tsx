import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { Button, Card, Input, Screen } from '@/components/ui';
import { useAlert } from '@/components/GlobalAlertProvider';
import SeletorAtividade from '@/components/desafios/lancar/SeletorAtividade';
import { useCatalogoAtividades } from '@/hooks/useCatalogoAtividades';
import { useDesafio } from '@/hooks/useDesafioDetalhe';
import { useGuardaDesafios } from '@/hooks/useGuardaDesafios';
import { useFavoritosAtividades, useLancarDesafio } from '@/hooks/useLancarDesafio';
import { parseDistanciaKm, parseHora, montarInicio } from '@/lib/cardioActivity';
import { formatHora, rotuloDia } from '@/lib/cardioFormat';
import {
  MSG_LANCAMENTO,
  NOME_OUTRO_MAX,
  TITULO_MAX,
  diasPermitidos,
  ehOutro,
  montarPayloadLancamento,
  parseCalorias,
  regraDoDesafio,
  validarLancamento,
} from '@/lib/challengeLancamento';
import { hojeDoDesafio } from '@/lib/challengePeriods';
import { explicarPontos, type TipoAtividade } from '@/lib/challengeScoring';
import { friendlyMessage } from '@/lib/friendlyError';
import { captureError } from '@/lib/sentry';
import { colors } from '@/lib/theme';
import type { AtividadeCatalogo } from '@/types/desafios';

/** Inteiro digitado ("", "40") → número; vazio = NaN (duração é obrigatória). */
function inteiro(t: string): number {
  const s = t.trim();
  return /^\d+$/.test(s) ? Number(s) : NaN;
}

export default function LancarDesafioScreen() {
  const router = useRouter();
  const alert = useAlert();
  const { id } = useLocalSearchParams<{ id: string }>();
  useGuardaDesafios();

  const detalhe = useDesafio(id);
  const catalogoQ = useCatalogoAtividades();
  const favoritosQ = useFavoritosAtividades();
  const lancar = useLancarDesafio(id ?? 'none');
  const enviando = useRef(false);

  const d = detalhe.data;

  const [atividade, setAtividade] = useState<AtividadeCatalogo | null>(null);
  const [dia, setDia] = useState<string | null>(null);
  const [hora, setHora] = useState(() => formatHora(new Date()));
  const [duracao, setDuracao] = useState('');
  const [distancia, setDistancia] = useState('');
  const [caloriasTxt, setCaloriasTxt] = useState('');
  const [titulo, setTitulo] = useState('');
  const [nomeOutro, setNomeOutro] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const hojeIso = d ? hojeDoDesafio(d.timezone) : null;
  const dias = useMemo(
    () =>
      d && hojeIso
        ? diasPermitidos({
            hojeIso,
            backlogDays: d.backlog_days,
            startsOn: d.starts_on,
            joinedOn: d.my_joined_on,
          })
        : [],
    [d, hojeIso],
  );
  // Dia padrão = hoje (o último da lista).
  useEffect(() => {
    if (dia === null && dias.length > 0) setDia(dias[dias.length - 1]);
  }, [dia, dias]);
  const indiceDia = dia ? dias.indexOf(dia) : -1;
  const semAnterior = indiceDia <= 0;
  const semProximo = indiceDia < 0 || indiceDia >= dias.length - 1;

  // Erro ao carregar (ex.: desafio inexistente ou sem vínculo): avisa e volta.
  useEffect(() => {
    if (detalhe.isError) {
      captureError(detalhe.error, { tela: 'desafio-lancar' });
      alert.showError(detalhe.error);
      router.back();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detalhe.isError]);

  const ehDist = atividade?.kind === 'dist';
  const outro = !!atividade && ehOutro(atividade);
  const duracaoNum = inteiro(duracao);
  const dist = ehDist ? parseDistanciaKm(distancia) : { metros: null, erro: null };
  const distanciaM = dist.metros;
  // Outro não leva calorias (o campo nem aparece).
  const calorias = outro ? null : parseCalorias(caloriasTxt);

  // Prévia: o valor gravado vem do servidor; isto é só a conta da regra do desafio.
  const previa = useMemo(() => {
    if (!d || !atividade || !Number.isInteger(duracaoNum) || duracaoNum < 1) return null;
    return explicarPontos(regraDoDesafio(d), {
      activity_key: atividade.key,
      kind: atividade.kind as TipoAtividade,
      duration_min: duracaoNum,
      distance_m: distanciaM,
      calories: calorias == null || Number.isNaN(calorias) ? null : calorias,
      rotuloAtividade: atividade.label.toLowerCase(),
    });
  }, [d, atividade, duracaoNum, distanciaM, calorias]);

  const emAndamento = d?.estado === 'andamento';

  async function salvar() {
    if (enviando.current || !d || !atividade || !dia) return;
    setErro(null);

    const horaParse = parseHora(hora);
    if (!horaParse) return setErro(MSG_LANCAMENTO.hora);
    if (dist.erro) return setErro(dist.erro);
    if (Number.isNaN(calorias)) return setErro(MSG_LANCAMENTO.calorias);
    const inicio = montarInicio(dia, horaParse);
    if (inicio.getTime() > Date.now() + 60_000) return setErro(MSG_LANCAMENTO.futuro);

    const msg = validarLancamento({
      atividade,
      duration_min: duracaoNum,
      distance_m: distanciaM,
      calories: calorias,
      titulo,
      nomeOutro,
      allowOther: d.allow_other,
    });
    if (msg) return setErro(msg);

    enviando.current = true;
    try {
      const r = await lancar.mutateAsync(
        montarPayloadLancamento({
          challengeId: d.id,
          atividade,
          occurredAtIso: inicio.toISOString(),
          duration_min: duracaoNum,
          distance_m: distanciaM,
          calories: calorias,
          titulo,
          nomeOutro,
        }),
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      alert.showAlert({
        title: `+${r.points_raw} pts`,
        message: 'Lançamento salvo no desafio.',
        type: 'success',
      });
      router.back();
    } catch (e) {
      captureError(e, { tela: 'desafio-lancar-salvar' });
      alert.showError(e);
    } finally {
      enviando.current = false;
    }
  }

  const carregando = detalhe.isLoading || catalogoQ.isLoading || !d;
  const falhaCatalogo = catalogoQ.isError;

  return (
    <Screen variant="hero" edges={['top', 'bottom']}>
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <View className="flex-row items-center justify-between px-5 py-3 border-b border-border-subtle">
          <Pressable
            onPress={() => router.back()}
            hitSlop={12}
            testID="lancar-fechar"
            className="h-10 w-10 rounded-2xl bg-surface-raised border border-border items-center justify-center active:opacity-70"
          >
            <X size={18} color={colors.textDim} />
          </Pressable>
          <Text className="text-text font-semibold">Lançar atividade</Text>
          <View style={{ width: 40 }} />
        </View>

        {carregando ? (
          <View className="flex-1 items-center justify-center" testID="lancar-carregando">
            {falhaCatalogo ? (
              <View className="items-center gap-3 px-6">
                <Text className="text-text-muted text-sm text-center">{friendlyMessage(catalogoQ.error)}</Text>
                <Button label="Tentar de novo" variant="secondary" onPress={() => void catalogoQ.refetch()} />
              </View>
            ) : (
              <ActivityIndicator color={colors.accent} />
            )}
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 40 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View>
              <Text className="text-text text-2xl font-bold" testID="lancar-titulo">
                Lançar atividade
              </Text>
              <Text className="text-text-dim text-sm mt-1" numberOfLines={1} testID="lancar-desafio-nome">
                {d.name}
              </Text>
            </View>

            {!emAndamento && (
              <Card padding="md">
                <Text className="text-text-dim text-sm" testID="lancar-fora-periodo">
                  {d.estado === 'futuro'
                    ? 'Este desafio ainda não começou. Você poderá lançar a partir do primeiro dia.'
                    : 'Este desafio já terminou. Não dá mais para lançar.'}
                </Text>
              </Card>
            )}

            <SeletorAtividade
              catalogo={catalogoQ.data ?? []}
              favoritos={favoritosQ.data ?? []}
              allowOther={d.allow_other}
              valor={atividade}
              onChange={(a) => {
                setAtividade(a);
                setErro(null);
              }}
            />

            {outro && (
              <Input
                label="Qual atividade você fez?"
                value={nomeOutro}
                onChangeText={setNomeOutro}
                placeholder="Ex.: Stand up paddle"
                maxLength={NOME_OUTRO_MAX}
                testID="lancar-nome-outro"
              />
            )}

            <View className="flex-row gap-3">
              <View style={{ flex: 3 }}>
                <Text className="text-text-dim text-xs uppercase tracking-widest mb-2">Data</Text>
                <View className="flex-row items-center justify-between rounded-2xl border border-border bg-surface px-2 py-2.5">
                  <Pressable
                    testID="lancar-dia-anterior"
                    hitSlop={8}
                    disabled={semAnterior}
                    onPress={() => setDia(dias[indiceDia - 1])}
                    className={`h-8 w-8 items-center justify-center ${semAnterior ? 'opacity-30' : 'active:opacity-60'}`}
                  >
                    <ChevronLeft size={18} color={colors.textDim} />
                  </Pressable>
                  <Text className="text-text text-sm font-semibold" testID="lancar-dia-rotulo">
                    {dia && hojeIso ? rotuloDia(dia, hojeIso) : '—'}
                  </Text>
                  <Pressable
                    testID="lancar-dia-proximo"
                    hitSlop={8}
                    disabled={semProximo}
                    onPress={() => setDia(dias[indiceDia + 1])}
                    className={`h-8 w-8 items-center justify-center ${semProximo ? 'opacity-30' : 'active:opacity-60'}`}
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
                  testID="lancar-hora"
                />
              </View>
            </View>

            <View className="flex-row gap-3">
              <View className="flex-1">
                <Input
                  label="Tempo (min)"
                  value={duracao}
                  onChangeText={setDuracao}
                  placeholder="40"
                  keyboardType="number-pad"
                  maxLength={3}
                  testID="lancar-duracao"
                />
              </View>
              {ehDist && (
                <View className="flex-1">
                  <Input
                    label="Distância (km)"
                    value={distancia}
                    onChangeText={setDistancia}
                    placeholder="0,0"
                    keyboardType="decimal-pad"
                    testID="lancar-distancia"
                  />
                </View>
              )}
              {!outro && (
                <View className="flex-1">
                  <Input
                    label="Calorias"
                    value={caloriasTxt}
                    onChangeText={setCaloriasTxt}
                    placeholder="Opcional"
                    keyboardType="number-pad"
                    maxLength={4}
                    testID="lancar-calorias"
                  />
                </View>
              )}
            </View>
            {outro && (
              <Text className="text-text-muted text-xs" testID="lancar-outro-nota">
                Outro conta lançamento e tempo. Distância e calorias não contam pontos.
              </Text>
            )}

            <Input
              label="Título"
              value={titulo}
              onChangeText={setTitulo}
              placeholder="Opcional"
              maxLength={TITULO_MAX}
              testID="lancar-titulo-campo"
            />

            {previa && (
              <Card padding="md">
                <View className="flex-row items-center gap-3">
                  <View className="flex-1">
                    <Text className="text-text-dim text-xs" testID="lancar-previa-texto">
                      {previa.texto}
                    </Text>
                    {d.daily_points_cap != null && (
                      <Text className="text-text-muted text-xs mt-1" testID="lancar-previa-teto">
                        No ranking vale no máximo {d.daily_points_cap} pts por dia.
                      </Text>
                    )}
                  </View>
                  <Text className="text-2xl font-bold" style={{ color: colors.accent }} testID="lancar-previa-pts">
                    {previa.total} pts
                  </Text>
                </View>
              </Card>
            )}

            {erro && (
              <Text className="text-danger text-sm" testID="lancar-erro">
                {erro}
              </Text>
            )}

            <Button
              label={previa ? `Lançar ${previa.total} pts` : 'Lançar'}
              onPress={salvar}
              loading={lancar.isPending}
              disabled={!emAndamento || !atividade || !dia}
              testID="lancar-salvar"
            />
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </Screen>
  );
}
