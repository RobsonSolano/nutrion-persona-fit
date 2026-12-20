import { useCallback, useEffect, useRef, useState } from 'react';
import { modalidade } from '@/lib/cardioActivity';
import { cadenciaParaSalvar, type CadenciaSalva } from '@/lib/cardioCadencia';
import type { SessaoGps } from '@/lib/cardioSessao';
import { passosEntre } from '@/services/cardioPedometro';
import { useCadenciaStore } from '@/stores/useCadenciaStore';

type Metricas = { totalS: number; movimentoS: number };

/**
 * Cadência média da sessão finalizada, calculada uma vez por rascunho.
 * Aproximação aceita no iOS: passosEntre(iniciadoEm, finalizadoEm) conta também os passos das
 * pausas e a média divide pelo tempo em movimento (SessaoGps não guarda os intervalos), então
 * quem pausa andando tem a média um pouco inflada. No Android só contam passos fora da pausa.
 * `aguardar()` espera o cálculo já iniciado (nunca rejeita) para não perder a cadência ao salvar rápido.
 */
export function useCadenciaDoResumo(
  sessao: SessaoGps | null,
  metricas: Metricas | null,
  draftId: string | null,
  pronto: boolean,
) {
  const [cadencia, setCadencia] = useState<CadenciaSalva | null>(null);
  const calculo = useRef<Promise<CadenciaSalva | null> | null>(null);
  const doDraft = useRef<string | null>(null);
  const montado = useRef(true);

  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  useEffect(() => {
    if (!pronto || !sessao || !metricas || !draftId) return;
    if (doDraft.current === draftId) return;
    doDraft.current = draftId;
    const { tipo, iniciadoEm, finalizadoEm } = sessao;
    const totalMs = metricas.totalS * 1000;
    const movingS = metricas.movimentoS;
    const cad = useCadenciaStore.getState();
    const estado = cad.draftId === draftId ? cad.estado : null;
    const promessa: Promise<CadenciaSalva | null> = modalidade(tipo).temCadencia
      ? passosEntre(new Date(iniciadoEm), new Date(finalizadoEm ?? iniciadoEm))
          .catch(() => null)
          .then((passosIos) => cadenciaParaSalvar({ passosIos, estado, totalMs, movingS }))
      : Promise.resolve(null);
    calculo.current = promessa;
    void promessa.then((c) => {
      if (montado.current) setCadencia(c);
    });
  }, [pronto, sessao, metricas, draftId]);

  const aguardar = useCallback(
    async (): Promise<CadenciaSalva | null> =>
      calculo.current ? calculo.current.catch(() => null) : cadencia,
    [cadencia],
  );

  return { cadencia, aguardar };
}
