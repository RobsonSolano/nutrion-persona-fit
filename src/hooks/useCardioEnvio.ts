import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  apagarRascunho,
  contarPendentes,
  listarPendentes,
  marcarFinalizado,
  marcarPendenteEnvio,
  registrarFalha,
} from '@/services/cardioDraft';
import { logCardioActivity } from '@/services/cardio';
import type { PayloadCardioGps } from '@/lib/cardioActivity';
import { ehErroDeRede } from '@/lib/cardioFila';
import { friendlyMessage } from '@/lib/friendlyError';
import { queryClient } from '@/lib/queryClient';
import { queryKeys } from '@/lib/queryKeys';
import { invalidarCardioEPendentes, invalidarPendentesCardio } from './useCardio';
import { useAuth } from './useAuth';

let emAndamento: Promise<void> | null = null;

/** Envia o payload e apaga o rascunho local; quem chama decide o que fazer com a falha. */
async function enviarEApagar(draftId: string, payload: PayloadCardioGps): Promise<void> {
  await logCardioActivity(payload);
  await apagarRascunho(draftId);
}

// O laço roda fora de React (montagem do app e volta ao primeiro plano), por isso usa o singleton.
async function laco(userId: string): Promise<void> {
  let mudou = false;
  let enviou = false;
  try {
    if ((await contarPendentes(userId)) === 0) return;
    const pendentes = await listarPendentes(userId);
    for (const r of pendentes) {
      if (!r.payload) {
        await marcarFinalizado(r.id, r.estado, friendlyMessage('payload ausente'));
        mudou = true;
        continue;
      }
      try {
        await enviarEApagar(r.id, r.payload);
        enviou = true;
      } catch (err) {
        if (ehErroDeRede(err)) {
          await registrarFalha(r.id, friendlyMessage(err));
          break;
        }
        await marcarFinalizado(r.id, r.estado, friendlyMessage(err));
        mudou = true;
      }
    }
  } catch (e) {
    console.warn('[cardio] falha inesperada na fila', e);
  } finally {
    // Uma só invalidação, depois do laço.
    if (enviou) invalidarCardioEPendentes(queryClient, userId);
    else if (mudou) invalidarPendentesCardio(queryClient, userId);
  }
}

/**
 * Envia os cárdios pendentes do usuário. Trava de módulo: chamadas simultâneas
 * recebem a mesma promessa (nunca dois laços; tentativas não contam em dobro).
 * Nunca lança.
 */
export function processarFilaCardio(userId: string): Promise<void> {
  if (emAndamento) return emAndamento;
  emAndamento = laco(userId).finally(() => {
    emAndamento = null;
  });
  return emAndamento;
}

export function useEnviarCardioGps() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [enviando, setEnviando] = useState(false);

  const enviar = useCallback(
    async (draftId: string, payload: PayloadCardioGps): Promise<'enviado' | 'enfileirado'> => {
      setEnviando(true);
      try {
        await enviarEApagar(draftId, payload);
        if (user?.id) invalidarCardioEPendentes(qc, user.id);
        return 'enviado';
      } catch (err) {
        if (ehErroDeRede(err)) {
          await marcarPendenteEnvio(draftId, payload);
          if (user?.id) invalidarPendentesCardio(qc, user.id);
          return 'enfileirado';
        }
        throw err;
      } finally {
        setEnviando(false);
      }
    },
    [qc, user?.id],
  );

  return { enviar, enviando };
}

/** Montar só em app/(tabs)/_layout.tsx. */
export function useCardioFila(): void {
  const { user } = useAuth();
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    void processarFilaCardio(userId);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void processarFilaCardio(userId);
    });
    return () => sub.remove();
  }, [userId]);
}

export function useCardioPendentes() {
  const { user } = useAuth();
  const userId = user?.id;
  return useQuery({
    queryKey: queryKeys.cardioPendentes(userId ?? 'none'),
    queryFn: () => contarPendentes(userId as string),
    enabled: !!userId,
  });
}

/** "Tentar agora": processa a fila do usuário logado, com estado de carregamento. */
export function useTentarEnviarFila() {
  const { user } = useAuth();
  const userId = user?.id;
  const [tentando, setTentando] = useState(false);
  const tentar = useCallback(async () => {
    if (!userId) return;
    setTentando(true);
    try {
      await processarFilaCardio(userId);
    } finally {
      setTentando(false);
    }
  }, [userId]);
  return { tentar, tentando };
}
