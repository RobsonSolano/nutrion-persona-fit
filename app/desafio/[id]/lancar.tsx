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
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  X,
} from 'lucide-react-native';
import { Button, Card, ConfirmModal, Input, Screen } from '@/components/ui';
import { useAlert } from '@/components/GlobalAlertProvider';
import EditorAtividade from '@/components/desafios/lancar/EditorAtividade';
import EscolhaFotoLancamento from '@/components/desafios/lancar/EscolhaFotoLancamento';
import LinhaAtividadeLancamento from '@/components/desafios/lancar/LinhaAtividadeLancamento';
import MiniaturaFotoLancamento from '@/components/desafios/lancar/MiniaturaFotoLancamento';
import { useAuth } from '@/hooks/useAuth';
import { useCatalogoAtividades } from '@/hooks/useCatalogoAtividades';
import { useDesafio } from '@/hooks/useDesafioDetalhe';
import { useFotoLancamento, type OrigemFoto } from '@/hooks/useFotoLancamento';
import { useGuardaDesafios } from '@/hooks/useGuardaDesafios';
import { useQueries } from '@tanstack/react-query';
import { useDetalheLancamento } from '@/hooks/useDetalheLancamento';
import {
  useEditarCheckin,
  useFavoritosAtividades,
  useLancarCheckin,
} from '@/hooks/useLancarDesafio';
import { useMeusDesafios } from '@/hooks/useMeusDesafios';
import { buscarDesafio } from '@/services/desafioDetalhe';
import { queryKeys } from '@/lib/queryKeys';
import {
  desafiosParaLancar,
  montarPreviaCheckinPorDesafio,
  mostrarLancarEm,
  resumirResultadoLancamento,
  textoLinhaLancarEm,
} from '@/lib/desafioLancarEm';
import { novoUuidV4 } from '@/lib/cardioActivity';
import { rotuloDia } from '@/lib/cardioFormat';
import {
  MSG_LANCAMENTO,
  TITULO_MAX,
  diasPermitidos,
  ehOutro,
  regraDoDesafio,
} from '@/lib/challengeLancamento';
import {
  MAX_ATIVIDADES,
  aplicarAtividades,
  cabecalhoInicial,
  editarInicio,
  editarTotal,
  errosVisiveis,
  horaDeMinutos,
  horaSugeridaAtividade,
  minutosDaHora,
  minutosDoDia,
  montarPayloadCheckin,
  paraPontuacao,
  parseHorasMinutos,
  pendenciasCheckin,
  recalcular,
  separarHorasMinutos,
  validarCheckin,
  type AtividadeRascunho,
  type CamposTocados,
} from '@/lib/desafioCheckin';
import { MSG_AVISO_DATA_FOTO, dataFotoDiferente } from '@/lib/desafioDataFoto';
import {
  diasSelecionaveis,
  montarPayloadEdicao,
  rascunhoDoDetalhe,
} from '@/lib/desafioEdicao';
import { entryIdDoAlvo, erroDoTotal, type EstadoEnvio } from '@/lib/desafioEnvio';
import { notaOutro } from '@/lib/desafioResumoPontuacao';
import { hojeDoDesafio } from '@/lib/challengePeriods';
import { explicarPontosCheckin } from '@/lib/challengeScoring';
import { mensagemDesafio } from '@/lib/desafiosErro';
import { friendlyMessage } from '@/lib/friendlyError';
import { captureError } from '@/lib/sentry';
import { colors } from '@/lib/theme';
import type { DesafioDetalhe, DetalheLancamento } from '@/types/desafios';

const combinarDados = (rs: { data?: DesafioDetalhe }[]) => rs.map((r) => r.data);

export default function LancarDesafioScreen() {
  const router = useRouter();
  const alert = useAlert();
  const { id, editar } = useLocalSearchParams<{ id: string; editar?: string }>();
  useGuardaDesafios();
  // `?editar=<entryId>`: o mesmo formulário sobre um lançamento já gravado.
  const editando = !!editar;

  const detalhe = useDesafio(id);
  const catalogoQ = useCatalogoAtividades();
  const favoritosQ = useFavoritosAtividades();
  const lancar = useLancarCheckin();
  const gravadoQ = useDetalheLancamento(editar);
  const edicao = useEditarCheckin(id);
  const salvando = lancar.isPending || edicao.isPending;
  const { user } = useAuth();
  const meus = useMeusDesafios();
  const enviando = useRef(false);
  const montada = useRef(true);
  const envio = useRef<EstadoEnvio | null>(null);

  const d = detalhe.data;
  const foto = useFotoLancamento();

  const [trocandoFoto, setTrocandoFoto] = useState(false);
  // Edição: o lançamento como estava quando o formulário foi preenchido (uma vez só).
  const [original, setOriginal] = useState<DetalheLancamento | null>(null);
  const [mudou, setMudou] = useState(false);
  // Um id por foto escolhida: vale para todas as tentativas de salvar.
  const fotoId = useRef<{ uri: string; id: string } | null>(null);
  const saindo = useRef(false);
  const [atividades, setAtividades] = useState<AtividadeRascunho[]>([]);
  const [cabecalho, setCabecalho] = useState(cabecalhoInicial);
  // Texto digitado nos campos editados à mão; no automático vale o `cabecalho`.
  const [inicioTxt, setInicioTxt] = useState('');
  const [totalTxt, setTotalTxt] = useState({ horas: '', minutos: '' });
  const [editorAberto, setEditorAberto] = useState(false);
  const [emEdicao, setEmEdicao] = useState<AtividadeRascunho | null>(null);
  const [dia, setDia] = useState<string | null>(null);
  const [titulo, setTitulo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [tocados, setTocados] = useState<CamposTocados>({});
  const [tentou, setTentou] = useState(false);
  const [confirmarDescarte, setConfirmarDescarte] = useState(false);
  const [extras, setExtras] = useState<string[]>([]);
  // Falhou em parte: os que já entraram não são lançados de novo.
  const [jaLancados, setJaLancados] = useState<string[]>([]);
  // Algum desafio ficou sem resposta: a foto não pode mudar (o id é o mesmo).
  const [semResposta, setSemResposta] = useState(false);

  useEffect(() => {
    montada.current = true;
    return () => {
      montada.current = false;
    };
  }, []);

  const hojeIso = d ? hojeDoDesafio(d.timezone) : null;
  const dias = useMemo(() => {
    if (!d || !hojeIso) return [];
    const permitidos = diasPermitidos({
      hojeIso,
      backlogDays: d.backlog_days,
      startsOn: d.starts_on,
      joinedOn: d.my_joined_on,
    });
    return diasSelecionaveis(permitidos, original?.local_day);
  }, [d, hojeIso, original]);
  // Dia padrão = hoje (o último da lista). Na edição, vem do lançamento.
  useEffect(() => {
    if (!editando && dia === null && dias.length > 0) setDia(dias[dias.length - 1]);
  }, [editando, dia, dias]);

  // Preenche o formulário com o lançamento gravado, uma vez.
  const gravado = gravadoQ.data;
  const catalogo = catalogoQ.data;
  useEffect(() => {
    if (!editando || original || saindo.current || !gravado || !catalogo) return;
    if (!gravado.pode_editar || gravado.challenge_id !== id) {
      saindo.current = true;
      alert.showAlert(mensagemDesafio('lancamento_prazo_editar')!);
      router.back();
      return;
    }
    const r = rascunhoDoDetalhe(gravado, catalogo);
    setOriginal(gravado);
    setTitulo(r.titulo);
    setDia(r.dia);
    setAtividades(r.atividades);
    setCabecalho(r.cabecalho);
    const { inicioMin, totalMin: total } = r.cabecalho;
    setInicioTxt(inicioMin == null ? '' : horaDeMinutos(inicioMin));
    setTotalTxt(separarHorasMinutos(total));
  }, [editando, original, gravado, catalogo, id, alert, router]);
  const indiceDia = dia ? dias.indexOf(dia) : -1;
  const semAnterior = indiceDia <= 0;
  const semProximo = indiceDia < 0 || indiceDia >= dias.length - 1;

  // Erro ao carregar (ex.: desafio inexistente ou sem vínculo): avisa e volta.
  const erroCarga = detalhe.isError
    ? detalhe.error
    : editando && !original && gravadoQ.isError
      ? gravadoQ.error
      : null;
  useEffect(() => {
    if (erroCarga && !saindo.current) {
      saindo.current = true;
      captureError(erroCarga, { tela: 'desafio-lancar' });
      alert.showError(erroCarga);
      router.back();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!erroCarga]);

  const totalMin = cabecalho.totalMin;
  const inicioTexto = cabecalho.inicioManual
    ? inicioTxt
    : cabecalho.inicioMin == null
      ? ''
      : horaDeMinutos(cabecalho.inicioMin);
  const totalTexto = cabecalho.totalManual ? totalTxt : separarHorasMinutos(totalMin);
  const manual = cabecalho.inicioManual || cabecalho.totalManual;

  const pontuavel = useMemo(
    () => (atividades.length > 0 ? paraPontuacao(totalMin, atividades) : null),
    [totalMin, atividades],
  );
  // Prévia: o valor gravado vem do servidor; isto é só a conta da regra do desafio.
  const previa = useMemo(
    () => (d && pontuavel ? explicarPontosCheckin(regraDoDesafio(d), pontuavel) : null),
    [d, pontuavel],
  );

  const pendencias = pendenciasCheckin({ titulo, atividades, totalMin });
  const podeLancar = Object.keys(pendencias).length === 0;
  const erroInicio =
    cabecalho.inicioManual && cabecalho.inicioMin == null ? MSG_LANCAMENTO.hora : undefined;
  const erros = errosVisiveis({ ...pendencias, total: erroDoTotal(totalMin) }, tocados, tentou);

  const emAndamento = d?.estado === 'andamento';
  // Só avisa (DS-73): não bloqueia o lançamento.
  const takenAt = foto.foto ? foto.foto.meta.takenAt : (original?.photo_taken_at ?? null);
  const avisoDataFoto = !!d && !!dia && dataFotoDiferente(takenAt, dia, d.timezone);
  const temFoto = !!foto.foto || !!original?.photo_path;

  // "Lançar em": outros desafios em andamento onde sou membro ativo (Premium tem 2+).
  const candidatos = useMemo(() => desafiosParaLancar(meus.data ?? []), [meus.data]);
  const outros = useMemo(() => candidatos.filter((c) => c.challenge_id !== id), [candidatos, id]);
  const mostrarBloco = !editando && emAndamento && mostrarLancarEm(candidatos, id);
  const detalhesOutros = useQueries({
    queries: outros.map((c) => ({
      queryKey: queryKeys.desafioDetalhe(c.challenge_id),
      queryFn: () => buscarDesafio(c.challenge_id),
      enabled: mostrarBloco,
      staleTime: 30_000,
    })),
    combine: combinarDados,
  });
  const detalhePorId = useMemo(() => {
    const m = new Map<string, DesafioDetalhe>();
    if (d) m.set(d.id, d);
    detalhesOutros.forEach((x) => x && m.set(x.id, x));
    return m;
  }, [d, detalhesOutros]);
  const previaPorDesafio = useMemo(() => {
    if (!mostrarBloco || !pontuavel) return [];
    return montarPreviaCheckinPorDesafio(
      [...detalhePorId.values()].map((x) => ({
        id: x.id,
        name: x.name,
        regra: regraDoDesafio(x),
        allow_other: x.allow_other,
      })),
      pontuavel,
    );
  }, [mostrarBloco, pontuavel, detalhePorId]);

  function alternarExtra(cid: string) {
    setExtras((a) => (a.includes(cid) ? a.filter((x) => x !== cid) : [...a, cid]));
  }

  function tocar(...campos: (keyof CamposTocados)[]) {
    setTocados((t) => ({ ...t, ...Object.fromEntries(campos.map((c) => [c, true])) }));
  }

  function mudarAtividades(novas: AtividadeRascunho[]) {
    setAtividades(novas);
    setMudou(true);
    setCabecalho((c) => aplicarAtividades(c, novas));
    tocar('atividades', 'total');
    setErro(null);
  }

  function abrirEditor(a: AtividadeRascunho | null) {
    setEmEdicao(a);
    setEditorAberto(true);
  }

  function salvarAtividade(a: AtividadeRascunho) {
    const existe = atividades.some((x) => x.uid === a.uid);
    mudarAtividades(existe ? atividades.map((x) => (x.uid === a.uid ? a : x)) : [...atividades, a]);
    setEditorAberto(false);
  }

  function removerAtividade(uid: string) {
    mudarAtividades(atividades.filter((x) => x.uid !== uid));
    setEditorAberto(false);
  }

  function mudarInicio(texto: string) {
    setInicioTxt(texto);
    setMudou(true);
    setCabecalho((c) => editarInicio(c, minutosDaHora(texto)));
    setErro(null);
  }

  function mudarTotal(p: Partial<{ horas: string; minutos: string }>) {
    const novo = { ...totalTexto, ...p };
    setTotalTxt(novo);
    setMudou(true);
    setCabecalho((c) => editarTotal(c, parseHorasMinutos(novo.horas, novo.minutos)));
    tocar('total');
    setErro(null);
  }

  function fechar() {
    foto.limpar();
    router.back();
  }

  // Sem foto não há formulário: nada a perder, fecha direto.
  // Na edição, só pergunta se algo mudou.
  function pedirParaFechar() {
    const perde = editando ? mudou || !!foto.foto : !!foto.foto;
    if (!perde) return fechar();
    setConfirmarDescarte(true);
  }

  async function escolherFoto(origem: OrigemFoto) {
    // A escolha da foto só aparece com o desafio carregado.
    if (!d) return;
    if (await foto.escolher(origem, d.timezone)) setTrocandoFoto(false);
  }

  function cancelarFoto() {
    if (!temFoto) return pedirParaFechar();
    foto.cancelar();
    setTrocandoFoto(false);
  }

  // Marca a tentativa e valida; null = a mensagem já está na tela.
  function validarFormulario(diaEscolhido: string, allowOther: boolean) {
    setTentou(true);
    setErro(null);

    const msg = validarCheckin({
      titulo,
      dia: diaEscolhido,
      inicioMin: cabecalho.inicioMin,
      totalMin,
      atividades,
      allowOther,
    });
    const inicioMin = cabecalho.inicioMin;
    if (msg || inicioMin == null || totalMin == null) {
      setErro(msg ?? MSG_LANCAMENTO.hora);
      return null;
    }
    return { inicioMin, totalMin };
  }

  async function salvarEdicao() {
    const escolhida = foto.foto;
    if (enviando.current || !d || !dia || !original || !temFoto || !user) return;
    const validado = validarFormulario(dia, d.allow_other);
    if (!validado) return;

    if (escolhida && fotoId.current?.uri !== escolhida.uri) {
      fotoId.current = { uri: escolhida.uri, id: novoUuidV4() };
    }

    enviando.current = true;
    try {
      const r = await edicao.mutateAsync({
        entryId: original.entry_id,
        challengeId: original.challenge_id,
        userId: user.id,
        fotoNovaUri: escolhida?.uri ?? null,
        fotoAntiga: original.photo_path,
        payload: montarPayloadEdicao({
          titulo,
          dia,
          ...validado,
          atividades,
          fotoNova:
            escolhida && fotoId.current ? { id: fotoId.current.id, meta: escolhida.meta } : undefined,
        }),
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      alert.showAlert({
        title: 'Lançamento atualizado',
        message: `Agora vale ${r.points_counted} pts.`,
        type: 'success',
      });
      if (montada.current) router.back();
    } catch (e) {
      captureError(e, { tela: 'desafio-lancar-editar' });
      alert.showError(e);
    } finally {
      enviando.current = false;
    }
  }

  async function salvar() {
    if (editando) return salvarEdicao();
    const escolhida = foto.foto;
    if (enviando.current || !d || !dia || !escolhida || !user) return;
    const validado = validarFormulario(dia, d.allow_other);
    if (!validado) return;

    const marcados = mostrarBloco
      ? extras.map((e) => detalhePorId.get(e)).filter((x): x is DesafioDetalhe => !!x)
      : [];
    const alvos = [d, ...marcados].filter((x) => !jaLancados.includes(x.id));
    if (alvos.length === 0) return;
    if (atividades.some((a) => ehOutro(a.atividade))) {
      const recusa = alvos.find((x) => !x.allow_other);
      if (recusa) return setErro(`"${recusa.name}" não aceita a atividade Outro. Desmarque esse desafio.`);
    }

    // Os ids valem para todas as tentativas: o servidor não duplica o lançamento.
    const estado = (envio.current ??= { checkinId: novoUuidV4(), incertos: {} });

    enviando.current = true;
    try {
      const r = await lancar.mutateAsync({
        userId: user.id,
        fotoUri: escolhida.uri,
        estado,
        itens: alvos.map((x) => ({
          id: x.id,
          name: x.name,
          payload: montarPayloadCheckin({
            challengeId: x.id,
            entryId: entryIdDoAlvo(estado, x.id, novoUuidV4),
            checkinId: estado.checkinId,
            titulo,
            dia,
            ...validado,
            atividades,
            foto: escolhida.meta,
          }),
        })),
      });
      envio.current = r.estado;
      const resumo = resumirResultadoLancamento(r.resultados);
      if (resumo.todosOk) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        alert.showAlert({ title: resumo.titulo, message: resumo.mensagem, type: 'success' });
        if (montada.current) router.back();
      } else {
        // Falhou em algum: fica na tela com só os que falharam, para tentar de novo.
        alert.showAlert({ title: resumo.titulo, message: resumo.mensagem, type: 'error' });
        setSemResposta(Object.keys(r.estado.incertos).length > 0);
        setJaLancados((f) => [...f, ...r.resultados.filter((x) => x.ok).map((x) => x.id)]);
        setExtras((a) => a.filter((x) => resumo.falharamIds.includes(x)));
      }
    } catch (e) {
      captureError(e, { tela: 'desafio-lancar-salvar' });
      alert.showError(e);
    } finally {
      enviando.current = false;
    }
  }

  const carregando = detalhe.isLoading || catalogoQ.isLoading || !d || (editando && !original);
  const falhaCatalogo = catalogoQ.isError;
  const podeTrocarFoto = jaLancados.length === 0 && !semResposta;

  return (
    <Screen variant="hero" edges={['top', 'bottom']}>
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <View className="flex-row items-center justify-between px-5 py-3 border-b border-border-subtle">
          <Pressable
            onPress={pedirParaFechar}
            disabled={salvando}
            hitSlop={12}
            testID="lancar-fechar"
            className="h-10 w-10 rounded-2xl bg-surface-raised border border-border items-center justify-center active:opacity-70"
          >
            <X size={18} color={colors.textDim} />
          </Pressable>
          <Text className="text-text font-semibold">
            {editando ? 'Editar lançamento' : 'Lançar'}
          </Text>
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
              <Text className="text-text-dim text-sm" numberOfLines={1} testID="lancar-desafio-nome">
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

            {!temFoto || trocandoFoto ? (
              <EscolhaFotoLancamento
                preparando={foto.preparando}
                verificando={foto.verificando}
                onEscolher={escolherFoto}
                onCancelar={cancelarFoto}
              />
            ) : (
              <>
                <MiniaturaFotoLancamento
                  uri={foto.foto?.uri ?? original?.photo_url ?? ''}
                  onTrocar={podeTrocarFoto ? () => setTrocandoFoto(true) : undefined}
                  desabilitado={salvando}
                />

                <Input
                  label="Título"
                  value={titulo}
                  onChangeText={(t) => {
                    setTitulo(t);
                    setMudou(true);
                    tocar('titulo');
                  }}
                  onBlur={() => tocar('titulo')}
                  placeholder="Ex.: Treino de hoje pago"
                  maxLength={TITULO_MAX}
                  error={erros.titulo}
                  testID="lancar-titulo"
                />

                <View className="flex-row gap-3">
                  <View style={{ flex: 3 }}>
                    <Text className="text-text-dim text-xs uppercase tracking-widest mb-2">Dia</Text>
                    <View className="flex-row items-center justify-between rounded-2xl border border-border bg-surface px-2 py-2.5">
                      <Pressable
                        testID="lancar-dia-anterior"
                        hitSlop={8}
                        disabled={semAnterior}
                        onPress={() => {
                          setDia(dias[indiceDia - 1]);
                          setMudou(true);
                        }}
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
                        onPress={() => {
                          setDia(dias[indiceDia + 1]);
                          setMudou(true);
                        }}
                        className={`h-8 w-8 items-center justify-center ${semProximo ? 'opacity-30' : 'active:opacity-60'}`}
                      >
                        <ChevronRight size={18} color={colors.textDim} />
                      </Pressable>
                    </View>
                  </View>
                  <View style={{ flex: 2 }}>
                    <Input
                      label="Hora de início"
                      value={inicioTexto}
                      onChangeText={mudarInicio}
                      placeholder="07:30"
                      keyboardType="numbers-and-punctuation"
                      maxLength={5}
                      error={erroInicio}
                      testID="lancar-inicio"
                    />
                  </View>
                </View>

                {avisoDataFoto && (
                  <View
                    className="flex-row items-start gap-3 rounded-2xl border border-warn bg-surface px-4 py-3"
                    accessibilityRole="alert"
                    testID="lancar-aviso-data-foto"
                  >
                    <AlertTriangle size={18} color={colors.warn} />
                    <Text className="flex-1 text-warn text-sm">{MSG_AVISO_DATA_FOTO}</Text>
                  </View>
                )}

                <View>
                  <View className="flex-row items-center justify-between mb-2">
                    <Text className="text-text-dim text-xs uppercase tracking-widest">Tempo total</Text>
                    {manual && (
                      <Pressable
                        testID="lancar-recalcular"
                        accessibilityRole="button"
                        hitSlop={8}
                        onPress={() => {
                          setCabecalho((c) => recalcular(c, atividades));
                          setMudou(true);
                        }}
                        className="active:opacity-60"
                      >
                        <Text className="text-accent text-xs font-semibold">Recalcular</Text>
                      </Pressable>
                    )}
                  </View>
                  <View className="flex-row gap-3">
                    <View className="flex-1">
                      <Input
                        value={totalTexto.horas}
                        onChangeText={(horas) => mudarTotal({ horas })}
                        placeholder="0"
                        keyboardType="number-pad"
                        maxLength={2}
                        rightAccessory={<Text className="text-text-muted text-sm">Horas</Text>}
                        accessibilityLabel="Horas"
                        testID="lancar-total-horas"
                      />
                    </View>
                    <View className="flex-1">
                      <Input
                        value={totalTexto.minutos}
                        onChangeText={(minutos) => mudarTotal({ minutos })}
                        placeholder="0"
                        keyboardType="number-pad"
                        maxLength={2}
                        rightAccessory={<Text className="text-text-muted text-sm">Minutos</Text>}
                        accessibilityLabel="Minutos"
                        testID="lancar-total-minutos"
                      />
                    </View>
                  </View>
                  {erros.total && (
                    <Text className="text-danger text-xs mt-2" testID="lancar-total-erro">
                      {erros.total}
                    </Text>
                  )}
                </View>

                <View className="gap-2">
                  <Text className="text-text-dim text-xs uppercase tracking-widest">Atividades</Text>
                  {atividades.map((a) => (
                    <LinhaAtividadeLancamento
                      key={a.uid}
                      a={a}
                      onEditar={() => abrirEditor(a)}
                      onRemover={() => removerAtividade(a.uid)}
                    />
                  ))}
                  {erros.atividades && (
                    <Text className="text-danger text-xs" testID="lancar-atividades-erro">
                      {erros.atividades}
                    </Text>
                  )}
                  {atividades.length < MAX_ATIVIDADES && (
                    <Button
                      label="Adicionar atividade"
                      variant="secondary"
                      icon={<Plus size={16} color={colors.text} />}
                      onPress={() => abrirEditor(null)}
                      testID="lancar-adicionar-atividade"
                    />
                  )}
                </View>

                {mostrarBloco && (
                  <Card padding="md">
                    <Text className="text-text-dim text-xs uppercase tracking-widest mb-2">Lançar em</Text>
                    <View className="gap-2" testID="lancar-em">
                      {candidatos.map((c) => {
                        const atual = c.challenge_id === id;
                        const jaLancado = jaLancados.includes(c.challenge_id);
                        const marcado = !jaLancado && (atual || extras.includes(c.challenge_id));
                        const linha = previaPorDesafio.find((x) => x.id === c.challenge_id);
                        return (
                          <Pressable
                            key={c.challenge_id}
                            testID={`lancar-em-${c.challenge_id}`}
                            disabled={atual || jaLancado}
                            onPress={() => alternarExtra(c.challenge_id)}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: marcado, disabled: atual || jaLancado }}
                            className="flex-row items-center gap-3 active:opacity-70"
                          >
                            <View
                              className={`h-6 w-6 rounded-md border items-center justify-center ${marcado ? 'bg-accent border-accent' : 'border-border'}`}
                            >
                              {marcado && <Check size={14} color={colors.bg} />}
                            </View>
                            <View className="flex-1">
                              <Text className="text-text text-sm" numberOfLines={1}>
                                {c.name}
                              </Text>
                              {marcado && linha && (
                                <Text className="text-text-muted text-xs" testID={`lancar-em-texto-${c.challenge_id}`}>
                                  {textoLinhaLancarEm(linha)}
                                </Text>
                              )}
                            </View>
                            {jaLancado ? (
                              <Text className="text-text-muted text-xs">Lançado</Text>
                            ) : linha ? (
                              <Text className="text-sm font-semibold" style={{ color: linha.aceita ? colors.accent : colors.danger }}>
                                {linha.aceita ? `+${linha.pontos} pts` : 'Não aceita Outro'}
                              </Text>
                            ) : null}
                          </Pressable>
                        );
                      })}
                    </View>
                  </Card>
                )}

                {previa && !mostrarBloco && (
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
                      <Text className="text-lg font-bold" style={{ color: colors.accent }} testID="lancar-previa-pts">
                        Você ganha {previa.total} pts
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
                  label={editando ? 'Salvar' : 'Lançar'}
                  onPress={salvar}
                  loading={salvando}
                  disabled={!emAndamento || !dia || !podeLancar}
                  testID="lancar-salvar"
                />
              </>
            )}
          </ScrollView>
        )}

        {!carregando && (
          <EditorAtividade
            visivel={editorAberto}
            catalogo={catalogoQ.data ?? []}
            favoritos={favoritosQ.data ?? []}
            allowOther={d.allow_other}
            valorInicial={emEdicao}
            horaPadraoMin={horaSugeridaAtividade(atividades, cabecalho.inicioMin ?? minutosDoDia(new Date()))}
            notaOutro={notaOutro(d)}
            onSalvar={salvarAtividade}
            onRemover={emEdicao ? () => removerAtividade(emEdicao.uid) : undefined}
            onFechar={() => setEditorAberto(false)}
          />
        )}
      </KeyboardAvoidingView>

      <ConfirmModal
        visible={confirmarDescarte}
        onClose={() => setConfirmarDescarte(false)}
        title={editando ? 'Descartar alterações?' : 'Descartar lançamento?'}
        message={
          editando ? 'O que você mudou será perdido.' : 'A foto e o que você preencheu serão perdidos.'
        }
        actions={[
          { label: 'Descartar', variant: 'danger', onPress: fechar },
          { label: 'Cancelar', onPress: () => setConfirmarDescarte(false) },
        ]}
      />
    </Screen>
  );
}
