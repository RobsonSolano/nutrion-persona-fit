import { Polyline } from 'react-native-maps';
import { colors } from '@/lib/theme';

type Props = { coords: { latitude: number; longitude: number }[][] };

/** Linha da rota: um contorno escuro e a linha, por segmento (contorno, não brilho: linha nítida). */
export default function LinhaRota({ coords }: Props) {
  return (
    <>
      {coords.map((c, i) => (
        <Polyline
          key={`contorno-${i}`}
          coordinates={c}
          strokeColor={colors.routeOutline}
          strokeWidth={7}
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
          lineCap="round"
          lineJoin="round"
        />
      ))}
    </>
  );
}
