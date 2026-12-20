import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import MapView, { Circle } from 'react-native-maps';
import { LocateFixed } from 'lucide-react-native';
import { colors } from '@/lib/theme';
import type { Ponto } from '@/lib/polyline';
import LinhaRota from './LinhaRota';
import { containerMapa, paraCoords, propsMapaEscuro } from './mapaEstilo';

type Props = {
  posicao: { lat: number; lng: number; acc: number | null } | null;
  segmentos: Ponto[][];
  aguardando?: boolean;
  altura?: number;
  testID?: string;
};

const INTERVALO_SEGUIR_MS = 2000;
const ZOOM_PERTO = 17;
/** Apple Maps (iOS) ignora `zoom` no animateCamera; ele usa a altitude da câmera, em metros. */
const ALTITUDE_PERTO_M = 700;
const BRANCO = '#FFFFFF';
/** colors.info com alfa 0,15. */
const PRECISAO_FILL = 'rgba(56,189,248,0.15)';

/** Mapa ao vivo: segue a pessoa, desenha a linha por segmento e mostra a precisão enquanto procura GPS. */
export default function MapaAoVivo({ posicao, segmentos, aguardando = false, altura, testID }: Props) {
  const ref = useRef<MapView>(null);
  const pronto = useRef(false);
  const ultimaCamera = useRef(0);
  const seguirAgendado = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [seguindo, setSeguindo] = useState(true);

  const coords = useMemo(() => paraCoords(segmentos), [segmentos]);

  const centro = useMemo(() => {
    if (posicao) return { latitude: posicao.lat, longitude: posicao.lng };
    const ult = coords.length > 0 ? coords[coords.length - 1] : null;
    return ult && ult.length > 0 ? ult[ult.length - 1] : null;
  }, [posicao, coords]);

  const cancelarAgendado = useCallback(() => {
    if (seguirAgendado.current) {
      clearTimeout(seguirAgendado.current);
      seguirAgendado.current = null;
    }
  }, []);

  const irPara = useCallback(
    (forcar: boolean) => {
      if (!centro || !pronto.current) return;
      const animar = () => {
        ultimaCamera.current = Date.now();
        ref.current?.animateCamera(
          { center: centro, zoom: ZOOM_PERTO, altitude: ALTITUDE_PERTO_M },
          { duration: 600 },
        );
      };
      const agora = Date.now();
      cancelarAgendado();
      const falta = INTERVALO_SEGUIR_MS - (agora - ultimaCamera.current);
      if (!forcar && falta > 0) {
        // Trailing do throttle: garante uma última animação para a posição mais recente.
        seguirAgendado.current = setTimeout(() => {
          seguirAgendado.current = null;
          animar();
        }, falta);
        return;
      }
      animar();
    },
    [centro, cancelarAgendado],
  );

  useEffect(() => {
    if (seguindo) irPara(false);
    return () => {
      // Posição mudou de novo, parou de seguir ou desmontou: cancela a animação agendada.
      cancelarAgendado();
    };
  }, [seguindo, irPara, cancelarAgendado]);

  const recentrar = () => {
    setSeguindo(true);
    irPara(true);
  };

  const regiaoInicial = {
    latitude: centro?.latitude ?? -15.78,
    longitude: centro?.longitude ?? -47.93,
    latitudeDelta: centro ? 0.005 : 30,
    longitudeDelta: centro ? 0.005 : 30,
  };

  return (
    <View
      testID={testID}
      style={{
        height: altura,
        flex: altura ? undefined : 1,
        ...containerMapa,
      }}
    >
      <MapView
        ref={ref}
        style={{ flex: 1 }}
        initialRegion={regiaoInicial}
        {...propsMapaEscuro}
        rotateEnabled={false}
        onMapReady={() => {
          pronto.current = true;
          irPara(true);
        }}
        onPanDrag={() => setSeguindo(false)}
      >
        <LinhaRota coords={coords} />
        {posicao && aguardando && posicao.acc != null && posicao.acc > 0 && (
          <Circle
            center={{ latitude: posicao.lat, longitude: posicao.lng }}
            radius={posicao.acc}
            fillColor={PRECISAO_FILL}
            strokeColor={colors.info}
            strokeWidth={1}
          />
        )}
        {posicao && (
          <Circle
            center={{ latitude: posicao.lat, longitude: posicao.lng }}
            radius={6}
            fillColor={aguardando ? colors.info : colors.accent}
            strokeColor={BRANCO}
            strokeWidth={2}
            zIndex={5}
          />
        )}
      </MapView>
      {!seguindo && (
        <Pressable
          testID="mapa-recentrar"
          accessibilityRole="button"
          accessibilityLabel="Recentrar"
          onPress={recentrar}
          style={{
            position: 'absolute',
            right: 12,
            bottom: 12,
            width: 44,
            height: 44,
            borderRadius: 22,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.surfaceRaised,
            borderWidth: 1,
            borderColor: colors.borderStrong,
          }}
        >
          <LocateFixed size={20} color={colors.accent} />
        </Pressable>
      )}
    </View>
  );
}
