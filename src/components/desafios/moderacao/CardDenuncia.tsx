import { useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { Ban, Check, ImageOff, UserMinus, type LucideIcon } from 'lucide-react-native';
import { Avatar, Button } from '@/components/ui';
import IconeAtividade from '@/components/desafios/IconeAtividade';
import FotoTelaCheia from '@/components/desafios/detalhe/FotoTelaCheia';
import { ESTILO_AVISO } from '@/components/desafios/moderacao/AvisoModeracao';
import FolhaAcoes from '@/components/desafios/moderacao/FolhaAcoes';
import { acoesDaDenuncia, quandoDaDenuncia } from '@/lib/desafioDenunciasTela';
import { resumoAtividades } from '@/lib/desafioFeed';
import { resumoMotivos, textoDenunciantes } from '@/lib/desafioModeracao';
import { colors } from '@/lib/theme';
import { esquecerUrlAssinada } from '@/services/desafioMidia';
import type { AcaoOrganizador, DenunciaOrganizador } from '@/types/desafios';

const ESTILO_ACAO: Record<AcaoOrganizador, { Icone: LucideIcon; cor: string }> = {
  manter: { Icone: Check, cor: colors.text },
  remover_foto: { Icone: ImageOff, cor: colors.text },
  remover_participante: { Icone: UserMinus, cor: colors.danger },
  banir: { Icone: Ban, cor: colors.danger },
};

type Props = {
  item: DenunciaOrganizador;
  hojeIso: string;
  /** Trava o botão enquanto uma ação está em andamento. */
  desabilitado?: boolean;
  /** Chamada com a folha já fechada: pode abrir a confirmação. */
  onAcao: (acao: AcaoOrganizador) => void;
};

/** Um lançamento denunciado, com o que foi apontado e o botão das ações do organizador. */
export default function CardDenuncia({ item, hojeIso, desabilitado, onAcao }: Props) {
  const [menu, setMenu] = useState(false);
  const [ampliada, setAmpliada] = useState(false);
  // Guarda qual URI falhou: uma URL assinada nova tenta de novo.
  const [uriComFalha, setUriComFalha] = useState<string | null>(null);
  const uri = item.photo_url && item.photo_url !== uriComFalha ? item.photo_url : null;
  const nome = item.full_name?.trim() || 'Participante';

  return (
    <View
      testID={`denuncia-${item.entry_id}`}
      className="rounded-2xl border border-border bg-surface p-4 gap-3"
    >
      <View className="flex-row gap-3">
        <Pressable
          onPress={() => setAmpliada(true)}
          disabled={!uri}
          accessibilityRole="button"
          accessibilityLabel="Ver a foto em tela cheia"
          testID={`denuncia-foto-${item.entry_id}`}
          className="items-center justify-center overflow-hidden bg-surface-raised active:opacity-70"
          style={{ width: 72, height: 72, borderRadius: 12 }}
        >
          {uri ? (
            <Image
              source={{ uri }}
              resizeMode="cover"
              resizeMethod="resize"
              style={{ width: '100%', height: '100%' }}
              onError={() => {
                if (item.photo_path) esquecerUrlAssinada(item.photo_path);
                setUriComFalha(uri);
              }}
            />
          ) : (
            <IconeAtividade
              activityKey={item.activities[0]?.activity_key}
              size={28}
              color={colors.accent}
            />
          )}
        </Pressable>

        <View className="flex-1 gap-1">
          <Text className="text-text font-bold text-[15px]">{item.title}</Text>
          <View className="flex-row items-center gap-1.5">
            <Avatar url={item.avatar_url} name={nome} size={20} />
            <Text className="flex-1 text-text-muted text-xs font-semibold" numberOfLines={1}>
              {nome}
            </Text>
          </View>
          <Text className="text-text-muted text-xs">{quandoDaDenuncia(item, hojeIso)}</Text>
          <Text className="text-text-dim text-xs">{resumoAtividades(item.activities)}</Text>
        </View>
      </View>

      <View className="gap-1.5">
        <View className="flex-row items-center gap-2">
          <Text className="flex-1 text-sm font-semibold" style={{ color: colors.warn }}>
            {textoDenunciantes(item.denunciantes)}
          </Text>
          {item.oculto && (
            <View
              testID={`denuncia-oculto-${item.entry_id}`}
              className="rounded-full border px-2 py-0.5"
              style={ESTILO_AVISO}
            >
              <Text className="text-[10px] font-bold" style={{ color: colors.warn }}>
                Oculto
              </Text>
            </View>
          )}
        </View>
        <Text className="text-text-dim text-[13px]">{resumoMotivos(item.motivos)}</Text>
        {item.detalhes.map((detalhe, i) => (
          <Text key={i} className="text-text-muted text-[13px] italic">
            “{detalhe}”
          </Text>
        ))}
      </View>

      <Button
        label="Revisar"
        size="sm"
        variant="secondary"
        disabled={desabilitado}
        testID={`denuncia-acoes-${item.entry_id}`}
        onPress={() => setMenu(true)}
      />

      <FolhaAcoes
        title={nome}
        visible={menu}
        onClose={() => setMenu(false)}
        acoes={acoesDaDenuncia(item).map((a) => ({
          ...ESTILO_ACAO[a.valor],
          rotulo: a.rotulo,
          testID: `denuncia-${a.valor}-${item.entry_id}`,
          onPress: () => onAcao(a.valor),
        }))}
      />

      {ampliada && uri && <FotoTelaCheia uri={uri} onFechar={() => setAmpliada(false)} />}
    </View>
  );
}
