import { describe, expect, it } from 'vitest';
import {
  estadoInicialDesafio,
  montarPayloadDesafio,
  descricaoModoPronto,
  regraDoForm,
  validarPasso1,
  validarPasso2,
  validarPasso3,
  type FormDesafio,
} from './challengeForm';

const HOJE = '2027-01-05';
const base = (p: Partial<FormDesafio> = {}): FormDesafio => ({
  ...estadoInicialDesafio(HOJE),
  nome: 'Squad do Verão',
  fim: '2027-02-28',
  ...p,
});

describe('estadoInicialDesafio', () => {
  it('capa neon, Presença, dia, Outro ligado, janela 1, máximo 3, início hoje, fim vazio', () => {
    const f = estadoInicialDesafio(HOJE);
    expect(f.capa).toBe('neon');
    expect(f.modo).toBe('presenca');
    expect(f.periodo).toBe('day');
    expect(f.aceitarOutro).toBe(true);
    expect(f.janelaDias).toBe(1);
    expect(f.maxPorDia).toBe(3);
    expect(f.inicio).toBe(HOJE);
    expect(f.fim).toBe('');
    expect(f.nome).toBe('');
    expect(f.descricao).toBe('');
  });
});

describe('validarPasso1', () => {
  it('formulário válido não tem erros', () => {
    expect(validarPasso1(base(), HOJE)).toEqual({});
  });
  it('nome: 3 a 40 caracteres após trim', () => {
    expect(validarPasso1(base({ nome: '  ab  ' }), HOJE).nome).toBeTruthy();
    expect(validarPasso1(base({ nome: '' }), HOJE).nome).toBeTruthy();
    expect(validarPasso1(base({ nome: ' abc ' }), HOJE).nome).toBeUndefined();
    expect(validarPasso1(base({ nome: 'a'.repeat(40) }), HOJE).nome).toBeUndefined();
    expect(validarPasso1(base({ nome: 'a'.repeat(41) }), HOJE).nome).toBeTruthy();
  });
  it('descrição: opcional, até 280', () => {
    expect(validarPasso1(base({ descricao: '' }), HOJE).descricao).toBeUndefined();
    expect(validarPasso1(base({ descricao: 'a'.repeat(280) }), HOJE).descricao).toBeUndefined();
    expect(validarPasso1(base({ descricao: 'a'.repeat(281) }), HOJE).descricao).toBeTruthy();
  });
  it('início: de hoje até hoje + 60', () => {
    expect(validarPasso1(base({ inicio: '2027-01-04' }), HOJE).inicio).toBeTruthy();
    expect(validarPasso1(base({ inicio: '2027-01-05' }), HOJE).inicio).toBeUndefined();
    expect(validarPasso1(base({ inicio: '2027-03-06', fim: '2027-04-01' }), HOJE).inicio).toBeUndefined(); // hoje + 60
    expect(validarPasso1(base({ inicio: '2027-03-07', fim: '2027-04-01' }), HOJE).inicio).toBeTruthy(); // hoje + 61
  });
  it('fim: obrigatório, entre o início e início + 365', () => {
    expect(validarPasso1(base({ fim: '' }), HOJE).fim).toBeTruthy();
    expect(validarPasso1(base({ fim: '2027-01-04' }), HOJE).fim).toBeTruthy();
    expect(validarPasso1(base({ fim: '2027-01-05' }), HOJE).fim).toBeUndefined();
    expect(validarPasso1(base({ fim: '2028-01-05' }), HOJE).fim).toBeUndefined(); // início + 365
    expect(validarPasso1(base({ fim: '2028-01-06' }), HOJE).fim).toBeTruthy();
  });
});

describe('validarPasso2', () => {
  it('modo pronto é sempre válido', () => {
    expect(validarPasso2(base({ modo: 'minutos' }))).toBeNull();
  });
  it('Personalizado sem nenhuma forma ligada recusa com mensagem', () => {
    const f = base({ modo: 'personalizado' });
    expect(validarPasso2(f)).toBe('Ligue pelo menos uma forma de pontuar.');
  });
  it('Personalizado sem o máximo por dia recusa', () => {
    const f = base({ modo: 'personalizado' });
    f.personalizado.porLancamento = { ligado: true, pontos: 10 };
    expect(validarPasso2(f)).toBe('Informe o máximo de pontos por dia.');
  });
  it('Personalizado completo passa', () => {
    const f = base({ modo: 'personalizado' });
    f.personalizado.porLancamento = { ligado: true, pontos: 10 };
    f.personalizado.maximoPorDia = 50;
    expect(validarPasso2(f)).toBeNull();
  });
});

describe('validarPasso3', () => {
  it('padrões passam', () => {
    expect(validarPasso3(base())).toEqual({});
  });
  it('janela de 0 a 7', () => {
    expect(validarPasso3(base({ janelaDias: 0 })).janelaDias).toBeUndefined();
    expect(validarPasso3(base({ janelaDias: 7 })).janelaDias).toBeUndefined();
    expect(validarPasso3(base({ janelaDias: 8 })).janelaDias).toBeTruthy();
    expect(validarPasso3(base({ janelaDias: -1 })).janelaDias).toBeTruthy();
    expect(validarPasso3(base({ janelaDias: 1.5 })).janelaDias).toBeTruthy();
  });
  it('máximo de lançamentos por dia de 1 a 10', () => {
    expect(validarPasso3(base({ maxPorDia: 0 })).maxPorDia).toBeTruthy();
    expect(validarPasso3(base({ maxPorDia: 1 })).maxPorDia).toBeUndefined();
    expect(validarPasso3(base({ maxPorDia: 10 })).maxPorDia).toBeUndefined();
    expect(validarPasso3(base({ maxPorDia: 11 })).maxPorDia).toBeTruthy();
  });
});

describe('montarPayloadDesafio', () => {
  it('modo pronto manda só scoring_preset (sem pontos nem regras)', () => {
    const p = montarPayloadDesafio(base({ nome: '  Squad  ', descricao: ' bora ', capa: 'violeta', modo: 'minutos', periodo: 'week', aceitarOutro: false, janelaDias: 2, maxPorDia: 4 }));
    expect(p).toEqual({
      name: 'Squad',
      description: 'bora',
      cover_preset: 'violeta',
      starts_on: HOJE,
      ends_on: '2027-02-28',
      scoring_preset: 'minutos',
      main_period: 'week',
      allow_other: false,
      backlog_days: 2,
      max_entries_per_day: 4,
    });
  });
  it('descrição vazia não é enviada', () => {
    expect('description' in montarPayloadDesafio(base({ descricao: '   ' }))).toBe(false);
  });
  it('Personalizado manda as formas ligadas; desligada vai como 0 e sem passo/regras', () => {
    const f = base({ modo: 'personalizado' });
    f.personalizado.porLancamento = { ligado: true, pontos: 10 };
    f.personalizado.maximoPorDia = 50;
    const p = montarPayloadDesafio(f);
    expect(p.scoring_preset).toBe('personalizado');
    expect(p.points_per_entry).toBe(10);
    expect(p.points_per_time).toBe(0);
    expect(p.daily_points_cap).toBe(50);
    expect('time_step_min' in p).toBe(false);
    expect('activity_rules' in p).toBe(false);
  });
  it('Personalizado com atividade e tempo manda regras (> 0) e passo', () => {
    const f = base({ modo: 'personalizado' });
    f.personalizado.porAtividade = { ligado: true, regras: { corrida: 15, yoga: null, bike: 0 } };
    f.personalizado.porTempo = { ligado: true, pontos: 1, passoMin: 10 };
    f.personalizado.maximoPorDia = 100;
    const p = montarPayloadDesafio(f);
    expect(p.points_per_entry).toBe(0);
    expect(p.points_per_time).toBe(1);
    expect(p.time_step_min).toBe(10);
    expect(p.activity_rules).toEqual([{ activity_key: 'corrida', points: 15 }]);
  });
  it('Personalizado inválido lança (nunca monta payload ruim)', () => {
    expect(() => montarPayloadDesafio(base({ modo: 'personalizado' }))).toThrow();
  });
});

describe('regraDoForm', () => {
  it('modo pronto devolve a regra do modo', () => {
    expect(regraDoForm(base({ modo: 'distancia' }))?.points_per_km).toBe(10);
  });
  it('Personalizado inválido devolve null (sem prévia)', () => {
    expect(regraDoForm(base({ modo: 'personalizado' }))).toBeNull();
  });
  it('Personalizado válido devolve a regra', () => {
    const f = base({ modo: 'personalizado' });
    f.personalizado.porLancamento = { ligado: true, pontos: 7 };
    f.personalizado.maximoPorDia = 30;
    expect(regraDoForm(f)?.points_per_entry).toBe(7);
  });
});

describe('descricaoModoPronto', () => {
  it('uma linha com a regra e o teto de cada modo', () => {
    expect(descricaoModoPronto('presenca')).toBe('10 pts por lançamento · teto de 20 pts por dia');
    expect(descricaoModoPronto('minutos')).toBe('10 pts a cada 10 min · teto de 120 pts por dia');
    expect(descricaoModoPronto('calorias')).toBe('10 pts a cada 100 kcal · teto de 100 pts por dia');
    expect(descricaoModoPronto('distancia')).toBe('10 pts por km · sem teto por dia');
  });
});

