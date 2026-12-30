import { describe, expect, it } from 'vitest';
import {
  ALFABETO_CODIGO,
  APP_STORE_URL,
  codigoCompleto,
  codigoDoParametro,
  formatarCodigo,
  linkConvite,
  normalizarCodigo,
  textoConvite,
} from './challengeCodigo';
import { PLAY_WEB_URL } from './playStore';

describe('normalizarCodigo', () => {
  it('põe em maiúsculas e tira espaços, hífens e símbolos', () => {
    expect(normalizarCodigo(' k7qm 4xra ')).toBe('K7QM4XRA');
    expect(normalizarCodigo('k7qm-4xra')).toBe('K7QM4XRA');
    expect(normalizarCodigo('K7QM·4XRA!\n')).toBe('K7QM4XRA');
  });
  it('vazio ou nulo vira string vazia', () => {
    expect(normalizarCodigo('')).toBe('');
    expect(normalizarCodigo(null)).toBe('');
    expect(normalizarCodigo(undefined)).toBe('');
  });
});

describe('codigoCompleto', () => {
  it('aceita 8 caracteres do alfabeto, com ou sem formatação', () => {
    expect(codigoCompleto('K7QM4XRA')).toBe(true);
    expect(codigoCompleto('k7qm 4xra')).toBe(true);
  });
  it('recusa tamanho errado e caracteres fora do alfabeto (0, O, 1, I)', () => {
    expect(codigoCompleto('K7QM4XR')).toBe(false);
    expect(codigoCompleto('K7QM4XRAB')).toBe(false);
    expect(codigoCompleto('K7QM4XR0')).toBe(false);
    expect(codigoCompleto('K7QM4XRO')).toBe(false);
    expect(codigoCompleto('K7QM4XR1')).toBe(false);
    expect(codigoCompleto('K7QM4XRI')).toBe(false);
    expect(codigoCompleto('')).toBe(false);
  });
  it('o alfabeto não tem 0, O, 1, I', () => {
    expect(ALFABETO_CODIGO).toBe('ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
  });
});

describe('formatarCodigo', () => {
  it('separa em dois grupos de 4', () => {
    expect(formatarCodigo('ABCD2345')).toBe('ABCD 2345');
    expect(formatarCodigo('abcd-2345')).toBe('ABCD 2345');
  });
  it('código curto fica sem o espaço sobrando', () => {
    expect(formatarCodigo('ABC')).toBe('ABC');
    expect(formatarCodigo('')).toBe('');
  });
});

describe('linkConvite', () => {
  it('monta o deep link do app', () => {
    expect(linkConvite('abcd 2345')).toBe('nutrion://desafio/entrar?c=ABCD2345');
  });
});

describe('textoConvite', () => {
  const texto = textoConvite({ nomeDesafio: 'IncubersFit', codigo: 'K7QM4XRA' });
  it('traz nome, código formatado, link do app e das duas lojas', () => {
    expect(texto).toContain('IncubersFit');
    expect(texto).toContain('K7QM 4XRA');
    expect(texto).toContain('nutrion://desafio/entrar?c=K7QM4XRA');
    expect(texto).toContain(PLAY_WEB_URL);
    expect(texto).toContain(APP_STORE_URL);
    expect(APP_STORE_URL).toBe('https://apps.apple.com/app/id6832984989');
  });
});

describe('codigoDoParametro', () => {
  it('lê o ?c= do deep link', () => {
    expect(codigoDoParametro('k7qm4xra')).toBe('K7QM4XRA');
  });
  it('aceita lista (expo-router) usando o primeiro', () => {
    expect(codigoDoParametro(['k7qm4xra', 'x'])).toBe('K7QM4XRA');
  });
  it('ausente vira vazio', () => {
    expect(codigoDoParametro(undefined)).toBe('');
  });
  it('limita a 8 caracteres', () => {
    expect(codigoDoParametro('K7QM4XRAZZZZ')).toBe('K7QM4XRA');
  });
});
