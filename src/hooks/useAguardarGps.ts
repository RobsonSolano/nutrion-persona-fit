import { useEffect, useState } from 'react';
import * as Location from 'expo-location';
import { deLocationObject } from '@/services/cardioTracking';
import type { LeituraGps } from '@/lib/cardioSessao';

/**
 * Enquanto `ativo`, observa a posição (só em primeiro plano) para mostrar a precisão do GPS
 * antes de a gravação começar. Remove a inscrição ao sair do modo ou desmontar.
 */
export function useAguardarGps(ativo: boolean): LeituraGps | null {
  const [leitura, setLeitura] = useState<LeituraGps | null>(null);

  useEffect(() => {
    if (!ativo) return;
    let cancelado = false;
    let sub: Location.LocationSubscription | null = null;

    Location.watchPositionAsync(
      { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 },
      (loc) => {
        if (!cancelado) setLeitura(deLocationObject(loc));
      },
    )
      .then((s) => {
        if (cancelado) s.remove();
        else sub = s;
      })
      .catch(() => {
        // Sem sinal/permissão: o selo fica em "GPS procurando" e dá para começar assim mesmo.
      });

    return () => {
      cancelado = true;
      sub?.remove();
      setLeitura(null);
    };
  }, [ativo]);

  return leitura;
}
