import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Ban, ChevronRight, Trophy } from 'lucide-react-native';
import { useAlert } from '@/components/GlobalAlertProvider';
import ConfirmarBloqueio from '@/components/desafios/moderacao/ConfirmarBloqueio';
import FolhaAcoes from '@/components/desafios/moderacao/FolhaAcoes';
import { Avatar, Button, Card, SegmentedControl } from '@/components/ui';
import { useRankingDesafio } from '@/hooks/useDesafioDetalhe';
import { ALERTA_BLOQUEADO, podeBloquearNoRanking } from '@/lib/desafioBloqueioCapa';
import { montarVisaoRanking, type LinhaPosicionada } from '@/lib/challengeRanking';
import { ROTULO_PERIODO, rotuloPeriodoDesafio } from '@/lib/challengePeriods';
import { friendlyMessage } from '@/lib/friendlyError';
import { colors } from '@/lib/theme';
import type { DesafioDetalhe, LinhaRanking, PeriodoRanking } from '@/types/desafios';
import { paraCalculo } from './FaixaLiderVoce';

type Props = { desafio: DesafioDetalhe; meuUserId: string };
type Linha = LinhaPosicionada<LinhaRanking & ReturnType<typeof paraCalculo>>;

const PERIODOS: PeriodoRanking[] = ['day', 'week', 'month', 'all'];
const OPCOES = PERIODOS.map((p) => ({ value: p, label: ROTULO_PERIODO[p], testID: `desafio-ranking-${p}` }));
const TOP_LIDER: Record<PeriodoRanking, string> = {
  day: 'Top 1 de hoje',
  week: 'Top 1 da semana',
  month: 'Top 1 do mês',
  all: 'Top 1 geral',
};

const diasAtivos = (n: number) => `${n} ${n === 1 ? 'dia ativo' : 'dias ativos'}`;

function LinhaItem({ linha, meu, onPress }: { linha: Linha; meu: boolean; onPress?: () => void }) {
  return (
    <Pressable
      testID={`desafio-ranking-linha-${linha.posicao}`}
      onPress={onPress}
      disabled={!onPress}
      className="flex-row items-center gap-3 rounded-2xl px-3 py-2.5 active:opacity-70"
      style={meu ? { backgroundColor: 'rgba(57,255,20,0.10)' } : undefined}
    >
      <Text
        className="w-8 text-sm font-bold"
        style={{ color: meu ? colors.accent : linha.posicao <= 3 ? colors.text : colors.textMuted }}
      >
        {linha.posicao}º
      </Text>
      <Avatar url={linha.avatar_url} name={linha.full_name} size={34} accent={meu ? 'green' : 'violet'} />
      <View className="flex-1">
        <Text className="text-text text-sm font-semibold" numberOfLines={1}>
          {meu ? 'Você' : linha.full_name ?? 'Participante'}
        </Text>
        <Text className="text-text-muted text-[11px]">{diasAtivos(linha.active_days)}</Text>
      </View>
      <Text className="text-sm font-bold" style={{ color: meu ? colors.accent : colors.text }}>
        {linha.points}
      </Text>
    </Pressable>
  );
}

export default function AbaRanking({ desafio, meuUserId }: Props) {
  const [periodo, setPeriodo] = useState<PeriodoRanking>(desafio.main_period);
  const [verTodos, setVerTodos] = useState(false);
  const ranking = useRankingDesafio(desafio.id, periodo);
  const alert = useAlert();
  // A pessoa continua guardada depois que a folha fecha (o título não some na animação).
  const [alvo, setAlvo] = useState<{ userId: string; nome: string | null } | null>(null);
  const [menuAberto, setMenuAberto] = useState(false);
  const [confirmando, setConfirmando] = useState(false);

  const aoTocar = (l: Linha) =>
    podeBloquearNoRanking(l.user_id, meuUserId)
      ? () => {
          setAlvo({ userId: l.user_id, nome: l.full_name });
          setMenuAberto(true);
        }
      : undefined;

  const total = ranking.data?.length ?? 0;
  const visao = useMemo(
    () => montarVisaoRanking((ranking.data ?? []).map(paraCalculo), meuUserId, verTodos ? Math.max(total, 5) : 5),
    [ranking.data, meuUserId, verTodos, total],
  );

  const lider = visao.lider;
  const campeao = desafio.estado === 'encerrado' && periodo === 'all';
  const primeira = ranking.data?.[0];
  const lista = visao.topo.slice(1);

  return (
    <View className="gap-3" testID="desafio-ranking">
      <SegmentedControl
        options={OPCOES}
        value={periodo}
        onChange={(p) => {
          setPeriodo(p);
          setVerTodos(false);
        }}
      />
      {primeira && (
        <Text className="text-text-muted text-xs text-center" testID="desafio-ranking-periodo">
          {rotuloPeriodoDesafio(primeira.period_start, primeira.period_end)}
        </Text>
      )}

      {ranking.isLoading ? (
        <View className="py-8 items-center">
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : ranking.isError ? (
        <Card padding="md">
          <View className="items-center gap-3 py-4" testID="desafio-ranking-erro">
            <Text className="text-text text-sm font-semibold">Não deu para carregar</Text>
            <Text className="text-text-muted text-xs text-center">{friendlyMessage(ranking.error)}</Text>
            <Button label="Tentar de novo" variant="secondary" onPress={() => void ranking.refetch()} />
          </View>
        </Card>
      ) : !lider ? (
        <View className="py-10 items-center" testID="desafio-ranking-vazio">
          <Text className="text-text-muted text-sm">Ninguém no ranking ainda.</Text>
        </View>
      ) : (
        <>
          <Card glow padding="sm">
            <Pressable
              className="flex-row items-center gap-3 active:opacity-70"
              testID="desafio-ranking-lider"
              onPress={aoTocar(lider)}
              disabled={!aoTocar(lider)}
            >
              <View>
                <Avatar url={lider.avatar_url} name={lider.full_name} size={56} accent="violet" />
                <View
                  className="absolute items-center justify-center rounded-full"
                  style={{
                    right: -4,
                    bottom: -4,
                    height: 24,
                    width: 24,
                    backgroundColor: colors.accent,
                    borderWidth: 2,
                    borderColor: colors.surface,
                  }}
                >
                  <Trophy size={12} color={colors.textInverse} />
                </View>
              </View>
              <View className="flex-1">
                <Text
                  className="text-[11px] font-bold uppercase tracking-widest"
                  style={{ color: colors.accent }}
                >
                  {campeao ? 'Campeão' : TOP_LIDER[periodo]}
                </Text>
                <Text className="text-text font-bold text-lg" numberOfLines={1}>
                  {lider.user_id === meuUserId ? 'Você' : lider.full_name ?? 'Participante'}
                </Text>
                <Text className="text-text-dim text-xs">
                  {lider.points} pts · {diasAtivos(lider.active_days)}
                </Text>
              </View>
            </Pressable>
          </Card>

          {(lista.length > 0 || visao.voce) && (
            <Card padding="sm" style={{ padding: 6 }}>
              {lista.map((l) => (
                <LinhaItem key={l.user_id} linha={l} meu={l.user_id === meuUserId} onPress={aoTocar(l)} />
              ))}
              {visao.voce && (
                <>
                  {visao.mostrarSeparador && (
                    <Text className="text-text-muted text-center text-base tracking-widest py-1">···</Text>
                  )}
                  <LinhaItem linha={visao.voce} meu />
                </>
              )}
              {total > 5 && (
                <Pressable
                  testID="desafio-ranking-ver-todos"
                  onPress={() => setVerTodos((v) => !v)}
                  className="flex-row items-center justify-between px-3 py-3 active:opacity-70"
                >
                  <Text className="text-text text-sm font-semibold">
                    {verTodos ? 'Ver menos' : `Ver todos (${total})`}
                  </Text>
                  <ChevronRight size={16} color={colors.textMuted} />
                </Pressable>
              )}
            </Card>
          )}
        </>
      )}

      <FolhaAcoes
        title={alvo?.nome?.trim() || 'Participante'}
        visible={menuAberto}
        onClose={() => setMenuAberto(false)}
        acoes={[
          {
            rotulo: 'Bloquear',
            Icone: Ban,
            cor: colors.danger,
            testID: 'ranking-menu-bloquear',
            onPress: () => setConfirmando(true),
          },
        ]}
      />

      <ConfirmarBloqueio
        visible={confirmando}
        onClose={() => setConfirmando(false)}
        userId={alvo?.userId ?? ''}
        nome={alvo?.nome ?? null}
        onBloqueado={() => alert.showAlert(ALERTA_BLOQUEADO)}
      />
    </View>
  );
}
