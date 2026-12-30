import { describe, expect, it } from 'vitest';
import { devePedirNotificacaoGps } from './cardioNotificacaoRegra';

describe('devePedirNotificacaoGps', () => {
  it('Android sem permissão e que ainda pode perguntar → pede', () => {
    expect(devePedirNotificacaoGps('android', { granted: false, canAskAgain: true })).toBe(true);
  });

  it('Android com permissão já concedida → não pede', () => {
    expect(devePedirNotificacaoGps('android', { granted: true, canAskAgain: true })).toBe(false);
  });

  it('Android recusado de vez (não pode perguntar de novo) → não insiste', () => {
    expect(devePedirNotificacaoGps('android', { granted: false, canAskAgain: false })).toBe(false);
  });

  it('iOS nunca pede: a gravação não depende de notificação lá', () => {
    expect(devePedirNotificacaoGps('ios', { granted: false, canAskAgain: true })).toBe(false);
  });
});
