import { useCallback, useMemo, useRef } from 'react';
import { View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { colors } from '@/lib/theme';
import { segmentosDaRota, type Ponto } from '@/lib/polyline';
import LinhaRota from './LinhaRota';
import { containerMapa, paraCoords, propsMapaEscuro } from './mapaEstilo';

const BRANCO = '#FFFFFF';

const pino = (fundo: string, borda: string) => ({
  width: 16,
  height: 16,
  borderRadius: 8,
  backgroundColor: fundo,
  borderWidth: 3,
  borderColor: borda,
});

type Props = {
  polyline?: string | null;
  /** Quebras da rota salva (onde começa cada trecho); sem elas a polyline é um trecho só. */
  quebras?: number[] | null;
  segmentos?: Ponto[][];
  altura?: number;
  interativo?: boolean;
  testID?: string;
};

/** Mapa de uma rota pronta: enquadrada, com início e fim. Sem pontos ou polyline inválida, não renderiza. */
export default function MapaRota({
  polyline,
  quebras,
  segmentos,
  altura = 220,
  interativo = false,
  testID,
}: Props) {
  const ref = useRef<MapView>(null);

  const trechos = useMemo<Ponto[][]>(() => {
    if (segmentos && segmentos.some((s) => s.length > 0)) return segmentos.filter((s) => s.length > 0);
    if (!polyline) return [];
    try {
      return segmentosDaRota(polyline, quebras);
    } catch {
      return [];
    }
  }, [polyline, quebras, segmentos]);

  const todos = useMemo(() => trechos.flat(), [trechos]);
  const coords = useMemo(() => paraCoords(trechos), [trechos]);

  const enquadrar = useCallback(() => {
    ref.current?.fitToCoordinates(
      todos.map((p) => ({ latitude: p.lat, longitude: p.lng })),
      { edgePadding: { top: 40, right: 40, bottom: 40, left: 40 }, animated: false },
    );
  }, [todos]);

  if (todos.length === 0) return null;
  const inicio = todos[0];
  const fim = todos[todos.length - 1];

  return (
    <View
      testID={testID}
      style={{ height: altura, ...containerMapa }}
    >
      <MapView
        ref={ref}
        style={{ flex: 1 }}
        {...propsMapaEscuro}
        scrollEnabled={interativo}
        zoomEnabled={interativo}
        rotateEnabled={interativo}
        onMapReady={enquadrar}
      >
        <LinhaRota coords={coords} />
        <Marker
          coordinate={{ latitude: inicio.lat, longitude: inicio.lng }}
          anchor={{ x: 0.5, y: 0.5 }}
          tracksViewChanges={false}
          zIndex={3}
        >
          <View style={pino(BRANCO, colors.accent)} />
        </Marker>
        <Marker
          coordinate={{ latitude: fim.lat, longitude: fim.lng }}
          anchor={{ x: 0.5, y: 0.5 }}
          tracksViewChanges={false}
          zIndex={4}
        >
          <View style={pino(colors.accent, BRANCO)} />
        </Marker>
      </MapView>
    </View>
  );
}
