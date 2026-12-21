import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { ChevronRight, Search, Star } from 'lucide-react-native';
import { FolhaInferior, Input } from '@/components/ui';
import {
  agruparPorCategoria,
  favoritosDoCatalogo,
  filtrarCatalogo,
} from '@/lib/challengeLancamento';
import { colors } from '@/lib/theme';
import type { AtividadeCatalogo } from '@/types/desafios';

type Props = {
  catalogo: AtividadeCatalogo[];
  /** Chaves das 3 atividades mais lançadas por mim. */
  favoritos: string[];
  /** Outro só aparece se o desafio aceita. */
  allowOther: boolean;
  valor: AtividadeCatalogo | null;
  onChange: (a: AtividadeCatalogo) => void;
};

function Linha({
  a,
  ativa,
  onPress,
  prefixo,
}: {
  a: AtividadeCatalogo;
  ativa: boolean;
  onPress: () => void;
  prefixo: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      testID={`${prefixo}-${a.key}`}
      className="flex-row items-center justify-between rounded-2xl border border-border bg-surface-raised px-4 py-3 active:opacity-70"
      style={ativa ? { borderColor: colors.accent } : undefined}
    >
      <Text className="text-text text-sm font-semibold">{a.label}</Text>
      {a.key === 'outro' && (
        <View className="rounded-full px-2 py-0.5" style={{ backgroundColor: 'rgba(139,92,246,0.18)' }}>
          <Text className="text-[10px] font-bold" style={{ color: colors.violetSoft }}>
            LIVRE
          </Text>
        </View>
      )}
    </Pressable>
  );
}

/** Cartão "Atividade · Trocar" que abre a folha com busca, Favoritos e categorias. */
export default function SeletorAtividade({ catalogo, favoritos, allowOther, valor, onChange }: Props) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');

  const disponiveis = useMemo(() => filtrarCatalogo(catalogo, '', allowOther), [catalogo, allowOther]);
  const filtradas = useMemo(() => filtrarCatalogo(catalogo, busca, allowOther), [catalogo, busca, allowOther]);
  const grupos = useMemo(() => agruparPorCategoria(filtradas), [filtradas]);
  const favs = useMemo(() => favoritosDoCatalogo(favoritos, disponiveis), [favoritos, disponiveis]);
  const mostrarFavoritos = !busca.trim() && favs.length > 0;

  function escolher(a: AtividadeCatalogo) {
    onChange(a);
    setAberto(false);
    setBusca('');
  }

  return (
    <>
      <Pressable
        onPress={() => setAberto(true)}
        testID="lancar-atividade"
        className="flex-row items-center rounded-2xl border border-border bg-surface px-4 py-3 active:opacity-70"
      >
        <View className="flex-1">
          <Text className="text-text-muted text-xs">Atividade</Text>
          <Text className="text-text text-base font-bold mt-0.5" testID="lancar-atividade-nome">
            {valor?.label ?? 'Escolha uma atividade'}
          </Text>
        </View>
        <Text className="text-text-dim text-sm mr-1">{valor ? 'Trocar' : 'Escolher'}</Text>
        <ChevronRight size={16} color={colors.textDim} />
      </Pressable>

      <FolhaInferior
        visible={aberto}
        onClose={() => setAberto(false)}
        title="Atividade"
        testID="lancar-seletor"
        closeTestID="lancar-seletor-fechar"
      >
        <View className="px-6 pb-3">
          <Input
            value={busca}
            onChangeText={setBusca}
            placeholder="Buscar atividade"
            leftIcon={<Search size={16} color={colors.textDim} />}
            autoCorrect={false}
            testID="lancar-busca"
          />
        </View>
        <ScrollView
          style={{ maxHeight: 420 }}
          contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 16, gap: 16 }}
          keyboardShouldPersistTaps="handled"
        >
          {mostrarFavoritos && (
            <View className="gap-2" testID="lancar-favoritos">
              <View className="flex-row items-center gap-1.5">
                <Star size={13} color={colors.accent} />
                <Text className="text-text-dim text-xs uppercase tracking-widest">Favoritos</Text>
              </View>
              {favs.map((a) => (
                <Linha key={a.key} a={a} ativa={valor?.key === a.key} onPress={() => escolher(a)} prefixo="lancar-fav" />
              ))}
            </View>
          )}
          {grupos.map((g) => (
            <View key={g.categoria} className="gap-2">
              <Text className="text-text-dim text-xs uppercase tracking-widest">{g.categoria}</Text>
              {g.itens.map((a) => (
                <Linha key={a.key} a={a} ativa={valor?.key === a.key} onPress={() => escolher(a)} prefixo="lancar-op" />
              ))}
            </View>
          ))}
          {grupos.length === 0 && (
            <Text className="text-text-muted text-sm text-center py-6" testID="lancar-busca-vazia">
              Nenhuma atividade encontrada.
            </Text>
          )}
        </ScrollView>
      </FolhaInferior>
    </>
  );
}
