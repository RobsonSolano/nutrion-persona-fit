import { useEffect, useMemo, useRef, useState } from 'react';
import { PixelRatio, Switch, Text, View, useWindowDimensions } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Share2 } from 'lucide-react-native';
import { Button, Screen, SegmentedControl } from '@/components/ui';
import { useAlert } from '@/components/GlobalAlertProvider';
import CardioTelaHeader from '@/components/cardio/CardioTelaHeader';
import CardCompartilhar from '@/components/cardio/compartilhar/CardCompartilhar';
import { useCompartilharCardioStore } from '@/stores/useCompartilharCardioStore';
import { capturarCard, compartilharImagem } from '@/services/cardioCompartilhar';
import { ARTE, type FormatoCard, type FundoCard } from '@/lib/cardioCompartilhar';
import { colors } from '@/lib/theme';

export default function CompartilharCardioScreen() {
  const router = useRouter();
  const alert = useAlert();
  const { width: telaLargura, height: telaAltura } = useWindowDimensions();
  const dados = useCompartilharCardioStore((s) => s.dados);

  const [fundo, setFundo] = useState<FundoCard>('foto');
  const [formato, setFormato] = useState<FormatoCard>('story');
  const [esconder, setEsconder] = useState(true);
  const [pronto, setPronto] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const travado = useRef(false);
  const cardRef = useRef<View>(null);

  // Sem dados (abriu direto ou depois de limpar): volta.
  useEffect(() => {
    if (dados) return;
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/treino' as Href);
  }, [dados, router]);

  // Limpa o store ao desmontar.
  useEffect(() => () => useCompartilharCardioStore.getState().limpar(), []);

  const temRota = !!dados?.polyline;
  const fundoEfetivo: FundoCard = temRota ? fundo : 'foto';

  const pr = PixelRatio.get();
  const larguraCaptura = ARTE[formato].largura / pr;
  const alturaCaptura = ARTE[formato].altura / pr;
  const larguraPrevia = useMemo(() => {
    const maxLarg = telaLargura - 40;
    if (formato === 'feed') return Math.min(maxLarg, 340);
    const maxAltura = telaAltura * 0.5;
    return Math.min(maxLarg, (maxAltura * 9) / 16);
  }, [formato, telaLargura, telaAltura]);
  const escala = larguraPrevia / larguraCaptura;
  const alturaPrevia = (larguraPrevia * alturaCaptura) / larguraCaptura;

  async function enviar() {
    if (travado.current || !pronto) return;
    travado.current = true;
    setEnviando(true);
    try {
      const uri = await capturarCard(cardRef, formato);
      if ((await compartilharImagem(uri)) === 'indisponivel') {
        alert.showAlert({
          title: 'Compartilhamento indisponível',
          message: 'Este aparelho não permite compartilhar imagens agora.',
          type: 'warning',
        });
      }
    } catch (err) {
      alert.showError(err);
    } finally {
      travado.current = false;
      setEnviando(false);
    }
  }

  // O efeito acima já redireciona quando não há dados.
  if (!dados) return null;

  return (
    <Screen variant="hero" edges={['top', 'bottom']}>
      <CardioTelaHeader
        titulo="Compartilhar"
        subtitulo={formato === 'story' ? 'Story 1080×1920' : 'Feed 1080×1350'}
        voltarTestID="cardio-shr-voltar"
      />
      <View className="flex-1 px-5 pt-4 gap-3">
        <View className="items-center">
          <View
            style={{ width: larguraPrevia, height: alturaPrevia, overflow: 'hidden', borderRadius: 12 }}
          >
            <View
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: larguraCaptura,
                height: alturaCaptura,
                transform: [{ scale: escala }],
                transformOrigin: 'top left',
              }}
            >
              <CardCompartilhar
                ref={cardRef}
                dados={dados}
                formato={formato}
                fundo={fundoEfetivo}
                esconderInicioFim={esconder}
                largura={larguraCaptura}
                onProntoMudou={setPronto}
                testID="cardio-card-preview"
              />
            </View>
          </View>
        </View>

        <SegmentedControl
          value={fundoEfetivo}
          onChange={setFundo}
          options={[
            { value: 'foto', label: 'Foto', testID: 'cardio-shr-foto' },
            { value: 'mapa', label: 'Mapa', testID: 'cardio-shr-mapa', disabled: !temRota },
          ]}
        />

        {temRota ? (
          <View className="flex-row items-center gap-3">
            <View className="flex-1">
              <Text className="text-text font-semibold text-sm">Esconder início e fim</Text>
              <Text className="text-text-muted text-[12px]">Corta 200 m de cada ponta da rota</Text>
            </View>
            <Switch
              testID="cardio-shr-esconder"
              value={esconder}
              onValueChange={setEsconder}
              trackColor={{ false: colors.border, true: colors.accentDeep }}
              thumbColor={esconder ? colors.accent : colors.textDim}
            />
          </View>
        ) : null}

        <SegmentedControl
          value={formato}
          onChange={setFormato}
          options={[
            { value: 'story', label: 'Story 9:16', testID: 'cardio-shr-story' },
            { value: 'feed', label: 'Feed 4:5', testID: 'cardio-shr-feed' },
          ]}
        />

        <Button
          label="Compartilhar"
          testID="cardio-shr-enviar"
          icon={<Share2 size={18} color={colors.bgDeep} />}
          disabled={!pronto || enviando}
          loading={enviando}
          onPress={() => void enviar()}
          fullWidth
        />
        <Text className="text-text-muted text-[11px] text-center">
          Card montado e capturado no celular. Nada sobe para o servidor.
        </Text>
      </View>
    </Screen>
  );
}
