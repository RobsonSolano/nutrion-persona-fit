import { ScrollView, Text, View } from 'react-native';
import {
  formatDistanciaKmValor,
  formatKcalValor,
  formatRitmoValor,
  formatSplit,
  formatTempo,
  formatVelocidadeValor,
} from '@/lib/cardioFormat';
import type { MetricasAoVivo as Metricas } from '@/lib/cardioSessao';

type Props = {
  metricas: Metricas;
  usaKmh: boolean;
  /** Passos/min ao vivo. `undefined` = sem cadência (célula some); `null` = aquecendo. */
  cadenciaSpm?: number | null;
};

function Celula({ valor, rotulo, testID }: { valor: string; rotulo: string; testID?: string }) {
  return (
    <View className="flex-1 items-center py-2" testID={testID}>
      <Text className="text-text text-xl font-bold tabular-nums" numberOfLines={1}>
        {valor}
      </Text>
      <Text className="text-text-muted text-[11px] mt-0.5">{rotulo}</Text>
    </View>
  );
}

/** Tempo grande, grade de métricas e chips de parciais por km. */
export default function MetricasAoVivo({ metricas: m, usaKmh, cadenciaSpm }: Props) {
  const km = formatDistanciaKmValor(m.distanciaM);
  const atual = usaKmh
    ? formatVelocidadeValor(m.velocidadeAtualMps)
    : formatRitmoValor(m.ritmoAtualSegKm);
  const medio = usaKmh
    ? formatVelocidadeValor(m.velocidadeMediaMps)
    : formatRitmoValor(m.ritmoMedioSegKm);
  const kcal = formatKcalValor(m.kcal);

  return (
    <View>
      <View className="items-center py-2">
        <Text className="text-text-dim text-[12px] uppercase tracking-widest">
          Tempo em movimento
        </Text>
        <Text className="text-text text-5xl font-bold tabular-nums" style={{ letterSpacing: 1 }}>
          {formatTempo(m.movimentoS)}
        </Text>
        <Text className="text-text-muted text-[12px] tabular-nums">
          total {formatTempo(m.totalS)}
        </Text>
      </View>

      <View className="flex-row border-t border-border-subtle">
        <Celula valor={km} rotulo="km" />
        <Celula valor={atual} rotulo={usaKmh ? 'km/h agora' : 'ritmo atual'} />
        <Celula valor={medio} rotulo={usaKmh ? 'km/h média' : 'ritmo médio'} />
      </View>
      <View className="flex-row border-t border-border-subtle">
        <Celula valor={kcal} rotulo="≈ kcal" />
        {cadenciaSpm !== undefined ? (
          <Celula
            testID="cardio-cadencia-ao-vivo"
            valor={cadenciaSpm === null ? '—' : String(cadenciaSpm)}
            rotulo="passos/min"
          />
        ) : null}
        <Celula valor={String(m.kmFechados)} rotulo="km fechados" />
      </View>

      {m.splits.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingHorizontal: 20, paddingVertical: 8 }}
        >
          {m.splits.map((sp) => {
            const f = formatSplit(sp);
            return (
              <View
                key={sp.km}
                className="rounded-full border border-border bg-surface-raised px-3 py-1.5"
              >
                <Text className="text-text-dim text-[12px] tabular-nums">
                  {f.rotulo.toLowerCase()} {f.tempo}
                </Text>
              </View>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );
}
