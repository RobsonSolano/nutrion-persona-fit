import { Pressable, Switch, Text, View } from 'react-native';
import { Minus, Plus, Users } from 'lucide-react-native';
import { SegmentedControl } from '@/components/ui';
import {
  JANELA_MAX,
  JANELA_MIN,
  LANCAMENTOS_DIA_MAX,
  LANCAMENTOS_DIA_MIN,
  type ErrosPasso3,
  type FormDesafio,
} from '@/lib/challengeForm';
import { ROTULO_PERIODO } from '@/lib/challengePeriods';
import { MAX_MEMBROS_DESAFIO } from '@/lib/meusDesafios';
import { colors } from '@/lib/theme';
import type { PeriodoRanking } from '@/types/desafios';

type Campos = Pick<FormDesafio, 'periodo' | 'aceitarOutro' | 'janelaDias' | 'maxPorDia'>;

type Props = {
  valor: Campos;
  onChange: (patch: Partial<Campos>) => void;
  erros?: ErrosPasso3;
};

const PERIODOS: PeriodoRanking[] = ['day', 'week', 'month', 'all'];

function Stepper({
  valor,
  min,
  max,
  onChange,
  testID,
  rotulo,
}: {
  valor: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
  testID: string;
  rotulo: string;
}) {
  const botao = 'h-8 w-8 rounded-[10px] border border-border bg-surface-raised items-center justify-center';
  return (
    <View className="flex-row items-center" style={{ gap: 8 }}>
      <Pressable
        testID={`${testID}-menos`}
        accessibilityLabel={`Diminuir ${rotulo}`}
        hitSlop={6}
        disabled={valor <= min}
        onPress={() => onChange(valor - 1)}
        className={`${botao} ${valor <= min ? 'opacity-30' : 'active:opacity-60'}`}
      >
        <Minus size={15} color={colors.textDim} />
      </Pressable>
      <Text testID={`${testID}-valor`} className="text-text text-[15px] font-bold text-center" style={{ minWidth: 18 }}>
        {valor}
      </Text>
      <Pressable
        testID={`${testID}-mais`}
        accessibilityLabel={`Aumentar ${rotulo}`}
        hitSlop={6}
        disabled={valor >= max}
        onPress={() => onChange(valor + 1)}
        className={`${botao} ${valor >= max ? 'opacity-30' : 'active:opacity-60'}`}
      >
        <Plus size={15} color={colors.textDim} />
      </Pressable>
    </View>
  );
}

const linhaBorda = 'border-b border-border-subtle';

/** Passo 3: ranking principal e regras de lançamento. Controlado: valor + onChange. */
export default function PassoAjustes({ valor, onChange, erros = {} }: Props) {
  const dias = valor.janelaDias;
  return (
    <View style={{ gap: 14 }}>
      <View>
        <Text className="text-text-dim text-xs uppercase tracking-widest mb-2">Ranking principal</Text>
        <SegmentedControl
          options={PERIODOS.map((p) => ({ value: p, label: ROTULO_PERIODO[p], testID: `desafio-periodo-${p}` }))}
          value={valor.periodo}
          onChange={(periodo) => onChange({ periodo })}
        />
      </View>

      <View className="rounded-2xl border border-border bg-surface px-3.5">
        <View className={`flex-row items-center py-3 ${linhaBorda}`} style={{ gap: 10 }}>
          <View className="flex-1">
            <Text className="text-text text-sm font-semibold">{'Aceitar "Outro"'}</Text>
            <Text className="text-text-muted text-xs">Nome livre, com pontos conforme o modo do desafio</Text>
          </View>
          <Switch
            testID="desafio-aceitar-outro"
            value={valor.aceitarOutro}
            onValueChange={(aceitarOutro) => onChange({ aceitarOutro })}
            trackColor={{ false: colors.borderStrong, true: colors.accentDeep }}
            thumbColor={valor.aceitarOutro ? colors.accent : colors.textDim}
          />
        </View>

        <View className={`flex-row items-center py-3 ${linhaBorda}`} style={{ gap: 10 }}>
          <View className="flex-1">
            <Text className="text-text text-sm font-semibold">Lançar dias atrás</Text>
            <Text testID="desafio-janela-texto" className="text-text-muted text-xs">
              {dias === 0
                ? 'Só dá para lançar no próprio dia'
                : `Dá para lançar até ${dias} ${dias === 1 ? 'dia' : 'dias'} atrás`}
            </Text>
          </View>
          <Stepper
            testID="desafio-janela"
            rotulo="a janela de dias"
            valor={dias}
            min={JANELA_MIN}
            max={JANELA_MAX}
            onChange={(janelaDias) => onChange({ janelaDias })}
          />
        </View>

        <View className="flex-row items-center py-3" style={{ gap: 10 }}>
          <View className="flex-1">
            <Text className="text-text text-sm font-semibold">Lançamentos por dia</Text>
            <Text className="text-text-muted text-xs">Máximo por pessoa</Text>
          </View>
          <Stepper
            testID="desafio-max-dia"
            rotulo="o máximo de lançamentos por dia"
            valor={valor.maxPorDia}
            min={LANCAMENTOS_DIA_MIN}
            max={LANCAMENTOS_DIA_MAX}
            onChange={(maxPorDia) => onChange({ maxPorDia })}
          />
        </View>
      </View>

      {!!(erros.janelaDias || erros.maxPorDia) && (
        <Text className="text-danger text-xs">{erros.janelaDias ?? erros.maxPorDia}</Text>
      )}

      <View className="flex-row items-center rounded-2xl border border-border bg-surface px-3.5 py-3" style={{ gap: 12 }}>
        <View className="h-9 w-9 rounded-xl bg-accent/10 items-center justify-center">
          <Users size={16} color={colors.accent} />
        </View>
        <Text className="text-text-dim text-[13px] flex-1">
          Até <Text className="text-text font-bold">{MAX_MEMBROS_DESAFIO} pessoas</Text> por desafio. Todo mundo entra com a sua
          aprovação.
        </Text>
      </View>
    </View>
  );
}
