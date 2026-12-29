import { Pressable, Text, View } from 'react-native';
import type { NewExerciseVisibility } from '@/lib/importPreview';

const EXPLANATION =
  'Privado: só você e seus alunos. Público: vai para análise da equipe e, se aprovado, entra no catálogo do app. Até lá, funciona como privado.';

const OPTIONS: { value: NewExerciseVisibility; label: string }[] = [
  { value: 'privado', label: 'Privado' },
  { value: 'publico', label: 'Público' },
];

/** Os dois chips Privado / Público. `value` null = nenhum marcado. */
export function VisibilityChips({
  value,
  onChange,
  disabled,
  testIDPrefix,
}: {
  value: NewExerciseVisibility | null;
  onChange: (v: NewExerciseVisibility) => void;
  disabled?: boolean;
  testIDPrefix: string;
}) {
  return (
    <View className="flex-row gap-1.5">
      {OPTIONS.map((opt) => {
        const on = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            testID={`${testIDPrefix}-${opt.value}`}
            onPress={() => onChange(opt.value)}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityState={{ selected: on, disabled }}
            className={`rounded-full border px-3 py-1.5 active:opacity-70 ${
              on ? 'bg-accent/10 border-accent/40' : 'bg-surface border-border'
            }`}
          >
            <Text className={`text-xs ${on ? 'text-accent' : 'text-text-dim'}`}>
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Escolha de um exercício novo, com a explicação (CA-01). */
export default function ImportNewExerciseVisibility({
  value,
  onChange,
  disabled,
}: {
  value: NewExerciseVisibility;
  onChange: (v: NewExerciseVisibility) => void;
  disabled?: boolean;
}) {
  return (
    <View className="mt-2 gap-1.5">
      <VisibilityChips
        value={value}
        onChange={onChange}
        disabled={disabled}
        testIDPrefix="import-visibilidade"
      />
      <Text className="text-text-muted text-[11px] leading-relaxed">{EXPLANATION}</Text>
    </View>
  );
}
