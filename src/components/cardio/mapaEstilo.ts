import { Platform } from 'react-native';
import { colors } from '@/lib/theme';
import type { Ponto } from '@/lib/polyline';

const COR_PARQUE = '#0E1A12';
const COR_AGUA = '#04080F';

/** Estilo escuro do Google Maps (Android) em tons do tema do app. iOS usa `userInterfaceStyle="dark"`. */
export const mapaEstiloEscuro = [
  { elementType: 'geometry', stylers: [{ color: colors.bg }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: colors.textDim }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: colors.bg }] },
  { featureType: 'administrative', elementType: 'geometry', stylers: [{ color: colors.border }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'landscape', elementType: 'geometry', stylers: [{ color: colors.surfaceMuted }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ visibility: 'on' }, { color: COR_PARQUE }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: colors.borderSubtle }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: colors.surface }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: colors.border }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: COR_AGUA }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: colors.textMuted }] },
];

/** Props comuns do MapView escuro (rota pronta e ao vivo). */
export const propsMapaEscuro = {
  userInterfaceStyle: 'dark',
  customMapStyle: Platform.OS === 'android' ? mapaEstiloEscuro : undefined,
  showsPointsOfInterest: false,
  showsBuildings: false,
  showsTraffic: false,
  pitchEnabled: false,
  toolbarEnabled: false,
} as const;

/** Estilo do contêiner arredondado dos mapas. */
export const containerMapa = {
  borderRadius: 16,
  overflow: 'hidden',
  backgroundColor: colors.surfaceMuted,
} as const;

/** Segmentos de pontos para coordenadas do mapa, sem segmentos vazios. */
export function paraCoords(segmentos: Ponto[][]) {
  return segmentos.filter((s) => s.length > 0).map((s) => s.map((p) => ({ latitude: p.lat, longitude: p.lng })));
}
