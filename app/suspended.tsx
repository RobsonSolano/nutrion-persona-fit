import { Redirect, type Href } from 'expo-router';
import { Ban } from 'lucide-react-native';
import { useAuth } from '@/hooks/useAuth';
import { AccessGateScreen } from '@/components/AccessGateScreen';
import { Button } from '@/components/ui';

/**
 * Bloqueio total do aluno suspenso. Exibido quando my_access_gate responde
 * 'suspended' (layout das tabs ou push). Sem acesso a treino/histórico:
 * o professor precisa reativar (ou fazer upgrade). Única saída é sair.
 */
export default function SuspendedScreen() {
  const { logout, isAuthenticated } = useAuth();

  // Ao tocar "Sair", logout() zera a sessão — mas esta rota é solta (fora do
  // SplashGate/tabs), então precisa redirecionar reativamente pro login;
  // senão o usuário fica preso até reabrir o app.
  if (!isAuthenticated) return <Redirect href={'/(auth)/login' as Href} />;

  return (
    <AccessGateScreen
      icon={Ban}
      title="Acesso suspenso"
      paragraphs={[
        'Seu professor atingiu o limite de alunos do plano dele. Seu treino e seus dados estão guardados — nada foi perdido.',
        'Entre em contato com seu personal/professor pra liberar seu acesso.',
      ]}
    >
      <Button label="Sair" onPress={() => void logout()} variant="secondary" size="lg" />
    </AccessGateScreen>
  );
}
