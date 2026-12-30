import { describe, expect, it } from 'vitest';
import { pediuQuando, pendentesAcessivel } from './desafioTextos';

describe('pediuQuando', () => {
  const agora = new Date(2026, 11, 19, 18, 0);
  it('usa "hoje" em minúscula no meio da frase', () => {
    expect(pediuQuando(new Date(2026, 11, 19, 15, 21).toISOString(), agora)).toBe('Pediu hoje · 15:21');
  });
  it('ontem também em minúscula', () => {
    expect(pediuQuando(new Date(2026, 11, 18, 9, 5).toISOString(), agora)).toBe('Pediu ontem · 09:05');
  });
  it('data inválida não deixa texto solto', () => {
    expect(pediuQuando('x', agora)).toBe('Pediu');
  });
});

describe('pendentesAcessivel', () => {
  it('singular e plural', () => {
    expect(pendentesAcessivel(1)).toBe('1 pendente');
    expect(pendentesAcessivel(2)).toBe('2 pendentes');
  });
});
