import { Pressable, ScrollView, Text, View } from 'react-native';

type Props = {
  options: { value: string; label: string }[];
  value: string | null;
  onChange: (v: string) => void;
  disabled?: boolean;
  /** Gera `<prefixo>-<índice>` em cada chip. */
  testIDPrefix?: string;
  /**
   * Quebra linha em vez de rolar na horizontal. Os chips entram direto no
   * contêiner `flex-wrap` de quem chama.
   */
  wrap?: boolean;
};

/** Chips de escolha única. */
export default function PillPicker({
  options,
  value,
  onChange,
  disabled,
  testIDPrefix,
  wrap,
}: Props) {
  const pills = options.map((opt, i) => {
    const active = opt.value === value;
    return (
      <Pressable
        key={opt.value}
        testID={testIDPrefix ? `${testIDPrefix}-${i}` : undefined}
        onPress={() => onChange(opt.value)}
        disabled={disabled}
        className={`rounded-full px-3 py-1.5 border ${
          active ? 'bg-accent/15 border-accent/60' : 'bg-surface border-border'
        } active:opacity-70`}
      >
        <Text
          className={`text-[11px] font-semibold ${active ? 'text-accent' : 'text-text-dim'}`}
        >
          {opt.label}
        </Text>
      </Pressable>
    );
  });

  if (wrap) return <>{pills}</>;

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View className="flex-row gap-1.5">{pills}</View>
    </ScrollView>
  );
}
