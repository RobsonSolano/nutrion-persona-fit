import { forwardRef, useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Platform, Text, View, type TextStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors } from '@/lib/theme';
import { pontosParaPathSvg, rotaParaPathSvg } from '@/lib/polyline';
import {
  enquadrarFoto,
  FOTO_FEED,
  FOTO_STORY,
  LARGURA_REFERENCIA,
  medidasCard,
  numerosCard,
  pontosDoCard,
  projetarNoMapa,
  rotuloAcessivelCard,
  tituloCard,
  type CardioParaCompartilhar,
  type FormatoCard,
  type FundoCard,
  type LimitesMapa,
} from '@/lib/cardioCompartilhar';
import MapaSnapshot from './MapaSnapshot';
import RotaCard from './RotaCard';

// Foto: "A blurry photo of a person running" por James Lee (Unsplash License),
// https://unsplash.com/photos/a-blurry-photo-of-a-person-running-_QvszySFByg
const FOTO = require('../../../../assets/cardio/pernas-corrida.jpg');
const LOGO = require('../../ui/logo-symbol.png');
const FOTO_LARGURA = 1080;
const FOTO_ALTURA = 1920;

const FONTE = Platform.select({ ios: 'AvenirNextCondensed-Bold', android: 'sans-serif-condensed' });
const PESO: TextStyle['fontWeight'] = Platform.OS === 'android' ? '700' : undefined;

type Props = {
  dados: CardioParaCompartilhar;
  formato: FormatoCard;
  fundo: FundoCard;
  esconderInicioFim: boolean;
  /** Largura real do card em dp (a da captura), não a da prévia reduzida. */
  largura: number;
  onProntoMudou?: (pronto: boolean) => void;
  testID?: string;
};

type Snapshot = { chave: string; uri: string; limites: LimitesMapa };

/** Card visual do compartilhar (vira a imagem). Sem escala própria: a prévia reduz num ancestral. */
const CardCompartilhar = forwardRef<View, Props>(function CardCompartilhar(
  { dados, formato, fundo, esconderInicioFim, largura, onProntoMudou, testID },
  ref,
) {
  const m = useMemo(() => medidasCard(formato, largura), [formato, largura]);
  const story = formato === 'story';

  const esc = (v: number) => v * (m.largura / LARGURA_REFERENCIA);

  // `trechos` é o que se desenha (sem reta no buraco de GPS ou na pausa); `pontos` enquadra o mapa.
  const { pontos, trechos, cortado } = useMemo(
    () => pontosDoCard(dados.polyline, esconderInicioFim, dados.quebras),
    [dados.polyline, dados.quebras, esconderInicioFim],
  );
  const temRota = pontos.length >= 2;

  // Mapa: o snapshot vale só para o enquadramento (formato, corte, tamanho) em que foi tirado.
  const chave = `${formato}|${esconderInicioFim ? 1 : 0}|${largura}|${dados.polyline ?? ''}|${dados.quebras?.join(',') ?? ''}`;
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [falhouChave, setFalhouChave] = useState<string | null>(null);
  const snapValido = snapshot && snapshot.chave === chave ? snapshot : null;
  const falhou = falhouChave === chave;
  const mapaPronto = !temRota || snapValido !== null || falhou;

  // Foto: só volta a "não pronto" quando o fundo muda PARA foto (trocar formato não recarrega o Image).
  const [fotoOk, setFotoOk] = useState(false);
  useEffect(() => {
    if (fundo === 'foto') setFotoOk(false);
  }, [fundo]);
  const pronto = fundo === 'foto' ? fotoOk : mapaPronto;

  useEffect(() => {
    onProntoMudou?.(pronto);
  }, [pronto, onProntoMudou]);

  const aoPronto = useCallback(
    (r: { uri: string; limites: LimitesMapa }) => setSnapshot({ chave, ...r }),
    [chave],
  );
  const aoFalhar = useCallback(() => setFalhouChave(chave), [chave]);

  const foto = useMemo(
    () =>
      enquadrarFoto({
        fotoLargura: FOTO_LARGURA,
        fotoAltura: FOTO_ALTURA,
        quadroLargura: m.largura,
        quadroAltura: m.altura,
        ...(story ? FOTO_STORY : FOTO_FEED),
      }),
    [m.largura, m.altura, story],
  );

  const faixaVisivel = story || fundo === 'mapa';
  const faixaTopo = m.altura - m.faixaAltura;

  // Imagem de fundo (nítida ou desfocada, na mesma posição) para o fundo atual.
  const imagemFundo = (desfocar: boolean, onLoad?: () => void) => {
    if (fundo === 'foto') {
      return (
        <Image
          source={FOTO}
          onLoad={onLoad}
          blurRadius={desfocar ? 12 : 0}
          style={{ position: 'absolute', width: foto.width, height: foto.height, left: foto.left, top: foto.top }}
          accessible={false}
        />
      );
    }
    if (snapValido) {
      return (
        <Image
          source={{ uri: snapValido.uri }}
          blurRadius={desfocar ? 12 : 0}
          style={{ position: 'absolute', width: m.largura, height: m.altura, left: 0, top: 0 }}
          accessible={false}
        />
      );
    }
    return null;
  };

  // Projetado por trecho; início e fim são o começo do 1º e o fim do último.
  const rotaMapaProjetada = useMemo(
    () =>
      snapValido && temRota
        ? trechos.map((t) => projetarNoMapa(t, snapValido.limites, m.largura, m.altura))
        : null,
    [snapValido, temRota, trechos, m.largura, m.altura],
  );
  const caminhoMapa = useMemo(
    () => (rotaMapaProjetada ? pontosParaPathSvg(rotaMapaProjetada) : ''),
    [rotaMapaProjetada],
  );
  const inicioMapa = rotaMapaProjetada?.[0]?.[0] ?? null;
  const ultimoTrecho = rotaMapaProjetada?.[rotaMapaProjetada.length - 1];
  const fimMapa = ultimoTrecho?.[ultimoTrecho.length - 1] ?? null;
  const caminhoFoto = useMemo(
    () => (fundo === 'foto' && temRota ? rotaParaPathSvg(trechos, m.rotaLargura, m.rotaLargura, m.rotaBrancaHalo) : ''),
    [fundo, temRota, trechos, m.rotaLargura, m.rotaBrancaHalo],
  );
  const caminhoFallback = useMemo(
    () =>
      fundo === 'mapa' && falhou && temRota
        ? rotaParaPathSvg(trechos, m.areaRotaMapa.largura, m.areaRotaMapa.altura, m.rotaVerdeHalo)
        : '',
    [fundo, falhou, temRota, trechos, m.areaRotaMapa.largura, m.areaRotaMapa.altura, m.rotaVerdeHalo],
  );

  const rotaBranca =
    fundo === 'foto' && caminhoFoto ? (
      <RotaCard path={caminhoFoto} largura={m.rotaLargura} altura={m.rotaLargura} variante="branca" medidas={m} />
    ) : null;

  const titulo = (
    <Text
      style={{
        color: '#FFFFFF',
        fontFamily: FONTE,
        fontWeight: PESO,
        fontSize: m.tituloFonte,
        letterSpacing: m.tituloFonte * 0.14,
        textShadowColor: 'rgba(0,0,0,.4)',
        textShadowOffset: { width: 0, height: 1 },
        textShadowRadius: 6,
      }}
      numberOfLines={1}
    >
      {tituloCard(dados.tipo)}
    </Text>
  );

  const numeros = useMemo(() => numerosCard(dados), [dados]);
  const alinhar = (i: number): 'left' | 'center' | 'right' => (i === 0 ? 'left' : i === numeros.length - 1 ? 'right' : 'center');

  return (
    <View
      ref={ref}
      collapsable={false}
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={rotuloAcessivelCard(dados, fundo)}
      style={{ width: m.largura, height: m.altura, overflow: 'hidden', backgroundColor: '#111111' }}
    >
      {/* Fundo */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: m.largura, height: m.altura }}>
        {fundo === 'mapa' ? <View style={{ position: 'absolute', width: m.largura, height: m.altura, backgroundColor: colors.bgDeep }} /> : null}
        {imagemFundo(false, () => setFotoOk(true))}
        {fundo === 'mapa' && !snapValido && !falhou && temRota ? (
          <MapaSnapshot
            key={chave}
            pontos={pontos}
            largura={m.largura}
            altura={m.altura}
            area={m.areaRotaMapa}
            onPronto={aoPronto}
            onFalha={aoFalhar}
          />
        ) : null}
      </View>

      {/* Véu */}
      <LinearGradient
        pointerEvents="none"
        colors={
          fundo === 'mapa'
            ? ['rgba(4,5,7,.55)', 'rgba(4,5,7,.35)', 'rgba(4,5,7,.8)']
            : ['rgba(0,0,0,0)', 'rgba(0,0,0,0)', story ? 'rgba(0,0,0,.35)' : 'rgba(0,0,0,.6)']
        }
        locations={fundo === 'mapa' ? [0, 0.45, 1] : [0, story ? 0.7 : 0.55, 1]}
        style={{ position: 'absolute', left: 0, top: 0, width: m.largura, height: m.altura }}
      />

      {/* Rota do mapa: por cima do véu, para o verde não sair apagado */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: m.largura, height: m.altura }}>
        {fundo === 'mapa' && rotaMapaProjetada ? (
          <View style={{ position: 'absolute', left: 0, top: 0 }}>
            <RotaCard
              path={caminhoMapa}
              largura={m.largura}
              altura={m.altura}
              variante="verde"
              medidas={m}
              inicio={cortado ? null : inicioMapa}
              fim={fimMapa}
            />
          </View>
        ) : null}
        {fundo === 'mapa' && caminhoFallback ? (
          <View style={{ position: 'absolute', left: m.areaRotaMapa.x, top: m.areaRotaMapa.y }}>
            <RotaCard
              path={caminhoFallback}
              largura={m.areaRotaMapa.largura}
              altura={m.areaRotaMapa.altura}
              variante="verde"
              medidas={m}
            />
          </View>
        ) : null}
      </View>

      {/* Faixa de dados: mesma imagem desfocada e escurecida, com a borda de cima esmaecida */}
      {faixaVisivel ? (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', left: 0, bottom: 0, width: m.largura, height: m.faixaAltura, overflow: 'hidden' }}
        >
          <View style={{ position: 'absolute', left: 0, top: -faixaTopo, width: m.largura, height: m.altura }}>
            {imagemFundo(true)}
          </View>
          <View style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,.28)' }} />
          <LinearGradient
            colors={['rgba(0,0,0,0)', 'rgba(0,0,0,.28)']}
            style={{ position: 'absolute', left: 0, top: 0, right: 0, height: esc(34) }}
          />
        </View>
      ) : null}

      {/* Marca */}
      <View style={{ position: 'absolute', left: m.margem, top: m.margem, flexDirection: 'row', alignItems: 'center', gap: m.marcaFonte * 0.47 }}>
        <Image source={LOGO} style={{ width: m.logo, height: m.logo, borderRadius: m.logo / 2 }} accessible={false} />
        <Text
          style={{
            color: '#FFFFFF',
            fontStyle: 'italic',
            fontWeight: '700',
            fontSize: m.marcaFonte,
            letterSpacing: m.marcaFonte * 0.08,
            textShadowColor: 'rgba(0,0,0,.55)',
            textShadowOffset: { width: 0, height: 1 },
            textShadowRadius: 8,
          }}
        >
          PERSONA FIT
        </Text>
      </View>

      {/* Título, rota (foto) e números */}
      <View style={{ position: 'absolute', left: m.margem, right: m.margem, bottom: m.margemBase }}>
        {story ? (
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: esc(6) }}>
            {titulo}
            {rotaBranca}
          </View>
        ) : (
          <>
            {rotaBranca ? <View style={{ alignSelf: 'flex-end', marginBottom: esc(8) }}>{rotaBranca}</View> : null}
            <View style={{ marginBottom: esc(4) }}>{titulo}</View>
          </>
        )}
        <View style={{ flexDirection: 'row', gap: esc(6) }}>
          {numeros.map((n, i) => (
            <View key={n.rotulo} style={{ flex: 1 }}>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={{
                  color: '#FFFFFF',
                  fontFamily: FONTE,
                  fontWeight: PESO,
                  fontSize: m.numeroFonte,
                  lineHeight: m.numeroFonte * 1.05,
                  letterSpacing: m.numeroFonte * 0.02,
                  fontVariant: ['tabular-nums'],
                  textAlign: alinhar(i),
                }}
              >
                {n.valor}
              </Text>
              <Text
                numberOfLines={1}
                style={{
                  color: '#FFFFFF',
                  opacity: 0.9,
                  fontFamily: FONTE,
                  fontWeight: PESO,
                  fontSize: m.rotuloFonte,
                  letterSpacing: m.rotuloFonte * 0.22,
                  marginTop: esc(3),
                  textAlign: alinhar(i),
                }}
              >
                {n.rotulo}
              </Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
});

export default CardCompartilhar;
