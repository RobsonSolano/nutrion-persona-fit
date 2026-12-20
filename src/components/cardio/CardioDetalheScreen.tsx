import { ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, Screen } from '@/components/ui';
import { rotuloModalidade } from '@/lib/cardioActivity';
import CardioDetailView from './CardioDetailView';
import CardioTelaHeader from './CardioTelaHeader';
import { CardioCarregando, CardioErro, CardioVazio } from './CardioEstados';
import type { CardioExibivel } from './types';

type Props = {
  cardio: CardioExibivel | null;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
  /** Só o dono passa estes dois; sem `onDelete` a tela é somente leitura. */
  onDelete?: () => void;
  deleting?: boolean;
  /** Só o dono passa: abre a tela de compartilhar imagem. */
  onCompartilhar?: () => void;
  testIDPrefix: string;
};

/** Tela de detalhe do cárdio: usada pelo dono (com Excluir) e pelo professor (leitura). */
export default function CardioDetalheScreen({
  cardio,
  isLoading,
  isError,
  error,
  onRetry,
  onDelete,
  deleting,
  onCompartilhar,
  testIDPrefix,
}: Props) {
  const router = useRouter();
  return (
    <Screen variant="hero" edges={['top', 'bottom']}>
      <CardioTelaHeader
        titulo={cardio ? rotuloModalidade(cardio.activity_type) : 'Cárdio'}
        voltarTestID={`${testIDPrefix}-voltar`}
      />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: 80 }}
        showsVerticalScrollIndicator={false}
        testID={testIDPrefix}
      >
        {isLoading ? (
          <CardioCarregando testID={`${testIDPrefix}-carregando`} />
        ) : isError ? (
          <CardioErro erro={error} onRetry={onRetry} testID={`${testIDPrefix}-erro`} />
        ) : !cardio ? (
          <CardioVazio
            titulo="Cárdio não encontrado"
            texto="Ele pode ter sido excluído ou você não tem acesso."
            testID={`${testIDPrefix}-nao-encontrado`}
          >
            <Button label="Voltar" variant="secondary" onPress={() => router.back()} />
          </CardioVazio>
        ) : (
          <CardioDetailView
            cardio={cardio}
            onDelete={onDelete}
            onCompartilhar={onCompartilhar}
            deleting={deleting}
          />
        )}
      </ScrollView>
    </Screen>
  );
}
