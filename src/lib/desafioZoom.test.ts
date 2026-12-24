import { describe, expect, it } from 'vitest';
import { ESCALA_MAX, limitarDeslocamento, limitarEscala } from './desafioZoom';

describe('limitarEscala', () => {
  it('mantém a escala entre 1× e 4×', () => {
    expect(limitarEscala(2.5)).toBe(2.5);
    expect(limitarEscala(0.4)).toBe(1);
    expect(limitarEscala(9)).toBe(ESCALA_MAX);
  });

  it('aceita um mínimo menor, para a folga durante a pinça', () => {
    expect(limitarEscala(0.7, 0.5)).toBe(0.7);
    expect(limitarEscala(0.1, 0.5)).toBe(0.5);
  });
});

describe('limitarDeslocamento', () => {
  it('em 1× (ou menos) a foto não sai do centro', () => {
    expect(limitarDeslocamento(120, 1, 400)).toBe(0);
    expect(limitarDeslocamento(-120, 0.8, 400)).toBe(0);
  });

  it('com zoom, arrasta só até a borda da foto ampliada', () => {
    expect(limitarDeslocamento(150, 2, 400)).toBe(150);
    expect(limitarDeslocamento(500, 2, 400)).toBe(200);
    expect(limitarDeslocamento(-500, 3, 400)).toBe(-400);
  });
});
