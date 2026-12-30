import { memo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Award, ChevronRight, Clock } from 'lucide-react-native';
import { posicaoCard } from '@/lib/desafioResumoPontuacao';
import { paraRevisarCard, subtituloCard } from '@/lib/meusDesafios';
import { colors } from '@/lib/theme';
import type { DesafioResumo } from '@/types/desafios';
import Avatar from '@/components/ui/Avatar';
import CapaDesafioRemota from './CapaDesafioRemota';

type Props = {
  resumo: DesafioResumo;
  onPress?: (resumo: DesafioResumo) => void;
};

/** Card da lista "Meus desafios": ativo (capa) / pendente (tracejado, sem abrir) / encerrado (compacto). */
function CardDesafio({ resumo, onPress }: Props) {
  const pendente = resumo.my_status === 'pending';
  const encerrado = !pendente && resumo.estado === 'encerrado';
  const posicao = posicaoCard(resumo);
  const topo = (resumo.top_members ?? []).filter((m) => m.points === undefined || m.points > 0).slice(0, 3);
  const subtitulo = subtituloCard(resumo, { semPosicao: !!posicao && !encerrado });
  const paraRevisar = paraRevisarCard(resumo);
  const testID = `desafio-card-${resumo.challenge_id}`;

  if (pendente) {
    return (
      <View
        testID={testID}
        className="flex-row items-center gap-3 rounded-3xl border border-dashed border-border-strong bg-surface px-4 py-3"
      >
        <View className="h-9 w-9 items-center justify-center rounded-xl bg-warn/10">
          <Clock size={16} color={colors.warn} />
        </View>
        <View className="flex-1">
          <Text className="text-text font-semibold" numberOfLines={1}>
            {resumo.name}
          </Text>
          <Text className="text-text-dim text-xs" numberOfLines={1}>
            {subtitulo}
          </Text>
        </View>
      </View>
    );
  }

  if (encerrado) {
    return (
      <Pressable
        testID={testID}
        onPress={() => onPress?.(resumo)}
        accessibilityRole="button"
        className="flex-row items-center gap-3 rounded-3xl border border-border bg-surface px-4 py-3 active:opacity-70"
      >
        <View className="h-9 w-9 items-center justify-center rounded-xl bg-violet/10">
          <Award size={16} color={colors.violetSoft} />
        </View>
        <View className="flex-1">
          <Text className="text-text font-semibold" numberOfLines={1}>
            {resumo.name}
          </Text>
          <Text className="text-text-dim text-xs" numberOfLines={2}>
            {subtitulo}
          </Text>
        </View>
        <ChevronRight size={16} color={colors.textMuted} />
      </Pressable>
    );
  }

  return (
    <Pressable
      testID={testID}
      onPress={() => onPress?.(resumo)}
      accessibilityRole="button"
      className="overflow-hidden rounded-3xl border border-border bg-surface active:opacity-80"
    >
      <CapaDesafioRemota
        coverPath={resumo.cover_path}
        preset={resumo.cover_preset}
        altura={64}
        raio={0}
      />
      <View className="flex-row items-center gap-2 px-4 py-3">
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <Text className="text-text flex-shrink text-base font-bold" numberOfLines={1}>
              {resumo.name}
            </Text>
            {resumo.my_role === 'owner' && (
              <View className="rounded-full border border-violet/40 bg-violet/10 px-2 py-0.5">
                <Text className="text-violet-soft text-[10px] font-bold">ORGANIZADOR</Text>
              </View>
            )}
          </View>
          <Text className="text-text-dim mt-0.5 text-xs" numberOfLines={2}>
            {subtitulo}
          </Text>
          {(resumo.pending_requests > 0 || !!paraRevisar) && (
            <View className="mt-2 flex-row flex-wrap gap-1">
              {resumo.pending_requests > 0 && (
                <View className="rounded-full border border-warn/40 bg-warn/10 px-2 py-0.5">
                  <Text className="text-warn text-[11px] font-semibold">
                    {resumo.pending_requests === 1 ? '1 pedido' : `${resumo.pending_requests} pedidos`}
                  </Text>
                </View>
              )}
              {!!paraRevisar && (
                <View
                  testID={`${testID}-para-revisar`}
                  className="rounded-full border border-danger/40 bg-danger/10 px-2 py-0.5"
                >
                  <Text className="text-danger text-[11px] font-semibold">{paraRevisar}</Text>
                </View>
              )}
            </View>
          )}
        </View>
        {topo.length > 0 && (
          <View className="flex-row" testID={`${testID}-topo`}>
            {topo.map((m, i) => (
              <View
                key={m.user_id}
                className="rounded-full border-2 border-surface"
                style={{ marginLeft: i === 0 ? 0 : -8 }}
              >
                <Avatar url={m.avatar_url} name={m.full_name} size={24} />
              </View>
            ))}
          </View>
        )}
        {posicao && (
          <View className="items-center" testID={`${testID}-posicao`}>
            <Text className="text-accent text-2xl font-extrabold">{posicao.numero}</Text>
            <Text className="text-text-muted text-[10px]">{posicao.legenda}</Text>
          </View>
        )}
        <ChevronRight size={16} color={colors.textMuted} />
      </View>
    </Pressable>
  );
}

export default memo(CardDesafio);
