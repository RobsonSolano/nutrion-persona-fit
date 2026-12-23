import { describe, expect, it } from 'vitest';
import {
  formDeDetalhe,
  montarPayloadEdicao,
  podeEditarRegras,
  validarNovoFim,
} from './desafioAjustes';
import { personalizadoVazio } from './challengeForm';
import type { DesafioDetalhe } from '@/types/desafios';

function detalhe(p: Partial<DesafioDetalhe> = {}): DesafioDetalhe {
  return {
    id: 'd1',
    name: 'Squad do Verão',
    description: 'Bora treinar',
    cover_preset: 'neon',
    owner_id: 'u1',
    owner_name: 'Ana',
    starts_on: '2027-01-10',
    ends_on: '2027-02-10',
    timezone: 'America/Sao_Paulo',
    today_local: '2027-01-01',
    estado: 'futuro',
    main_period: 'day',
    scoring_preset: 'presenca',
    points_per_entry: 10,
    points_per_time: 0,
    time_step_min: null,
    points_per_km: 0,
    points_per_100kcal: 0,
    daily_points_cap: 20,
    max_entries_per_day: 3,
    backlog_days: 1,
    allow_other: true,
    max_members: 40,
    members_count: 3,
    my_role: 'owner',
    my_joined_on: '2027-01-01',
    invite_code: 'ABCD2345',
    pending_requests: 0,
    activity_rules: [],
    ...p,
  };
}

describe('podeEditarRegras', () => {
  it('só antes do início', () => {
    expect(podeEditarRegras('futuro')).toBe(true);
    expect(podeEditarRegras('andamento')).toBe(false);
    expect(podeEditarRegras('encerrado')).toBe(false);
  });
});

describe('validarNovoFim', () => {
  it('aceita manter ou estender', () => {
    expect(validarNovoFim('2027-02-10', '2027-01-10', '2027-02-10')).toBeNull();
    expect(validarNovoFim('2027-02-10', '2027-01-10', '2027-03-01')).toBeNull();
  });
  it('recusa encurtar', () => {
    expect(validarNovoFim('2027-02-10', '2027-01-10', '2027-02-09')).toMatch(/estendido/i);
  });
  it('aceita até início + 365 e recusa além', () => {
    expect(validarNovoFim('2027-02-10', '2027-01-10', '2028-01-10')).toBeNull();
    expect(validarNovoFim('2027-02-10', '2027-01-10', '2028-01-11')).toMatch(/365/);
  });
  it('recusa data inválida', () => {
    expect(validarNovoFim('2027-02-10', '2027-01-10', '')).not.toBeNull();
    expect(validarNovoFim('2027-02-10', '2027-01-10', '10/02/2027')).not.toBeNull();
  });
});

describe('formDeDetalhe', () => {
  it('modo pronto vira o próprio modo', () => {
    const f = formDeDetalhe(detalhe({ scoring_preset: 'minutos' }));
    expect(f.modo).toBe('minutos');
    expect(f.nome).toBe('Squad do Verão');
    expect(f.descricao).toBe('Bora treinar');
    expect(f.capa).toBe('neon');
    expect(f.inicio).toBe('2027-01-10');
    expect(f.fim).toBe('2027-02-10');
    expect(f.periodo).toBe('day');
    expect(f.janelaDias).toBe(1);
    expect(f.maxPorDia).toBe(3);
    expect(f.aceitarOutro).toBe(true);
  });
  it('descrição nula vira vazia', () => {
    expect(formDeDetalhe(detalhe({ description: null })).descricao).toBe('');
  });
  it('personalizado reconstrói as formas ligadas', () => {
    const f = formDeDetalhe(
      detalhe({
        scoring_preset: 'personalizado',
        points_per_entry: 5,
        points_per_time: 3,
        time_step_min: 15,
        daily_points_cap: 80,
        activity_rules: [
          { activity_key: 'corrida', label: 'Corrida', points: 12 },
          { activity_key: 'yoga', label: 'Yoga', points: 0 },
        ],
      }),
    );
    expect(f.modo).toBe('personalizado');
    expect(f.personalizado.porLancamento).toEqual({ ligado: true, pontos: 5 });
    expect(f.personalizado.porTempo).toEqual({ ligado: true, pontos: 3, passoMin: 15 });
    expect(f.personalizado.porAtividade.ligado).toBe(true);
    expect(f.personalizado.porAtividade.regras).toEqual({ corrida: 12 });
    expect(f.personalizado.maximoPorDia).toBe(80);
  });
  it('personalizado sem formas extras deixa desligado', () => {
    const f = formDeDetalhe(
      detalhe({ scoring_preset: 'personalizado', points_per_entry: 5, daily_points_cap: 50 }),
    );
    expect(f.personalizado.porTempo.ligado).toBe(false);
    expect(f.personalizado.porAtividade.ligado).toBe(false);
  });
});

describe('montarPayloadEdicao', () => {
  const base = () => formDeDetalhe(detalhe());

  it('sem mudança manda objeto vazio', () => {
    expect(montarPayloadEdicao(base(), base(), 'futuro')).toEqual({});
  });

  it('manda só nome, descrição, capa e fim que mudaram', () => {
    const e = { ...base(), nome: '  Novo nome ', capa: 'pista' as const, fim: '2027-03-01' };
    expect(montarPayloadEdicao(base(), e, 'andamento')).toEqual({
      name: 'Novo nome',
      cover_preset: 'pista',
      ends_on: '2027-03-01',
    });
  });

  it('descrição apagada manda null; trocada manda o texto', () => {
    expect(montarPayloadEdicao(base(), { ...base(), descricao: '  ' }, 'andamento')).toEqual({
      description: null,
    });
    expect(montarPayloadEdicao(base(), { ...base(), descricao: 'Outra' }, 'andamento')).toEqual({
      description: 'Outra',
    });
  });

  it('nunca manda chaves de regra fora do futuro', () => {
    const e = {
      ...base(),
      nome: 'Novo nome',
      modo: 'minutos' as const,
      periodo: 'week' as const,
      aceitarOutro: false,
      janelaDias: 5,
      maxPorDia: 7,
      inicio: '2027-01-20',
    };
    for (const estado of ['andamento', 'encerrado'] as const) {
      expect(montarPayloadEdicao(base(), e, estado)).toEqual({ name: 'Novo nome' });
    }
  });

  it('no futuro manda os ajustes de ranking que mudaram, um a um', () => {
    const e = { ...base(), periodo: 'week' as const, maxPorDia: 5 };
    expect(montarPayloadEdicao(base(), e, 'futuro')).toEqual({
      main_period: 'week',
      max_entries_per_day: 5,
    });
    expect(montarPayloadEdicao(base(), { ...base(), aceitarOutro: false, janelaDias: 0 }, 'futuro')).toEqual({
      allow_other: false,
      backlog_days: 0,
    });
  });

  it('no futuro, trocar para modo pronto manda o preset', () => {
    const p = montarPayloadEdicao(base(), { ...base(), modo: 'distancia' }, 'futuro');
    expect(p.scoring_preset).toBe('distancia');
    expect(p.activity_rules).toEqual([]);
  });

  it('no futuro, personalizado manda tudo da pontuação, com regras vazias se a forma está desligada', () => {
    const e = {
      ...base(),
      modo: 'personalizado' as const,
      personalizado: {
        ...personalizadoVazio(),
        porLancamento: { ligado: true, pontos: 8 },
        maximoPorDia: 40,
      },
    };
    expect(montarPayloadEdicao(base(), e, 'futuro')).toEqual({
      scoring_preset: 'personalizado',
      points_per_entry: 8,
      points_per_time: 0,
      daily_points_cap: 40,
      activity_rules: [],
    });
  });

  it('personalizado com atividades manda as regras', () => {
    const e = {
      ...base(),
      modo: 'personalizado' as const,
      personalizado: {
        ...personalizadoVazio(),
        porAtividade: { ligado: true, regras: { corrida: 12 } },
        maximoPorDia: 60,
      },
    };
    const p = montarPayloadEdicao(base(), e, 'futuro');
    expect(p.activity_rules).toEqual([{ activity_key: 'corrida', points: 12 }]);
  });

  it('pontuação igual não é reenviada', () => {
    const o = formDeDetalhe(
      detalhe({ scoring_preset: 'personalizado', points_per_entry: 5, daily_points_cap: 50 }),
    );
    expect(montarPayloadEdicao(o, { ...o, nome: 'Outro nome' }, 'futuro')).toEqual({ name: 'Outro nome' });
  });
});
