import '../global.css';
import 'react-native-url-polyfill/auto';
import '@/tasks/cardioLocationTask';

import { LogBox } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import UpdateGate from '@/components/UpdateGate';
import { useAppUpdate } from '@/hooks/useAppUpdate';

// O DraggableFlatList em RoutinesReorderList vive dentro de um
// ScrollView vertical (PlanoTab) com altura fixa propositalmente — não
// virtualiza. RN avisa que isso *pode* quebrar windowing; no caso de
// uso (≤10 rotinas/aluno) não há impacto. Suprimimos só esse aviso.
LogBox.ignoreLogs([
  'VirtualizedLists should never be nested inside plain ScrollViews',
]);
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '@/lib/queryClient';
import { useEffect } from 'react';
import { useAuthBootstrap } from '@/hooks/useAuth';
import { useNotificationRouter } from '@/hooks/useNotificationRouter';
import { useOtaUpdate } from '@/hooks/useOtaUpdate';
import { useSessionStore } from '@/stores/useSessionStore';
import { initSentry, Sentry, setSentryUser } from '@/lib/sentry';
import {
  configurePushHandler,
  ensureAndroidChannel,
} from '@/services/pushNotifications';
import { GlobalAlertProvider } from '@/components/GlobalAlertProvider';
import { ConfirmModal } from '@/components/ui';
import OtaReleaseNotes from '@/components/OtaReleaseNotes';
import { getOtaModalMessage } from '@/lib/otaReleaseNotes';
import { Sparkles } from 'lucide-react-native';
import { colors } from '@/lib/theme';

initSentry();
configurePushHandler();

function Providers({ children }: { children: React.ReactNode }) {
  useAuthBootstrap();
  useNotificationRouter();
  const userId = useSessionStore((s) => s.user?.id ?? null);
  const ota = useOtaUpdate();
  // Binário abaixo da mínima: o OTA não resolve — só a loja ([MOD]-01).
  const bloqueado = useAppUpdate().blocked;

  useEffect(() => {
    setSentryUser(userId);
  }, [userId]);

  // Setup do canal Android — idempotente, roda uma vez no startup.
  useEffect(() => {
    void ensureAndroidChannel();
  }, []);

  return (
    <>
      {children}
      <UpdateGate />
      <ConfirmModal
        visible={ota.isReady && !bloqueado}
        onClose={ota.dismiss}
        title="Atualização disponível"
        message={getOtaModalMessage(ota.releaseNotes)}
        content={
          ota.releaseNotes && <OtaReleaseNotes notes={ota.releaseNotes} />
        }
        icon={<Sparkles size={26} color={colors.accent} />}
        dismissable={!ota.isApplying}
        actions={[
          {
            label: 'Atualizar agora',
            variant: 'primary',
            onPress: ota.apply,
            loading: ota.isApplying,
          },
          {
            label: 'Mais tarde',
            variant: 'ghost',
            onPress: ota.dismiss,
            disabled: ota.isApplying,
          },
        ]}
      />
    </>
  );
}

// Telas abertas como modal. Declarar a apresentação aqui, e não com <Stack.Screen>
// dentro da própria tela: trocar para modal depois de montada derrubava o app no iOS
// (crash nativo ao abrir Editar perfil) e deixava modais sem reagir depois de salvar.
const MODAL_OPTIONS = { presentation: 'modal', animation: 'slide_from_bottom' } as const;

function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={queryClient}>
        <SafeAreaProvider>
          <StatusBar style="light" />
          <GlobalAlertProvider>
            <Providers>
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: '#000000' },
                  animation: 'fade',
                }}
              >
                <Stack.Screen name="editar-perfil" options={MODAL_OPTIONS} />
                <Stack.Screen name="paywall" options={MODAL_OPTIONS} />
                <Stack.Screen name="log" options={MODAL_OPTIONS} />
                <Stack.Screen name="sanity-check" options={MODAL_OPTIONS} />
                <Stack.Screen name="rotina/nova" options={MODAL_OPTIONS} />
                <Stack.Screen name="cardio/manual" options={MODAL_OPTIONS} />
                <Stack.Screen name="desafio/[id]/lancar" options={MODAL_OPTIONS} />
                <Stack.Screen name="cardio/ativo" options={{ gestureEnabled: false }} />
                <Stack.Screen name="cardio/resumo" options={{ gestureEnabled: false }} />
              </Stack>
            </Providers>
          </GlobalAlertProvider>
        </SafeAreaProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

// Wrap exportado pelo Sentry: captura erros não tratados e adiciona
// instrumentação automática de navegação. No-op quando initSentry é no-op.
export default Sentry.wrap(RootLayout);
