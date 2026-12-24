import { describe, expect, it } from 'vitest';
import {
  agruparPorDia,
  diaLocalDoDesafio,
  estadoDesafio,
  hojeDoDesafio,
  instanteNoFuso,
  limitesPeriodo,
  relogioNoFuso,
  ROTULO_PERIODO,
  rotuloDiaFeed,
  rotuloPeriodoDesafio,
} from './challengePeriods';

const SP = 'America/Sao_Paulo';
const DEZ = { starts_on: '2026-12-01', ends_on: '2026-12-31' };

describe('diaLocalDoDesafio', () => {
  it('23h50 de domingo em São Paulo conta no domingo', () => {
    expect(diaLocalDoDesafio(new Date('2026-12-21T02:50:00Z'), SP)).toBe('2026-12-20');
  });
  it('02h59 UTC ainda é o dia anterior; 03h00 UTC vira o dia', () => {
    expect(diaLocalDoDesafio(new Date('2026-12-21T02:59:59Z'), SP)).toBe('2026-12-20');
    expect(diaLocalDoDesafio(new Date('2026-12-21T03:00:00Z'), SP)).toBe('2026-12-21');
  });
  it('fuso desconhecido cai em São Paulo', () => {
    expect(diaLocalDoDesafio(new Date('2026-12-21T02:50:00Z'), 'Mars/Olympus')).toBe('2026-12-20');
  });
  it('hojeDoDesafio usa o instante informado', () => {
    expect(hojeDoDesafio(SP, new Date('2026-12-21T02:50:00Z'))).toBe('2026-12-20');
  });
});

describe('limitesPeriodo', () => {
  it('dia', () => {
    expect(limitesPeriodo('day', '2026-12-20', DEZ)).toEqual({ inicio: '2026-12-20', fim: '2026-12-20' });
  });
  it('semana de segunda a domingo (domingo 20/12)', () => {
    expect(limitesPeriodo('week', '2026-12-20', DEZ)).toEqual({ inicio: '2026-12-14', fim: '2026-12-20' });
  });
  it('semana começando na segunda', () => {
    expect(limitesPeriodo('week', '2026-12-14', DEZ)).toEqual({ inicio: '2026-12-14', fim: '2026-12-20' });
  });
  it('mês de dezembro', () => {
    expect(limitesPeriodo('month', '2026-12-20', DEZ)).toEqual({ inicio: '2026-12-01', fim: '2026-12-31' });
  });
  it('recorta ao intervalo do desafio', () => {
    const d = { starts_on: '2026-12-16', ends_on: '2026-12-18' };
    expect(limitesPeriodo('week', '2026-12-17', d)).toEqual({ inicio: '2026-12-16', fim: '2026-12-18' });
    expect(limitesPeriodo('month', '2026-12-17', d)).toEqual({ inicio: '2026-12-16', fim: '2026-12-18' });
  });
  it('geral é o intervalo todo', () => {
    expect(limitesPeriodo('all', '2026-12-20', DEZ)).toEqual({ inicio: '2026-12-01', fim: '2026-12-31' });
  });
  it('fevereiro de ano bissexto', () => {
    const d = { starts_on: '2028-01-01', ends_on: '2028-12-31' };
    expect(limitesPeriodo('month', '2028-02-10', d)).toEqual({ inicio: '2028-02-01', fim: '2028-02-29' });
  });
});

describe('estadoDesafio', () => {
  it('futuro, andamento e encerrado', () => {
    expect(estadoDesafio(DEZ, '2026-11-30')).toBe('futuro');
    expect(estadoDesafio(DEZ, '2026-12-01')).toBe('andamento');
    expect(estadoDesafio(DEZ, '2026-12-31')).toBe('andamento');
    expect(estadoDesafio(DEZ, '2027-01-01')).toBe('encerrado');
  });
});

describe('rótulos', () => {
  it('rotuloDiaFeed', () => {
    expect(rotuloDiaFeed('2026-12-20', '2026-12-20')).toBe('Hoje');
    expect(rotuloDiaFeed('2026-12-19', '2026-12-20')).toBe('Ontem');
    expect(rotuloDiaFeed('2026-12-16', '2026-12-20')).toBe('Quarta, 16 dez');
  });
  it('rotuloPeriodoDesafio', () => {
    expect(rotuloPeriodoDesafio('2026-12-01', '2026-12-31')).toBe('1 a 31 dez');
    expect(rotuloPeriodoDesafio('2026-12-20', '2027-01-15')).toBe('20 dez a 15 jan');
    expect(rotuloPeriodoDesafio('2026-12-20', '2026-12-20')).toBe('20 dez');
  });
  it('ROTULO_PERIODO', () => {
    expect(ROTULO_PERIODO).toEqual({ day: 'Hoje', week: 'Semana', month: 'Mês', all: 'Geral' });
  });
});

describe('agruparPorDia', () => {
  it('agrupa mantendo a ordem', () => {
    const itens = [
      { id: 1, local_day: '2026-12-20' },
      { id: 2, local_day: '2026-12-20' },
      { id: 3, local_day: '2026-12-19' },
      { id: 4, local_day: '2026-12-16' },
    ];
    const g = agruparPorDia(itens, '2026-12-20');
    expect(g.map((x) => x.rotulo)).toEqual(['Hoje', 'Ontem', 'Quarta, 16 dez']);
    expect(g[0].itens.map((i) => i.id)).toEqual([1, 2]);
    expect(g[0].dia).toBe('2026-12-20');
  });
  it('vazio', () => {
    expect(agruparPorDia([], '2026-12-20')).toEqual([]);
  });
});

describe('instanteNoFuso', () => {
  it('hora local do desafio vira instante', () => {
    expect(instanteNoFuso('2026-12-22', 21, 58, 0, 'America/Sao_Paulo').toISOString()).toBe(
      '2026-12-23T00:58:00.000Z',
    );
  });
  it('fuso desconhecido cai em São Paulo', () => {
    expect(instanteNoFuso('2026-12-31', 23, 0, 30, 'Marte/Olympus').toISOString()).toBe(
      '2027-01-01T02:00:30.000Z',
    );
  });
});

describe('relogioNoFuso', () => {
  it('os campos UTC trazem o relógio local do desafio', () => {
    const r = relogioNoFuso(new Date('2027-01-01T01:05:00Z'), 'America/Sao_Paulo');
    expect([r.getUTCDate(), r.getUTCMonth(), r.getUTCHours(), r.getUTCMinutes()]).toEqual([31, 11, 22, 5]);
  });
});
