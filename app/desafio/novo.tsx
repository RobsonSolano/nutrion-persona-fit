import { useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { Button, Screen } from '@/components/ui';
import PaywallNotice from '@/components/ui/PaywallNotice';
import { useAlert } from '@/components/GlobalAlertProvider';
import TermosConvivenciaModal from '@/components/desafios/TermosConvivenciaModal';
import PassoCapa from '@/components/desafios/criar/PassoCapa';
import PassoPontuacao from '@/components/desafios/criar/PassoPontuacao';
import PassoAjustes from '@/components/desafios/criar/PassoAjustes';
import { useGuardaDesafios } from '@/hooks/useGuardaDesafios';
import { useTermosDesafios } from '@/hooks/useTermosDesafios';
import { useCatalogoAtividades } from '@/hooks/useCatalogoAtividades';
import { useMeusDesafios } from '@/hooks/useMeusDesafios';
import { useCriarDesafio } from '@/hooks/useCriarDesafio';
import { useFotoCapa, useInvalidarCapa } from '@/hooks/useFotoCapa';
import { enviarCapa } from '@/services/desafioCapa';
import { useEntitlement } from '@/hooks/useEntitlement';
import {
  estadoInicialDesafio,
  montarPayloadDesafio,
  regraDoForm,
  validarPasso1,
  validarPasso2,
  validarPasso3,
  type ErrosPasso1,
  type ErrosPasso3,
  type FormDesafio,
} from '@/lib/challengeForm';
import { precisaPremiumParaNovo } from '@/lib/desafioLimite';
import { diaLocalIso } from '@/lib/diaLocal';
import { handleNeedsUpgrade } from '@/lib/paywall';
import { captureError } from '@/lib/sentry';
import { colors } from '@/lib/theme';

type Passo = 1 | 2 | 3;

const SUBTITULO: Record<Passo, string> = {
  1: 'Capa e datas',
  2: 'Como pontua',
  3: 'Regras',
};

export default function NovoDesafioScreen() {
  useGuardaDesafios();
  const router = useRouter();
  const alert = useAlert();

  const hoje = useMemo(() => diaLocalIso(), []);
  const [form, setForm] = useState<FormDesafio>(() => estadoInicialDesafio(hoje));
  const [passo, setPasso] = useState<Passo>(1);
  const [tentou, setTentou] = useState<Record<Passo, boolean>>({ 1: false, 2: false, 3: false });
  const [termosAbertos, setTermosAbertos] = useState(false);
  const enviando = useRef(false);
  const [salvando, setSalvando] = useState(false);

  const termos = useTermosDesafios();
  const catalogo = useCatalogoAtividades();
  const meus = useMeusDesafios();
  const entitlement = useEntitlement();
  const criar = useCriarDesafio();
  const capa = useFotoCapa();
  const invalidarCapa = useInvalidarCapa();

  const avisoLimite = precisaPremiumParaNovo({
    tier: entitlement.data?.tier,
    desafios: meus.data ?? [],
  });

  const erros1: ErrosPasso1 = useMemo(() => validarPasso1(form, hoje), [form, hoje]);
  const erro2 = useMemo(() => validarPasso2(form), [form]);
  const erros3: ErrosPasso3 = useMemo(() => validarPasso3(form), [form]);
  const regra = useMemo(() => regraDoForm(form), [form]);

  function mudar(patch: Partial<FormDesafio>) {
    setForm((f) => {
      const novo = { ...f, ...patch };
      // Mudou o início para depois do fim: o fim acompanha, em vez de ficar inválido.
      if (patch.inicio && novo.fim && novo.fim < patch.inicio) novo.fim = patch.inicio;
      return novo;
    });
  }

  const passoValido = (p: Passo) =>
    p === 1 ? Object.keys(erros1).length === 0 : p === 2 ? erro2 === null : Object.keys(erros3).length === 0;

  function marcarTentativa(p: Passo) {
    setTentou((t) => ({ ...t, [p]: true }));
  }

  function continuar() {
    if (!passoValido(passo)) {
      marcarTentativa(passo);
      return;
    }
    setPasso((p) => (p < 3 ? ((p + 1) as Passo) : p));
  }

  function voltar() {
    // Criando e enviando a capa: o desafio já pode existir, não dá para voltar.
    if (enviando.current) return;
    if (passo === 1) router.back();
    else setPasso((p) => (p - 1) as Passo);
  }

  async function enviar() {
    if (enviando.current) return;
    enviando.current = true;
    setSalvando(true);
    try {
      const resultado = await criar.mutateAsync(montarPayloadDesafio(form));
      if (capa.fotoUri) {
        try {
          await enviarCapa(resultado.id, capa.fotoUri);
        } catch (e) {
          captureError(e, { tela: 'desafio-novo-capa' });
          alert.showAlert({
            title: 'Capa',
            message: 'Não deu para enviar a foto da capa. Você pode trocar nos Ajustes.',
          });
        }
        void invalidarCapa(resultado.id);
      }
      router.replace(`/desafio/${resultado.id}/convite` as Href);
    } catch (err) {
      // PT402 challenge_multi abre o paywall; qualquer outro erro vira alerta.
      if (!handleNeedsUpgrade(err)) alert.showError(err);
    } finally {
      enviando.current = false;
      setSalvando(false);
    }
  }

  async function aoCriar() {
    if (capa.ocupada) return;
    // Última conferência: se algum passo anterior ficou inválido, volta para ele.
    for (const p of [1, 2, 3] as Passo[]) {
      if (!passoValido(p)) {
        marcarTentativa(p);
        setPasso(p);
        return;
      }
    }
    if (termos.aceitos === false) {
      setTermosAbertos(true);
      return;
    }
    await enviar();
  }

  async function aceitarTermosECriar() {
    try {
      await termos.aceitar();
    } catch (err) {
      setTermosAbertos(false);
      alert.showError(err);
      return;
    }
    setTermosAbertos(false);
    await enviar();
  }

  const ultimo = passo === 3;

  return (
    <Screen variant="hero" edges={['top', 'bottom']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
        <View className="flex-row items-center px-5 py-3" style={{ gap: 12 }}>
          <Pressable
            testID="desafio-novo-voltar-topo"
            accessibilityLabel="Voltar"
            onPress={voltar}
            hitSlop={12}
            className="h-10 w-10 rounded-2xl bg-surface-raised border border-border items-center justify-center active:opacity-70"
          >
            <ChevronLeft size={20} color={colors.textDim} />
          </Pressable>
          <View className="flex-1">
            <Text className="text-text text-lg font-bold" testID="desafio-novo-titulo">
              Novo desafio
            </Text>
            <Text className="text-text-muted text-xs">{SUBTITULO[passo]}</Text>
          </View>
        </View>

        <View className="flex-row px-5" style={{ gap: 6 }} accessibilityLabel={`Passo ${passo} de 3`}>
          {([1, 2, 3] as Passo[]).map((p) => (
            <View
              key={p}
              testID={`desafio-passo-indicador-${p}`}
              className={`flex-1 rounded-full ${p <= passo ? 'bg-accent' : 'bg-border'}`}
              style={{ height: 4 }}
            />
          ))}
        </View>

        <ScrollView
          contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 24 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {passo === 1 && (
            <>
              {avisoLimite && (
                <PaywallNotice
                  feature="challenge_multi"
                  title="Participe de vários desafios com o Premium"
                  description="No plano grátis você pode estar em 1 desafio por vez. Toque para ver os planos."
                />
              )}
              <PassoCapa
                valor={form}
                onChange={mudar}
                erros={tentou[1] ? erros1 : {}}
                hoje={hoje}
                fotoUri={capa.fotoUri}
                fotoOcupada={capa.ocupada}
                verificandoFoto={capa.verificando}
                onEscolherFoto={() => void capa.escolher()}
                onRemoverFoto={capa.limpar}
              />
            </>
          )}
          {passo === 2 && (
            <PassoPontuacao
              modo={form.modo}
              onModo={(modo) => mudar({ modo })}
              personalizado={form.personalizado}
              onPersonalizado={(personalizado) => mudar({ personalizado })}
              catalogo={catalogo.data}
              regra={regra}
              mostrarErro={tentou[2]}
            />
          )}
          {passo === 3 && <PassoAjustes valor={form} onChange={mudar} erros={tentou[3] ? erros3 : {}} />}
        </ScrollView>

        <View className="flex-row px-5 pb-3 pt-2 border-t border-border-subtle" style={{ gap: 10 }}>
          {passo > 1 && (
            <View style={{ flex: 1 }}>
              <Button label="Voltar" variant="ghost" onPress={voltar} testID="desafio-novo-voltar" />
            </View>
          )}
          <View style={{ flex: 2 }}>
            <Button
              label={ultimo ? 'Criar' : 'Continuar'}
              onPress={ultimo ? aoCriar : continuar}
              loading={salvando}
              disabled={capa.ocupada}
              testID={ultimo ? 'desafio-novo-criar' : 'desafio-novo-continuar'}
            />
          </View>
        </View>
      </KeyboardAvoidingView>

      <TermosConvivenciaModal
        visivel={termosAbertos}
        carregando={termos.aceitando || criar.isPending}
        onAceitar={aceitarTermosECriar}
        onFechar={() => setTermosAbertos(false)}
      />
    </Screen>
  );
}
