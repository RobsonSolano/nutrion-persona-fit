import { describe, expect, it } from 'vitest';
import { ACCESS_BLOCK_COPY, gateRoute, parseAccessGate } from './accessGate';

describe('parseAccessGate', () => {
  it('BLQ-02: reconhece bloqueio por pagamento, pelo professor e suspensão', () => {
    expect(parseAccessGate('payment')).toBe('payment');
    expect(parseAccessGate('coach')).toBe('coach');
    expect(parseAccessGate('suspended')).toBe('suspended');
  });

  it('BLQ-07: qualquer outra resposta é acesso normal (fail-open)', () => {
    expect(parseAccessGate(null)).toBeNull();
    expect(parseAccessGate(undefined)).toBeNull();
    expect(parseAccessGate('')).toBeNull();
    expect(parseAccessGate('outro')).toBeNull();
    expect(parseAccessGate({ kind: 'payment' })).toBeNull();
  });
});

describe('gateRoute', () => {
  it('bloqueio vai pra /blocked, suspensão pra /suspended, normal segue', () => {
    expect(gateRoute('payment')).toBe('/blocked');
    expect(gateRoute('coach')).toBe('/blocked');
    expect(gateRoute('suspended')).toBe('/suspended');
    expect(gateRoute(null)).toBeNull();
  });
});

describe('ACCESS_BLOCK_COPY', () => {
  it('BLQ-06: professor vê falta de pagamento', () => {
    expect(ACCESS_BLOCK_COPY.payment.title).toBe('Acesso bloqueado');
    expect(ACCESS_BLOCK_COPY.payment.body).toBe(
      'Acesso bloqueado por falta de pagamento. Regularize e tente novamente.',
    );
  });

  it('BLQ-06: aluno é orientado a procurar o professor, sem falar de pagamento', () => {
    expect(ACCESS_BLOCK_COPY.coach.title).toBe('Acesso indisponível');
    expect(ACCESS_BLOCK_COPY.coach.body).toBe('Acesso indisponível. Procure seu professor.');
    expect(ACCESS_BLOCK_COPY.coach.body.toLowerCase()).not.toContain('pagamento');
  });
});
