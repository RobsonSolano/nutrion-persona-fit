import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useAlert } from '@/components/GlobalAlertProvider';
import { Button, FolhaInferior, Input } from '@/components/ui';
import { useKeyboardHeight } from '@/hooks/useKeyboardHeight';
import { useDenunciar } from '@/hooks/useModeracaoDesafio';
import { DETALHE_DENUNCIA_MAX, MOTIVOS_DENUNCIA, validarDenuncia } from '@/lib/desafioModeracao';
import { captureError } from '@/lib/sentry';
import { colors } from '@/lib/theme';
import type { AlvoDenuncia, MotivoDenuncia, ResultadoDenuncia } from '@/types/desafios';

type Props = {
  visible: boolean;
  onClose: () => void;
  alvo: AlvoDenuncia;
  /** Lançamento (`entry`) ou desafio (`cover`). */
  id: string;
  challengeId: string;
  photoPath?: string | null;
  onDenunciado: (r: ResultadoDenuncia) => void;
};

/** Folha "Denunciar": motivo obrigatório e, em "Outro", o que aconteceu. */
export default function DenunciarModal({
  visible,
  onClose,
  alvo,
  id,
  challengeId,
  photoPath,
  onDenunciado,
}: Props) {
  const alert = useAlert();
  const denunciar = useDenunciar(challengeId);

  async function enviar(motivo: MotivoDenuncia, detalhe: string | null) {
    try {
      const resultado = await denunciar.mutateAsync({ alvo, id, motivo, detalhe, photoPath });
      onClose();
      alert.showAlert({
        title: 'Denúncia enviada',
        message: 'Obrigado. Esse conteúdo não aparece mais para você e vai ser revisado.',
        type: 'success',
      });
      onDenunciado(resultado);
    } catch (e) {
      captureError(e, { tela: 'desafio-denunciar' });
      alert.showError(e);
    }
  }

  return (
    <FolhaInferior
      visible={visible}
      // Fechar no meio do envio esconderia o resultado.
      onClose={() => {
        if (!denunciar.isPending) onClose();
      }}
      title="Denunciar"
      subtitle="Por que você está denunciando?"
      testID="denunciar-folha"
      closeTestID="denunciar-fechar"
    >
      {/* O Modal só monta o conteúdo quando abre: cada abertura começa limpa. */}
      <Formulario enviando={denunciar.isPending} onEnviar={enviar} />
    </FolhaInferior>
  );
}

function Formulario({
  enviando,
  onEnviar,
}: {
  enviando: boolean;
  onEnviar: (motivo: MotivoDenuncia, detalhe: string | null) => void;
}) {
  const [motivo, setMotivo] = useState<MotivoDenuncia | null>(null);
  const [texto, setTexto] = useState('');
  // O Modal não acompanha o teclado sozinho: o espaço no fim sobe a folha.
  const teclado = useKeyboardHeight();
  const outro = motivo === 'outro';
  // O texto só vale em "Outro": o que sobrou de uma troca de motivo não é enviado.
  const validacao = validarDenuncia(motivo, outro ? texto : '');

  return (
    <>
      <ScrollView
        style={{ flexShrink: 1 }}
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 8, paddingBottom: 16, gap: 8 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {MOTIVOS_DENUNCIA.map((m) => {
          const ativo = motivo === m.valor;
          return (
            <Pressable
              key={m.valor}
              onPress={() => setMotivo(m.valor)}
              disabled={enviando}
              accessibilityRole="radio"
              accessibilityState={{ checked: ativo }}
              testID={`denunciar-motivo-${m.valor}`}
              className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface-raised px-4 py-3 active:opacity-70"
              style={ativo ? { borderColor: colors.accent } : undefined}
            >
              <View
                className="h-5 w-5 rounded-full border border-border items-center justify-center"
                style={ativo ? { borderColor: colors.accent } : undefined}
              >
                {ativo && <View className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: colors.accent }} />}
              </View>
              <Text className="text-text text-sm font-semibold flex-1">{m.rotulo}</Text>
            </Pressable>
          );
        })}

        {outro && (
          <Input
            label="Conte o que aconteceu"
            value={texto}
            onChangeText={setTexto}
            multiline
            maxLength={DETALHE_DENUNCIA_MAX}
            editable={!enviando}
            hint={`${texto.length}/${DETALHE_DENUNCIA_MAX}`}
            style={{ minHeight: 88, textAlignVertical: 'top' }}
            testID="denunciar-detalhe"
          />
        )}

        <View className="mt-2">
          <Button
            label="Enviar denúncia"
            onPress={() => {
              if (motivo && validacao.ok) onEnviar(motivo, validacao.detalhe);
            }}
            disabled={!validacao.ok}
            loading={enviando}
            testID="denunciar-enviar"
          />
        </View>
      </ScrollView>
      <View style={{ height: teclado }} />
    </>
  );
}
