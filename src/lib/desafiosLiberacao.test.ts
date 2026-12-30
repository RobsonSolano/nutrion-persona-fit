import { describe, expect, it } from 'vitest';
import {
  abaDesafiosVisivel,
  estadoEntradaDesafios,
  podeAbrirRotaDesafio,
} from './desafiosLiberacao';

describe('abaDesafiosVisivel', () => {
  it('só aparece liberado e que não seja professor', () => {
    expect(abaDesafiosVisivel({ liberado: true, role: 'comum' })).toBe(true);
    expect(abaDesafiosVisivel({ liberado: true, role: 'professor' })).toBe(false);
    expect(abaDesafiosVisivel({ liberado: false, role: 'comum' })).toBe(false);
  });
  it('carregando ou perfil ainda sem role: sem piscar', () => {
    expect(abaDesafiosVisivel({ liberado: undefined, role: 'comum' })).toBe(false);
    expect(abaDesafiosVisivel({ liberado: true, role: undefined })).toBe(true);
    expect(abaDesafiosVisivel({ liberado: true, role: null })).toBe(true);
  });
});

describe('estadoEntradaDesafios', () => {
  it('carregando, liberado e em breve', () => {
    expect(estadoEntradaDesafios(undefined)).toBe('carregando');
    expect(estadoEntradaDesafios(true)).toBe('liberado');
    expect(estadoEntradaDesafios(false)).toBe('em-breve');
  });
});

describe('podeAbrirRotaDesafio', () => {
  it('carregando não barra; false barra', () => {
    expect(podeAbrirRotaDesafio(undefined)).toBe(true);
    expect(podeAbrirRotaDesafio(true)).toBe(true);
    expect(podeAbrirRotaDesafio(false)).toBe(false);
  });
});
