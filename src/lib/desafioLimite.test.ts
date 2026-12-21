import { describe, expect, it } from 'vitest';
import { contaNoLimite, precisaPremiumParaNovo } from './desafioLimite';

const r = (my_status: string, estado: string) => ({ my_status, estado }) as never;

describe('contaNoLimite', () => {
  it('active e pending não encerrados contam', () => {
    expect(contaNoLimite(r('active', 'andamento'))).toBe(true);
    expect(contaNoLimite(r('pending', 'futuro'))).toBe(true);
  });
  it('encerrado ou outro status não conta', () => {
    expect(contaNoLimite(r('active', 'encerrado'))).toBe(false);
    expect(contaNoLimite(r('pending', 'encerrado'))).toBe(false);
    expect(contaNoLimite(r('rejected', 'andamento'))).toBe(false);
  });
});

describe('precisaPremiumParaNovo', () => {
  const um = [r('active', 'andamento')];
  it('abaixo de Premium com 1+ que conta precisa', () => {
    expect(precisaPremiumParaNovo({ tier: 'free', desafios: um })).toBe(true);
    expect(precisaPremiumParaNovo({ tier: 'pro', desafios: um })).toBe(true);
  });
  it('Premium e Elite não precisam', () => {
    expect(precisaPremiumParaNovo({ tier: 'premium', desafios: um })).toBe(false);
    expect(precisaPremiumParaNovo({ tier: 'elite', desafios: um })).toBe(false);
  });
  it('sem desafio que conta, ou só encerrados, não precisa', () => {
    expect(precisaPremiumParaNovo({ tier: 'free', desafios: [] })).toBe(false);
    expect(precisaPremiumParaNovo({ tier: 'free', desafios: [r('active', 'encerrado')] })).toBe(false);
  });
  it('tier indefinido não bloqueia (o servidor decide)', () => {
    expect(precisaPremiumParaNovo({ tier: undefined, desafios: um })).toBe(false);
  });
});
