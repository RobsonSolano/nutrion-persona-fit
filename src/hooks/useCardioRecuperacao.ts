import { useCallback, useEffect, useState } from 'react';
import { Alert, AppState } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useAuth } from '@/hooks/useAuth';
import { useAlert } from '@/components/GlobalAlertProvider';
import { rotuloModalidade } from '@/lib/cardioActivity';
import { decidirRecuperacao, resumoRascunho } from '@/lib/cardioRecuperacao';
import { captureError } from '@/lib/sentry';
import { pararRastreio } from '@/services/cardioTracking';
import { useCardioGpsStore } from '@/stores/useCardioGpsStore';

export type DadosRecuperacao = {
  modo: 'aberto' | 'finalizado';
  rotulo: string;
  resumo: string;
  ultimoErro: string | null;
};

// Uma decisão por processo e por usuário (o layout pode remontar sem perguntar de novo).
let decididoPara: string | null = null;

const ROTA_ATIVO = '/cardio/ativo' as Href;
const ROTA_RESUMO = '/cardio/resumo' as Href;

const AVISO_RETOMADO = { title: 'Rastreio retomado num segmento novo', type: 'info' as const };

/**
 * Cold start: decide o que fazer com o rascunho de cárdio GPS deixado no aparelho (CA-12).
 * Decide por "processo novo + rascunho aberto + ultimoVivoEm velho", nunca por "rastreio ativo"
 * (o expo-task-manager religa a task sozinho depois de um kill). Montar uma vez, no modal.
 */
export function useCardioRecuperacao() {
  const { user } = useAuth();
  const userId = user?.id;
  const router = useRouter();
  const alert = useAlert();
  const [dados, setDados] = useState<DadosRecuperacao | null>(null);

  const retomar = useCallback(async () => {
    await useCardioGpsStore.getState().continuarAposQueda();
    router.push(ROTA_ATIVO);
    alert.showAlert(AVISO_RETOMADO);
  }, [alert, router]);

  useEffect(() => {
    if (!userId || decididoPara === userId) return;
    decididoPara = userId;
    let ativo = true;
    let concluiu = false;

    void (async () => {
      try {
        const store = useCardioGpsStore.getState();
        // Sessão criada/retomada por este processo: nada a recuperar.
        if (store.origem === 'execucao') return;

        const r = await store.hidratar(userId);
        if (r === 'nenhum') return;
        const { sessao, tipo, ultimoErro } = useCardioGpsStore.getState();
        if (!sessao || !tipo) return;

        const decisao = decidirRecuperacao({
          rascunho: {
            status: r === 'finalizado' ? 'finalizado' : 'aberto',
            ultimoVivoEm: sessao.ultimoVivoEm,
          },
          agora: Date.now(),
          primeiroPlano: AppState.currentState === 'active',
        });

        const expor = (modo: DadosRecuperacao['modo']) => {
          if (ativo)
            setDados({
              modo,
              rotulo: rotuloModalidade(tipo),
              resumo: resumoRascunho(sessao),
              ultimoErro,
            });
        };

        if (decisao === 'retomar_direto') {
          try {
            await retomar();
          } catch (err) {
            alert.showError(err);
            await pararRastreio().catch(() => undefined);
            expor('aberto');
          }
          return;
        }
        if (decisao === 'perguntar_aberto') {
          // A task pode ter religado sozinha: nada de indicador ligado enquanto a pessoa decide.
          await pararRastreio().catch(() => undefined);
          expor('aberto');
        } else if (decisao === 'perguntar_finalizado') {
          expor('finalizado');
        }
      } catch (e) {
        captureError(e, { onde: 'useCardioRecuperacao' });
      } finally {
        concluiu = true;
      }
    })();

    return () => {
      ativo = false;
      // Desmontou antes de terminar: permite a próxima montagem decidir.
      if (!concluiu && decididoPara === userId) decididoPara = null;
    };
    // alert e router são estáveis o bastante; a decisão é uma vez por usuário.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const continuar = useCallback(async () => {
    try {
      await retomar();
      setDados(null);
    } catch (err) {
      alert.showError(err);
    }
  }, [alert, retomar]);

  const finalizarESalvar = useCallback(async () => {
    try {
      await useCardioGpsStore.getState().finalizarAposQueda();
      setDados(null);
      router.push(ROTA_RESUMO);
    } catch (err) {
      alert.showError(err);
    }
  }, [alert, router]);

  const verResumo = useCallback(() => {
    setDados(null);
    router.push(ROTA_RESUMO);
  }, [router]);

  const descartar = useCallback(() => {
    Alert.alert(
      'Descartar esta atividade?',
      'O trajeto gravado será apagado do aparelho. Essa ação não pode ser desfeita.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Descartar',
          style: 'destructive',
          onPress: async () => {
            try {
              await useCardioGpsStore.getState().descartar();
              setDados(null);
              alert.showAlert({ title: 'Atividade descartada', type: 'info' });
            } catch (err) {
              alert.showError(err);
            }
          },
        },
      ],
    );
  }, [alert]);

  return { dados, continuar, finalizarESalvar, verResumo, descartar };
}
