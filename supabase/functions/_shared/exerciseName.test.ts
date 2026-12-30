import { describe, it, expect } from 'vitest';
import { EXERCISE_ACRONYMS, toSentenceCaseExerciseName, exerciseNameKey } from './exerciseName';

describe('toSentenceCaseExerciseName', () => {
  it.each([
    ['CADEIRA EXTENSORA', 'Cadeira extensora'],
    ['rdl com HALTER', 'RDL com halter'],
    ['Supino reto (barra)', 'Supino reto (barra)'],
    ['LEG PRESS 45°', 'Leg press 45°'],
    ['remada no TRX', 'Remada no TRX'],
    ['ELEVAÇÃO PÉLVICA', 'Elevação pélvica'],
    ['ÓMEGA swing com kb', 'Ómega swing com KB'],
    ['  agachamento \n  LIVRE  ', 'Agachamento livre'],
    ['(hiit) corrida', '(HIIT) corrida'],
    ['45° LEG PRESS', '45° Leg press'],
    ['21 (VINTE E UM) NA BARRA', '21 (Vinte e um) na barra'],
    ['- 90/90 quadril', '- 90/90 Quadril'],
    ['1º EXERCÍCIO', '1º Exercício'],
    ['', ''],
    ['   ', ''],
  ])('%j vira %j', (entrada, saida) => {
    expect(toSentenceCaseExerciseName(entrada)).toBe(saida);
  });

  it('preserva todas as siglas da lista, só como palavra inteira', () => {
    for (const sigla of ['RDL', 'TRX', 'KB', 'HIIT', 'BB', 'EMOM', 'AMRAP', 'HBC']) {
      expect(EXERCISE_ACRONYMS).toContain(sigla);
      expect(toSentenceCaseExerciseName(`treino ${sigla.toLowerCase()} final`)).toBe(
        `Treino ${sigla} final`,
      );
    }
    expect(toSentenceCaseExerciseName('ABBOTT')).toBe('Abbott');
  });
});

describe('exerciseNameKey', () => {
  it('junta grafias do mesmo exercício', () => {
    expect(exerciseNameKey('Supino Reto ')).toBe(exerciseNameKey('supino reto'));
  });

  it('nome só com palavras ignoradas cai no nome cru', () => {
    expect(exerciseNameKey(' De ')).toBe('de');
  });
});
