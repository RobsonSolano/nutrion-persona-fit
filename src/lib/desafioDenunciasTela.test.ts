import { describe, expect, it } from 'vitest';
import {
  acoesDaDenuncia,
  denunciasARevisar,
  quandoDaDenuncia,
  varianteDaConfirmacao,
} from './desafioDenunciasTela';

describe('acoesDaDenuncia', () => {
  it('com foto oferece as quatro ações na ordem da tela', () => {
    expect(acoesDaDenuncia({ photo_path: 'c/e.webp' }).map((a) => a.valor)).toEqual([
      'manter',
      'remover_foto',
      'remover_participante',
      'banir',
    ]);
  });

  it('sem foto não oferece Remover foto', () => {
    expect(acoesDaDenuncia({ photo_path: null }).map((a) => a.rotulo)).toEqual([
      'Manter',
      'Remover participante',
      'Banir',
    ]);
  });
});

describe('varianteDaConfirmacao', () => {
  it('só Manter não é destrutiva', () => {
    expect(varianteDaConfirmacao('manter')).toBe('primary');
    expect(varianteDaConfirmacao('remover_foto')).toBe('danger');
    expect(varianteDaConfirmacao('remover_participante')).toBe('danger');
    expect(varianteDaConfirmacao('banir')).toBe('danger');
  });
});

describe('denunciasARevisar', () => {
  it('devolve a contagem só para o dono', () => {
    expect(denunciasARevisar({ my_role: 'owner', reports_open: 3 })).toBe(3);
    expect(denunciasARevisar({ my_role: 'member', reports_open: 3 })).toBe(0);
  });

  it('sem contagem ou sem desafio é zero', () => {
    expect(denunciasARevisar({ my_role: 'owner' })).toBe(0);
    expect(denunciasARevisar(undefined)).toBe(0);
  });
});

describe('quandoDaDenuncia', () => {
  const inicio = new Date(2026, 11, 30, 7, 5).toISOString();

  it('junta dia e hora', () => {
    expect(quandoDaDenuncia({ local_day: '2026-12-30', started_at: inicio }, '2026-12-30')).toBe(
      'Hoje · 07:05',
    );
  });

  it('hora inválida fica de fora', () => {
    expect(quandoDaDenuncia({ local_day: '2026-12-29', started_at: 'x' }, '2026-12-30')).toBe('Ontem');
  });
});
