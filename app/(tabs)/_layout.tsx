import { Redirect, Tabs, type Href } from 'expo-router';
import { useEffect } from 'react';
import { Home, MessageCircle, Dumbbell, Trophy, User } from 'lucide-react-native';
import { AppState, Platform, Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useUnreadStudentRequests } from '@/hooks/useRequests';
import { useAutoRequestPushPermission } from '@/hooks/useAutoRequestPushPermission';
import { useActiveWorkoutHeartbeat } from '@/hooks/useActiveWorkoutHeartbeat';
import { useCardioFila } from '@/hooks/useCardioEnvio';
import { useAccessGate } from '@/hooks/useAccessGate';
import { useDesafiosLiberado } from '@/hooks/useDesafiosLiberado';
import { pendentesAcessivel } from '@/lib/desafioTextos';
import { useDesafiosBadge } from '@/hooks/useMeusDesafios';
import { abaDesafiosVisivel } from '@/lib/desafiosLiberacao';
import { queryKeys } from '@/lib/queryKeys';
import { PendingWorkoutModal } from '@/components/workout/PendingWorkoutModal';
import CardioRecuperacaoModal from '@/components/cardio/CardioRecuperacaoModal';
import EnrollmentOutcomeGate from '@/components/coach/EnrollmentOutcomeGate';
import { StudentAnnouncementGate } from '@/components/AnnouncementGate';
import { useUiStore } from '@/stores/useUiStore';
import { colors } from '@/lib/theme';

export default function TabsLayout() {
  const { isAuthenticated, isBootstrapping } = useAuth();
  const profileQ = useProfile();
  const isPromotingProfessor = useUiStore((s) => s.isPromotingProfessor);
  const unreadQ = useUnreadStudentRequests();
  const insets = useSafeAreaInsets();
  const isStudent = profileQ.data?.role === 'aluno';
  const gate = useAccessGate();
  const unreadCount = isStudent ? unreadQ.data ?? 0 : 0;

  useAutoRequestPushPermission();
  useActiveWorkoutHeartbeat();
  useCardioFila();

  // Aba Desafios (DS-01..03): só com a flag respondendo true; sem piscar.
  const qc = useQueryClient();
  const userId = useAuth().user?.id;
  const desafiosVisivel = abaDesafiosVisivel({
    liberado: useDesafiosLiberado(),
    role: profileQ.data?.role,
  });
  const desafiosBadge = useDesafiosBadge();

  // Selo: refaz a consulta quando o app volta para active.
  useEffect(() => {
    if (!userId) return;
    // A montagem do useDesafiosBadge já busca; aqui só ao voltar para active.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void qc.invalidateQueries({ queryKey: queryKeys.desafiosBadge(userId) });
      }
    });
    return () => sub.remove();
  }, [qc, userId]);

  if (isBootstrapping) return null;
  // Trava redirects enquanto signup-professor está em curso (evita
  // ver onboarding piscar antes da promoção a role=professor).
  if (isPromotingProfessor) return null;
  if (!isAuthenticated) return <Redirect href="/(auth)/login" />;

  // Gate do onboarding: espera o profile carregar pra evitar flicker das tabs.
  if (profileQ.isLoading) return null;

  // Professor não usa as tabs do app — vai pra área do professor.
  if (profileQ.data?.role === 'professor') {
    return <Redirect href={'/(coach)' as Href} />;
  }

  // Gate de acesso: falta de pagamento (/blocked) ou aluno suspenso (/suspended).
  // Aluno espera a checagem (bloqueio total); os demais abrem na hora e só são
  // redirecionados se o servidor confirmar.
  if (isStudent && gate.isChecking) return null;
  if (gate.route) return <Redirect href={gate.route as Href} />;

  if (
    profileQ.data &&
    !profileQ.data.onboarding_completed_at &&
    !profileQ.data.onboarding_skipped_at
  ) {
    return <Redirect href={'/onboarding' as Href} />;
  }

  const baseHeight = 78;
  const tabBarHeight = baseHeight + insets.bottom;

  return (
    <>
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          position: 'absolute',
          backgroundColor: Platform.OS === 'android'
            ? 'rgba(7,8,11,0.94)'
            : 'transparent',
          borderTopWidth: 1,
          borderTopColor: colors.border,
          height: tabBarHeight,
          paddingTop: 12,
          paddingBottom: insets.bottom > 0 ? insets.bottom : 14,
          elevation: 0,
        },
        tabBarItemStyle: {
          paddingVertical: 4,
        },
        tabBarBackground:
          Platform.OS === 'ios'
            ? () => (
                <BlurView
                  intensity={60}
                  tint="dark"
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                  }}
                />
              )
            : undefined,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          letterSpacing: 0.5,
          textTransform: 'uppercase',
          marginTop: 2,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon focused={focused}>
              <Home color={color} size={22} strokeWidth={focused ? 2.5 : 2} />
            </TabIcon>
          ),
        }}
      />
      <Tabs.Screen
        name="chat"
        options={{
          title: 'Chat',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon focused={focused}>
              <MessageCircle color={color} size={22} strokeWidth={focused ? 2.5 : 2} />
            </TabIcon>
          ),
        }}
      />
      <Tabs.Screen
        name="treino"
        options={{
          title: 'Treino',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon focused={focused}>
              <Dumbbell color={color} size={22} strokeWidth={focused ? 2.5 : 2} />
            </TabIcon>
          ),
        }}
      />
      <Tabs.Screen
        name="desafios"
        options={{
          title: 'Desafios',
          href: desafiosVisivel ? undefined : null,
          // Uma linha só, encolhendo se faltar espaço (360 dp), sem quebrar.
          tabBarLabel: ({ color, children }) => (
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              style={{
                color,
                fontSize: 11,
                fontWeight: '600',
                letterSpacing: 0.5,
                textTransform: 'uppercase',
                marginTop: 2,
              }}
            >
              {children}
            </Text>
          ),
          tabBarAccessibilityLabel:
            desafiosBadge > 0 ? `Desafios, ${pendentesAcessivel(desafiosBadge)}` : 'Desafios',
          tabBarBadge: desafiosBadge > 0 ? desafiosBadge : undefined,
          tabBarBadgeStyle: {
            backgroundColor: colors.accent,
            color: colors.textInverse,
            fontSize: 10,
            fontWeight: '700',
            minWidth: 18,
            height: 18,
            lineHeight: 16,
          },
          tabBarIcon: ({ color, focused }) => (
            <TabIcon focused={focused}>
              <Trophy color={color} size={22} strokeWidth={focused ? 2.5 : 2} />
            </TabIcon>
          ),
        }}
      />
      <Tabs.Screen
        name="perfil"
        options={{
          title: 'Perfil',
          tabBarBadge: unreadCount > 0 ? unreadCount : undefined,
          tabBarBadgeStyle: {
            backgroundColor: colors.accent,
            color: colors.textInverse,
            fontSize: 10,
            fontWeight: '700',
            minWidth: 18,
            height: 18,
            lineHeight: 16,
          },
          tabBarIcon: ({ color, focused }) => (
            <TabIcon focused={focused}>
              <User color={color} size={22} strokeWidth={focused ? 2.5 : 2} />
            </TabIcon>
          ),
        }}
      />
    </Tabs>
    <PendingWorkoutModal />
    <CardioRecuperacaoModal />
    <EnrollmentOutcomeGate />
    <StudentAnnouncementGate />
    </>
  );
}

function TabIcon({
  focused,
  children,
}: {
  focused: boolean;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        width: 48,
        height: 32,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: focused ? 'rgba(57,255,20,0.12)' : 'transparent',
      }}
    >
      {children}
    </View>
  );
}
