import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PontoGps } from './cardioGps';
import type { LeituraGps, SessaoGps } from './cardioSessao';

// Rascunho em memória no lugar do SQLite.
const bd = vi.hoisted(() => ({
  rasc: null as null | {
    id: string; userId: string; clientId: string; tipo: string; status: string;
    startedAt: number; estado: unknown; ultimoErro: string | null;
  },
  pontos: [] as unknown[],
  falhaRastreio: false,
  chamadas: [] as string[],
}));

vi.mock('@/services/cardioDraft', () => ({
  criarRascunho: vi.fn(async (i: { id: string; userId: string; clientId: string; tipo: string; startedAt: number; estado: unknown }) => {
    bd.chamadas.push('criar');
    bd.rasc = { ...i, status: 'aberto', ultimoErro: null };
    bd.pontos = [];
  }),
  anexarPontos: vi.fn(async (_id: string, p: unknown[]) => { bd.pontos.push(...p); }),
  salvarEstado: vi.fn(async (_id: string, e: unknown) => {
    bd.chamadas.push('salvar');
    if (bd.rasc) bd.rasc.estado = JSON.parse(JSON.stringify(e));
  }),
  lerRascunhoAtual: vi.fn(async (uid?: string) =>
    bd.rasc && (!uid || bd.rasc.userId === uid) ? { ...bd.rasc } : null),
  lerPontos: vi.fn(async () => [...bd.pontos]),
  marcarFinalizado: vi.fn(async (_id: string, e: unknown) => {
    if (bd.rasc) { bd.rasc.status = 'finalizado'; bd.rasc.estado = JSON.parse(JSON.stringify(e)); }
  }),
  apagarRascunho: vi.fn(async () => { bd.chamadas.push('apagar'); bd.rasc = null; bd.pontos = []; }),
}));
vi.mock('@/services/cardioTracking', () => ({
  iniciarRastreio: vi.fn(async () => {
    if (bd.falhaRastreio) throw new Error('sem_permissao');
    bd.chamadas.push('rastrear');
  }),
  pararRastreio: vi.fn(async () => { bd.chamadas.push('parar'); }),
}));
vi.mock('@/lib/sentry', () => ({ captureError: vi.fn() }));

import { gpsEmAndamento, useCardioGpsStore } from '@/stores/useCardioGpsStore';

const T0 = 1_700_000_000_000;
const leitura = (i: number, dLat = 0.00005): LeituraGps => ({
  ts: T0 + i * 2000, lat: -23 + i * dLat, lng: -46, acc: 5, alt: null, speed: 3,
});
const get = () => useCardioGpsStore.getState();

async function iniciar(auto = false) {
  await get().iniciar({ tipo: 'corrida', autoPausa: auto, userId: 'u1' });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  get().limpar();
  bd.rasc = null; bd.pontos = []; bd.falhaRastreio = false; bd.chamadas = [];
});

describe('iniciar', () => {
  it('cria rascunho, liga o rastreio e fica gravando', async () => {
    await iniciar();
    expect(get().fase).toBe('gravando');
    expect(bd.rasc?.status).toBe('aberto');
    expect(bd.chamadas).toEqual(['criar', 'rastrear']);
    expect(get().draftId).toBeTruthy();
    expect(get().clientId).not.toBe(get().draftId);
  });

  it('se o rastreio falha, apaga o rascunho, volta a ocioso e relança', async () => {
    bd.falhaRastreio = true;
    await expect(iniciar()).rejects.toThrow('sem_permissao');
    expect(get().fase).toBe('ocioso');
    expect(bd.rasc).toBeNull();
    expect(get().sessao).toBeNull();
  });

  it('em recuperação não cria outro rascunho', async () => {
    useCardioGpsStore.setState({ fase: 'recuperacao' });
    await expect(iniciar()).rejects.toThrow('cardio_recuperacao_pendente');
    expect(bd.chamadas).toEqual([]);
  });
});

describe('receberLote', () => {
  it('grava pontos e estado e atualiza ultimaLeitura e a rota', async () => {
    await iniciar();
    vi.setSystemTime(T0 + 10_000);
    await get().receberLote([0, 1, 2, 3].map((i) => leitura(i)));
    expect(bd.pontos.length).toBeGreaterThan(0);
    expect(get().ultimaLeitura?.ts).toBe(leitura(3).ts);
    expect(get().rotaDesenho.length).toBe(1);
    expect(get().sessao?.ultimoVivoEm).toBe(T0 + 10_000);
  });

  it('limita a atualização da rota a cada ~3 s', async () => {
    await iniciar();
    vi.setSystemTime(T0 + 4000);
    await get().receberLote([leitura(0), leitura(1)]);
    const rota1 = get().rotaDesenho;
    vi.setSystemTime(T0 + 5000);
    await get().receberLote([leitura(2), leitura(3)]);
    expect(get().rotaDesenho).toBe(rota1);
    vi.setSystemTime(T0 + 8000);
    await get().receberLote([leitura(4)]);
    expect(get().rotaDesenho).not.toBe(rota1);
    expect(get().rotaDesenho[0].length).toBeGreaterThan(rota1[0].length);
  });

  it('simplifica segmento com mais de 500 pontos', async () => {
    await iniciar();
    vi.setSystemTime(T0 + 3_000_000);
    const muitas = Array.from({ length: 700 }, (_, i) => leitura(i, 0.00003));
    await get().receberLote(muitas);
    const seg = get().rotaDesenho[0];
    expect(bd.pontos.length).toBeGreaterThan(500);
    expect(seg.length).toBeLessThan(bd.pontos.length);
  });

  it('serializa lotes concorrentes sem perder pontos', async () => {
    await iniciar();
    vi.setSystemTime(T0 + 20_000);
    await Promise.all([
      get().receberLote([leitura(0), leitura(1)]),
      get().receberLote([leitura(2), leitura(3)]),
      get().receberLote([leitura(4), leitura(5)]),
    ]);
    const ts = (bd.pontos as PontoGps[]).map((p) => p.ts);
    expect(ts).toEqual([...ts].sort((a, b) => a - b));
    expect(get().ultimaLeitura?.ts).toBe(leitura(5).ts);
  });

  it('pausa manual: continua recebendo leituras mas não grava pontos', async () => {
    await iniciar();
    await get().pausar();
    expect(get().fase).toBe('pausado');
    vi.setSystemTime(T0 + 10_000);
    await get().receberLote([leitura(0), leitura(1)]);
    expect(bd.pontos.length).toBe(0);
    expect(get().ultimaLeitura).not.toBeNull();
    await get().retomar();
    expect(get().fase).toBe('gravando');
    expect(get().sessao?.segmento).toBe(1);
  });

  it('auto-pausa reflete na fase e no evento', async () => {
    await iniciar(true);
    vi.setSystemTime(T0 + 60_000);
    // parado por mais de 8 s com janela de 10 s
    const paradas = Array.from({ length: 8 }, (_, i): LeituraGps => ({
      ts: T0 + i * 2000, lat: -23, lng: -46, acc: 5, alt: null, speed: 0,
    }));
    await get().receberLote(paradas);
    expect(get().fase).toBe('pausado');
    expect(get().ultimoEvento?.tipo).toBe('autoPausou');
  });

  it('nunca lança quando o disco falha', async () => {
    await iniciar();
    const draft = await import('@/services/cardioDraft');
    vi.mocked(draft.salvarEstado).mockRejectedValueOnce(new Error('disco'));
    await expect(get().receberLote([leitura(0)])).resolves.toBeUndefined();
  });
});

describe('processo novo e recuperação', () => {
  async function simularQueda() {
    await iniciar();
    vi.setSystemTime(T0 + 20_000);
    await get().receberLote([0, 1, 2, 3].map((i) => leitura(i)));
    // O processo morre: memória zerada, SQLite fica.
    get().limpar();
    bd.chamadas = [];
  }

  it('lote em processo novo não é processado e o rastreio para', async () => {
    await simularQueda();
    const antes = bd.pontos.length;
    const vivoAntes = (bd.rasc?.estado as SessaoGps).ultimoVivoEm;
    vi.setSystemTime(T0 + 600_000);
    await get().receberLote([leitura(100), leitura(101)]);
    expect(bd.pontos.length).toBe(antes);
    expect(bd.chamadas).toContain('parar');
    expect(get().fase).not.toBe('gravando');
    expect((bd.rasc?.estado as SessaoGps).ultimoVivoEm).toBe(vivoAntes);
  });

  it('processo novo + lote chegando (sem userId) congela o rascunho aberto em recuperação e preserva os pontos', async () => {
    await simularQueda();
    const antes = bd.pontos.length;
    expect(antes).toBeGreaterThan(0);
    vi.setSystemTime(T0 + 600_000);
    await get().receberLote([leitura(100), leitura(101)]);
    expect(get().fase).toBe('recuperacao');
    expect(get().userId).toBe('u1');
    expect(get().draftId).toBe(bd.rasc?.id);
    expect(bd.pontos.length).toBe(antes);
    expect(bd.chamadas).toContain('parar');
    // o ultimoVivoEm continua o de antes da queda
    expect(get().sessao?.ultimoVivoEm).toBe(T0 + 20_000);
    expect(get().sessao?.pausa).toBe('manual');
  });

  it('hidratar com userId congela e entra em recuperação (idempotente)', async () => {
    await simularQueda();
    vi.setSystemTime(T0 + 600_000);
    expect(await get().hidratar('u1')).toBe('recuperacao');
    expect(get().fase).toBe('recuperacao');
    expect(get().sessao?.pausa).toBe('manual');
    expect(get().sessao?.movimentoDesde).toBeNull();
    expect(get().rotaDesenho.length).toBe(1);
    const mov = get().sessao?.movimentoAcumuladoMs;
    expect(await get().hidratar('u1')).toBe('recuperacao');
    expect(get().sessao?.movimentoAcumuladoMs).toBe(mov);
    // lote depois disso: ignora e para
    await get().receberLote([leitura(200)]);
    expect(get().fase).toBe('recuperacao');
    expect(bd.chamadas).toContain('parar');
  });

  it('hidratar não encontra rascunho de outro usuário', async () => {
    await simularQueda();
    expect(await get().hidratar('outro')).toBe('nenhum');
    expect(get().fase).toBe('ocioso');
  });

  it('hidratar rejeita estado inválido', async () => {
    await simularQueda();
    if (bd.rasc) bd.rasc.estado = { lixo: true };
    expect(await get().hidratar('u1')).toBe('nenhum');
  });

  it('hidratar devolve finalizado para rascunho finalizado', async () => {
    await simularQueda();
    if (bd.rasc) bd.rasc.status = 'finalizado';
    expect(await get().hidratar('u1')).toBe('finalizado');
    expect(get().fase).toBe('finalizado');
  });

  it('com sessão viva desta execução, hidratar não mexe em nada', async () => {
    await iniciar();
    expect(await get().hidratar('u1')).toBe('nenhum');
    expect(get().fase).toBe('gravando');
  });

  it('continuarAposQueda liga o rastreio e fica pausado; retomar cria segmento novo', async () => {
    await simularQueda();
    await get().hidratar('u1');
    await get().continuarAposQueda();
    expect(get().fase).toBe('pausado');
    expect(bd.chamadas).toContain('rastrear');
    vi.setSystemTime(T0 + 700_000);
    await get().receberLote([leitura(300)]); // agora é desta execução
    expect(get().sessao?.ultimaLeitura?.ts).toBe(leitura(300).ts);
    await get().retomar();
    expect(get().fase).toBe('gravando');
  });

  it('continuarAposQueda com rastreio falho fica em recuperação e relança', async () => {
    await simularQueda();
    await get().hidratar('u1');
    bd.falhaRastreio = true;
    await expect(get().continuarAposQueda()).rejects.toThrow('sem_permissao');
    expect(get().fase).toBe('recuperacao');
  });

  it('continuarAposQueda fora de recuperação não faz nada', async () => {
    await get().continuarAposQueda();
    expect(get().fase).toBe('ocioso');
    expect(bd.chamadas).toEqual([]);
  });

  it('finalizarAposQueda finaliza no último instante vivo', async () => {
    await simularQueda();
    await get().hidratar('u1');
    const vivo = get().sessao!.ultimoVivoEm;
    await get().finalizarAposQueda();
    expect(get().fase).toBe('finalizado');
    expect(get().sessao?.finalizadoEm).toBe(vivo);
    expect(bd.rasc?.status).toBe('finalizado');
  });
});

describe('parar, descartar e seletor', () => {
  it('parar finaliza, para o rastreio e marca o rascunho', async () => {
    await iniciar();
    vi.setSystemTime(T0 + 30_000);
    await get().parar();
    expect(get().fase).toBe('finalizado');
    expect(get().sessao?.finalizadoEm).toBe(T0 + 30_000);
    expect(bd.rasc?.status).toBe('finalizado');
    expect(bd.chamadas).toContain('parar');
  });

  it('lote depois de parar é ignorado', async () => {
    await iniciar();
    await get().parar();
    const n = bd.pontos.length;
    await get().receberLote([leitura(0), leitura(1)]);
    expect(bd.pontos.length).toBe(n);
    expect(get().fase).toBe('finalizado');
  });

  it('descartar para, apaga e zera', async () => {
    await iniciar();
    await get().descartar();
    expect(get().fase).toBe('ocioso');
    expect(get().sessao).toBeNull();
    expect(bd.rasc).toBeNull();
  });

  it('gpsEmAndamento: recuperação não conta', () => {
    expect(gpsEmAndamento({ fase: 'gravando' })).toBe(true);
    expect(gpsEmAndamento({ fase: 'pausado' })).toBe(true);
    expect(gpsEmAndamento({ fase: 'recuperacao' })).toBe(false);
    expect(gpsEmAndamento({ fase: 'finalizado' })).toBe(false);
    expect(gpsEmAndamento({ fase: 'ocioso' })).toBe(false);
  });

  it('lerPontosDoRascunho e limpar', async () => {
    await iniciar();
    vi.setSystemTime(T0 + 10_000);
    await get().receberLote([0, 1, 2].map((i) => leitura(i)));
    expect((await get().lerPontosDoRascunho()).length).toBe(bd.pontos.length);
    get().limpar();
    expect(get().fase).toBe('ocioso');
    expect(bd.rasc).not.toBeNull();
    expect(await get().lerPontosDoRascunho()).toEqual([]);
  });
});

describe('relógio do store (estou vivo e parada por tempo)', () => {
  it('sem lotes, o "estou vivo" avança e persiste o ultimoVivoEm a cada ~5 s', async () => {
    await iniciar();
    await vi.advanceTimersByTimeAsync(32_000);
    expect((bd.rasc?.estado as SessaoGps).ultimoVivoEm).toBeGreaterThanOrEqual(T0 + 30_000);
    expect(get().sessao?.ultimoVivoEm).toBeGreaterThanOrEqual(T0 + 30_000);
  });

  it('a recuperação depois de ~32 s sem lote mostra ~32 s em movimento', async () => {
    await iniciar();
    await vi.advanceTimersByTimeAsync(32_000);
    get().limpar(); // o processo morre; o SQLite fica
    expect(await get().hidratar('u1')).toBe('recuperacao');
    const ms = get().sessao?.movimentoAcumuladoMs ?? 0;
    expect(ms).toBeGreaterThanOrEqual(30_000);
    expect(ms).toBeLessThanOrEqual(32_000);
  });

  it('com auto-pausa ligada e sem leituras, pausa em ~8 s e não cria segmento', async () => {
    await iniciar(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(get().fase).toBe('pausado');
    expect(get().sessao?.pausa).toBe('auto');
    expect(get().sessao?.segmento).toBe(0);
    expect(get().ultimoEvento?.tipo).toBe('autoPausou');
    expect((get().sessao?.movimentoAcumuladoMs ?? 0)).toBeLessThanOrEqual(1_000);
  });

  it('com auto-pausa desligada continua gravando', async () => {
    await iniciar(false);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(get().fase).toBe('gravando');
  });

  it('para o relógio ao parar: nada mais é salvo', async () => {
    await iniciar();
    await get().parar();
    bd.chamadas = [];
    await vi.advanceTimersByTimeAsync(20_000);
    expect(bd.chamadas).toEqual([]);
  });
});
