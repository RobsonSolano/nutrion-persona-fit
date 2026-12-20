import { Polyline } from 'react-native-maps';
import { colors } from '@/lib/theme';

type Props = { coords: { latitude: number; longitude: number }[][] };

/** Linha da rota: um halo e a linha, por segmento. */
export default function LinhaRota({ coords }: Props) {
  return (
    <>
      {coords.map((c, i) => (
        <Polyline
          key={`halo-${i}`}
          coordinates={c}
          strokeColor={colors.accentGlow}
          strokeWidth={9}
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
