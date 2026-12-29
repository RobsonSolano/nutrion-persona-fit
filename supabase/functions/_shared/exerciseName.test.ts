import { describe, it, expect } from 'vitest';
import { EXERCISE_ACRONYMS, toSentenceCaseExerciseName } from './exerciseName';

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
    ['45° LEG PRESS', '45° leg press'],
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
