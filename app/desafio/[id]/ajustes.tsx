import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { Ban, ChevronLeft, ChevronRight, LogOut, Trash2 } from 'lucide-react-native';
import { Button, Card, ConfirmModal, Input, Screen } from '@/components/ui';
import type { ConfirmAction } from '@/components/ui';
import { useAlert } from '@/components/GlobalAlertProvider';
import CapaDesafio from '@/components/desafios/CapaDesafio';
import CapaDesafioRemota from '@/components/desafios/CapaDesafioRemota';
import SeletorCapa, { SeloVerificandoFoto } from '@/components/desafios/SeletorCapa';
import PassoAjustes from '@/components/desafios/criar/PassoAjustes';
import PassoPontuacao from '@/components/desafios/criar/PassoPontuacao';
import ListaMembros, { ListaBanidos } from '@/components/desafios/ajustes/ListaMembros';
import { useAjustesDesafio } from '@/hooks/useAjustesDesafio';
import { useCatalogoAtividades } from '@/hooks/useCatalogoAtividades';
import { useFotoCapa, useInvalidarCapa } from '@/hooks/useFotoCapa';
import { useGuardaDesafios } from '@/hooks/useGuardaDesafios';
import {
  DESCRICAO_MAX,
  NOME_MAX,
  NOME_MIN,
  regraDoForm,
  validarPasso2,
  validarPasso3,
  type FormDesafio,
} from '@/lib/challengeForm';
import { rotuloData } from '@/lib/cardioFormat';
import { voltarOuIr } from '@/lib/voltarOuIr';
import { capaTravada } from '@/lib/desafioBloqueioCapa';
import { acaoCapaAoSalvar, capaEhFoto, temMudancaDeCapa } from '@/lib/desafioCapaEdicao';
import {
  formDeDetalhe,
  montarPayloadEdicao,
  podeEditarRegras,
  validarNovoFim,
} from '@/lib/desafioAjustes';
import { ehDesafioNaoEncontrado } from '@/lib/desafiosErro';
import { somarDias } from '@/lib/diaLocal';
import { friendlyMessage } from '@/lib/friendlyError';
import { captureError } from '@/lib/sentry';
import { enviarCapa, removerFotoCapa } from '@/services/desafioCapa';
import { colors } from '@/lib/theme';
import type { MembroBanido, MembroDesafio } from '@/types/desafios';

type Confirmacao =
  | { tipo: 'sair' }
  | { tipo: 'remover'; membro: MembroDesafio }
  | { tipo: 'banir'; membro: MembroDesafio }
  | { tipo: 'excluir1' }
  | { tipo: 'excluir2' };

const ROTA_DESAFIOS = '/(tabs)/desafios' as Href;

const nomeDe = (nome: string | null) => nome?.trim() || 'A pessoa';

function Secao({ titulo, children, testID }: { titulo: string; children: React.ReactNode; testID?: string }) {
  return (
    <View testID={testID} style={{ gap: 12 }}>
      <Text className="text-text-muted text-[11px] font-semibold uppercase tracking-widest">{titulo}</Text>
      {children}
    </View>
  );
}

/** Atalho para a lista de bloqueados; vale para o dono e para quem não é. */
function SecaoPrivacidade() {
  const router = useRouter();
  return (
    <Secao titulo="Privacidade" testID="ajustes-secao-privacidade">
      <Pressable
        testID="ajustes-bloqueados"
        accessibilityRole="button"
        onPress={() => router.push('/desafio/bloqueados' as Href)}
        className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3.5 active:opacity-70"
      >
        <Ban size={18} color={colors.textDim} />
        <Text className="text-text flex-1 text-[15px] font-semibold">Pessoas bloqueadas</Text>
        <ChevronRight size={18} color={colors.textMuted} />
      </Pressable>
    </Secao>
  );
}

/** Seletor de dia `< 05 jan 2027 >` em JS, limitado a [min, max]. */
function SeletorFim({
  valor,
  min,
  max,
  erro,
  onChange,
}: {
  valor: string;
  min: string;
  max: string;
  erro?: string | null;
  onChange: (iso: string) => void;
}) {
  const noMin = valor <= min;
  const noMax = valor >= max;
  return (
    <View>
      <Text className="text-text-dim text-xs uppercase tracking-widest mb-2">Termina</Text>
      <View
        className={`flex-row items-center justify-between rounded-2xl border bg-surface px-1.5 py-2.5 ${
          erro ? 'border-danger' : 'border-border'
        }`}
      >
        <Pressable
          testID="ajustes-fim-anterior"
          accessibilityLabel="Termina: dia anterior"
          hitSlop={8}
          disabled={noMin}
          onPress={() => onChange(somarDias(valor, -1))}
          className={`h-8 w-8 items-center justify-center ${noMin ? 'opacity-30' : 'active:opacity-60'}`}
        >
          <ChevronLeft size={18} color={colors.textDim} />
        </Pressable>
        <Text testID="ajustes-fim-rotulo" className="text-text text-sm font-semibold">
          {rotuloData(valor)}
        </Text>
        <Pressable
          testID="ajustes-fim-proximo"
          accessibilityLabel="Termina: próximo dia"
          hitSlop={8}
          disabled={noMax}
          onPress={() => onChange(somarDias(valor, 1))}
          className={`h-8 w-8 items-center justify-center ${noMax ? 'opacity-30' : 'active:opacity-60'}`}
        >
          <ChevronRight size={18} color={colors.textDim} />
        </Pressable>
      </View>
      {!!erro && <Text className="text-danger text-xs mt-1.5">{erro}</Text>}
    </View>
  );
}

export default function AjustesDesafioScreen() {
  const router = useRouter();
  const alert = useAlert();
  const { id } = useLocalSearchParams<{ id: string }>();
  useGuardaDesafios();

  const a = useAjustesDesafio(id);
  const catalogo = useCatalogoAtividades();
  const d = a.detalhe.data;

  const original = useMemo(() => (d ? formDeDetalhe(d) : null), [d]);
  const [editado, setEditado] = useState<FormDesafio | null>(null);
  const [tentou, setTentou] = useState(false);
  const [confirmacao, setConfirmacao] = useState<Confirmacao | null>(null);
  const [processando, setProcessando] = useState(false);
  // Depois de salvar, o formulário volta a espelhar o servidor.
  const ressincronizar = useRef(false);
  const saiu = useRef(false);
  const capa = useFotoCapa();
  const invalidarCapa = useInvalidarCapa();
  // Tocou numa capa pronta desde o último salvar (tira a foto ao salvar).
  const [presetEscolhido, setPresetEscolhido] = useState(false);
  const [salvandoForm, setSalvandoForm] = useState(false);

  useEffect(() => {
    if (!original) return;
    if (editado === null || ressincronizar.current) {
      setEditado(original);
      ressincronizar.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [original]);

  // Desafio inexistente / não é meu: avisa e volta (menos logo depois de sair ou excluir).
  useEffect(() => {
    if (!a.detalhe.isError || saiu.current) return;
    captureError(a.detalhe.error, { tela: 'desafio-ajustes' });
    if (ehDesafioNaoEncontrado(a.detalhe.error)) {
      router.replace(ROTA_DESAFIOS);
      return;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a.detalhe.isError]);

  const voltar = () => voltarOuIr(router, `/desafio/${id}`);

  const estado = d?.estado ?? 'andamento';
  const regrasEditaveis = podeEditarRegras(estado);
  const encerrado = estado === 'encerrado';
  const capaEmModeracao = capaTravada(d);

  const erroNome =
    editado && (editado.nome.trim().length < NOME_MIN || editado.nome.trim().length > NOME_MAX)
      ? `O nome deve ter de ${NOME_MIN} a ${NOME_MAX} caracteres.`
      : null;
  const erroFim = d && editado ? validarNovoFim(d.ends_on, d.starts_on, editado.fim) : null;
  const erroPontuacao = editado && regrasEditaveis ? validarPasso2(editado) : null;
  const errosAjustes = editado && regrasEditaveis ? validarPasso3(editado) : {};
  const formValido =
    !!editado && !erroNome && !erroFim && !erroPontuacao && Object.keys(errosAjustes).length === 0;

  const payload = useMemo(() => {
    if (!original || !editado) return {};
    try {
      return montarPayloadEdicao(original, editado, estado);
    } catch {
      // Pontuação personalizada incompleta: conta como alteração (o erro aparece ao salvar).
      return { scoring_preset: editado.modo };
    }
  }, [original, editado, estado]);
  const edicaoCapa = {
    tinhaFoto: !!d?.cover_path,
    fotoNova: !!capa.fotoUri,
    presetEscolhido,
    encerrado,
  };
  const alterado = Object.keys(payload).length > 0 || temMudancaDeCapa(edicaoCapa);

  const mudar = (patch: Partial<FormDesafio>) => setEditado((f) => (f ? { ...f, ...patch } : f));

  async function salvar() {
    if (!original || !editado || processando || capa.ocupada) return;
    setTentou(true);
    if (!formValido) return;
    setProcessando(true);
    setSalvandoForm(true);
    try {
      const mudancas = montarPayloadEdicao(original, editado, estado);
      if (Object.keys(mudancas).length > 0) {
        ressincronizar.current = true;
        await a.salvar(mudancas);
      }
      const acao = acaoCapaAoSalvar(edicaoCapa);
      if (acao !== 'nada') {
        try {
          if (acao === 'enviar' && capa.fotoUri) await enviarCapa(id, capa.fotoUri);
          else await removerFotoCapa(id);
        } finally {
          // Mesmo com erro: o arquivo pode ter sido trocado antes da falha.
          await invalidarCapa(id);
        }
      }
      capa.limpar();
      setPresetEscolhido(false);
      setTentou(false);
      alert.showAlert({ title: 'Salvo', message: 'Alterações salvas.', type: 'success' });
    } catch (e) {
      ressincronizar.current = false;
      captureError(e, { tela: 'desafio-ajustes-salvar' });
      alert.showError(e);
    } finally {
      setProcessando(false);
      setSalvandoForm(false);
    }
  }

  async function confirmar() {
    if (!confirmacao || processando) return;
    const c = confirmacao;
    if (c.tipo === 'excluir1') {
      setConfirmacao({ tipo: 'excluir2' });
      return;
    }
    setProcessando(true);
    try {
      if (c.tipo === 'sair') {
        saiu.current = true;
        await a.sair();
        setConfirmacao(null);
        router.replace(ROTA_DESAFIOS);
        return;
      }
      if (c.tipo === 'excluir2') {
        saiu.current = true;
        await a.excluir();
        setConfirmacao(null);
        router.replace(ROTA_DESAFIOS);
        return;
      }
      if (c.tipo === 'remover') await a.remover(c.membro.user_id);
      if (c.tipo === 'banir') await a.banir(c.membro.user_id);
      setConfirmacao(null);
    } catch (e) {
      saiu.current = false;
      setConfirmacao(null);
      captureError(e, { tela: `desafio-ajustes-${c.tipo}` });
      alert.showError(e);
    } finally {
      setProcessando(false);
    }
  }

  async function desbanir(m: MembroBanido) {
    if (processando) return;
    setProcessando(true);
    try {
      await a.desbanir(m.user_id);
    } catch (e) {
      captureError(e, { tela: 'desafio-ajustes-desbanir' });
      alert.showError(e);
    } finally {
      setProcessando(false);
    }
  }

  const modal = montarModal(confirmacao, d?.name ?? '', processando, confirmar, () => setConfirmacao(null));

  return (
    <Screen edges={['top', 'bottom']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
        <View className="flex-row items-center gap-3 px-5 py-3">
          <Pressable
            onPress={voltar}
            hitSlop={12}
            accessibilityLabel="Voltar"
            testID="ajustes-voltar"
            className="h-10 w-10 rounded-2xl bg-surface-raised border border-border items-center justify-center active:opacity-70"
          >
            <ChevronLeft size={20} color={colors.text} />
          </Pressable>
          <View className="flex-1">
            <Text className="text-text text-[18px] font-bold">Ajustes</Text>
            {d && (
              <Text className="text-text-dim text-[13px]" numberOfLines={1}>
                {d.name}
              </Text>
            )}
          </View>
        </View>

        {a.detalhe.isLoading || (a.detalhe.isError && ehDesafioNaoEncontrado(a.detalhe.error)) ? (
          <View className="flex-1 items-center justify-center" testID="ajustes-carregando">
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : a.detalhe.isError || !d || !editado ? (
          <View className="px-5">
            <Card padding="md">
              <View className="items-center gap-3 py-6" testID="ajustes-erro">
                <Text className="text-text text-sm font-semibold">Não deu para carregar</Text>
                <Text className="text-text-muted text-xs text-center px-4">
                  {friendlyMessage(a.detalhe.error)}
                </Text>
                <Button label="Tentar de novo" variant="secondary" onPress={() => void a.detalhe.refetch()} />
              </View>
            </Card>
          </View>
        ) : !a.souDono ? (
          <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} showsVerticalScrollIndicator={false}>
            <SecaoPrivacidade />
            <Card padding="md">
              <Text className="text-text-dim text-[13px] leading-relaxed">
                Se sair, seus lançamentos deixam de contar no ranking.
              </Text>
            </Card>
            <Button
              label="Sair do desafio"
              variant="danger"
              fullWidth
              testID="ajustes-sair"
              icon={<LogOut size={16} color={colors.textInverse} />}
              onPress={() => setConfirmacao({ tipo: 'sair' })}
            />
          </ScrollView>
        ) : (
          <ScrollView
            contentContainerStyle={{ padding: 20, gap: 28, paddingBottom: 48 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Secao titulo="Desafio" testID="ajustes-secao-desafio">
              {encerrado ? (
                <Text testID="ajustes-encerrado" className="text-text-dim text-[13px]">
                  Este desafio já terminou e não pode mais ser editado.
                </Text>
              ) : (
                <>
                  <View>
                    {capa.fotoUri ? (
                      <CapaDesafio
                        preset={editado.capa}
                        nome={editado.nome.trim() || d.name}
                        altura={110}
                        raio={20}
                        fotoUri={capa.fotoUri}
                      />
                    ) : (
                      <CapaDesafioRemota
                        preset={editado.capa}
                        nome={editado.nome.trim() || d.name}
                        altura={110}
                        raio={20}
                        coverPath={capaEhFoto(edicaoCapa) ? d.cover_path : null}
                      />
                    )}
                    {capa.verificando && <SeloVerificandoFoto testID="ajustes-capa-verificando" />}
                  </View>
                  {capaEmModeracao && (
                    <Text testID="ajustes-capa-em-moderacao" className="text-text-dim text-[13px]">
                      A capa recebeu denúncias e não pode ser trocada até a revisão.
                    </Text>
                  )}
                  <SeletorCapa
                    prefixo="ajustes"
                    preset={editado.capa}
                    fotoSelecionada={capaEhFoto(edicaoCapa)}
                    onPreset={(c) => {
                      capa.limpar();
                      setPresetEscolhido(true);
                      mudar({ capa: c });
                    }}
                    onFoto={() => void capa.escolher()}
                    ocupado={capa.ocupada}
                    desabilitado={processando || capaEmModeracao}
                  />
                  <Input
                    label="Nome"
                    value={editado.nome}
                    onChangeText={(t) => mudar({ nome: t })}
                    maxLength={NOME_MAX}
                    error={tentou && erroNome ? erroNome : undefined}
                    testID="ajustes-nome"
                  />
                  <View>
                    <Input
                      label="Descrição (opcional)"
                      value={editado.descricao}
                      onChangeText={(t) => mudar({ descricao: t })}
                      multiline
                      maxLength={DESCRICAO_MAX}
                      testID="ajustes-descricao"
                    />
                    <Text className="text-text-muted text-xs mt-1.5 text-right">
                      {editado.descricao.length}/{DESCRICAO_MAX}
                    </Text>
                  </View>
                  <SeletorFim
                    valor={editado.fim}
                    min={d.ends_on}
                    max={somarDias(d.starts_on, 365)}
                    erro={erroFim}
                    onChange={(fim) => mudar({ fim })}
                  />
                  {!regrasEditaveis && (
                    <Text testID="ajustes-regras-travadas" className="text-text-dim text-[13px]">
                      A pontuação não muda depois que o desafio começa.
                    </Text>
                  )}
                </>
              )}
            </Secao>

            {regrasEditaveis && (
              <Secao titulo="Pontuação e ranking" testID="ajustes-secao-pontuacao">
                <PassoPontuacao
                  modo={editado.modo}
                  onModo={(modo) => mudar({ modo })}
                  personalizado={editado.personalizado}
                  onPersonalizado={(personalizado) => mudar({ personalizado })}
                  catalogo={catalogo.data}
                  regra={regraDoForm(editado)}
                  mostrarErro={tentou}
                />
                <PassoAjustes valor={editado} onChange={mudar} erros={tentou ? errosAjustes : {}} />
              </Secao>
            )}

            {!encerrado && (
              <Button
                label="Salvar"
                fullWidth
                disabled={!alterado || capa.ocupada}
                loading={salvandoForm}
                testID="ajustes-salvar"
                onPress={salvar}
              />
            )}

            <Secao titulo="Participantes" testID="ajustes-secao-participantes">
              {a.membros.isLoading ? (
                <ActivityIndicator color={colors.accent} />
              ) : a.membros.isError ? (
                <Button label="Tentar de novo" variant="secondary" onPress={() => void a.membros.refetch()} />
              ) : (
                <ListaMembros
                  membros={a.membros.data ?? []}
                  desabilitado={processando}
                  onRemover={(membro) => setConfirmacao({ tipo: 'remover', membro })}
                  onBanir={(membro) => setConfirmacao({ tipo: 'banir', membro })}
                />
              )}
            </Secao>

            {(a.banidos.data?.length ?? 0) > 0 && (
              <Secao titulo="Banidos" testID="ajustes-secao-banidos">
                <ListaBanidos banidos={a.banidos.data ?? []} desabilitado={processando} onDesbanir={desbanir} />
              </Secao>
            )}

            <SecaoPrivacidade />

            <Card padding="md">
              <View className="flex-row items-center gap-2 mb-2">
                <Trash2 size={14} color={colors.danger} />
                <Text className="text-danger text-[11px] uppercase tracking-widest font-semibold">
                  Zona de risco
                </Text>
              </View>
              <Text className="text-text-dim text-[13px] leading-relaxed mb-3">
                Apaga o desafio, o ranking e todos os lançamentos.
              </Text>
              <Button
                label="Excluir desafio"
                variant="danger"
                fullWidth
                testID="ajustes-excluir"
                onPress={() => setConfirmacao({ tipo: 'excluir1' })}
              />
            </Card>
          </ScrollView>
        )}
      </KeyboardAvoidingView>

      <ConfirmModal
        visible={!!confirmacao}
        onClose={() => !processando && setConfirmacao(null)}
        dismissable={!processando}
        title={modal.title}
        message={modal.message}
        actions={modal.actions}
      />
    </Screen>
  );
}

function montarModal(
  c: Confirmacao | null,
  nomeDesafio: string,
  carregando: boolean,
  aoConfirmar: () => void,
  aoCancelar: () => void,
): { title: string; message: string; actions: ConfirmAction[] } {
  const cancelar: ConfirmAction = { label: 'Cancelar', variant: 'ghost', onPress: aoCancelar, disabled: carregando };
  const acao = (label: string): ConfirmAction => ({
    label,
    variant: 'danger',
    onPress: aoConfirmar,
    loading: carregando,
  });
  switch (c?.tipo) {
    case 'sair':
      return {
        title: 'Sair do desafio?',
        message: 'Seus lançamentos deixam de contar no ranking.',
        actions: [acao('Sair do desafio'), cancelar],
      };
    case 'remover':
      return {
        title: `Remover ${nomeDe(c.membro.full_name)}?`,
        message: `${nomeDe(c.membro.full_name)} sai do desafio e pode pedir para entrar de novo.`,
        actions: [acao('Remover'), cancelar],
      };
    case 'banir':
      return {
        title: `Banir ${nomeDe(c.membro.full_name)}?`,
        message: `${nomeDe(c.membro.full_name)} sai do desafio e não consegue pedir para entrar de novo.`,
        actions: [acao('Banir'), cancelar],
      };
    case 'excluir1':
      return {
        title: 'Excluir o desafio?',
        message: nomeDesafio ? `"${nomeDesafio}" será excluído.` : '',
        actions: [acao('Continuar'), cancelar],
      };
    case 'excluir2':
      return {
        title: 'Excluir o desafio?',
        message: 'Isso apaga o desafio, o ranking e todos os lançamentos. Não dá para desfazer.',
        actions: [acao('Excluir desafio'), cancelar],
      };
    default:
      return { title: '', message: '', actions: [] };
  }
}
