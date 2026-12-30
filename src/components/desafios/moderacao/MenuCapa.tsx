import { useState } from 'react';
import { Pressable } from 'react-native';
import { Flag, MoreHorizontal } from 'lucide-react-native';
import DenunciarModal from '@/components/desafios/moderacao/DenunciarModal';
import FolhaAcoes from '@/components/desafios/moderacao/FolhaAcoes';
import { mostraMenuCapa } from '@/lib/desafioBloqueioCapa';
import { colors } from '@/lib/theme';
import type { DesafioDetalhe } from '@/types/desafios';

/** Botão "…" sobre a capa, com Denunciar capa. */
export default function MenuCapa({ desafio }: { desafio: DesafioDetalhe }) {
  const [menu, setMenu] = useState(false);
  const [denunciando, setDenunciando] = useState(false);

  return (
    <>
      {mostraMenuCapa(desafio) && (
        <Pressable
          testID="desafio-capa-menu"
          onPress={() => setMenu(true)}
          accessibilityRole="button"
          accessibilityLabel="Mais opções da capa"
          hitSlop={8}
          className="absolute top-2.5 right-2.5 w-9 h-9 rounded-full items-center justify-center"
          style={{ backgroundColor: 'rgba(0,0,0,0.55)' }}
        >
          <MoreHorizontal size={18} color="#FFFFFF" />
        </Pressable>
      )}

      <FolhaAcoes
        title="Capa do desafio"
        visible={menu}
        onClose={() => setMenu(false)}
        acoes={[
          {
            rotulo: 'Denunciar capa',
            Icone: Flag,
            cor: colors.danger,
            testID: 'desafio-capa-denunciar',
            onPress: () => setDenunciando(true),
          },
        ]}
      />

      {/* Fica montada mesmo depois que `pode_denunciar_capa` cai: o envio ainda está terminando. */}
      <DenunciarModal
        visible={denunciando}
        onClose={() => setDenunciando(false)}
        alvo="cover"
        id={desafio.id}
        challengeId={desafio.id}
        photoPath={desafio.cover_path}
        // O `useDenunciar` já recarrega o desafio.
        onDenunciado={() => {}}
      />
    </>
  );
}
