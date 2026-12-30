import { describe, expect, it } from 'vitest';
import {
  dataHoraNoFuso,
  horaNoFuso,
  inicioETotalDetalhe,
  linhaAtividadeDetalhe,
  linhasSobreAFoto,
  msAteFimDoPrazo,
  textoComposicaoPontos,
} from './desafioDetalheLancamento';
import type { AtividadeDetalheLancamento, PontosDoLancamento } from '@/types/desafios';

const SP = 'America/Sao_Paulo';

function atividade(extra: Partial<AtividadeDetalheLancamento> = {}): AtividadeDetalheLancamento {
  return {
    position: 0,
    activity_key: 'musculacao',
    label: 'Musculação',
    kind: 'tempo',
    is_outro: false,
    started_at: '2026-12-23T01:00:00Z',
    duration_min: 60,
    distance_m: null,
    calories: null,
    points: 15,
    ...extra,
  };
}

const ESTEIRA = atividade({
  position: 1,
  activity_key: 'esteira',
  label: 'Esteira',
  kind: 'dist',
  started_at: '2026-12-23T02:00:00Z',
  duration_min: 30,
  distance_m: 4000,
  calories: 300,
  points: 10,
});

const pontos = (extra: Partial<PontosDoLancamento> = {}): PontosDoLancamento => ({
  lancamento: 0,
  atividades: 0,
  tempo: 0,
  km: 0,
  kcal: 0,
  total: 0,
  ...extra,
});

describe('data e hora no fuso do desafio', () => {
  it('formata', () => {
    expect(dataHoraNoFuso('2026-12-23T00:58:00Z', SP)).toBe('22/12 às 21:58');
    expect(horaNoFuso('2026-12-23T00:58:00+00:00', SP)).toBe('21:58');
    expect(dataHoraNoFuso('2027-01-05T12:05:00Z', SP)).toBe('05/01 às 09:05');
  });
  it('ISO inválido vira texto vazio', () => {
    expect(dataHoraNoFuso('x', SP)).toBe('');
    expect(horaNoFuso('', SP)).toBe('');
  });
});

describe('linhasSobreAFoto', () => {
  const base = {
    timezone: SP,
    photo_taken_at: '2026-12-23T00:58:00Z',
    photo_original_name: 'IMG_4821.HEIC',
    created_at: '2026-12-23T01:41:00Z',
    updated_at: null,
  };
  it('com data e nome', () => {
    expect(linhasSobreAFoto(base)).toEqual([
      'Tirada em 22/12 às 21:58',
      'Arquivo: IMG_4821.HEIC',
      'Lançado no app em 22/12 às 22:41',
    ]);
  });
  it('editado', () => {
    expect(linhasSobreAFoto({ ...base, updated_at: '2026-12-23T02:05:00Z' })[3]).toBe('Editado em 22/12 às 23:05');
  });
  it('sem data e sem nome', () => {
    expect(linhasSobreAFoto({ ...base, photo_taken_at: null, photo_original_name: null })).toEqual([
      'Foto sem data',
      'Lançado no app em 22/12 às 22:41',
    ]);
  });
});

describe('textoComposicaoPontos', () => {
  it('exemplo do dono', () => {
    expect(
      textoComposicaoPontos({
        activities: [atividade(), ESTEIRA],
        pontos: pontos({ lancamento: 10, atividades: 25, tempo: 9, total: 44 }),
      }),
    ).toBe('Por lançamento 10 · Musculação 15 · Esteira 10 · Tempo 9 = 44');
  });
  it('parcelas zeradas somem; distância, calorias e total do servidor', () => {
    expect(
      textoComposicaoPontos({
        activities: [atividade({ points: 0 }), ESTEIRA],
        pontos: pontos({ atividades: 10, km: 4, kcal: 3, total: 17 }),
      }),
    ).toBe('Esteira 10 · Distância 4 · Calorias 3 = 17');
  });
  it('nenhuma parcela', () => {
    expect(textoComposicaoPontos({ activities: [atividade({ points: 0 })], pontos: pontos() })).toBe('0 pts');
  });
});

describe('linhaAtividadeDetalhe', () => {
  it('hora, nome e duração', () => {
    expect(linhaAtividadeDetalhe(atividade(), SP)).toBe('22:00 · Musculação · 1 h');
  });
  it('com km e kcal', () => {
    expect(linhaAtividadeDetalhe(ESTEIRA, SP)).toBe('23:00 · Esteira · 30 min · 4,0 km · 300 kcal');
  });
  it('início inválido fica de fora', () => {
    expect(linhaAtividadeDetalhe(atividade({ started_at: '' }), SP)).toBe('Musculação · 1 h');
  });
});

describe('inicioETotalDetalhe', () => {
  it('mostra a hora no fuso do desafio e o tempo total', () => {
    expect(
      inicioETotalDetalhe({ started_at: '2026-12-23T01:00:00Z', total_minutes: 90, timezone: SP }),
    ).toBe('22:00 · 1 h 30');
  });

  it('mostra só o total quando a data é inválida', () => {
    expect(inicioETotalDetalhe({ started_at: 'x', total_minutes: 90, timezone: SP })).toBe('1 h 30');
  });
});

describe('msAteFimDoPrazo', () => {
  const criado = '2026-12-22T12:00:00Z';
  const fim = Date.parse('2026-12-23T12:00:00Z');

  it('devolve o que falta das 24 h', () => {
    expect(msAteFimDoPrazo(criado, fim - 60_000)).toBe(60_000);
  });

  it('no limite exato ainda vale (0), como no servidor', () => {
    expect(msAteFimDoPrazo(criado, fim)).toBe(0);
  });

  it('vencido → negativo', () => {
    expect(msAteFimDoPrazo(criado, fim + 1)).toBe(-1);
  });
});
