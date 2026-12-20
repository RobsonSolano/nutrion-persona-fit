import { useMemo } from 'react';
import Svg, { Path, Rect } from 'react-native-svg';
import { colors } from '@/lib/theme';
import { decodePolyline, rotaParaPathSvg } from '@/lib/polyline';

type Props = {
  polyline: string;
  size?: number;
  strokeColor?: string;
  strokeWidth?: number;
};

/** Rota em SVG (encoded polyline). Polyline vazia ou inválida renderiza só o fundo. */
export default function MiniRota({
  polyline,
  size = 44,
  strokeColor = colors.accent,
  strokeWidth = 2,
}: Props) {
  const d = useMemo(() => {
    try {
      return rotaParaPathSvg(decodePolyline(polyline), size, size, Math.max(4, size * 0.12));
    } catch {
      return '';
    }
  }, [polyline, size]);

  return (
    <Svg width={size} height={size}>
      <Rect
        width={size}
        height={size}
        rx={Math.min(16, size * 0.25)}
        fill={colors.surfaceMuted}
      />
      {d !== '' && (
        <Path
          d={d}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </Svg>
  );
}
