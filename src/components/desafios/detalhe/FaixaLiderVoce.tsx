import { Text, View } from 'react-native';
import { Avatar } from '@/components/ui';
import { useRankingDesafio } from '@/hooks/useDesafioDetalhe';
import { faixaLiderVoce, type LinhaRanking as LinhaCalculo } from '@/lib/challengeRanking';
import { colors } from '@/lib/theme';
import type { DesafioDetalhe, LinhaRanking, PeriodoRanking } from '@/types/desafios';

type Props = { desafio: DesafioDetalhe; meuUserId: string };

const ROTULO_LIDER: Record<PeriodoRanking, string> = {
  day: 'Líder de hoje',
  week: 'Líder da semana',
  month: 'Líder do mês',
  all: 'Líder',
};

/** Adapta a linha do servidor ao formato da regra pura de ranking. */
export function paraCalculo(l: LinhaRanking): LinhaRanking & LinhaCalculo {
  return { ...l, last_scored_at: l.last_entry_at };
}

/** Faixa "Líder × Você" sob a capa, no período principal do desafio. */
export default function FaixaLiderVoce({ desafio, meuUserId }: Props) {
  const ranking = useRankingDesafio(desafio.id, desafio.main_period);
  if (!ranking.data) return null;

  const faixa = faixaLiderVoce(ranking.data.map(paraCalculo), meuUserId);
  const campeao = desafio.estado === 'encerrado' && desafio.main_period === 'all';
  const rotuloLider = campeao ? 'Campeão' : ROTULO_LIDER[desafio.main_period];

  return (
    <View
      testID="desafio-faixa"
      className="flex-row justify-between px-4 py-3 border-t border-border-subtle"
    >
      <View className="flex-row items-center gap-2 flex-1">
        <Avatar url={faixa.lider?.avatar_url} name={faixa.lider?.full_name} size={32} accent="violet" />
        <View className="flex-1">
          <Text className="text-text font-bold text-base" numberOfLines={1}>
            {faixa.lider ? faixa.lider.points : '—'}
          </Text>
          <Text className="text-text-muted text-[11px]" numberOfLines={1}>
            {rotuloLider}
          </Text>
        </View>
      </View>
      <View className="flex-row items-center gap-2 flex-1 justify-end">
        <View className="items-end">
          <Text className="font-bold text-base" style={{ color: colors.accent }}>
            {faixa.voce ? `${faixa.voce.points} · ${faixa.voce.posicao}º` : '—'}
          </Text>
          <Text className="text-text-muted text-[11px]">Você</Text>
        </View>
        <Avatar url={faixa.voce?.avatar_url} name={faixa.voce?.full_name} size={32} />
      </View>
    </View>
  );
}
