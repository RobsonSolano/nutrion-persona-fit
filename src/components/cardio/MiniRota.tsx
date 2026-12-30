import { useMemo } from 'react';
import Svg, { Path, Rect } from 'react-native-svg';
import { colors } from '@/lib/theme';
import { rotaParaPathSvg, segmentosDaRota } from '@/lib/polyline';

type Props = {
  polyline: string;
  /** Quebras da rota salva: cada trecho vira um subpath (sem reta no buraco de GPS ou na pausa). */
  quebras?: number[] | null;
  size?: number;
  strokeColor?: string;
  strokeWidth?: number;
};

/** Rota em SVG (encoded polyline). Polyline vazia ou inválida renderiza só o fundo. */
export default function MiniRota({
  polyline,
  quebras,
  size = 44,
  strokeColor = colors.accent,
  strokeWidth = 2,
}: Props) {
  const d = useMemo(() => {
    try {
      return rotaParaPathSvg(segmentosDaRota(polyline, quebras), size, size, Math.max(4, size * 0.12));
    } catch {
      return '';
    }
  }, [polyline, quebras, size]);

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
