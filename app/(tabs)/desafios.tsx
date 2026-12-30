import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { KeyRound, Plus, Trophy } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { Button, Screen } from '@/components/ui';
import CardDesafio from '@/components/desafios/CardDesafio';
import DesafiosVazio from '@/components/desafios/DesafiosVazio';
import { useAuth } from '@/hooks/useAuth';
import { useGuardaDesafios } from '@/hooks/useGuardaDesafios';
import { invalidarMeusDesafios, useMeusDesafios } from '@/hooks/useMeusDesafios';
import { separarSecoes } from '@/lib/meusDesafios';
import { queryKeys } from '@/lib/queryKeys';
import { colors } from '@/lib/theme';
import type { DesafioResumo } from '@/types/desafios';

export default function DesafiosScreen() {
  useGuardaDesafios();
  const router = useRouter();
  const qc = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id ?? 'none';
  const tabBarHeight = useBottomTabBarHeight();
  const listaQ = useMeusDesafios();
  const [refreshing, setRefreshing] = useState(false);

  // Selo e lista atualizam ao voltar para a aba.
  useFocusEffect(
    useCallback(() => {
      // Só refaz o que já está velho (respeita o staleTime ao trocar de aba).
      void qc.refetchQueries({ queryKey: queryKeys.desafiosBadge(userId), stale: true });
      void qc.refetchQueries({ queryKey: queryKeys.meusDesafios(userId), stale: true });
    }, [qc, userId]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await invalidarMeusDesafios(qc, userId);
    } finally {
      setRefreshing(false);
    }
  }, [qc, userId]);

  const irEntrar = () => {
    void Haptics.selectionAsync();
    router.push('/desafio/entrar' as Href);
  };
  const irNovo = () => {
    void Haptics.selectionAsync();
    router.push('/desafio/novo' as Href);
  };
  const abrir = useCallback(
    (d: DesafioResumo) => {
      void Haptics.selectionAsync();
      router.push(`/desafio/${d.challenge_id}` as Href);
    },
    [router],
  );

  const lista = useMemo(() => listaQ.data ?? [], [listaQ.data]);
  const secoes = useMemo(() => separarSecoes(lista), [lista]);
  const carregando = listaQ.isLoading;
  const erro = listaQ.isError && !listaQ.data;

  const resumoTopo = lista.length
    ? `${secoes.andamento.length} em andamento`
    : 'disputas com amigos';

  return (
    <Screen variant="hero">
      <View className="flex-row items-center gap-3 px-5 pt-3 pb-2">
        <View className="h-12 w-12 items-center justify-center rounded-2xl border border-accent/30 bg-accent/10">
          <Trophy size={22} color={colors.accent} />
        </View>
        <View className="flex-1">
          <Text className="text-text text-2xl font-bold">Desafios</Text>
          <Text className="text-text-dim text-xs">{resumoTopo}</Text>
        </View>
      </View>

      <View className="flex-row gap-2 px-5 pb-3">
        <View className="flex-1">
          <Button
            label="Código"
            variant="ghost"
            size="sm"
            fullWidth
            icon={<KeyRound size={14} color={colors.textDim} />}
            onPress={irEntrar}
            testID="desafios-codigo"
          />
        </View>
        <View className="flex-1">
          <Button
            label="Novo"
            size="sm"
            fullWidth
            icon={<Plus size={14} color={colors.textInverse} strokeWidth={3} />}
            onPress={irNovo}
            testID="desafios-novo"
          />
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 20, paddingTop: 4, gap: 12, paddingBottom: tabBarHeight + 40 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.accent}
            colors={[colors.accent]}
          />
        }
      >
        {carregando ? (
          <View testID="desafios-carregando" className="items-center py-16">
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : erro ? (
          <View testID="desafios-erro" className="items-center gap-3 py-12">
            <Text className="text-text-dim text-center text-sm">
              Não deu para carregar seus desafios agora.
            </Text>
            <Button label="Tentar de novo" variant="secondary" onPress={() => void listaQ.refetch()} />
          </View>
        ) : lista.length === 0 ? (
          <DesafiosVazio onCriar={irNovo} onEntrar={irEntrar} />
        ) : (
          <>
            <Secao titulo="Em andamento" itens={secoes.andamento} onAbrir={abrir} />
            <Secao titulo="Aguardando aprovação" itens={secoes.aguardando} />
            <Secao titulo="Encerrados" itens={secoes.encerrados} onAbrir={abrir} />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function Secao({
  titulo,
  itens,
  onAbrir,
}: {
  titulo: string;
  itens: DesafioResumo[];
  onAbrir?: (d: DesafioResumo) => void;
}) {
  if (itens.length === 0) return null;
  return (
    <View className="gap-3">
      <Text className="text-text-muted mt-1 text-xs font-bold uppercase tracking-widest">{titulo}</Text>
      {itens.map((d) => (
        <CardDesafio key={d.challenge_id} resumo={d} onPress={onAbrir} />
      ))}
    </View>
  );
}
