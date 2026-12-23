import { memo, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { Trash2 } from 'lucide-react-native';
import { Avatar, ConfirmModal } from '@/components/ui';
import { useAlert } from '@/components/GlobalAlertProvider';
import SeloLivre from '@/components/desafios/SeloLivre';
import { useApagarLancamento } from '@/hooks/useLancarDesafio';
import { podeApagar } from '@/lib/challengeLancamento';
import { linhaAtividade, resumoLancamento } from '@/lib/desafioFeed';
import { captureError } from '@/lib/sentry';
import { colors } from '@/lib/theme';
import { esquecerUrlAssinada } from '@/services/desafioMidia';
import type { LancamentoFeedV2 } from '@/types/desafios';
import FotoTelaCheia from './FotoTelaCheia';

type Props = {
  item: LancamentoFeedV2;
  challengeId: string;
  meuUserId: string;
};

/** Botão "Apagar" com confirmação; só monta para o que dá para apagar (mutation e modal por linha ficam fora do resto). */
function AcaoApagar({
  entryId,
  photoPath,
  challengeId,
}: {
  entryId: string;
  photoPath: string | null;
  challengeId: string;
}) {
  const alert = useAlert();
  const apagar = useApagarLancamento(challengeId);
  const [confirmando, setConfirmando] = useState(false);

  async function confirmarApagar() {
    try {
      await apagar.mutateAsync({ entryId, photoPath });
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
        message="Os pontos e a foto saem do desafio."
        actions={[
          { label: 'Apagar', variant: 'danger', onPress: confirmarApagar, loading: apagar.isPending },
          { label: 'Cancelar', variant: 'ghost', onPress: () => setConfirmando(false) },
        ]}
      />
    </>
  );
}

/** Foto do lançamento, tocável; se não carregar, some sem deixar placeholder. */
function FotoDoLancamento({
  uri,
  path,
  entryId,
}: {
  uri: string;
  path: string | null;
  entryId: string;
}) {
  // Guarda qual URI falhou: uma URL assinada nova tenta de novo.
  const [uriComFalha, setUriComFalha] = useState<string | null>(null);
  const [aberta, setAberta] = useState(false);
  if (uri === uriComFalha) return null;

  return (
    <>
      <Pressable
        onPress={() => setAberta(true)}
        testID={`atividade-foto-${entryId}`}
        accessibilityRole="imagebutton"
        accessibilityLabel="Ver foto em tela cheia"
        className="w-full active:opacity-80"
        style={{ aspectRatio: 4 / 3 }}
      >
        <Image
          source={{ uri }}
          resizeMode="cover"
          style={{ width: '100%', height: '100%' }}
          onError={() => {
            if (path) esquecerUrlAssinada(path);
            setUriComFalha(uri);
          }}
        />
      </Pressable>
      {aberta && <FotoTelaCheia uri={uri} onFechar={() => setAberta(false)} />}
    </>
  );
}

/** Um lançamento do feed. O autor pode apagar o próprio lançamento até 24 h depois de criado. */
function ItemAtividade({ item, challengeId, meuUserId }: Props) {
  const meu = item.user_id === meuUserId;
  const apagavel = podeApagar({
    autorId: item.user_id,
    meuId: meuUserId,
    createdAtIso: item.created_at,
    agora: new Date(),
  });

  return (
    <View
      testID={`atividade-${item.entry_id}`}
      className="overflow-hidden rounded-2xl border border-border bg-surface"
    >
      {!!item.photo_url && <FotoDoLancamento uri={item.photo_url} path={item.photo_path} entryId={item.entry_id} />}
      <View className="gap-2 px-3 py-2.5">
        <Text className="text-text font-bold text-base" numberOfLines={2}>
          {item.title}
        </Text>
        <View className="flex-row items-center gap-2">
          <Avatar url={item.avatar_url} name={item.full_name} size={28} accent={meu ? 'green' : 'violet'} />
          <View className="flex-1">
            <Text className="text-text text-xs font-semibold" numberOfLines={1}>
              {meu ? 'Você' : item.full_name ?? 'Participante'}
            </Text>
            <Text className="text-text-muted text-xs">{resumoLancamento(item)}</Text>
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
        <View className="gap-1">
          {item.activities.map((a) => (
            <View
              key={a.position}
              testID={`atividade-item-${item.entry_id}-${a.position}`}
              className="flex-row items-center gap-1.5"
            >
              <Text className="text-text-dim text-xs flex-shrink">{linhaAtividade(a)}</Text>
              {a.is_outro && <SeloLivre />}
            </View>
          ))}
        </View>
        {apagavel && (
          <AcaoApagar entryId={item.entry_id} photoPath={item.photo_path} challengeId={challengeId} />
        )}
      </View>
    </View>
  );
}

export default memo(ItemAtividade);
