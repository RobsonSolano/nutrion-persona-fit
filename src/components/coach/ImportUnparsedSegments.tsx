import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Card } from '@/components/ui';
import PillPicker from '@/components/coach/PillPicker';
import type { LocalWorkout } from '@/lib/importPreview';
import type { UnparsedSegment } from '@/services/workoutImport';

type Props = {
  segments: UnparsedSegment[];
  workouts: LocalWorkout[];
  onAdd: (index: number, workoutId?: string) => void;
  onIgnore: (index: number) => void;
  disabled?: boolean;
};

/** Linhas da ficha que a IA não transformou em exercício. */
export default function ImportUnparsedSegments({
  segments,
  workouts,
  onAdd,
  onIgnore,
  disabled,
}: Props) {
  const [chosenId, setChosenId] = useState<string | null>(null);
  // Sem escolha (ou treino removido), vai para o último.
  const targetId = (workouts.find((w) => w.id === chosenId) ?? workouts[workouts.length - 1])?.id;

  return (
    <Card padding="md">
      <Text className="text-warn text-[11px] font-bold uppercase tracking-widest mb-2">
        Trechos que a IA não entendeu
      </Text>

      {workouts.length > 1 && (
        <View className="flex-row items-center flex-wrap gap-1.5 mb-2">
          <Text className="text-text-dim text-[12px]">Adicionar em</Text>
          <PillPicker
            options={workouts.map((w, i) => ({
              value: w.id,
              label: w.name.trim() || `Treino ${i + 1}`,
            }))}
            value={targetId ?? null}
            onChange={setChosenId}
            disabled={disabled}
            testIDPrefix="import-trecho-destino"
            wrap
          />
        </View>
      )}

      <View className="gap-2">
        {segments.map((s, i) => (
          <View
            key={`${i}-${s.text}`}
            className="rounded-2xl border border-border bg-surface-muted px-3 py-2.5"
          >
            <Text className="text-text text-[13px]">{s.text.trim()}</Text>
            {s.page != null && (
              <Text className="text-text-muted text-[11px] mt-0.5">página {s.page}</Text>
            )}
            <View className="flex-row gap-4 mt-2">
              <Pressable
                testID={`import-trecho-adicionar-${i}`}
                onPress={() => onAdd(i, targetId)}
                hitSlop={8}
                disabled={disabled}
                className="active:opacity-70"
              >
                <Text className="text-accent text-[12px] font-semibold">
                  Adicionar como exercício
                </Text>
              </Pressable>
              <Pressable
                testID={`import-trecho-ignorar-${i}`}
                onPress={() => onIgnore(i)}
                hitSlop={8}
                disabled={disabled}
                className="active:opacity-70"
              >
                <Text className="text-text-dim text-[12px] font-semibold">Ignorar</Text>
              </Pressable>
            </View>
          </View>
        ))}
      </View>
    </Card>
  );
}
