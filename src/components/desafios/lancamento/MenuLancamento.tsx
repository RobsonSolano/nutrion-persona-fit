import { useState } from 'react';
import { Pressable } from 'react-native';
import { Ban, Flag, MoreHorizontal } from 'lucide-react-native';
import ConfirmarBloqueio from '@/components/desafios/moderacao/ConfirmarBloqueio';
import DenunciarModal from '@/components/desafios/moderacao/DenunciarModal';
import FolhaAcoes from '@/components/desafios/moderacao/FolhaAcoes';
import { opcoesMenuLancamento, type OpcaoMenuLancamento } from '@/lib/desafioModeracao';
import { colors } from '@/lib/theme';
import type { DetalheLancamento } from '@/types/desafios';

const OPCOES = {
  denunciar: { rotulo: 'Denunciar', Icone: Flag, cor: colors.text },
  bloquear: { rotulo: 'Bloquear', Icone: Ban, cor: colors.danger },
} as const;

type Props = {
  detalhe: DetalheLancamento;
  /** Avisa a tela antes de bloquear: o lançamento some e isso não é erro. */
  onBloqueando: (bloqueando: boolean) => void;
  onBloqueado: () => void;
};

/** Botão "…" do lançamento de outra pessoa, com Denunciar e Bloquear. */
export default function MenuLancamento({ detalhe, onBloqueando, onBloqueado }: Props) {
  const [menu, setMenu] = useState(false);
  const [aberta, setAberta] = useState<OpcaoMenuLancamento | null>(null);

  const opcoes = opcoesMenuLancamento(detalhe);
  if (!opcoes.length) return null;

  function escolher(opcao: OpcaoMenuLancamento) {
    if (opcao === 'bloquear') onBloqueando(true);
    setAberta(opcao);
  }

  return (
    <>
      <Pressable
        onPress={() => setMenu(true)}
        hitSlop={8}
        testID="lancamento-menu"
        accessibilityRole="button"
        accessibilityLabel="Mais opções"
        className="h-9 w-9 items-center justify-center rounded-2xl border border-border bg-surface-muted active:opacity-70"
      >
        <MoreHorizontal size={18} color={colors.textDim} />
      </Pressable>

      <FolhaAcoes
        title={detalhe.full_name ?? 'Participante'}
        visible={menu}
        onClose={() => setMenu(false)}
        acoes={opcoes.map((opcao) => ({
          ...OPCOES[opcao],
          testID: `lancamento-menu-${opcao}`,
          onPress: () => escolher(opcao),
        }))}
      />

      {/* Fica montada mesmo depois que `pode_denunciar` cai: o envio ainda está terminando. */}
      <DenunciarModal
        visible={aberta === 'denunciar'}
        onClose={() => setAberta(null)}
        alvo="entry"
        id={detalhe.entry_id}
        challengeId={detalhe.challenge_id}
        photoPath={detalhe.photo_path}
        // O `useDenunciar` já recarrega o detalhe e a lista.
        onDenunciado={() => {}}
      />
      <ConfirmarBloqueio
        visible={aberta === 'bloquear'}
        onClose={() => {
          setAberta(null);
          onBloqueando(false);
        }}
        userId={detalhe.user_id}
        nome={detalhe.full_name}
        onBloqueado={onBloqueado}
      />
    </>
  );
}
