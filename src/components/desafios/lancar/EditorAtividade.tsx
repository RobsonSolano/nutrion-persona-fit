import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Button, FolhaInferior, Input } from '@/components/ui';
import SeletorAtividade from '@/components/desafios/lancar/SeletorAtividade';
import { useKeyboardHeight } from '@/hooks/useKeyboardHeight';
import { novoUuidV4 } from '@/lib/cardioActivity';
import { NOME_OUTRO_MAX, ehOutro } from '@/lib/challengeLancamento';
import {
  camposAceitos,
  camposDaAtividade,
  montarRascunho,
  type CamposAtividade,
} from '@/lib/desafioAtividadeForm';
import type { AtividadeRascunho } from '@/lib/desafioCheckin';
import { NOTA_OUTRO_PADRAO } from '@/lib/desafioResumoPontuacao';
import type { AtividadeCatalogo } from '@/types/desafios';

type Props = {
  visivel: boolean;
  catalogo: AtividadeCatalogo[];
  /** Chaves das 3 atividades mais lançadas por mim. */
  favoritos: string[];
  /** Outro só aparece se o desafio aceita. */
  allowOther: boolean;
  /** null = atividade nova. */
  valorInicial: AtividadeRascunho | null;
  /** Hora sugerida para atividade nova, em minutos desde 00:00. */
  horaPadraoMin: number;
  notaOutro?: string;
  onSalvar: (a: AtividadeRascunho) => void;
  onRemover?: () => void;
  onFechar: () => void;
};

/** Folha que adiciona ou edita uma atividade do lançamento. */
export default function EditorAtividade({ visivel, onFechar, ...props }: Props) {
  return (
    <FolhaInferior
      visible={visivel}
      onClose={onFechar}
      title={props.valorInicial ? 'Editar atividade' : 'Atividade'}
      testID="atividade-editor"
      closeTestID="atividade-fechar"
    >
      {/* O Modal só monta o conteúdo quando abre: cada abertura começa do `valorInicial`. */}
      <Formulario {...props} />
    </FolhaInferior>
  );
}

function Formulario({
  catalogo,
  favoritos,
  allowOther,
  valorInicial,
  horaPadraoMin,
  notaOutro,
  onSalvar,
  onRemover,
}: Omit<Props, 'visivel' | 'onFechar'>) {
  const [campos, setCampos] = useState(() => camposDaAtividade(valorInicial, horaPadraoMin));
  const [tentou, setTentou] = useState(false);
  // O Modal não acompanha o teclado sozinho: o espaço no fim sobe a folha.
  const teclado = useKeyboardHeight();

  const { atividade } = campos;
  const outro = !!atividade && ehOutro(atividade);
  const aceitos = atividade ? camposAceitos(atividade) : { km: false, calorias: true };

  // Depois da primeira tentativa de salvar, o erro acompanha a digitação.
  const resultado = montarRascunho(campos, { uid: valorInicial?.uid ?? '', allowOther });
  const falha = tentou && !resultado.ok ? resultado : null;

  function mudar(p: Partial<CamposAtividade>) {
    setCampos((c) => ({ ...c, ...p }));
  }

  function salvar() {
    setTentou(true);
    if (!resultado.ok) return;
    onSalvar({ ...resultado.rascunho, uid: valorInicial?.uid ?? novoUuidV4() });
  }

  return (
    <>
      <ScrollView
        style={{ flexShrink: 1 }}
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 8, paddingBottom: 16, gap: 16 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <SeletorAtividade
          catalogo={catalogo}
          favoritos={favoritos}
          allowOther={allowOther}
          valor={atividade}
          onChange={(a) => mudar({ atividade: a })}
        />

        {outro && (
          <Input
            label="Qual atividade você fez?"
            value={campos.nomeOutro}
            onChangeText={(nomeOutro) => mudar({ nomeOutro })}
            placeholder="Ex.: Stand up paddle"
            maxLength={NOME_OUTRO_MAX}
            testID="atividade-nome-outro"
          />
        )}

        <Input
          label="Hora de início"
          value={campos.hora}
          onChangeText={(hora) => mudar({ hora })}
          placeholder="07:30"
          keyboardType="numbers-and-punctuation"
          maxLength={5}
          testID="atividade-hora"
        />

        <View>
          <Text className="text-text-dim text-xs uppercase tracking-widest mb-2">Duração</Text>
          <View className="flex-row gap-3">
            <View className="flex-1">
              <Input
                value={campos.horas}
                onChangeText={(horas) => mudar({ horas })}
                placeholder="0"
                keyboardType="number-pad"
                maxLength={1}
                rightAccessory={<Text className="text-text-muted text-sm">Horas</Text>}
                accessibilityLabel="Horas"
                testID="atividade-horas"
              />
            </View>
            <View className="flex-1">
              <Input
                value={campos.minutos}
                onChangeText={(minutos) => mudar({ minutos })}
                placeholder="0"
                keyboardType="number-pad"
                maxLength={2}
                rightAccessory={<Text className="text-text-muted text-sm">Minutos</Text>}
                accessibilityLabel="Minutos"
                testID="atividade-minutos"
              />
            </View>
          </View>
        </View>

        {(aceitos.km || aceitos.calorias) && (
          <View className="flex-row gap-3">
            {aceitos.km && (
              <View className="flex-1">
                <Input
                  label="Km"
                  value={campos.km}
                  onChangeText={(km) => mudar({ km })}
                  placeholder="Opcional"
                  keyboardType="decimal-pad"
                  testID="atividade-km"
                />
              </View>
            )}
            {aceitos.calorias && (
              <View className="flex-1">
                <Input
                  label="Calorias"
                  value={campos.calorias}
                  onChangeText={(calorias) => mudar({ calorias })}
                  placeholder="Opcional"
                  keyboardType="number-pad"
                  maxLength={4}
                  testID="atividade-calorias"
                />
              </View>
            )}
          </View>
        )}

        {outro && (
          <Text className="text-text-muted text-xs" testID="atividade-outro-nota">
            {notaOutro ?? NOTA_OUTRO_PADRAO}
          </Text>
        )}

        {falha && (
          <Text className="text-danger text-sm" testID="atividade-erro">
            {falha.erro}
          </Text>
        )}

        <View className="gap-2">
          <Button label="Salvar atividade" onPress={salvar} testID="atividade-salvar" />
          {valorInicial && onRemover && (
            <Button label="Remover" variant="danger" onPress={onRemover} testID="atividade-remover" />
          )}
        </View>
      </ScrollView>
      <View style={{ height: teclado }} />
    </>
  );
}
