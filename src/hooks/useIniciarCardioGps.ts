import { useCallback } from 'react';
import { Alert } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useActiveWorkout } from '@/hooks/useActiveWorkout';
import { gpsEmAndamento, useCardioGpsStore } from '@/stores/useCardioGpsStore';
import { statusPermissaoLocalizacao } from '@/services/cardioPermissao';
import { decidirInicioGps } from '@/lib/cardioInicio';
import type { CardioActivityType } from '@/lib/cardioActivity';

/** Toque em "Iniciar com GPS": decide entre voltar, avisar, explicar ou iniciar. */
export function useIniciarCardioGps() {
  const router = useRouter();
  const { active } = useActiveWorkout();
  const gpsAtivo = useCardioGpsStore(gpsEmAndamento);

  const iniciar = useCallback(
    async (tipo: CardioActivityType) => {
      const { estado } = await statusPermissaoLocalizacao();
      const decisao = decidirInicioGps({
        gpsAtivo,
        musculacaoAtiva: !!active,
        permissao: estado,
      });
      switch (decisao) {
        case 'abrir_gps_ativo':
          router.push('/cardio/ativo' as Href);
          return;
        case 'bloquear_musculacao':
          Alert.alert(
            'Treino em andamento',
            'Finalize ou descarte o treino de musculação antes de iniciar um cárdio com GPS.',
            [
              { text: 'Cancelar', style: 'cancel' },
              {
                text: 'Ver treino',
                onPress: () => router.push('/treino-ativo' as Href),
              },
            ],
          );
          return;
        case 'iniciar':
          router.push(`/cardio/ativo?tipo=${tipo}` as Href);
          return;
        case 'pedir_permissao':
          router.push(`/cardio/permissao?tipo=${tipo}` as Href);
          return;
      }
    },
    [gpsAtivo, active, router],
  );

  return { iniciar };
}
