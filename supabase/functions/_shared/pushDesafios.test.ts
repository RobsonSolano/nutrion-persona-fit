import { describe, expect, it } from 'vitest';
import {
  JANELA_PEDIDO_MIN,
  podeEnviarPedido,
  textoAprovado,
  textoPedidoEntrada,
  TIPOS_PUSH_DESAFIOS,
} from './pushDesafios.ts';

describe('textoPedidoEntrada', () => {
  it('singular', () => {
    expect(textoPedidoEntrada(1, 'IncubersFit')).toEqual({
      title: 'Pedidos para entrar',
      body: '1 pessoa pediu para entrar no IncubersFit',
    });
  });

  it('plural', () => {
    expect(textoPedidoEntrada(3, 'IncubersFit').body).toBe(
      '3 pessoas pediram para entrar no IncubersFit',
    );
  });

  it('nome longo é cortado com reticências e o corpo cabe no push', () => {
    const nome = 'Desafio '.repeat(20).trim();
    const { body } = textoPedidoEntrada(2, nome);
    expect(body).toContain('…');
    expect(body.length).toBeLessThanOrEqual(120);
  });

  it('nome curto não é alterado', () => {
    expect(textoPedidoEntrada(2, 'Verão 30').body).toContain('no Verão 30');
  });
});

describe('textoAprovado', () => {
  it('monta título e corpo', () => {
    expect(textoAprovado('IncubersFit')).toEqual({
      title: 'Você entrou no desafio',
      body: 'Seu pedido para entrar no IncubersFit foi aprovado.',
    });
  });

  it('nome longo é cortado', () => {
    const { body } = textoAprovado('X'.repeat(300));
    expect(body.length).toBeLessThanOrEqual(120);
    expect(body).toContain('…');
  });
});

describe('podeEnviarPedido', () => {
  const agora = new Date('2026-12-20T12:00:00Z');

  it('sem envio anterior pode', () => {
    expect(podeEnviarPedido(null, agora)).toBe(true);
  });

  it('com 29 min não pode', () => {
    expect(podeEnviarPedido('2026-12-20T11:31:00Z', agora)).toBe(false);
  });

  it('com exatamente 30 min pode', () => {
    expect(podeEnviarPedido('2026-12-20T11:30:00Z', agora)).toBe(true);
  });

  it('com 31 min pode', () => {
    expect(podeEnviarPedido('2026-12-20T11:29:00Z', agora)).toBe(true);
  });

  it('data inválida não bloqueia', () => {
    expect(podeEnviarPedido('lixo', agora)).toBe(true);
  });

  it('a janela é de 30 min', () => {
    expect(JANELA_PEDIDO_MIN).toBe(30);
  });
});

describe('TIPOS_PUSH_DESAFIOS', () => {
  it('lista os dois tipos transacionais', () => {
    expect([...TIPOS_PUSH_DESAFIOS].sort()).toEqual([
      'challenge_join_approved',
      'challenge_join_request',
    ]);
  });
});
