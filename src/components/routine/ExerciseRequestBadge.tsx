// Selo do pedido de inclusão do exercício no catálogo do app.
// Sem pedido (ou já aprovado) não renderiza nada.

import { Text, View } from 'react-native';
import { exerciseRequestBadge } from '@/lib/exercisePayload';
import type { Exercise } from '@/types/database';

/** Motivo da recusa; fora disso não renderiza nada. */
export function ExerciseRequestNote({
  exercise,
  className = '',
}: {
  exercise: Exercise | null | undefined;
  className?: string;
}) {
  const badge = exerciseRequestBadge(exercise);
  if (badge?.label !== 'Recusado' || !badge.note) return null;
  return (
    <Text className={`text-danger text-[11px] ${className}`}>{badge.note}</Text>
  );
}

export default function ExerciseRequestBadge({
  exercise,
  showNote = false,
  className = '',
}: {
  exercise: Exercise | null | undefined;
  /** Mostra o motivo da recusa abaixo do selo. */
  showNote?: boolean;
  className?: string;
}) {
  const badge = exerciseRequestBadge(exercise);
  if (!badge) return null;
  const recusado = badge.label === 'Recusado';
  return (
    <View testID="exercicio-selo-pedido" className={`items-start ${className}`}>
      <View
        className={`rounded-full border px-1.5 py-0.5 ${
          recusado
            ? 'border-danger/40 bg-danger/10'
            : 'border-border bg-surface-muted'
        }`}
      >
        <Text
          className={`text-[9px] font-semibold uppercase tracking-wider ${
            recusado ? 'text-danger' : 'text-text-dim'
          }`}
        >
          {badge.label}
        </Text>
      </View>
      {showNote && <ExerciseRequestNote exercise={exercise} className="mt-1" />}
    </View>
  );
}
