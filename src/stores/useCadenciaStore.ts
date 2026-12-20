import { AppState } from 'react-native';
import { cadenciaAoVivoSpm } from '@/lib/cardioCadencia';
import { create } from 'zustand';
import { modalidade, type CardioActivityType } from '@/lib/cardioActivity';
import {
  abrirAssinatura,
  cadenciaVazia,
  fecharAssinatura,
  registrarPassos,
  type CadenciaEstado,
} from '@/lib/cardioCadencia';
import { cadenciaDisponivel, deveAssinarPedometro, type PermissaoPedometro } from '@/lib/cardioPedometroRegra';
import {
  observarPassos,
  pedirPermissaoPedometro,
  pedometroDisponivel,
  statusPermissaoPedometro,
} from '@/services/cardioPedometro';
import { useCardioGpsStore } from '@/stores/useCardioGpsStore';

type State = {
  draftId: string | null;
  estado: CadenciaEstado;
  /** Há cadência para mostrar nesta atividade (modalidade, sensor e permissão). */
  ativa: boolean;
  prepararCadencia: (tipo: CardioActivityType) => Promise<void>;
  ligarCadencia: () => void;
};

export const useCadenciaStore = create<State>((set, get) => {
  // Fora do estado: não dispara render.
  let sensor: boolean | null = null;
  let permissao: PermissaoPedometro | null = null;
  let inscricao: { remove(): void } | null = null;
  let ligado = false;
  let avaliando = false;
  let reavaliar = false;

  function fechar() {
    if (!inscricao) return;
    inscricao.remove();
    inscricao = null;
    set((s) => ({ estado: fecharAssinatura(s.estado, Date.now()) }));
  }

  async function conferirSensor() {
    if (sensor === null) sensor = await pedometroDisponivel();
    if (sensor && permissao === null) permissao = await statusPermissaoPedometro();
  }

  /** Regra única: assina o pedômetro se e só se a condição vale. */
  async function avaliar(): Promise<void> {
    if (avaliando) {
      reavaliar = true;
      return;
    }
    avaliando = true;
    try {
      do {
        reavaliar = false;
        const gps = useCardioGpsStore.getState();

        if (gps.fase === 'ocioso') {
          fechar();
          if (get().draftId !== null || get().ativa) {
            set({ draftId: null, estado: cadenciaVazia(), ativa: false });
          }
          continue;
        }
        if (gps.draftId !== get().draftId) {
          fechar();
          set({ draftId: gps.draftId, estado: cadenciaVazia() });
        }
        if (gps.fase === 'finalizado') {
          fechar();
          continue;
        }
        if (gps.tipo && modalidade(gps.tipo).temCadencia) await conferirSensor();
        const entrada = {
          origem: gps.origem,
          tipo: gps.tipo,
          disponivel: sensor === true,
          permissao: permissao ?? ('nao_perguntada' as const),
        };
        const pronto = cadenciaDisponivel(entrada);
        if (get().ativa !== pronto && gps.fase !== 'recuperacao') set({ ativa: pronto });

        const deve = deveAssinarPedometro({
          ...entrada,
          fase: gps.fase,
          appAtivo: AppState.currentState === 'active',
        });
        if (deve && !inscricao) {
          const sub = observarPassos((passos) => {
            const sessao = useCardioGpsStore.getState().sessao;
            set((s) => ({
              estado: registrarPassos(s.estado, passos, Date.now(), sessao?.pausa === null),
            }));
          });
          if (sub) {
            inscricao = sub;
            set((s) => ({ estado: abrirAssinatura(s.estado, Date.now()) }));
          }
        } else if (!deve) {
          fechar();
        }
      } while (reavaliar);
    } finally {
      avaliando = false;
    }
  }

  return {
    draftId: null,
    estado: cadenciaVazia(),
    ativa: false,

    async prepararCadencia(tipo) {
      try {
        if (!modalidade(tipo).temCadencia) return;
        sensor = await pedometroDisponivel();
        if (!sensor) return;
        permissao = await statusPermissaoPedometro();
        if (permissao === 'nao_perguntada') permissao = await pedirPermissaoPedometro();
      } catch {
        // nunca bloqueia o início da atividade
      }
    },

    /** A store vive o app inteiro de propósito: assinaturas nunca são desfeitas. */
    ligarCadencia() {
      if (ligado) return;
      ligado = true;
      useCardioGpsStore.subscribe(() => void avaliar());
      AppState.addEventListener('change', () => void avaliar());
      void avaliar();
    },
  };
});

/** Cadência ao vivo para a tela: undefined = esconder, null = aquecendo, número = passos/min. */
export function useCadenciaAoVivo(agora: number): number | null | undefined {
  const ativa = useCadenciaStore((s) => s.ativa);
  const estado = useCadenciaStore((s) => s.estado);
  return ativa ? cadenciaAoVivoSpm(estado, agora) : undefined;
}
