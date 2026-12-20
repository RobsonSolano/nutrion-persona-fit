import { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { Share2 } from 'lucide-react-native';
import { Button, Card } from '@/components/ui';
import { modalidade, rotuloModalidade } from '@/lib/cardioActivity';
import {
  formatDistanciaKm,
  formatHora,
  formatRitmo,
  formatSplit,
  formatTempo,
  formatVelocidade,
  valido,
} from '@/lib/cardioFormat';
import { formatCadencia, formatPassos } from '@/lib/cardioCadencia';
import { ritmoMedioSegKm } from '@/lib/cardioGps';
import { colors } from '@/lib/theme';
import MapaRota from './MapaRota';
import type { CardioExibivel } from './types';

type Props = {
  cardio: CardioExibivel;
  onDelete?: () => void;
  /** Só o dono passa; sem ela o botão não aparece. */
  onCompartilhar?: () => void;
  deleting?: boolean;
};

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function dataHora(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getDate()} ${MESES[d.getMonth()]} ${d.getFullYear()} · ${formatHora(d)}`;
}

function Numero({
  rotulo,
  valor,
  nota,
  testID,
}: {
  rotulo: string;
  valor: string;
  nota?: string;
  testID?: string;
}) {
  return (
    <View className="w-1/2 p-1.5" testID={testID}>
      <View className="rounded-2xl border border-border bg-surface-muted p-3">
        <Text className="text-text-muted text-[11px] uppercase tracking-wide">{rotulo}</Text>
        <Text className="text-text text-xl font-bold mt-1">{valor}</Text>
        {nota ? <Text className="text-text-muted text-[11px] mt-0.5">{nota}</Text> : null}
      </View>
    </View>
  );
}

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <View className="mt-5">
      <Text className="text-text text-sm font-semibold mb-2">{titulo}</Text>
      {children}
    </View>
  );
}

export default function CardioDetailView({ cardio, onDelete, onCompartilhar, deleting = false }: Props) {
  const mod = modalidade(cardio.activity_type);
  const gps = cardio.source === 'gps';
  const distancia = valido(cardio.distance_m) && cardio.distance_m > 0 ? cardio.distance_m : null;

  // Tempo em movimento só existe no GPS e só aparece quando é menor que a duração; também é a base do ritmo derivado.
  const emMovimento =
    gps && valido(cardio.moving_s) && cardio.moving_s > 0 && cardio.moving_s < cardio.elapsed_s
      ? cardio.moving_s
      : null;
  const baseTempo = emMovimento ?? cardio.elapsed_s;
  // Ritmo: usa o gravado; sem ele, deriva de tempo/distância; sem distância, não mostra.
  const ritmo =
    valido(cardio.avg_pace_s_km) && cardio.avg_pace_s_km > 0
      ? cardio.avg_pace_s_km
      : distancia && baseTempo > 0
        ? ritmoMedioSegKm(baseTempo, distancia)
        : null;
  let velocidadeMps: number | null = null;
  if (valido(cardio.avg_speed_mps) && cardio.avg_speed_mps > 0) velocidadeMps = cardio.avg_speed_mps;
  else if (distancia && baseTempo > 0) velocidadeMps = distancia / baseTempo;

  const kcal =
    valido(cardio.calories_kcal) && cardio.calories_kcal > 0
      ? Math.round(cardio.calories_kcal)
      : null;
  const cadencia =
    mod.temCadencia && valido(cardio.avg_cadence_spm) && cardio.avg_cadence_spm > 0
      ? cardio.avg_cadence_spm
      : null;
  const passos = valido(cardio.steps) && cardio.steps > 0 ? cardio.steps : null;
  const splits = cardio.splits ?? [];

  return (
    <View>
      <View className="flex-row items-center gap-2">
        <Text className="text-text text-2xl font-bold shrink">
          {rotuloModalidade(cardio.activity_type)}
        </Text>
        <View
          className={`rounded-full border px-2 py-0.5 ${
            gps ? 'border-accent/40 bg-accent/10' : 'border-info/40 bg-info/10'
          }`}
        >
          <Text className={`text-[10px] font-semibold ${gps ? 'text-accent' : 'text-info'}`}>
            {gps ? 'GPS' : 'MANUAL'}
          </Text>
        </View>
      </View>
      <Text className="text-text-dim text-sm mt-1">{dataHora(cardio.started_at)}</Text>

      <View className="flex-row flex-wrap -mx-1.5 mt-4">
        {distancia !== null && <Numero rotulo="Distância" valor={formatDistanciaKm(distancia)} />}
        <Numero rotulo="Duração" valor={formatTempo(cardio.elapsed_s)} />
        {emMovimento !== null && <Numero rotulo="Em movimento" valor={formatTempo(emMovimento)} />}
        {distancia !== null &&
          (mod.usaKmh ? (
            <Numero rotulo="Velocidade média" valor={formatVelocidade(velocidadeMps)} />
          ) : (
            <Numero rotulo="Ritmo médio" valor={formatRitmo(ritmo)} />
          ))}
        {kcal !== null && (
          <Numero
            rotulo="Calorias"
            valor={`${kcal} kcal`}
            nota={cardio.calories_source === 'user' ? 'informado por você' : 'estimativa'}
          />
        )}
        {cadencia !== null && (
          <Numero
            rotulo="Cadência média"
            valor={formatCadencia(cadencia)}
            nota={passos !== null ? formatPassos(passos) : undefined}
            testID="cardio-detalhe-cadencia"
          />
        )}
        {valido(cardio.avg_rpm) && cardio.avg_rpm > 0 && (
          <Numero rotulo="RPM médio" valor={String(Math.round(cardio.avg_rpm))} />
        )}
      </View>

      {splits.length > 0 && (
        <Secao titulo="Parciais">
          <Card padding="sm">
            {splits.map((s, i) => {
              const f = formatSplit(s);
              return (
                <View
                  key={`${s.km}-${i}`}
                  className={`flex-row justify-between py-2 ${
                    i > 0 ? 'border-t border-border' : ''
                  }`}
                >
                  <Text className="text-text-dim text-sm">{f.rotulo}</Text>
                  <Text className="text-text text-sm font-semibold">{f.tempo}</Text>
                </View>
              );
            })}
          </Card>
        </Secao>
      )}

      {!!cardio.route_polyline && (
        <Secao titulo="Rota">
          <MapaRota polyline={cardio.route_polyline} testID="cardio-mapa-rota" />
        </Secao>
      )}

      {!!cardio.notes?.trim() && (
        <Secao titulo="Notas">
          <Text className="text-text-dim text-sm">{cardio.notes}</Text>
        </Secao>
      )}

      {onCompartilhar && (
        <View className="mt-6">
          <Button
            label="Compartilhar imagem"
            variant="secondary"
            icon={<Share2 size={18} color={colors.text} />}
            onPress={onCompartilhar}
            fullWidth
            testID="cardio-compartilhar"
          />
        </View>
      )}

      {onDelete && (
        <View className={onCompartilhar ? 'mt-3' : 'mt-6'}>
          <Button
            label="Excluir cárdio"
            variant="danger"
            onPress={onDelete}
            loading={deleting}
            disabled={deleting}
            fullWidth
          />
        </View>
      )}
    </View>
  );
}
