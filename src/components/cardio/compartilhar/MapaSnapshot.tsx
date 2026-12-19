import { useCallback, useEffect, useRef } from 'react';
import { Platform, View } from 'react-native';
import MapView from 'react-native-maps';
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
const ESPERA_ANDROID_MS = 300;
const LIMITE_MS = 8000;

const comEsquema = (uri: string) => (/^[a-z][a-z0-9+.-]*:/i.test(uri) ? uri : `file://${uri}`);

/**
 * Mapa base (sem rota nem marcadores) do tamanho do card, tirado em foto uma única vez.
 * A rota é desenhada por cima em SVG (mesmo resultado no iOS e no Android).
 */
export default function MapaSnapshot({ pontos, largura, altura, area, onPronto, onFalha }: Props) {
  const ref = useRef<MapView>(null);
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

  const capturar = useCallback(async () => {
    if (encerrado.current || capturando.current) return;
    capturando.current = true;
    try {
      const mapa = ref.current;
      if (!mapa) throw new Error('mapa indisponível');
      const caixa = await mapa.getMapBoundaries();
      const uri = await mapa.takeSnapshot({ width: largura, height: altura, format: 'png', quality: 1, result: 'file' });
      if (encerrado.current) return;
      if (!uri) throw new Error('snapshot vazio');
      encerrado.current = true;
      cb.current.onPronto({
        uri: comEsquema(uri),
        limites: {
          norte: caixa.northEast.latitude,
          sul: caixa.southWest.latitude,
          leste: caixa.northEast.longitude,
          oeste: caixa.southWest.longitude,
        },
      });
    } catch {
      falhar();
    }
  }, [altura, falhar, largura]);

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
    if (Platform.OS === 'ios') agendar(capturar, ESPERA_IOS_MS);
  }, [agendar, altura, area, capturar, largura, pontos]);

  const aoCarregar = useCallback(() => {
    if (Platform.OS === 'android') agendar(capturar, ESPERA_ANDROID_MS);
  }, [agendar, capturar]);

  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: largura, height: altura }}>
      <MapView
        ref={ref}
        style={{ width: largura, height: altura }}
        {...propsMapaEscuro}
        scrollEnabled={false}
        zoomEnabled={false}
        rotateEnabled={false}
        onMapReady={enquadrar}
        onMapLoaded={aoCarregar}
      />
    </View>
  );
}
