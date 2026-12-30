import { describe, expect, it } from 'vitest';
import {
  alternarAutoPausa,
  avaliarParadaPorTempo,
  congelarParaRecuperacao,
  finalizar,
  finalizarRota,
  iniciarSessao,
  marcarVivo,
  metricasAoVivo,
  pausar,
  processarLote,
  retomar,
  tempoMovimentoMs,
  tempoTotalMs,
  type LeituraGps,
  type SessaoGps,
} from './cardioSessao';
import { gerarLeiturasSimuladas } from './cardioGps.fixture';
import { decodePolyline, segmentosDaRota } from './polyline';
import { haversineM, type PontoGps } from './cardioGps';

const T0 = 1_700_000_000_000;

function leitura(ts: number, lat: number, lng: number, acc = 5): LeituraGps {
  return { ts, lat, lng, acc, alt: null, speed: null };
}

/** Roda uma lista de leituras em lotes de `tam`, com agora = ts da última do lote. */
function rodar(s0: SessaoGps, ls: LeituraGps[], tam = 3) {
  let s = s0;
  const gravados: PontoGps[] = [];
  const eventos: string[] = [];
  for (let i = 0; i < ls.length; i += tam) {
    const lote = ls.slice(i, i + tam);
    const r = processarLote(s, lote, lote[lote.length - 1].ts);
    s = r.sessao;
    gravados.push(...r.gravar);
    if (r.evento) eventos.push(r.evento);
  }
  return { s, gravados, eventos };
}

const corrida = () =>
  gerarLeiturasSimuladas({
    velocidadeMps: 3.05,
    semente: 11,
    inicioTs: T0,
    paradas: [
      { emM: 1065, duracaoS: 45 },
      { emM: 3536, duracaoS: 45 },
    ],
  });

describe('tempos e pausa manual', () => {
  it('total x movimento com pausa de 60 s', () => {
    let s = iniciarSessao('corrida', T0);
    s = pausar(s, T0 + 100_000);
    s = retomar(s, T0 + 160_000);
    const agora = T0 + 300_000;
    expect(tempoTotalMs(s, agora)).toBe(300_000);
    expect(tempoMovimentoMs(s, agora)).toBe(240_000);
  });

  it('pausar e retomar são idempotentes e retomar incrementa o segmento', () => {
    let s = iniciarSessao('corrida', T0);
    expect(s.segmento).toBe(0);
    const p1 = pausar(s, T0 + 1000);
    expect(pausar(p1, T0 + 5000)).toEqual(p1);
    expect(retomar(s, T0 + 2000)).toEqual(s);
    const r1 = retomar(p1, T0 + 6000);
    expect(r1.segmento).toBe(1);
    expect(retomar(r1, T0 + 7000)).toEqual(r1);
    s = r1;
    expect(s.pausa).toBeNull();
  });

  it('leituras em pausa manual não entram em gravar, mas atualizam a última leitura', () => {
    let s = iniciarSessao('corrida', T0);
    s = pausar(s, T0 + 1000);
    const r = processarLote(s, [leitura(T0 + 2000, -23.58, -46.65)], T0 + 2000);
    expect(r.gravar).toHaveLength(0);
    expect(r.sessao.ultimaLeitura?.ts).toBe(T0 + 2000);
    expect(r.sessao.ultimoVivoEm).toBe(T0 + 2000);
    expect(r.sessao.trajeto.recebidos).toBe(0);
  });

  it('leituras entram em gravar com o segmento atual e o lote é ordenado por ts', () => {
    let s = iniciarSessao('corrida', T0);
    s = pausar(s, T0 + 500);
    s = retomar(s, T0 + 600);
    const r = processarLote(
      s,
      [leitura(T0 + 4000, -23.5801, -46.65), leitura(T0 + 2000, -23.58, -46.65)],
      T0 + 4000,
    );
    expect(r.gravar.map((p) => p.ts)).toEqual([T0 + 2000, T0 + 4000]);
    expect(r.gravar.every((p) => p.segment === 1)).toBe(true);
  });

  it('sessão finalizada ignora o lote', () => {
    const s = finalizar(iniciarSessao('corrida', T0), T0 + 10_000);
    const r = processarLote(s, [leitura(T0 + 11_000, -23.58, -46.65)], T0 + 11_000);
    expect(r.gravar).toHaveLength(0);
    expect(r.sessao).toEqual(s);
  });
});

describe('corrida simulada com paradas', () => {
  it('auto-pausa desligada: movimento = total e nenhum evento', () => {
    const ls = corrida();
    const { s, eventos } = rodar(iniciarSessao('corrida', T0, false), ls);
    const fim = ls[ls.length - 1].ts;
    expect(eventos).toHaveLength(0);
    expect(tempoMovimentoMs(s, fim)).toBe(tempoTotalMs(s, fim));
  });

  it('auto-pausa ligada: 2 pausas e 2 retomadas, movimento menor e distância preservada', () => {
    const ls = corrida();
    const { s, eventos, gravados } = rodar(iniciarSessao('corrida', T0, true), ls);
    const fim = ls[ls.length - 1].ts;
    expect(eventos.filter((e) => e === 'autoPausou')).toHaveLength(2);
    expect(eventos.filter((e) => e === 'autoRetomou')).toHaveLength(2);
    const diff = (tempoTotalMs(s, fim) - tempoMovimentoMs(s, fim)) / 1000;
    expect(diff).toBeGreaterThanOrEqual(50);
    expect(diff).toBeLessThanOrEqual(90);
    expect(Math.abs(s.trajeto.distanciaM - 5078) / 5078).toBeLessThan(0.03);
    expect(new Set(gravados.map((p) => p.segment)).size).toBe(3);
  });

  it('desligar a auto-pausa durante a auto-pausa retoma na hora com segmento novo', () => {
    let s = iniciarSessao('corrida', T0, true);
    s = { ...s, pausa: 'auto', movimentoDesde: null, movimentoAcumuladoMs: 5000 };
    const r = alternarAutoPausa(s, false, T0 + 9000);
    expect(r.autoPausaLigada).toBe(false);
    expect(r.pausa).toBeNull();
    expect(r.segmento).toBe(s.segmento + 1);
    expect(r.movimentoDesde).toBe(T0 + 9000);
  });
});

describe('recuperação, finalização e rota', () => {
  it('congelarParaRecuperacao acumula até ultimoVivoEm e fica em pausa manual', () => {
    let s = iniciarSessao('corrida', T0);
    s = processarLote(s, [leitura(T0 + 10_000, -23.58, -46.65)], T0 + 10_000).sessao;
    const c = congelarParaRecuperacao(s);
    expect(c.pausa).toBe('manual');
    expect(c.movimentoDesde).toBeNull();
    expect(tempoMovimentoMs(c, T0 + 9_999_999)).toBe(10_000);
    const f = finalizar(c, c.ultimoVivoEm);
    expect(tempoTotalMs(f, T0 + 9_999_999)).toBe(10_000);
  });

  it('finalizar congela os tempos', () => {
    const s = finalizar(iniciarSessao('corrida', T0), T0 + 60_000);
    expect(s.finalizadoEm).toBe(T0 + 60_000);
    expect(tempoTotalMs(s, T0 + 999_999)).toBe(60_000);
    expect(tempoMovimentoMs(s, T0 + 999_999)).toBe(60_000);
    expect(finalizar(s, T0 + 70_000)).toEqual(s);
  });

  it('finalizarRota decodifica de volta com início e bbox corretos', () => {
    const { gravados } = rodar(iniciarSessao('corrida', T0, true), corrida());
    const r = finalizarRota(gravados);
    expect(r).not.toBeNull();
    if (!r) return;
    const dec = decodePolyline(r.polyline);
    expect(dec.length).toBe(r.simplificados);
    expect(r.brutos).toBe(gravados.length);
    expect(r.simplificados).toBeLessThan(r.brutos);
    // A rota é suavizada: o início é o começo da linha (perto da 1ª leitura) e a caixa contém a linha.
    expect(Math.abs(dec[0].lat - r.startLat)).toBeLessThan(1e-5);
    expect(Math.abs(dec[0].lng - r.startLng)).toBeLessThan(1e-5);
    expect(haversineM({ lat: r.startLat, lng: r.startLng }, gravados[0])).toBeLessThan(15);
    for (const p of dec) {
      expect(p.lat).toBeGreaterThanOrEqual(r.bbox.minLat - 1e-5);
      expect(p.lat).toBeLessThanOrEqual(r.bbox.maxLat + 1e-5);
      expect(p.lng).toBeGreaterThanOrEqual(r.bbox.minLng - 1e-5);
      expect(p.lng).toBeLessThanOrEqual(r.bbox.maxLng + 1e-5);
    }
  });

  it('finalizarRota sem buraco nem pausa: quebras vazias', () => {
    const pontos: PontoGps[] = Array.from({ length: 30 }, (_, i) => ({
      ts: T0 + i * 2000,
      lat: -23.58 + (i * 6) / 110540,
      lng: -46.66 + ((i % 2) * 3) / 100000,
      acc: 5,
      alt: null,
      speed: null,
      segment: 0,
    }));
    expect(finalizarRota(pontos)?.quebras).toEqual([]);
  });

  it('finalizarRota com as paradas da auto-pausa: uma quebra a cada segmento novo', () => {
    const { gravados } = rodar(iniciarSessao('corrida', T0, true), corrida());
    const r = finalizarRota(gravados);
    expect(r?.quebras).toHaveLength((r?.segmentos.length ?? 0) - 1);
    expect(r?.quebras.length).toBeGreaterThan(0);
  });

  it('finalizarRota guarda onde cada trecho começa: a rota salva volta separada', () => {
    // Três trechos andando para o norte: buraco de GPS (40 s, 200 m) e depois uma pausa.
    const M = 1 / 110540;
    const reta = (t0: number, y0: number, segment: number): PontoGps[] =>
      Array.from({ length: 15 }, (_, i) => ({
        ts: t0 + i * 2000,
        lat: -23.58 + (y0 + i * 6) * M,
        lng: -46.66 + (i % 2) * 3 * M * 1.1,
        acc: 5,
        alt: null,
        speed: null,
        segment,
      }));
    const pontos = [...reta(T0, 0, 0), ...reta(T0 + 68_000, 284, 0), ...reta(T0 + 200_000, 600, 1)];
    const r = finalizarRota(pontos);
    expect(r).not.toBeNull();
    if (!r) return;
    expect(r.segmentos).toHaveLength(3);
    expect(r.quebras).toHaveLength(2);
    const tamanhos = r.segmentos.map((g) => g.length);
    expect(r.quebras).toEqual([tamanhos[0], tamanhos[0] + tamanhos[1]]);
    const voltou = segmentosDaRota(r.polyline, r.quebras);
    expect(voltou.map((g) => g.length)).toEqual(tamanhos);
  });

  it('finalizarRota com menos de 2 pontos devolve null', () => {
    expect(finalizarRota([])).toBeNull();
  });
});

describe('serialização e métricas', () => {
  it('JSON ida e volta equivale ao original e continua processando', () => {
    const ls = corrida();
    const meio = rodar(iniciarSessao('corrida', T0, true), ls.slice(0, 200)).s;
    const volta = JSON.parse(JSON.stringify(meio)) as SessaoGps;
    expect(volta).toEqual(meio);
    const a = rodar(meio, ls.slice(200, 300)).s;
    const b = rodar(volta, ls.slice(200, 300)).s;
    expect(b).toEqual(a);
  });

  it('janela fica limitada a ~10 s', () => {
    const { s } = rodar(iniciarSessao('corrida', T0, true), corrida().slice(0, 300));
    expect(s.janela.length).toBeLessThanOrEqual(7);
  });

  it('metricasAoVivo: números coerentes', () => {
    const ls = corrida().slice(0, 400);
    const { s } = rodar(iniciarSessao('corrida', T0, false), ls);
    const agora = ls[ls.length - 1].ts;
    const m = metricasAoVivo(s, agora, 70);
    expect(m.totalS).toBeCloseTo((agora - T0) / 1000, 3);
    expect(m.distanciaM).toBeGreaterThan(1000);
    expect(m.kmFechados).toBe(m.splits.length);
    expect(m.kmFechados).toBeGreaterThanOrEqual(1);
    expect(m.ritmoMedioSegKm).toBeGreaterThan(250);
    expect(m.ritmoMedioSegKm).toBeLessThan(500);
    expect(m.velocidadeMediaMps).toBeGreaterThan(2);
    expect(m.kcal).toBeGreaterThan(0);
    expect(typeof m.pontoDescartado).toBe('boolean');
  });

  it('metricasAoVivo sem pontos: nulos e zeros', () => {
    const m = metricasAoVivo(iniciarSessao('corrida', T0), T0 + 5000, null);
    expect(m.distanciaM).toBe(0);
    expect(m.ritmoAtualSegKm).toBeNull();
    expect(m.ritmoMedioSegKm).toBeNull();
    expect(m.precisaoM).toBeNull();
    expect(m.pontoDescartado).toBe(false);
  });

  it('precisão ruim marca pontoDescartado', () => {
    const r = processarLote(
      iniciarSessao('corrida', T0),
      [leitura(T0 + 1000, -23.58, -46.65, 40)],
      T0 + 1000,
    );
    expect(r.gravar).toHaveLength(0);
    expect(metricasAoVivo(r.sessao, T0 + 1000, null).pontoDescartado).toBe(true);
  });
});

describe('parada por tempo sem ponto aceito', () => {
  const comPonto = (auto = true) => {
    const s = iniciarSessao('corrida', T0, auto);
    return processarLote(s, [leitura(T0 + 2_000, -23.58, -46.65)], T0 + 2_000).sessao;
  };

  it('8 s sem ponto aceito pausa em auto, fechando o movimento no último ponto', () => {
    const r = avaliarParadaPorTempo(comPonto(), T0 + 10_000);
    expect(r.evento).toBe('autoPausou');
    expect(r.sessao.pausa).toBe('auto');
    expect(r.sessao.movimentoDesde).toBeNull();
    expect(tempoMovimentoMs(r.sessao, T0 + 99_000)).toBe(2_000);
    expect(r.sessao.segmento).toBe(0);
  });

  it('7 s não pausa', () => {
    const s = comPonto();
    const r = avaliarParadaPorTempo(s, T0 + 9_000);
    expect(r.evento).toBeNull();
    expect(r.sessao).toBe(s);
  });

  it('auto-pausa desligada nunca pausa', () => {
    const s = comPonto(false);
    expect(avaliarParadaPorTempo(s, T0 + 600_000).sessao).toBe(s);
  });

  it('pausa manual não é mexida', () => {
    const s = pausar(comPonto(), T0 + 3_000);
    expect(avaliarParadaPorTempo(s, T0 + 600_000).sessao).toBe(s);
  });

  it('sessão finalizada não é mexida', () => {
    const s = finalizar(comPonto(), T0 + 3_000);
    expect(avaliarParadaPorTempo(s, T0 + 600_000).sessao).toBe(s);
  });

  it('GPS sumido por 15 min: pausa e o movimento não corre depois', () => {
    const r = avaliarParadaPorTempo(comPonto(), T0 + 15 * 60_000);
    expect(r.sessao.pausa).toBe('auto');
    expect(tempoMovimentoMs(r.sessao, T0 + 15 * 60_000)).toBeLessThanOrEqual(10_000);
    // Idempotente: já pausada, não faz nada.
    expect(avaliarParadaPorTempo(r.sessao, T0 + 16 * 60_000).sessao).toBe(r.sessao);
  });

  it('sem nenhum ponto, conta a partir do início', () => {
    const s = iniciarSessao('corrida', T0, true);
    expect(avaliarParadaPorTempo(s, T0 + 7_000).sessao).toBe(s);
    expect(avaliarParadaPorTempo(s, T0 + 8_000).sessao.pausa).toBe('auto');
  });

  it('a retomada automática por leituras em movimento continua valendo', () => {
    const p = avaliarParadaPorTempo(comPonto(), T0 + 10_000).sessao;
    const ls: LeituraGps[] = [];
    for (let i = 0; i < 8; i++) ls.push(leitura(T0 + 20_000 + i * 1_000, -23.58 + i * 0.00004, -46.65));
    const r = rodar(p, ls, 1);
    expect(r.eventos).toContain('autoRetomou');
    expect(r.s.pausa).toBeNull();
    expect(r.s.segmento).toBe(1);
  });
});

describe('marcarVivo', () => {
  it('avança ultimoVivoEm e nunca recua', () => {
    const s = iniciarSessao('corrida', T0);
    const a = marcarVivo(s, T0 + 5_000);
    expect(a.ultimoVivoEm).toBe(T0 + 5_000);
    expect(marcarVivo(a, T0 + 1_000)).toBe(a);
  });

  it('não mexe em sessão finalizada', () => {
    const f = finalizar(iniciarSessao('corrida', T0), T0 + 1_000);
    expect(marcarVivo(f, T0 + 9_000)).toBe(f);
  });

  it('depois de 32 s sem lote, a recuperação fecha ~32 s e não ~1 s', () => {
    let s = iniciarSessao('corrida', T0);
    s = processarLote(s, [leitura(T0 + 1_000, -23.58, -46.65)], T0 + 1_000).sessao;
    for (let t = 5_000; t <= 32_000; t += 5_000) s = marcarVivo(s, T0 + t);
    s = marcarVivo(s, T0 + 32_000);
    expect(tempoMovimentoMs(congelarParaRecuperacao(s), T0 + 9_999_999)).toBe(32_000);
  });
});
