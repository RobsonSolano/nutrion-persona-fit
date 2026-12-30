import { Pressable, Text, View } from 'react-native';
import { exerciseFlags, type LocalExercise } from '@/lib/importPreview';
import type { MatchCandidate } from '@/services/workoutImport';

/** O casamento com a base, abaixo do nome: no casado, o que estava na ficha e
 *  como trocar; no novo, os parecidos da base. */
export default function ImportExerciseMatch({
  exercise,
  onSwap,
  onOpenPicker,
  onKeepNew,
  disabled,
}: {
  exercise: LocalExercise;
  onSwap: (target: MatchCandidate) => void;
  onOpenPicker: () => void;
  onKeepNew: () => void;
  disabled?: boolean;
}) {
  if (!exercise.matched_exercise_id) {
    const candidates = exercise.match_candidates ?? [];
    if (candidates.length === 0) return null;
    return (
      <View className="flex-row items-center flex-wrap gap-1.5 mt-2">
        <Text className="text-text-dim text-[11px]">Parecidos:</Text>
        {candidates.map((c, i) => (
          <MatchPill
            key={c.id}
            testID={`import-parecido-${i}`}
            label={c.name}
            textClassName="text-text"
            onPress={() => onSwap(c)}
            disabled={disabled}
          />
        ))}
      </View>
    );
  }

  const { confira, naFicha } = exerciseFlags(exercise);
  return (
    <View className="mt-2 gap-1.5">
      {naFicha && (
        <Text className="text-text-muted text-[11px]">na ficha: {naFicha}</Text>
      )}
      <View className="flex-row items-center flex-wrap gap-1.5">
        {confira && (
          <View
            testID="import-selo-confira"
            className="rounded-full border border-warn/40 bg-warn/10 px-2 py-0.5"
          >
            <Text className="text-warn text-[10px] font-bold uppercase tracking-widest">
              Confira
            </Text>
          </View>
        )}
        <MatchPill
          testID="import-trocar"
          label="Trocar"
          textClassName="text-accent"
          onPress={onOpenPicker}
          disabled={disabled}
        />
        <MatchPill
          testID="import-manter-novo"
          label="Manter como novo"
          textClassName="text-text-dim"
          onPress={onKeepNew}
          disabled={disabled}
        />
      </View>
    </View>
  );
}

function MatchPill({
  testID,
  label,
  textClassName,
  onPress,
  disabled,
}: {
  testID: string;
  label: string;
  textClassName: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      className="rounded-full border border-border bg-surface px-3 py-1.5 active:opacity-70"
    >
      <Text className={`text-xs ${textClassName}`}>{label}</Text>
    </Pressable>
  );
}
