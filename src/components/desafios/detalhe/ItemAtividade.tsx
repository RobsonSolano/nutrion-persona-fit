import { memo, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { EyeOff } from 'lucide-react-native';
import { Avatar } from '@/components/ui';
import IconeAtividade from '@/components/desafios/IconeAtividade';
import { ESTILO_AVISO } from '@/components/desafios/moderacao/AvisoModeracao';
import { horaDeInicio, resumoAtividades } from '@/lib/desafioFeed';
import { marcasDoItem } from '@/lib/desafioModeracaoTela';
import { colors } from '@/lib/theme';
import { esquecerUrlAssinada } from '@/services/desafioMidia';
import type { LancamentoFeedV2 } from '@/types/desafios';

type Props = {
  item: LancamentoFeedV2;
  challengeId: string;
  meuUserId: string;
};

/**
 * Miniatura quadrada da foto; sem foto (ou se não carregar), o ícone da primeira atividade.
 * Conteúdo mascarado mostra um ícone neutro.
 */
function Miniatura({ item, mascarada }: { item: LancamentoFeedV2; mascarada: boolean }) {
  // Guarda qual URI falhou: uma URL assinada nova tenta de novo.
  const [uriComFalha, setUriComFalha] = useState<string | null>(null);
  const uri = item.photo_url && item.photo_url !== uriComFalha ? item.photo_url : null;

  return (
    <View
      className="items-center justify-center overflow-hidden bg-surface-raised"
      style={{ width: 64, height: 64, borderRadius: 12 }}
    >
      {mascarada ? (
        <View testID={`atividade-mascarada-${item.entry_id}`}>
          <EyeOff size={26} color={colors.textDim} />
        </View>
      ) : uri ? (
        <Image
          testID={`atividade-miniatura-${item.entry_id}`}
          source={{ uri }}
          resizeMode="cover"
          // Android: decodifica já no tamanho da miniatura, não no da foto.
          resizeMethod="resize"
          style={{ width: '100%', height: '100%' }}
          onError={() => {
            if (item.photo_path) esquecerUrlAssinada(item.photo_path);
            setUriComFalha(uri);
          }}
        />
      ) : (
        <View testID={`atividade-icone-${item.entry_id}`}>
          <IconeAtividade
            activityKey={item.activities[0]?.activity_key}
            size={26}
            color={colors.accent}
          />
        </View>
      )}
    </View>
  );
}

/** Um lançamento do feed em uma linha; tocar abre o detalhe. */
function ItemAtividade({ item, challengeId, meuUserId }: Props) {
  const meu = item.user_id === meuUserId;
  const { mascara, emRevisao } = marcasDoItem(item.moderacao);

  return (
    <Pressable
      testID={`atividade-${item.entry_id}`}
      accessibilityRole="button"
      onPress={() => router.push(`/desafio/${challengeId}/lancamento/${item.entry_id}` as Href)}
      className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface px-2.5 py-1.5 active:opacity-70"
    >
      <Miniatura item={item} mascarada={!!mascara} />
      <View className="flex-1">
        <View className="flex-row items-center gap-1.5">
          <Avatar url={item.avatar_url} name={item.full_name} size={20} accent={meu ? 'green' : 'violet'} />
          <Text className="flex-1 text-text-muted text-xs font-semibold" numberOfLines={1}>
            {meu ? 'Você' : item.full_name ?? 'Participante'}
          </Text>
          {emRevisao && (
            <View
              testID={`atividade-em-revisao-${item.entry_id}`}
              className="rounded-full border px-2"
              style={ESTILO_AVISO}
            >
              <Text className="text-[10px] font-bold" style={{ color: colors.warn }}>
                Em revisão
              </Text>
            </View>
          )}
        </View>
        {mascara ? (
          <Text className="text-text-muted text-sm italic" numberOfLines={1}>
            {mascara}
          </Text>
        ) : (
          <Text className="text-text font-bold text-sm" numberOfLines={1}>
            {item.title}
          </Text>
        )}
        <Text className="text-text-dim text-xs" numberOfLines={1}>
          {resumoAtividades(item.activities)}
        </Text>
        <View className="flex-row items-center justify-between gap-2">
          <Text className="text-text-muted text-xs">
            {horaDeInicio(item.started_at)}
          </Text>
          <Text className="text-xs font-bold" style={{ color: colors.accent }}>
            +{item.points_raw} pts
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

export default memo(ItemAtividade);
