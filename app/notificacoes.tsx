import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { ArrowLeft, Bell, Check } from 'lucide-react-native';
import { Card, Screen } from '@/components/ui';
import {
  useSetPushEnabled,
  usePushPreferences,
} from '@/hooks/usePushPreferences';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { colors } from '@/lib/theme';
import { useDesafiosLiberado } from '@/hooks/useDesafiosLiberado';
import { abaDesafiosVisivel } from '@/lib/desafiosLiberacao';
import type { PushType } from '@/types/database';
import { friendlyMessage } from '@/lib/friendlyError';

type PushTypeMeta = {
  type: PushType;
  label: string;
  description: string;
  audience: 'aluno' | 'coach' | 'todos';
};

const ITEMS: PushTypeMeta[] = [
  {
    type: 'inactivity_reminder',
    label: 'Lembretes de inatividade',
    description: 'Quando você fica alguns dias sem registrar nada.',
    audience: 'todos',
  },
  {
    type: 'streak_celebration',
    label: 'Marcos de constância',
    description: 'Parabéns por sequências (3, 7, 14, 30, 60, 100 dias).',
    audience: 'todos',
  },
  {
    type: 'daily_workout_reminder',
    label: 'Lembrete do treino do dia',
    description: 'Toque pela manhã com o treino programado.',
    audience: 'aluno',
  },
  {
    type: 'water_reminder',
    label: 'Lembrete de água',
    description: 'Aviso no fim do dia se a meta de água ainda está longe.',
    audience: 'todos',
  },
  {
    type: 'protein_reminder',
    label: 'Lembrete de proteína',
    description: 'Aviso no fim do dia se a meta de proteína ainda está longe.',
    audience: 'todos',
  },
  {
    type: 'daily_workout_check',
    label: 'Cobrança de treino',
    description:
      'À noite, em dias que você costuma treinar, lembra se ainda não treinou.',
    audience: 'todos',
  },
  {
    type: 'streak_warning',
    label: 'Aviso de sequência',
    description:
      'Se você está em uma sequência e ainda não registrou hoje, recebe um lembrete à noite.',
    audience: 'todos',
  },
  {
    type: 'weekly_summary',
    label: 'Resumo semanal',
    description: 'Domingo à noite, com balanço da semana.',
    audience: 'todos',
  },
  {
    type: 'coach_plan_update',
    label: 'Atualização de plano pelo coach',
    description: 'Quando seu professor atualiza seu treino ou dieta.',
    audience: 'aluno',
  },
  {
    type: 'goal_achieved',
    label: 'Meta atingida',
    description: 'Quando você bate um marco do seu objetivo.',
    audience: 'todos',
  },
  {
    type: 'coach_adherence_alert',
    label: 'Alerta de aluno sumido',
    description: 'Avisa quando um aluno seu para de registrar.',
    audience: 'coach',
  },
];

const TIPOS_DESAFIOS: PushType[] = [
  'challenge_join_request',
  'challenge_join_approved',
  'challenge_content_reported',
];

export default function NotificacoesScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const profileQ = useProfile();
  const role = profileQ.data?.role ?? null;
  const prefs = usePushPreferences(userId);
  const setM = useSetPushEnabled(userId);
  const mostrarDesafios = abaDesafiosVisivel({ liberado: useDesafiosLiberado(), role });
  const desafiosLigado = TIPOS_DESAFIOS.every((t) => prefs.isEnabled(t));

  const visibleItems = ITEMS.filter((it) => {
    if (it.audience === 'todos') return true;
    if (it.audience === 'aluno') return role === 'aluno' || role === 'comum';
    if (it.audience === 'coach') return role === 'professor';
    return true;
  });

  async function toggle(type: PushType, current: boolean) {
    try {
      await setM.mutateAsync({ type, enabled: !current });
    } catch (err) {
      Alert.alert(
        'Não consegui salvar',
        friendlyMessage(err),
      );
    }
  }

  async function toggleDesafios() {
    try {
      // Os tipos andam juntos: liga/desliga todos.
      await Promise.all(
        TIPOS_DESAFIOS.map((type) => setM.mutateAsync({ type, enabled: !desafiosLigado })),
      );
    } catch (err) {
      Alert.alert('Não consegui salvar', friendlyMessage(err));
    }
  }

  return (
    <>
      <Stack.Screen
        options={{ headerShown: false, animation: 'slide_from_right' }}
      />
      <Screen variant="hero" edges={['top', 'bottom']}>
        <View className="flex-row items-center justify-between px-5 py-3 border-b border-border-subtle">
          <Pressable
            onPress={() => router.back()}
            hitSlop={12}
            className="h-10 w-10 rounded-2xl bg-surface-raised border border-border items-center justify-center active:opacity-70"
          >
            <ArrowLeft size={18} color={colors.textDim} />
          </Pressable>
          <Text className="text-text font-semibold">Notificações</Text>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView
          contentContainerStyle={{
            padding: 20,
            gap: 12,
            paddingBottom: 60,
          }}
          showsVerticalScrollIndicator={false}
        >
          <Card padding="md">
            <View className="flex-row items-center gap-2 mb-2">
              <Bell size={14} color={colors.accent} />
              <Text className="text-text-dim text-[11px] uppercase tracking-widest">
                Suas preferências
              </Text>
            </View>
            <Text className="text-text-muted text-xs leading-relaxed">
              Escolha quais avisos você quer receber. A gente nunca envia
              entre 22h e 7h, exceto avisos críticos do seu coach.
            </Text>
          </Card>

          {visibleItems.map((item) => (
            <ItemNotificacao
              key={item.type}
              titulo={item.label}
              descricao={item.description}
              ligado={prefs.isEnabled(item.type)}
              disabled={setM.isPending}
              onPress={() => toggle(item.type, prefs.isEnabled(item.type))}
            />
          ))}

          {mostrarDesafios && (
            <ItemNotificacao
              testID="notificacoes-desafios"
              titulo="Desafios"
              descricao="Pedidos para entrar e denúncias nos desafios que você organiza, e aprovação dos seus pedidos."
              ligado={desafiosLigado}
              disabled={setM.isPending}
              onPress={toggleDesafios}
            />
          )}
        </ScrollView>
      </Screen>
    </>
  );
}

function ItemNotificacao({
  titulo,
  descricao,
  ligado,
  disabled,
  onPress,
  testID,
}: {
  titulo: string;
  descricao: string;
  ligado: boolean;
  disabled: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      className={`rounded-2xl border p-4 ${
        ligado ? 'bg-surface border-border' : 'bg-surface-muted border-border'
      } active:opacity-80`}
    >
      <View className="flex-row items-center justify-between">
        <View style={{ flex: 1, paddingRight: 12 }}>
          <Text className="text-text font-semibold">{titulo}</Text>
          <Text className="text-text-muted text-xs mt-1 leading-relaxed">{descricao}</Text>
        </View>
        <Toggle enabled={ligado} />
      </View>
    </Pressable>
  );
}

function Toggle({ enabled }: { enabled: boolean }) {
  return (
    <View
      className={`rounded-full border ${
        enabled
          ? 'bg-accent border-accent'
          : 'bg-surface-muted border-border-strong'
      }`}
      style={{ width: 44, height: 26, padding: 2, justifyContent: 'center' }}
    >
      <View
        className={`rounded-full ${
          enabled ? 'bg-bg-deep self-end' : 'bg-text-muted self-start'
        }`}
        style={{ width: 20, height: 20, alignItems: 'center', justifyContent: 'center' }}
      >
        {enabled ? <Check size={12} color={colors.accent} /> : null}
      </View>
    </View>
  );
}
