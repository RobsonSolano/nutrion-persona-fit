import { useCallback, useEffect, useRef } from 'react';
import { Platform, View } from 'react-native';
import MapView from 'react-native-maps';
import { captureRef } from 'react-native-view-shot';
import type { Ponto } from '@/lib/polyline';
import type { LimitesMapa } from '@/lib/cardioCompartilhar';
import { propsMapaEscuro } from '../mapaEstilo';

type Props = {
  pontos: Ponto[];
  /** Tamanho real do card em dp (o da captura, nunca o da prévia reduzida). */
  largura: number;
  altura: number;
  /** Retângulo (dp) dentro do qual a rota deve ficar. */
  area: { x: number; y: number; largura: number; altura: number };
  onPronto: (r: { uri: string; limites: LimitesMapa }) => void;
  onFalha: () => void;
};

const ESPERA_IOS_MS = 1200;
const ESPERA_IOS_EXTRA_MS = 1500;
const ESPERA_ANDROID_MS = 300;
const LIMITE_MS = 8000;

const comEsquema = (uri: string) => (/^[a-z][a-z0-9+.-]*:/i.test(uri) ? uri : `file://${uri}`);

/**
 * Mapa base (sem rota nem marcadores) do tamanho do card, tirado em foto uma única vez.
 * A rota é desenhada por cima em SVG (mesmo resultado no iOS e no Android).
 */
export default function MapaSnapshot({ pontos, largura, altura, area, onPronto, onFalha }: Props) {
  const ref = useRef<MapView>(null);
  const caixa = useRef<View>(null);
  // iOS: a captura só sai depois do piso de espera E do mapa terminar de renderizar.
  const pisoIos = useRef(false);
  const mapaRenderizado = useRef(false);
  const encerrado = useRef(false);
  const capturando = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const cb = useRef({ onPronto, onFalha });
  cb.current = { onPronto, onFalha };

  const agendar = useCallback((fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  }, []);

  const falhar = useCallback(() => {
    if (encerrado.current) return;
    encerrado.current = true;
    cb.current.onFalha();
  }, []);

  useEffect(() => {
    agendar(falhar, LIMITE_MS);
    const lista = timers.current;
    return () => {
      encerrado.current = true;
      lista.forEach(clearTimeout);
    };
  }, [agendar, falhar]);

  const tirarFoto = useCallback(
    (mapa: MapView): Promise<string | undefined> => {
      if (Platform.OS !== 'ios') {
        return mapa.takeSnapshot({ width: largura, height: altura, format: 'png', quality: 1, result: 'file' });
      }
      // O MKMapSnapshotter (takeSnapshot) ignora showsPointsOfInterest: captura o próprio MapView.
      if (!caixa.current) throw new Error('mapa indisponível');
      return captureRef(caixa, { format: 'png', quality: 1, result: 'tmpfile', width: largura, height: altura });
    },
    [altura, largura],
  );

  const capturar = useCallback(async () => {
    if (encerrado.current || capturando.current) return;
    capturando.current = true;
    try {
      const mapa = ref.current;
      if (!mapa) throw new Error('mapa indisponível');
      const uri = await tirarFoto(mapa);
      const limitesMapa = await mapa.getMapBoundaries();
      if (encerrado.current) return;
      if (!uri) throw new Error('snapshot vazio');
      encerrado.current = true;
      cb.current.onPronto({
        uri: comEsquema(uri),
        limites: {
          norte: limitesMapa.northEast.latitude,
          sul: limitesMapa.southWest.latitude,
          leste: limitesMapa.northEast.longitude,
          oeste: limitesMapa.southWest.longitude,
        },
      });
    } catch {
      falhar();
    }
  }, [falhar, tirarFoto]);

  // iOS: captura quando o piso de espera passou E o mapa terminou de renderizar.
  const tentarCapturarIos = useCallback(() => {
    if (pisoIos.current && mapaRenderizado.current) void capturar();
  }, [capturar]);

  const enquadrar = useCallback(() => {
    ref.current?.fitToCoordinates(
      pontos.map((p) => ({ latitude: p.lat, longitude: p.lng })),
      {
        edgePadding: {
          top: area.y,
          left: area.x,
          right: Math.max(0, largura - (area.x + area.largura)),
          bottom: Math.max(0, altura - (area.y + area.altura)),
        },
        animated: false,
      },
    );
    if (Platform.OS === 'ios') {
      agendar(() => {
        pisoIos.current = true;
        tentarCapturarIos();
      }, ESPERA_IOS_MS);
      // Se o mapa não avisar que terminou, captura mesmo assim depois de uma espera maior.
      agendar(() => void capturar(), ESPERA_IOS_MS + ESPERA_IOS_EXTRA_MS);
    }
  }, [agendar, altura, area, capturar, largura, pontos, tentarCapturarIos]);

  const aoRenderizarIos = useCallback(() => {
    mapaRenderizado.current = true;
    tentarCapturarIos();
  }, [tentarCapturarIos]);

  const aoCarregar = useCallback(() => {
    if (Platform.OS === 'android') agendar(capturar, ESPERA_ANDROID_MS);
    else aoRenderizarIos();
  }, [agendar, aoRenderizarIos, capturar]);

  return (
    <View
      ref={caixa}
      collapsable={false}
      pointerEvents="none"
      style={{ position: 'absolute', left: 0, top: 0, width: largura, height: altura }}
    >
      <MapView
        ref={ref}
        style={{ width: largura, height: altura }}
        {...propsMapaEscuro}
        scrollEnabled={false}
        zoomEnabled={false}
        rotateEnabled={false}
        onMapReady={enquadrar}
        onMapLoaded={aoCarregar}
        onRegionChangeComplete={Platform.OS === 'ios' ? aoRenderizarIos : undefined}
      />
    </View>
  );
}
