import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, Pressable, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Avatar, Card, Screen } from '@/components/ui';
import { useAlert } from '@/components/GlobalAlertProvider';
import CardioTelaHeader from '@/components/cardio/CardioTelaHeader';
import FotoTelaCheia from '@/components/desafios/detalhe/FotoTelaCheia';
import AcoesDoLancamento from '@/components/desafios/lancamento/AcoesDoLancamento';
import MenuLancamento from '@/components/desafios/lancamento/MenuLancamento';
import SobreAFoto from '@/components/desafios/lancamento/SobreAFoto';
import AvisoModeracao, { ESTILO_AVISO } from '@/components/desafios/moderacao/AvisoModeracao';
import SeloLivre from '@/components/desafios/SeloLivre';
import { useDetalheLancamento } from '@/hooks/useDetalheLancamento';
import { useGuardaDesafios } from '@/hooks/useGuardaDesafios';
import { hojeDoDesafio, rotuloDiaFeed } from '@/lib/challengePeriods';
import { ALERTA_BLOQUEADO } from '@/lib/desafioBloqueioCapa';
import { SELO_DATA_FOTO } from '@/lib/desafioDataFoto';
import {
  inicioETotalDetalhe,
  linhaAtividadeDetalhe,
  msAteFimDoPrazo,
  textoComposicaoPontos,
} from '@/lib/desafioDetalheLancamento';
import { TEXTO_FOTO_REMOVIDA } from '@/lib/desafioModeracao';
import { blocosDoDetalhe } from '@/lib/desafioModeracaoTela';
import { ehDesafioNaoEncontrado } from '@/lib/desafiosErro';
import { queryKeys } from '@/lib/queryKeys';
import { colors } from '@/lib/theme';
import { esquecerUrlAssinada } from '@/services/desafioMidia';
import type { DetalheLancamento } from '@/types/desafios';

/** Foto grande, tocável; se não carregar, some sem deixar placeholder. */
function Foto({ uri, path }: { uri: string; path: string | null }) {
  // Guarda qual URI falhou: uma URL assinada nova tenta de novo.
  const [uriComFalha, setUriComFalha] = useState<string | null>(null);
  const [aberta, setAberta] = useState(false);
  if (uri === uriComFalha) return null;

  return (
    <>
      <Pressable
        onPress={() => setAberta(true)}
        testID="lancamento-foto"
        accessibilityRole="imagebutton"
        accessibilityLabel="Ver foto em tela cheia"
        className="w-full overflow-hidden rounded-3xl border border-border active:opacity-80"
        style={{ aspectRatio: 4 / 3 }}
      >
        <Image
          source={{ uri }}
          resizeMode="cover"
          style={{ width: '100%', height: '100%' }}
          onError={() => {
            if (path) esquecerUrlAssinada(path);
            setUriComFalha(uri);
          }}
        />
      </Pressable>
      {aberta && <FotoTelaCheia uri={uri} onFechar={() => setAberta(false)} />}
    </>
  );
}

/** False quando as 24 h vencem com a tela aberta. O `pode_editar` do servidor segue valendo. */
function useDentroDoPrazo(createdAt: string): boolean {
  const [, reavaliar] = useState(0);
  const resta = msAteFimDoPrazo(createdAt, Date.now());

  useEffect(() => {
    const falta = msAteFimDoPrazo(createdAt, Date.now());
    const timer = falta >= 0 ? setTimeout(() => reavaliar((n) => n + 1), falta + 1) : undefined;
    // Em segundo plano o timer pode atrasar.
    const sub = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') reavaliar((n) => n + 1);
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [createdAt]);

  return resta >= 0;
}

type ConteudoProps = {
  d: DetalheLancamento;
  onRemovido: () => void;
  onBloqueando: (bloqueando: boolean) => void;
  onBloqueado: () => void;
};

function Conteudo({ d, onRemovido, onBloqueando, onBloqueado }: ConteudoProps) {
  const dentroDoPrazo = useDentroDoPrazo(d.created_at);
  const autor = d.is_mine ? 'Você' : d.full_name ?? 'Participante';

  const { mascara, avisoAutor, fotoRemovida } = blocosDoDetalhe(d);

  return (
    <View className="gap-3">
      {!!avisoAutor && (
        <AvisoModeracao tom="aviso" texto={avisoAutor} testID="lancamento-em-revisao" />
      )}

      {!!mascara && <AvisoModeracao texto={mascara} testID="lancamento-mascarado" />}

      {!mascara && !!d.photo_url && <Foto uri={d.photo_url} path={d.photo_path} />}

      {fotoRemovida && (
        <Text testID="lancamento-foto-removida" className="text-text-dim text-sm italic">
          {TEXTO_FOTO_REMOVIDA}
        </Text>
      )}

      {d.data_foto_diferente && (
        <View
          testID="lancamento-selo-data-foto"
          className="self-start rounded-full border px-2.5 py-1"
          style={ESTILO_AVISO}
        >
          <Text className="text-[11px] font-bold" style={{ color: colors.warn }}>
            {SELO_DATA_FOTO}
          </Text>
        </View>
      )}

      <View className="gap-2">
        {!mascara && <Text className="text-text font-bold text-xl">{d.title}</Text>}
        <View className="flex-row items-center gap-2">
          <Avatar
            url={d.avatar_url}
            name={d.full_name}
            size={32}
            accent={d.is_mine ? 'green' : 'violet'}
          />
          <View className="flex-1">
            <Text className="text-text text-sm font-semibold" numberOfLines={1}>
              {autor}
            </Text>
            <Text className="text-text-muted text-xs">
              {rotuloDiaFeed(d.local_day, hojeDoDesafio(d.timezone))} · {inicioETotalDetalhe(d)}
            </Text>
          </View>
          <MenuLancamento detalhe={d} onBloqueando={onBloqueando} onBloqueado={onBloqueado} />
        </View>
      </View>

      <Card padding="md">
        <View className="gap-2">
          <Text className="text-text font-semibold text-sm">Atividades</Text>
          {d.activities.map((a) => (
            <View
              key={a.position}
              testID={`lancamento-atividade-${a.position}`}
              className="flex-row items-center gap-1.5"
            >
              <Text className="text-text-dim text-xs flex-shrink">
                {linhaAtividadeDetalhe(a, d.timezone)}
              </Text>
              {a.is_outro && <SeloLivre />}
            </View>
          ))}
        </View>
      </Card>

      <Card padding="md">
        <View testID="lancamento-pontos" className="gap-1">
          <Text className="text-text font-semibold text-sm">Pontos</Text>
          <Text className="text-xs font-semibold" style={{ color: colors.accent }}>
            {textoComposicaoPontos(d)}
          </Text>
        </View>
      </Card>

      {!mascara && <SobreAFoto detalhe={d} />}

      {d.pode_editar && dentroDoPrazo && (
        <AcoesDoLancamento
          challengeId={d.challenge_id}
          entryId={d.entry_id}
          photoPath={d.photo_path}
          onRemovido={onRemovido}
        />
      )}
    </View>
  );
}

export default function LancamentoDetalheScreen() {
  useGuardaDesafios();
  const router = useRouter();
  const alert = useAlert();
  const queryClient = useQueryClient();
  const { entryId: param } = useLocalSearchParams<{ entryId: string }>();
  const entryId = Array.isArray(param) ? param[0] : param;

  const detalhe = useDetalheLancamento(entryId);
  const d = detalhe.data;

  // Sai da tela uma vez só: depois de remover, uma nova busca não pode voltar de novo.
  const saindo = useRef(false);
  // Durante o bloqueio o lançamento some do servidor antes de `onBloqueado`.
  const bloqueando = useRef(false);

  // Sem dados, qualquer erro volta; com a tela já aberta, só se o lançamento sumiu.
  const falhou =
    detalhe.isError && (!d || ehDesafioNaoEncontrado(detalhe.error)) ? detalhe.error : null;
  useEffect(() => {
    if (!falhou || saindo.current || bloqueando.current) return;
    saindo.current = true;
    alert.showError(falhou);
    router.back();
  }, [falhou, alert, router]);

  /** Sai da tela de um lançamento que deixou de existir para mim. */
  function aoRemover() {
    saindo.current = true;
    if (entryId) queryClient.removeQueries({ queryKey: queryKeys.desafioLancamento(entryId) });
    router.back();
  }

  function aoBloquear() {
    alert.showAlert(ALERTA_BLOQUEADO);
    aoRemover();
  }

  return (
    <Screen variant="hero" edges={['top', 'bottom']}>
      <CardioTelaHeader titulo="Lançamento" voltarTestID="lancamento-voltar" />

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
        testID="lancamento-detalhe"
      >
        {d ? (
          <Conteudo
            d={d}
            onRemovido={aoRemover}
            onBloqueando={(v) => {
              bloqueando.current = v;
            }}
            onBloqueado={aoBloquear}
          />
        ) : (
          <View className="py-10 items-center" testID="lancamento-carregando">
            <ActivityIndicator color={colors.accent} />
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}
