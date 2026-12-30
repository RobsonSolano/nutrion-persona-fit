import { describe, expect, it } from 'vitest';
import { paraRevisarCard, separarSecoes, subtituloCard } from './meusDesafios';
import type { DesafioResumo } from '@/types/desafios';

function resumo(p: Partial<DesafioResumo> = {}): DesafioResumo {
  return {
    challenge_id: 'id-1',
    name: 'Desafio onda3',
    cover_preset: 'neon',
    starts_on: '2026-12-01',
    ends_on: '2026-12-31',
    estado: 'andamento',
    my_status: 'active',
    my_role: 'member',
    members_count: 12,
    my_rank: 2,
    pending_requests: 0,
    ...p,
  };
}


describe('separarSecoes', () => {
  it('lista vazia gera seções vazias', () => {
    expect(separarSecoes([])).toEqual({ andamento: [], aguardando: [], encerrados: [] });
  });

  it('pendente vai para aguardando qualquer que seja o estado', () => {
    const a = resumo({ challenge_id: 'a', my_status: 'pending', estado: 'andamento', my_rank: null });
    const b = resumo({ challenge_id: 'b', my_status: 'pending', estado: 'encerrado', my_rank: null });
    const r = separarSecoes([a, b]);
    expect(r.aguardando.map((x) => x.challenge_id)).toEqual(['a', 'b']);
    expect(r.andamento).toEqual([]);
    expect(r.encerrados).toEqual([]);
  });

  it('ativo futuro entra em andamento', () => {
    const f = resumo({ challenge_id: 'f', estado: 'futuro', starts_on: '2027-01-03', my_rank: null });
    expect(separarSecoes([f]).andamento).toHaveLength(1);
  });

  it('ativo encerrado vai para encerrados, mais recente primeiro', () => {
    const velho = resumo({ challenge_id: 'velho', estado: 'encerrado', ends_on: '2026-10-31' });
    const novo = resumo({ challenge_id: 'novo', estado: 'encerrado', ends_on: '2026-11-30' });
    expect(separarSecoes([velho, novo]).encerrados.map((x) => x.challenge_id)).toEqual(['novo', 'velho']);
  });
});

describe('subtituloCard', () => {
  it('semPosicao omite a posição', () => {
    expect(subtituloCard(resumo({ my_rank: 2 }), { semPosicao: true })).not.toContain('Você');
  });

  it('andamento: período, pessoas e posição de hoje', () => {
    expect(subtituloCard(resumo())).toBe('1 a 31 dez · 12/40 pessoas · Você é o 2º hoje');
  });

  it('andamento sem posição omite o trecho da posição', () => {
    expect(subtituloCard(resumo({ my_rank: null }))).toBe('1 a 31 dez · 12/40 pessoas');
  });

  it('futuro: Começa em com dia e mês', () => {
    const r = resumo({ estado: 'futuro', starts_on: '2027-01-03', ends_on: '2027-01-31', my_rank: null });
    expect(subtituloCard(r)).toBe('Começa em 3 jan · 12/40 pessoas');
  });

  it('encerrado: terminou em Nº', () => {
    const r = resumo({ estado: 'encerrado', my_rank: 3, members_count: 14 });
    expect(subtituloCard(r)).toBe('1 a 31 dez · 14 pessoas · Você terminou em 3º');
  });

  it('encerrado em 1º: Campeão', () => {
    const r = resumo({ estado: 'encerrado', my_rank: 1 });
    expect(subtituloCard(r)).toBe('1 a 31 dez · 12 pessoas · Campeão');
  });

  it('uma pessoa só fica no singular', () => {
    const r = resumo({ estado: 'encerrado', my_rank: null, members_count: 1 });
    expect(subtituloCard(r)).toBe('1 a 31 dez · 1 pessoa');
  });

  it('encerrado sem posição mostra só N pessoas', () => {
    expect(subtituloCard(resumo({ estado: 'encerrado', my_rank: null }))).toBe('1 a 31 dez · 12 pessoas');
  });

  it('pendente: pedido enviado, organizador decide', () => {
    expect(subtituloCard(resumo({ my_status: 'pending', my_rank: null }))).toBe(
      'Pedido enviado · o organizador decide',
    );
  });
});


describe('paraRevisarCard', () => {
  it('dono com itens a revisar: "N para revisar"', () => {
    expect(paraRevisarCard(resumo({ my_role: 'owner', reports_open: 1 }))).toBe('1 para revisar');
    expect(paraRevisarCard(resumo({ my_role: 'owner', reports_open: 3 }))).toBe('3 para revisar');
  });

  it('sem itens: sem chip (quem conta é denunciasARevisar)', () => {
    expect(paraRevisarCard(resumo({ my_role: 'owner', reports_open: 0 }))).toBeNull();
    expect(paraRevisarCard(resumo({ my_role: 'member', reports_open: 2 }))).toBeNull();
  });
});
