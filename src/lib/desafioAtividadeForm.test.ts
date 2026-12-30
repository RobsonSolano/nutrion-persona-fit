import { describe, expect, it } from 'vitest';
import {
  MSG_MINUTOS,
  camposAceitos,
  camposDaAtividade,
  montarRascunho,
  resumoAtividade,
  type CamposAtividade,
} from './desafioAtividadeForm';
import { MSG_CHECKIN, type AtividadeRascunho } from './desafioCheckin';
import { MSG_LANCAMENTO } from './challengeLancamento';
import type { AtividadeCatalogo } from '@/types/desafios';

const atividade = (key: string, kind: string, label: string, max_kmh: number | null = null) =>
  ({ key, kind, label, max_kmh, category: 'x', sort: 1 }) as unknown as AtividadeCatalogo;

const esteira = atividade('esteira', 'dist', 'Esteira', 25);
const musculacao = atividade('musculacao', 'tempo', 'Musculação');
const outro = atividade('outro', 'tempo', 'Outro');

const campos = (p: Partial<CamposAtividade> = {}): CamposAtividade => ({
  atividade: esteira,
  nomeOutro: '',
  hora: '23:00',
  horas: '',
  minutos: '30',
  km: '4',
  calorias: '',
  ...p,
});

const montar = (p: Partial<CamposAtividade> = {}, allowOther = true) =>
  montarRascunho(campos(p), { uid: 'u1', allowOther });

const rascunho = (p: Partial<AtividadeRascunho> = {}): AtividadeRascunho => ({
  uid: 'u1',
  atividade: esteira,
  nomeOutro: '',
  inicioMin: 1380,
  duracaoMin: 30,
  distanciaM: 4000,
  calorias: null,
  ...p,
});

describe('camposAceitos', () => {
  const atividade = (key: string, kind: string) => ({ key, kind }) as Parameters<typeof camposAceitos>[0];

  it('km só em atividade de distância; calorias em todas menos no Outro', () => {
    expect(camposAceitos(atividade('esteira', 'dist'))).toEqual({ km: true, calorias: true });
    expect(camposAceitos(atividade('musculacao', 'time'))).toEqual({ km: false, calorias: true });
    expect(camposAceitos(atividade('outro', 'time'))).toEqual({ km: false, calorias: false });
  });
});

describe('camposDaAtividade', () => {
  it('nova: só a hora padrão vem preenchida', () => {
    expect(camposDaAtividade(null, 1320)).toEqual({
      atividade: null,
      nomeOutro: '',
      hora: '22:00',
      horas: '',
      minutos: '',
      km: '',
      calorias: '',
    });
  });

  it('edição: preenche com o que foi salvo', () => {
    const a = rascunho({ duracaoMin: 90, distanciaM: 6500, calorias: 300 });
    expect(camposDaAtividade(a, 0)).toEqual({
      atividade: esteira,
      nomeOutro: '',
      hora: '23:00',
      horas: '1',
      minutos: '30',
      km: '6,5',
      calorias: '300',
    });
  });
});

describe('montarRascunho', () => {
  it('monta o rascunho mantendo o uid', () => {
    expect(montar()).toEqual({ ok: true, rascunho: rascunho() });
  });

  it('pede a atividade', () => {
    expect(montar({ atividade: null })).toEqual({ ok: false, campo: 'atividade', erro: MSG_LANCAMENTO.atividade });
  });

  it('valida hora, duração e minutos', () => {
    expect(montar({ hora: '25:00' })).toEqual({ ok: false, campo: 'hora', erro: MSG_LANCAMENTO.hora });
    expect(montar({ minutos: '' })).toEqual({ ok: false, campo: 'duracao', erro: MSG_CHECKIN.duracao });
    expect(montar({ horas: '6', minutos: '' })).toEqual({ ok: false, campo: 'duracao', erro: MSG_CHECKIN.duracao });
    expect(montar({ minutos: '90' })).toEqual({ ok: false, campo: 'duracao', erro: MSG_MINUTOS });
  });

  it('valida km só em atividade de distância', () => {
    expect(montar({ km: 'abc' })).toMatchObject({ ok: false, campo: 'km' });
    expect(montar({ km: '100' })).toEqual({ ok: false, campo: 'km', erro: MSG_LANCAMENTO.velocidade });
    expect(montar({ atividade: musculacao, km: 'abc' })).toMatchObject({ ok: true, rascunho: { distanciaM: null } });
  });

  it('valida calorias', () => {
    expect(montar({ calorias: 'x' })).toEqual({ ok: false, campo: 'calorias', erro: MSG_LANCAMENTO.calorias });
    expect(montar({ calorias: '1500' })).toEqual({ ok: false, campo: 'calorias', erro: MSG_LANCAMENTO.calorias });
  });

  it('zero em km e calorias conta como não informado', () => {
    expect(montar({ km: '0', calorias: '0' })).toMatchObject({
      ok: true,
      rascunho: { distanciaM: null, calorias: null },
    });
  });

  it('Outro pede o nome, ignora km e calorias e respeita o desafio', () => {
    const p = { atividade: outro, calorias: 'x' };
    expect(montar(p)).toEqual({ ok: false, campo: 'nomeOutro', erro: MSG_LANCAMENTO.outroSemNome });
    expect(montar({ ...p, nomeOutro: ' Remada ' })).toMatchObject({
      ok: true,
      rascunho: { nomeOutro: 'Remada', distanciaM: null, calorias: null },
    });
    expect(montar({ ...p, nomeOutro: 'Remada' }, false)).toEqual({
      ok: false,
      campo: 'atividade',
      erro: MSG_LANCAMENTO.outroDesligado,
    });
  });

  it('descarta o nome do Outro quando a atividade é outra', () => {
    expect(montar({ nomeOutro: 'Remada' })).toMatchObject({ ok: true, rascunho: { nomeOutro: '' } });
  });
});

describe('resumoAtividade', () => {
  it('hora e duração, com km e kcal quando houver', () => {
    expect(resumoAtividade(rascunho({ inicioMin: 1320, duracaoMin: 60, distanciaM: null }))).toBe('22:00 · 1 h');
    expect(resumoAtividade(rascunho())).toBe('23:00 · 30 min · 4 km');
    expect(resumoAtividade(rascunho({ distanciaM: 6550, calorias: 250 }))).toBe(
      '23:00 · 30 min · 6,55 km · 250 kcal',
    );
  });
});
