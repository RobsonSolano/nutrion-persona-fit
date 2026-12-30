import { Polyline } from 'react-native-maps';
import { colors } from '@/lib/theme';

type Props = { coords: { latitude: number; longitude: number }[][] };

/**
 * Linha da rota: um contorno escuro e a linha, por segmento (contorno, não brilho: linha nítida).
 * zIndex fixa a ordem: sem ele o Android pode desenhar o contorno por cima ao recriar as linhas,
 * e o verde sai apagado (coberto pelo escuro a 90%).
 */
export default function LinhaRota({ coords }: Props) {
  return (
    <>
      {coords.map((c, i) => (
        <Polyline
          key={`contorno-${i}`}
          coordinates={c}
          strokeColor={colors.routeOutline}
          strokeWidth={7}
          zIndex={1}
          lineCap="round"
          lineJoin="round"
        />
      ))}
      {coords.map((c, i) => (
        <Polyline
          key={`linha-${i}`}
          coordinates={c}
          strokeColor={colors.accent}
          strokeWidth={4}
          zIndex={2}
          lineCap="round"
          lineJoin="round"
        />
      ))}
    </>
  );
}
