import { View } from 'react-native';
import { Redirect, type Href } from 'expo-router';
import { Lock } from 'lucide-react-native';
import { useAuth } from '@/hooks/useAuth';
import { useAccessGate } from '@/hooks/useAccessGate';
import { AccessGateScreen } from '@/components/AccessGateScreen';
import { Button } from '@/components/ui';
import { ACCESS_BLOCK_COPY } from '@/lib/accessGate';

/**
 * Bloqueio por falta de pagamento (access_blocks). Professor bloqueado vê o
 * motivo; aluno dele só é orientado a procurar o professor. Nada é apagado:
 * quando o painel desbloqueia, "Tentar novamente" (ou reabrir o app) devolve
 * o acesso normal.
 */
export default function BlockedScreen() {
  const { logout, isAuthenticated } = useAuth();
  const gate = useAccessGate();

  // Rota solta (fora dos layouts): sem sessão, volta pro login.
  if (!isAuthenticated) return <Redirect href={'/(auth)/login' as Href} />;
  if (gate.isChecking) return null;
  // Desbloqueado: segue o fluxo normal (ou a suspensão, se for o caso).
  if (gate.kind !== 'payment' && gate.kind !== 'coach') {
    return <Redirect href={(gate.route ?? '/') as Href} />;
  }

  const copy = ACCESS_BLOCK_COPY[gate.kind];

  return (
    <AccessGateScreen icon={Lock} title={copy.title} paragraphs={[copy.body]}>
      <View className="gap-3">
        <Button
          label="Tentar novamente"
          onPress={() => void gate.recheck()}
          loading={gate.isRechecking}
          size="lg"
        />
        <Button label="Sair" onPress={() => void logout()} variant="secondary" size="lg" />
      </View>
    </AccessGateScreen>
  );
}
