import { create } from 'zustand';
import { novoUuidV4, type CardioActivityType } from '@/lib/cardioActivity';
import { segmentosParaDesenho, type PontoGps } from '@/lib/cardioGps';
import {
  alternarAutoPausa as alternarAutoPausaLogic,
  avaliarParadaPorTempo,
  congelarParaRecuperacao,
  finalizar,
  iniciarSessao,
  marcarVivo,
  pausar as pausarLogic,
  processarLote,
  retomar as retomarLogic,
  type LeituraGps,
  type SessaoGps,
} from '@/lib/cardioSessao';
import { simplificarRota, type Ponto } from '@/lib/polyline';
import { captureError } from '@/lib/sentry';
import {
  anexarPontos,
  apagarRascunho,
  criarRascunho,
  lerPontos,
  lerRascunhoAtual,
  marcarFinalizado,
  salvarEstado,
} from '@/services/cardioDraft';
import { iniciarRastreio, pararRastreio } from '@/services/cardioTracking';

export type FaseGps = 'ocioso' | 'gravando' | 'pausado' | 'finalizado' | 'recuperacao';
export type ResultadoHidratar = 'nenhum' | 'recuperacao' | 'finalizado';

export type OrigemSessao = 'execucao' | 'rascunho';

type EventoUi = { tipo: 'autoPausou' | 'autoRetomou'; em: number };

type State = {
  fase: FaseGps;
  tipo: CardioActivityType | null;
  draftId: string | null;
  clientId: string | null;
  userId: string | null;
  sessao: SessaoGps | null;
  /** `ultimo_erro` do rascunho (modal de recuperação). */
  ultimoErro: string | null;
  /** Um array de pontos por segmento, atualizado no máximo a cada ~3 s. */
  rotaDesenho: Ponto[][];
  ultimaLeitura: LeituraGps | null;
  ultimoEvento: EventoUi | null;
  /** Interno, não persiste: 'execucao' = sessão criada/retomada por este processo. */
  origem: OrigemSessao | null;

  iniciar: (i: {
    tipo: CardioActivityType;
    autoPausa: boolean;
    userId: string;
  }) => Promise<void>;
  pausar: () => Promise<void>;
  retomar: () => Promise<void>;
  alternarAutoPausa: (ligada: boolean) => Promise<void>;
  parar: () => Promise<void>;
  descartar: () => Promise<void>;
  receberLote: (leituras: LeituraGps[]) => Promise<void>;
  hidratar: (userId?: string) => Promise<ResultadoHidratar>;
  continuarAposQueda: () => Promise<void>;
  finalizarAposQueda: () => Promise<void>;
  lerPontosDoRascunho: () => Promise<PontoGps[]>;
  limpar: () => void;
  /** Tique do relógio (1 s), chamado pelo timer ligado ao estado. */
  tiqueRelogio: () => Promise<void>;
};

export const gpsEmAndamento = (s: Pick<State, 'fase'>): boolean =>
  s.fase === 'gravando' || s.fase === 'pausado';

const INTERVALO_DESENHO_MS = 3000;
/** Período do tique do relógio (parada por tempo e "estou vivo"). */
const RELOGIO_MS = 1000;
/** Cadência mínima entre gravações do "estou vivo" no disco. */
const VIVO_MS = 5000;
const MAX_PONTOS_SEGMENTO = 500;
const TOLERANCIA_DESENHO_M = 2;

type EstadoDados = Pick<
  State,
  | 'fase'
  | 'tipo'
  | 'draftId'
  | 'clientId'
  | 'userId'
  | 'sessao'
  | 'ultimoErro'
  | 'rotaDesenho'
  | 'ultimaLeitura'
  | 'ultimoEvento'
  | 'origem'
>;

const ESTADO_ZERO: EstadoDados = {
  fase: 'ocioso',
  tipo: null,
  draftId: null,
  clientId: null,
  userId: null,
  sessao: null,
  ultimoErro: null,
  rotaDesenho: [],
  ultimaLeitura: null,
  ultimoEvento: null,
  origem: null,
};

// Memória do desenho (fora do estado para não notificar a cada lote).
let baseDesenho: Ponto[][] = [];
let gruposDesenho: { seg: number; pts: Ponto[] }[] = [];
let ultimoDesenhoEm = 0;

// Serializa tudo o que mexe na sessão: lotes da task e ações da tela nunca se atropelam.
let fila: Promise<unknown> = Promise.resolve();
function enfileirar<T>(fn: () => Promise<T>): Promise<T> {
  const run = fila.then(fn);
  fila = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function zerarDesenho() {
  baseDesenho = [];
  gruposDesenho = [];
  ultimoDesenhoEm = 0;
}

function montarDesenho(): Ponto[][] {
  const grupos = gruposDesenho.filter((g) => g.pts.length >= 2).map((g) => g.pts);
  return [...baseDesenho, ...grupos].map((g) =>
    g.length > MAX_PONTOS_SEGMENTO ? simplificarRota(g, TOLERANCIA_DESENHO_M) : [...g],
  );
}

function anexarAoDesenho(pontos: PontoGps[]) {
  for (const p of pontos) {
    const ultimo = gruposDesenho[gruposDesenho.length - 1];
    if (!ultimo || ultimo.seg !== p.segment) {
      gruposDesenho.push({ seg: p.segment, pts: [{ lat: p.lat, lng: p.lng }] });
    } else {
      ultimo.pts.push({ lat: p.lat, lng: p.lng });
    }
  }
}

function faseDaSessao(s: SessaoGps): FaseGps {
  return s.pausa === null ? 'gravando' : 'pausado';
}

/** Forma mínima de uma SessaoGps lida do disco (o JSON é opaco para o SQLite). */
function sessaoValida(e: unknown): e is SessaoGps {
  if (!e || typeof e !== 'object') return false;
  const s = e as Record<string, unknown>;
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  return (
    typeof s.tipo === 'string' &&
    num(s.iniciadoEm) &&
    num(s.movimentoAcumuladoMs) &&
    num(s.ultimoVivoEm) &&
    num(s.segmento) &&
    Array.isArray(s.janela) &&
    !!s.trajeto &&
    typeof s.trajeto === 'object'
  );
}

// Relógio de 1 s ligado só enquanto há gravação deste processo (gravando ou pausado); o ciclo de
// vida é guiado pelo estado (ver o subscribe no fim do arquivo).
let relogioId: ReturnType<typeof setInterval> | null = null;

export const useCardioGpsStore = create<State>((set, get) => {
  async function hidratarInterno(userIdParam?: string): Promise<ResultadoHidratar> {
    const atual = get();
    if (atual.sessao && atual.origem === 'execucao') {
      return atual.fase === 'finalizado' ? 'finalizado' : 'nenhum';
    }
    const uid = userIdParam ?? atual.userId ?? undefined;
    if (atual.fase === 'recuperacao' && atual.sessao && (!uid || uid === atual.userId)) {
      return 'recuperacao';
    }
    // Sem usuário (task de localização num processo novo) lê o rascunho mais recente do aparelho;
    // com usuário, só o dele.
    const r = await lerRascunhoAtual(uid);
    if (!r || !sessaoValida(r.estado)) return 'nenhum';
    if (r.status !== 'aberto' && r.status !== 'finalizado') return 'nenhum';

    const pontos = await lerPontos(r.id);
    zerarDesenho();
    baseDesenho = segmentosParaDesenho(pontos);
    const comum = {
      tipo: r.tipo,
      draftId: r.id,
      clientId: r.clientId,
      userId: r.userId,
      ultimoErro: r.ultimoErro,
      rotaDesenho: montarDesenho(),
      ultimaLeitura: r.estado.ultimaLeitura ?? null,
      ultimoEvento: null,
      origem: 'rascunho' as const,
    };

    if (r.status === 'finalizado') {
      set({ ...comum, fase: 'finalizado', sessao: r.estado });
      return 'finalizado';
    }
    const congelada = congelarParaRecuperacao(r.estado);
    await salvarEstado(r.id, congelada);
    set({ ...comum, fase: 'recuperacao', sessao: congelada });
    return 'recuperacao';
  }

  async function processarLoteInterno(leituras: LeituraGps[]): Promise<void> {
    if (get().fase === 'recuperacao') {
      await pararRastreio();
      return;
    }
    const { sessao, draftId, origem, fase } = get();
    if (!sessao || !draftId) {
      // Processo novo (a task religou sozinha): o lote cobre um buraco de tempo e é descartado.
      await hidratarInterno();
      await pararRastreio();
      return;
    }
    if (origem !== 'execucao') {
      if (fase !== 'finalizado') await pararRastreio();
      return;
    }
    if (!gpsEmAndamento({ fase })) return;

    const agora = Date.now();
    const r = processarLote(sessao, leituras, agora);
    await anexarPontos(draftId, r.gravar);
    await salvarEstado(draftId, r.sessao);

    anexarAoDesenho(r.gravar);
    const patch: Partial<State> = {
      sessao: r.sessao,
      fase: faseDaSessao(r.sessao),
      ultimaLeitura: r.sessao.ultimaLeitura,
    };
    if (r.evento) patch.ultimoEvento = { tipo: r.evento, em: agora };
    if (agora - ultimoDesenhoEm >= INTERVALO_DESENHO_MS) {
      ultimoDesenhoEm = agora;
      patch.rotaDesenho = montarDesenho();
    }
    set(patch);
  }

  /** Aplica uma transformação da sessão e persiste (pausar, retomar, auto-pausa). */
  async function mudarSessao(fn: (s: SessaoGps, agora: number) => SessaoGps): Promise<void> {
    const { sessao, draftId, origem, fase } = get();
    if (!sessao || !draftId || origem !== 'execucao') return;
    if (!gpsEmAndamento({ fase })) return;
    const nova = fn(sessao, Date.now());
    if (nova === sessao) return;
    set({ sessao: nova, fase: faseDaSessao(nova) });
    await salvarEstado(draftId, nova);
  }

  /**
   * Tique do relógio (1 s): avalia a parada por tempo sem ponto e, a cada 5 s, o "estou vivo"
   * (sem depender de leituras). Só escreve no disco quando algo mudou.
   */
  async function tiqueRelogioInterno(): Promise<void> {
    const { sessao, draftId, origem, fase } = get();
    if (!sessao || !draftId || origem !== 'execucao' || !gpsEmAndamento({ fase })) return;
    const agora = Date.now();
    const parada = avaliarParadaPorTempo(sessao, agora);
    let nova = parada.sessao;
    if (agora - nova.ultimoVivoEm >= VIVO_MS) nova = marcarVivo(nova, agora);
    if (nova === sessao) return;
    const patch: Partial<State> = { sessao: nova, fase: faseDaSessao(nova) };
    if (parada.evento) patch.ultimoEvento = { tipo: parada.evento, em: agora };
    set(patch);
    await salvarEstado(draftId, nova);
  }

  return {
    ...ESTADO_ZERO,

    iniciar: ({ tipo, autoPausa, userId }) =>
      enfileirar(async () => {
        const f = get().fase;
        if (f === 'recuperacao') throw new Error('cardio_recuperacao_pendente');
        if (gpsEmAndamento({ fase: f })) throw new Error('cardio_ja_em_andamento');

        const agora = Date.now();
        const draftId = novoUuidV4();
        const clientId = novoUuidV4();
        const sessao = iniciarSessao(tipo, agora, autoPausa);
        await criarRascunho({ id: draftId, userId, clientId, tipo, startedAt: agora, estado: sessao });
        try {
          await iniciarRastreio(tipo);
        } catch (e) {
          try {
            await apagarRascunho(draftId);
          } catch {
            // o rascunho órfão é tratado como lixo na próxima limpeza
          }
          get().limpar();
          throw e;
        }
        zerarDesenho();
        set({
          ...ESTADO_ZERO,
          fase: 'gravando',
          tipo,
          draftId,
          clientId,
          userId,
          sessao,
          origem: 'execucao',
        });
      }),

    pausar: () => enfileirar(() => mudarSessao((s, agora) => pausarLogic(s, agora))),
    retomar: () => enfileirar(() => mudarSessao((s, agora) => retomarLogic(s, agora))),
    alternarAutoPausa: (ligada) =>
      enfileirar(() => mudarSessao((s, agora) => alternarAutoPausaLogic(s, ligada, agora))),

    parar: () =>
      enfileirar(async () => {
        const { sessao, draftId, origem, fase } = get();
        if (!sessao || !draftId || origem !== 'execucao') return;
        if (!gpsEmAndamento({ fase })) return;
        const final = finalizar(sessao, Date.now());
        await pararRastreio();
        await marcarFinalizado(draftId, final);
        set({ sessao: final, fase: 'finalizado', rotaDesenho: montarDesenho() });
      }),

    descartar: () =>
      enfileirar(async () => {
        const { draftId } = get();
        await pararRastreio();
        if (draftId) await apagarRascunho(draftId);
        get().limpar();
      }),

    receberLote: (leituras) =>
      enfileirar(async () => {
        try {
          await processarLoteInterno(leituras);
        } catch (e) {
          // Nunca derruba a task: o próximo lote tenta de novo.
          captureError(e, { onde: 'receberLote' });
        }
      }),

    hidratar: (userId) => enfileirar(() => hidratarInterno(userId)),

    continuarAposQueda: () =>
      enfileirar(async () => {
        const { fase, sessao, draftId, tipo } = get();
        if (fase !== 'recuperacao' || !sessao || !draftId || !tipo) return;
        await iniciarRastreio(tipo); // falhou → continua em recuperação e relança
        // A sessão segue em pausa manual (congelada); a pessoa retoma pelo botão.
        await salvarEstado(draftId, sessao);
        set({ fase: 'pausado', origem: 'execucao' });
      }),

    finalizarAposQueda: () =>
      enfileirar(async () => {
        const { fase, sessao, draftId } = get();
        if (fase !== 'recuperacao' || !sessao || !draftId) return;
        const final = finalizar(sessao, sessao.ultimoVivoEm);
        await marcarFinalizado(draftId, final);
        await pararRastreio();
        set({ sessao: final, fase: 'finalizado' });
      }),

    lerPontosDoRascunho: async () => {
      const { draftId } = get();
      return draftId ? lerPontos(draftId) : [];
    },

    limpar: () => {
      zerarDesenho();
      set(ESTADO_ZERO);
    },

    tiqueRelogio: () =>
      enfileirar(tiqueRelogioInterno).catch((e) => captureError(e, { onde: 'relogioCardio' })),
  };
});

useCardioGpsStore.subscribe((s) => {
  const ativo = s.origem === 'execucao' && gpsEmAndamento(s) && !!s.sessao;
  if (ativo && relogioId === null) {
    relogioId = setInterval(() => void useCardioGpsStore.getState().tiqueRelogio(), RELOGIO_MS);
  } else if (!ativo && relogioId !== null) {
    clearInterval(relogioId);
    relogioId = null;
  }
});
