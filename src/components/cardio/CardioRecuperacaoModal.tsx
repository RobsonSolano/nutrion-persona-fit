import { Modal, Text, View } from 'react-native';
import { Save, Trash2 } from 'lucide-react-native';
import { Button, Card } from '@/components/ui';
import { colors } from '@/lib/theme';
import { useAppUpdate } from '@/hooks/useAppUpdate';
import { useCardioRecuperacao } from '@/hooks/useCardioRecuperacao';

/**
 * Recuperação do cárdio GPS ao reabrir o app (CA-12): continuar, finalizar e salvar ou descartar.
 * Montar uma vez num layout autenticado alto, ao lado do PendingWorkoutModal.
 */
export default function CardioRecuperacaoModal() {
  const { dados, continuar, finalizarESalvar, verResumo, descartar } = useCardioRecuperacao();
  const { blocked } = useAppUpdate();

  // Bloqueio de versão vem primeiro.
  if (!dados || blocked) return null;

  const aberto = dados.modo === 'aberto';

  return (
    <Modal transparent animationType="fade" visible>
      <View className="flex-1 items-center justify-center bg-black/70 px-6">
        <Card padding="lg">
          <Text className="text-text text-lg font-bold mb-1" testID="cardio-recuperar-titulo">
            {aberto ? `${dados.rotulo} não finalizada` : `${dados.rotulo} não salva`}
          </Text>
          <Text className="text-accent text-[13px] font-semibold mb-3">{dados.resumo}</Text>
          <Text className="text-text-dim text-[13px] mb-4 leading-relaxed">
            {aberto
              ? 'O app foi fechado durante a atividade e o rastreio parou. Os pontos até ali estão salvos no aparelho.'
              : 'Você terminou esta atividade, mas ela ainda não foi salva.'}
            {!aberto && dados.ultimoErro ? `\n\n${dados.ultimoErro}` : ''}
          </Text>

          <View className="gap-2">
            {aberto ? (
              <>
                <Button
                  label="Continuar"
                  onPress={() => void continuar()}
                  testID="cardio-recuperar-continuar"
                />
                <Button
                  label="Finalizar e salvar"
                  onPress={() => void finalizarESalvar()}
                  variant="secondary"
                  icon={<Save size={16} color={colors.text} />}
                  testID="cardio-recuperar-salvar"
                />
              </>
            ) : (
              <Button
                label="Ver resumo e salvar"
                onPress={verResumo}
                icon={<Save size={18} color={colors.textInverse} />}
                testID="cardio-recuperar-resumo"
              />
            )}
            <Button
              label="Descartar"
              onPress={descartar}
              variant="ghost"
              icon={<Trash2 size={16} color={colors.danger} />}
              testID="cardio-recuperar-descartar"
            />
          </View>
        </Card>
      </View>
    </Modal>
  );
}
