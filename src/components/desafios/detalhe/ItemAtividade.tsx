import { memo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Trash2 } from 'lucide-react-native';
import { Avatar, ConfirmModal } from '@/components/ui';
import { useAlert } from '@/components/GlobalAlertProvider';
import { useApagarLancamento } from '@/hooks/useLancarDesafio';
import { dois, valido, virgula } from '@/lib/cardioFormat';
import { podeApagar } from '@/lib/challengeLancamento';
import { captureError } from '@/lib/sentry';
import { colors } from '@/lib/theme';
import type { LancamentoFeed } from '@/types/desafios';

type Props = {
  item: LancamentoFeed;
  challengeId: string;
  meuUserId: string;
};

function numeros(item: LancamentoFeed): string {
  const partes: string[] = [];
  if (valido(item.distance_m) && item.distance_m > 0) {
    partes.push(`${virgula(item.distance_m / 1000, 1)} km`);
  }
  if (valido(item.duration_min) && item.duration_min > 0) partes.push(`${item.duration_min} min`);
  if (valido(item.calories) && item.calories > 0) partes.push(`${Math.round(item.calories)} kcal`);
  return partes.join(' · ');
}

function horaLocal(iso: string): string {
  const d = new Date(iso);
  return `${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

/** Botão "Apagar" com confirmação; só monta para o que dá para apagar (mutation e modal por linha ficam fora do resto). */
function AcaoApagar({ entryId, challengeId }: { entryId: string; challengeId: string }) {
  const alert = useAlert();
  const apagar = useApagarLancamento(challengeId);
  const [confirmando, setConfirmando] = useState(false);

  async function confirmarApagar() {
    try {
      await apagar.mutateAsync(entryId);
      setConfirmando(false);
    } catch (e) {
      setConfirmando(false);
      captureError(e, { tela: 'desafio-apagar-lancamento' });
      alert.showError(e);
    }
  }

  return (
    <>
      <Pressable
        onPress={() => setConfirmando(true)}
        hitSlop={8}
        testID={`atividade-apagar-${entryId}`}
        className="flex-row items-center gap-1 self-start mt-1.5 active:opacity-60"
      >
        <Trash2 size={12} color={colors.danger} />
        <Text className="text-xs font-semibold" style={{ color: colors.danger }}>
          Apagar
        </Text>
      </Pressable>
      <ConfirmModal
        visible={confirmando}
        onClose={() => setConfirmando(false)}
        title="Apagar este lançamento?"
        message="Os pontos saem do ranking."
        actions={[
          { label: 'Apagar', variant: 'danger', onPress: confirmarApagar, loading: apagar.isPending },
          { label: 'Cancelar', variant: 'ghost', onPress: () => setConfirmando(false) },
        ]}
      />
    </>
  );
}

/** Um lançamento do feed. O autor pode apagar o próprio lançamento até 24 h depois de criado. */
function ItemAtividade({ item, challengeId, meuUserId }: Props) {
  const meu = item.user_id === meuUserId;
  const nums = numeros(item);
  const apagavel = podeApagar({
    autorId: item.user_id,
    meuId: meuUserId,
    createdAtIso: item.created_at,
    agora: new Date(),
  });

  return (
    <View
      testID={`atividade-${item.entry_id}`}
      className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface px-3 py-2.5"
    >
      <Avatar url={item.avatar_url} name={item.full_name} size={40} accent={meu ? 'green' : 'violet'} />
      <View className="flex-1">
        <View className="flex-row items-center gap-1.5">
          <Text className="text-text font-bold text-sm flex-shrink" numberOfLines={1}>
            {item.activity_label}
          </Text>
          {item.is_outro && (
            <View
              className="rounded-full px-2 py-0.5"
              style={{ backgroundColor: 'rgba(139,92,246,0.18)' }}
            >
              <Text className="text-[10px] font-bold" style={{ color: colors.violetSoft }}>
                LIVRE
              </Text>
            </View>
          )}
        </View>
        {!!item.title && (
          <Text className="text-text-dim text-xs" numberOfLines={1}>
            {item.title}
          </Text>
        )}
        {!!nums && <Text className="text-text-dim text-xs">{nums}</Text>}
        <View className="flex-row items-center gap-2 mt-1">
          <Text className="text-text text-xs flex-shrink" numberOfLines={1}>
            {meu ? 'Você' : item.full_name ?? 'Participante'}
          </Text>
          <Text className="text-text-muted text-xs ml-auto">{horaLocal(item.occurred_at)}</Text>
        </View>
        {apagavel && <AcaoApagar entryId={item.entry_id} challengeId={challengeId} />}
      </View>
      <View
        className="rounded-full px-2.5 py-1"
        style={{ backgroundColor: 'rgba(57,255,20,0.14)' }}
      >
        <Text className="text-xs font-bold" style={{ color: colors.accent }}>
          +{item.points_raw} pts
        </Text>
      </View>
    </View>
  );
}

export default memo(ItemAtividade);
