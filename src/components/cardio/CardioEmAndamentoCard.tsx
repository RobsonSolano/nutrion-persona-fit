import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { ChevronRight, Navigation } from 'lucide-react-native';
import { colors } from '@/lib/theme';
import { rotuloModalidade } from '@/lib/cardioActivity';
import { formatDistanciaKm, formatTempo } from '@/lib/cardioFormat';
import { tempoMovimentoMs } from '@/lib/cardioSessao';
import { gpsEmAndamento, useCardioGpsStore } from '@/stores/useCardioGpsStore';

/**
 * Card "<Modalidade> em andamento": reabre a tela ao vivo. Lê o store sozinho (só ele re-renderiza
 * a cada lote de GPS) e some quando não há atividade. Atualiza a cada segundo só com a aba em foco.
 */
export default function CardioEmAndamentoCard({ onOpen }: { onOpen: () => void }) {
  const ativo = useCardioGpsStore(gpsEmAndamento);
  const sessao = useCardioGpsStore((s) => s.sessao);
  const tipo = useCardioGpsStore((s) => s.tipo);
  const [, setTick] = useState(0);
  useFocusEffect(
    useCallback(() => {
      if (!ativo) return;
      const id = setInterval(() => setTick((t) => t + 1), 1000);
      return () => clearInterval(id);
    }, [ativo]),
  );
  if (!ativo || !sessao || !tipo) return null;
  const pausada = sessao.pausa !== null;
  return (
    <Pressable
      onPress={onOpen}
      testID="cardio-em-andamento"
      className="flex-row items-center gap-3 rounded-2xl border border-accent/50 bg-accent/10 px-4 py-3 active:opacity-70"
      style={{
        shadowColor: colors.accent,
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.35,
        shadowRadius: 12,
      }}
    >
      <View className="h-10 w-10 rounded-full bg-accent/20 items-center justify-center">
        <Navigation size={18} color={colors.accent} />
      </View>
      <View className="flex-1">
        <Text className="text-text text-sm font-bold">{rotuloModalidade(tipo)} em andamento</Text>
        <Text className="text-text-dim text-xs mt-0.5">
          {formatDistanciaKm(sessao.trajeto.distanciaM)} ·{' '}
          {formatTempo(tempoMovimentoMs(sessao, Date.now()) / 1000)}
          {pausada ? ' · pausada' : ''}
        </Text>
      </View>
      <ChevronRight size={16} color={colors.textMuted} />
    </Pressable>
  );
}
