import Svg, { Circle, Path } from 'react-native-svg';
import { colors } from '@/lib/theme';
import type { MedidasCard } from '@/lib/cardioCompartilhar';

type XY = { x: number; y: number };

type Props = {
  /** Caminho SVG pronto (de `rotaParaPathSvg` ou `pontosParaPathSvg`); vazio não desenha. */
  path: string;
  largura: number;
  altura: number;
  variante: 'branca' | 'verde';
  medidas: MedidasCard;
  /** Marcadores opcionais (só na variante verde sobre o mapa). */
  inicio?: XY | null;
  fim?: XY | null;
};

const CORES = {
  branca: { halo: 'rgba(0,0,0,.35)', traco: '#FFFFFF' },
  // Contorno escuro, não brilho verde: o brilho translúcido deixava a linha com cara de borrada.
  verde: { halo: colors.routeOutline, traco: colors.accent },
} as const;

/** Rota do card: halo + traço com pontas arredondadas. Menos de 2 pontos não desenha nada. */
export default function RotaCard({ path, largura, altura, variante, medidas, inicio, fim }: Props) {
  if (!path) return null;
  const cor = CORES[variante];
  const haloLargura = variante === 'branca' ? medidas.rotaBrancaHalo : medidas.rotaVerdeHalo;
  const tracoLargura = variante === 'branca' ? medidas.rotaBranca : medidas.rotaVerde;
  const raio = medidas.largura / 60;

  return (
    <Svg width={largura} height={altura} pointerEvents="none">
      <Path d={path} fill="none" stroke={cor.halo} strokeWidth={haloLargura} strokeLinecap="round" strokeLinejoin="round" />
      <Path d={path} fill="none" stroke={cor.traco} strokeWidth={tracoLargura} strokeLinecap="round" strokeLinejoin="round" />
      {inicio ? (
        <Circle cx={inicio.x} cy={inicio.y} r={raio} fill="#FFFFFF" stroke={colors.accent} strokeWidth={medidas.rotaBranca * 0.8} />
      ) : null}
      {fim ? (
        <Circle cx={fim.x} cy={fim.y} r={raio} fill={colors.accent} stroke="#07080B" strokeWidth={medidas.rotaBranca * 0.8} />
      ) : null}
    </Svg>
  );
}
