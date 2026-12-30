import {
  Activity,
  Bike,
  Dumbbell,
  Flame,
  Footprints,
  Mountain,
  Music,
  PersonStanding,
  Sailboat,
  Swords,
  Volleyball,
  Waves,
  type LucideIcon,
} from 'lucide-react-native';
import { iconeDaAtividade, type NomeIcone } from '@/lib/desafioFeed';

const ICONES: Record<NomeIcone, LucideIcon> = {
  Activity,
  Bike,
  Dumbbell,
  Flame,
  Footprints,
  Mountain,
  Music,
  PersonStanding,
  Sailboat,
  Swords,
  Volleyball,
  Waves,
};

type Props = {
  activityKey: string | undefined;
  size: number;
  color: string;
};

/** Ícone da atividade do catálogo; a escolha está em `iconeDaAtividade`. */
export default function IconeAtividade({ activityKey, size, color }: Props) {
  const Icone = ICONES[iconeDaAtividade(activityKey)];
  return <Icone size={size} color={color} />;
}
