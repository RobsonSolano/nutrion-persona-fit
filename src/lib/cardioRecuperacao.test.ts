import { describe, expect, it } from 'vitest';
import { iniciarSessao, type SessaoGps } from './cardioSessao';
import {
  LIMITE_QUEDA_MS,
  decidirRecuperacao,
  resumoRascunho,
} from './cardioRecuperacao';

const AGORA = 1_700_000_000_000;
const base = {
  agora: AGORA,
  primeiroPlano: true,
};
const aberto = (vivoHa: number | null) => ({
  status: 'aberto' as const,
  ultimoVivoEm: vivoHa === null ? null : AGORA - vivoHa,
});

describe('decidirRecuperacao', () => {
  it('limite padrão é 45 s', () => {
    expect(LIMITE_QUEDA_MS).toBe(45_000);
  });

  it('sem rascunho → nada', () => {
    expect(decidirRecuperacao({ ...base, rascunho: null })).toBe('nada');
  });

  it('finalizado → perguntar_finalizado', () => {
    expect(
      decidirRecuperacao({
        ...base,
        rascunho: { status: 'finalizado', ultimoVivoEm: AGORA - 1000 },
      }),
    ).toBe('perguntar_finalizado');
  });

  it('o caso do kill: processo novo, store já em recuperação, 10 min atrás → perguntar_aberto', () => {
    expect(decidirRecuperacao({ ...base, rascunho: aberto(10 * 60_000) })).toBe('perguntar_aberto');
  });

  it('20 s atrás em primeiro plano → retomar_direto', () => {
    expect(decidirRecuperacao({ ...base, rascunho: aberto(20_000) })).toBe('retomar_direto');
  });

  it('20 s atrás fora do primeiro plano → perguntar_aberto', () => {
    expect(
      decidirRecuperacao({ ...base, primeiroPlano: false, rascunho: aberto(20_000) }),
    ).toBe('perguntar_aberto');
  });

  it('limite exato retoma; limite + 1 pergunta', () => {
    expect(decidirRecuperacao({ ...base, rascunho: aberto(45_000) })).toBe('retomar_direto');
    expect(decidirRecuperacao({ ...base, rascunho: aberto(45_001) })).toBe('perguntar_aberto');
  });

  it('ultimoVivoEm nulo → perguntar_aberto', () => {
    expect(decidirRecuperacao({ ...base, rascunho: aberto(null) })).toBe('perguntar_aberto');
  });

  it('respeita limiteMs customizado', () => {
    expect(decidirRecuperacao({ ...base, limiteMs: 5_000, rascunho: aberto(6_000) })).toBe(
      'perguntar_aberto',
    );
    expect(decidirRecuperacao({ ...base, limiteMs: 5_000, rascunho: aberto(5_000) })).toBe(
      'retomar_direto',
    );
  });

  it('relógio voltou (ultimoVivoEm no futuro) conta como recente', () => {
    expect(
      decidirRecuperacao({
        ...base,
        rascunho: { status: 'aberto', ultimoVivoEm: AGORA + 5_000 },
      }),
    ).toBe('retomar_direto');
  });
});

describe('resumoRascunho', () => {
  const inicio = new Date(2026, 11, 19, 7, 12, 0).getTime();
  function sessao(distanciaM: number, movimentoMs: number): SessaoGps {
    const s = iniciarSessao('corrida', inicio);
    return {
      ...s,
      movimentoDesde: null,
      movimentoAcumuladoMs: movimentoMs,
      trajeto: { ...s.trajeto, distanciaM },
    };
  }

  it('km, tempo em movimento e hora de início', () => {
    expect(resumoRascunho(sessao(3200, (18 * 60 + 4) * 1000))).toBe(
      '3,20 km · 18:04 · começou às 07:12',
    );
  });

  it('sem distância omite o km', () => {
    expect(resumoRascunho(sessao(0, 65_000))).toBe('01:05 · começou às 07:12');
  });
});
