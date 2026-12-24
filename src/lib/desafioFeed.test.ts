import { describe, expect, it } from 'vitest';
import {
  TAMANHO_PAGINA_FEED,
  caminhosDasFotos,
  comUrlsDeFoto,
  cursorDoFeed,
  horaDeInicio,
  iconeDaAtividade,
  linhaAtividade,
  resumoAtividades,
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

describe('resumoAtividades', () => {
  it('junta nome e duração de cada atividade', () => {
    expect(
      resumoAtividades([
        atividade({ position: 0, label: 'Musculação', duration_min: 60 }),
        atividade({ position: 1, label: 'Esteira', duration_min: 30 }),
      ]),
    ).toBe('Musculação 1 h · Esteira 30 min');
  });

  it('usa o nome dado no Outro', () => {
    expect(
      resumoAtividades([
        atividade({ activity_key: 'outro', label: 'Stand up paddle', is_outro: true, duration_min: 75 }),
      ]),
    ).toBe('Stand up paddle 1 h 15');
  });

  it('devolve vazio sem atividades', () => {
    expect(resumoAtividades([])).toBe('');
  });
});

describe('iconeDaAtividade', () => {
  it.each([
    ['Dumbbell', ['musculacao']],
    ['Footprints', ['corrida', 'caminhada', 'esteira']],
    ['Mountain', ['trilha']],
    ['Bike', ['ciclismo', 'mountain_bike', 'bike_ergometrica']],
    ['Waves', ['natacao']],
    ['Sailboat', ['remo']],
    ['Flame', ['funcional', 'crossfit', 'hiit', 'escada', 'eliptico']],
    ['PersonStanding', ['yoga', 'pilates', 'alongamento']],
    ['Swords', ['boxe', 'muay_thai', 'jiu_jitsu', 'judo']],
    ['Volleyball', ['futebol', 'volei', 'basquete', 'tenis', 'beach_tennis']],
    ['Music', ['danca']],
    ['Activity', ['outro']],
  ])('%s', (icone, chaves) => {
    for (const chave of chaves) expect(iconeDaAtividade(chave), chave).toBe(icone);
  });

  it('usa o padrão para chave desconhecida ou ausente', () => {
    expect(iconeDaAtividade('xadrez')).toBe('Activity');
    expect(iconeDaAtividade('toString')).toBe('Activity');
    expect(iconeDaAtividade(undefined)).toBe('Activity');
  });
});

describe('horaDeInicio', () => {
  it('mostra a hora local de início', () => {
    expect(horaDeInicio(lancamento().started_at)).toBe('22:00');
  });

  it('devolve vazio quando a data é inválida', () => {
    expect(horaDeInicio('x')).toBe('');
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
