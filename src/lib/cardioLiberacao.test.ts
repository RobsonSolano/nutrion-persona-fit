import { describe, expect, it } from 'vitest';
import {
  estadoBotaoCardio,
  podeEntrarNoCardio,
} from './cardioLiberacao';

describe('estadoBotaoCardio', () => {
  it('carregando não mostra botão; liberado e em breve conforme a resposta', () => {
    expect(estadoBotaoCardio(undefined)).toBe('carregando');
    expect(estadoBotaoCardio(true)).toBe('liberado');
    expect(estadoBotaoCardio(false)).toBe('em-breve');
  });
});

describe('podeEntrarNoCardio', () => {
  it('liberado entra em qualquer fase', () => {
    expect(podeEntrarNoCardio({ liberado: true, fase: 'ocioso' })).toBe(true);
  });

  it('não liberado só entra com gravação, recuperação ou resumo pendente', () => {
    expect(podeEntrarNoCardio({ liberado: false, fase: 'ocioso' })).toBe(false);
    expect(podeEntrarNoCardio({ liberado: false, fase: 'gravando' })).toBe(true);
    expect(podeEntrarNoCardio({ liberado: false, fase: 'pausado' })).toBe(true);
    expect(podeEntrarNoCardio({ liberado: false, fase: 'recuperacao' })).toBe(true);
    expect(podeEntrarNoCardio({ liberado: false, fase: 'finalizado' })).toBe(true);
  });

  it('enquanto carrega, só barra quando não há nada em andamento e a resposta for não', () => {
    expect(podeEntrarNoCardio({ liberado: undefined, fase: 'ocioso' })).toBe(true);
  });
});
