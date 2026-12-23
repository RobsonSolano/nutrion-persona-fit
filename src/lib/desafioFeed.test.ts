import { describe, expect, it } from 'vitest';
import {
  TAMANHO_PAGINA_FEED,
  caminhosDasFotos,
  comUrlsDeFoto,
  cursorDoFeed,
  linhaAtividade,
  resumoLancamento,
  separarUrlsEmCache,
} from './desafioFeed';
import type { AtividadeDoLancamento, LancamentoFeedV2 } from '@/types/desafios';

function atividade(p: Partial<AtividadeDoLancamento> = {}): AtividadeDoLancamento {
  return {
    position: 0,
    activity_key: 'esteira',
    label: 'Esteira',
    kind: 'dist',
    is_outro: false,
    started_at: '2026-12-22T23:00:00-03:00',
    duration_min: 30,
    distance_m: null,
    calories: null,
    ...p,
  };
}

function lancamento(p: Partial<LancamentoFeedV2> = {}): LancamentoFeedV2 {
  return {
    entry_id: 'e1',
    user_id: 'u1',
    full_name: 'Pessoa',
    avatar_url: null,
    title: 'Treino',
    // Data local, para o teste não depender do fuso da máquina.
    started_at: new Date(2026, 11, 22, 22, 0).toISOString(),
    local_day: '2026-12-22',
    total_minutes: 90,
    points_raw: 10,
    photo_path: null,
    created_at: '2026-12-22T23:30:00Z',
    activities: [],
    ...p,
  };
}

describe('linhaAtividade', () => {
  it('mostra nome, duração, km e kcal', () => {
    expect(linhaAtividade(atividade({ distance_m: 4000, calories: 300 }))).toBe(
      'Esteira · 30 min · 4,0 km · 300 kcal',
    );
  });

  it('omite km e kcal nulos ou zerados', () => {
    expect(linhaAtividade(atividade())).toBe('Esteira · 30 min');
    expect(linhaAtividade(atividade({ distance_m: 0, calories: 0 }))).toBe('Esteira · 30 min');
  });

  it('usa horas na duração longa e o nome do Outro', () => {
    expect(linhaAtividade(atividade({ label: 'Stand up paddle', duration_min: 75 }))).toBe(
      'Stand up paddle · 1 h 15',
    );
  });
});

describe('resumoLancamento', () => {
  it('mostra a hora local de início e o tempo total', () => {
    expect(resumoLancamento(lancamento())).toBe('22:00 · 1 h 30');
  });

  it('mostra só o total quando a data é inválida', () => {
    expect(resumoLancamento(lancamento({ started_at: 'x' }))).toBe('1 h 30');
  });
});

describe('cursorDoFeed', () => {
  const pagina = (n: number) =>
    Array.from({ length: n }, (_, i) =>
      lancamento({ entry_id: `e${i}`, started_at: `2026-12-22T10:00:${String(i).padStart(2, '0')}Z` }),
    );

  it('usa started_at e entry_id do último item da página cheia', () => {
    expect(cursorDoFeed(pagina(TAMANHO_PAGINA_FEED))).toEqual({
      before: '2026-12-22T10:00:29Z',
      beforeId: 'e29',
    });
  });

  it('para quando a página vem com menos de 30', () => {
    expect(cursorDoFeed(pagina(29))).toBeUndefined();
    expect(cursorDoFeed([])).toBeUndefined();
  });
});

describe('fotos da página', () => {
  const itens = [
    lancamento({ entry_id: 'a', photo_path: 'c/u/a.webp' }),
    lancamento({ entry_id: 'b' }),
  ];

  it('lista só os caminhos existentes', () => {
    expect(caminhosDasFotos(itens)).toEqual(['c/u/a.webp']);
  });

  it('preenche photo_url e deixa null sem foto ou sem URL', () => {
    expect(comUrlsDeFoto(itens, { 'c/u/a.webp': 'https://x/a' }).map((i) => i.photo_url)).toEqual([
      'https://x/a',
      null,
    ]);
    expect(comUrlsDeFoto(itens, {}).map((i) => i.photo_url)).toEqual([null, null]);
  });
});

describe('separarUrlsEmCache', () => {
  const cache = new Map([
    ['a', { url: 'url-a', expiraEm: 2000 }],
    ['b', { url: 'url-b', expiraEm: 1000 }],
  ]);

  it('reaproveita a URL válida e pede a vencida e a que não está no cache', () => {
    expect(separarUrlsEmCache(['a', 'b', 'c'], cache, 1000)).toEqual({
      urls: { a: 'url-a' },
      faltando: ['b', 'c'],
    });
  });

  it('sem caminhos não há o que assinar', () => {
    expect(separarUrlsEmCache([], cache, 0)).toEqual({ urls: {}, faltando: [] });
  });
});
