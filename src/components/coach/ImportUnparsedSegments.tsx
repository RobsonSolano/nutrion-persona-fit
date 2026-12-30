import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Card } from '@/components/ui';
import PillPicker from '@/components/coach/PillPicker';
import { segmentTargetId, type LocalWorkout } from '@/lib/importPreview';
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
  /** Escolha do professor por trecho; o objeto sobrevive ao ignorar os outros. */
  const [chosen, setChosen] = useState(() => new Map<UnparsedSegment, string>());

  return (
    <Card padding="md">
      <Text className="text-warn text-[11px] font-bold uppercase tracking-widest mb-2">
        Trechos que a IA não entendeu
      </Text>

      <View className="gap-2">
        {segments.map((s, i) => {
          const targetId = segmentTargetId(workouts, s, chosen.get(s));
          return (
            <View
              key={`${i}-${s.text}`}
              className="rounded-2xl border border-border bg-surface-muted px-3 py-2.5"
            >
              <Text className="text-text text-[13px]">{s.text.trim()}</Text>
              {s.page != null && (
                <Text className="text-text-muted text-[11px] mt-0.5">página {s.page}</Text>
              )}
              {workouts.length > 1 && (
                <View className="flex-row items-center flex-wrap gap-1.5 mt-2">
                  <Text className="text-text-dim text-[12px]">Adicionar em</Text>
                  <PillPicker
                    options={workouts.map((w, wi) => ({
                      value: w.id,
                      label: w.name.trim() || `Treino ${wi + 1}`,
                    }))}
                    value={targetId ?? null}
                    onChange={(id) => setChosen((prev) => new Map(prev).set(s, id))}
                    disabled={disabled}
                    testIDPrefix={`import-trecho-destino-${i}`}
                    wrap
                  />
                </View>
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
          );
        })}
      </View>
    </Card>
  );
}
