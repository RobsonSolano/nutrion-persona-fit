import { describe, expect, it } from 'vitest';
import { cadenciaDisponivel, deveAssinarPedometro, traduzirPermissaoPedometro } from './cardioPedometroRegra';

const base = {
  fase: 'gravando' as const,
  origem: 'execucao' as const,
  tipo: 'corrida' as const,
  disponivel: true,
  permissao: 'concedida' as const,
  appAtivo: true,
};

describe('deveAssinarPedometro', () => {
  it('assina em corrida gravando com tudo liberado', () => {
    expect(deveAssinarPedometro(base)).toBe(true);
  });
  it('assina pausado e em caminhada', () => {
    expect(deveAssinarPedometro({ ...base, fase: 'pausado', tipo: 'caminhada' })).toBe(true);
  });
  it('não assina na bike nem em modalidade sem cadência', () => {
    expect(deveAssinarPedometro({ ...base, tipo: 'bike' })).toBe(false);
    expect(deveAssinarPedometro({ ...base, tipo: 'esteira' })).toBe(false);
  });
  it('não assina fora de gravando/pausado', () => {
    for (const fase of ['ocioso', 'finalizado', 'recuperacao'] as const) {
      expect(deveAssinarPedometro({ ...base, fase })).toBe(false);
    }
  });
  it('não assina com origem de rascunho ou sem tipo', () => {
    expect(deveAssinarPedometro({ ...base, origem: 'rascunho' })).toBe(false);
    expect(deveAssinarPedometro({ ...base, origem: null })).toBe(false);
    expect(deveAssinarPedometro({ ...base, tipo: null })).toBe(false);
  });
  it('não assina sem sensor, sem permissão ou em segundo plano', () => {
    expect(deveAssinarPedometro({ ...base, disponivel: false })).toBe(false);
    expect(deveAssinarPedometro({ ...base, permissao: 'negada' })).toBe(false);
    expect(deveAssinarPedometro({ ...base, permissao: 'nao_perguntada' })).toBe(false);
    expect(deveAssinarPedometro({ ...base, appAtivo: false })).toBe(false);
  });
});

describe('traduzirPermissaoPedometro', () => {
  it('concedida', () => {
    expect(traduzirPermissaoPedometro({ granted: true, canAskAgain: true, status: 'granted' })).toBe('concedida');
  });
  it('não perguntada quando ainda pode pedir', () => {
    expect(traduzirPermissaoPedometro({ granted: false, canAskAgain: true, status: 'undetermined' })).toBe('nao_perguntada');
  });
  it('negada quando não pode pedir de novo', () => {
    expect(traduzirPermissaoPedometro({ granted: false, canAskAgain: false, status: 'denied' })).toBe('negada');
  });
});

describe('cadenciaDisponivel', () => {
  const { fase: _fase, appAtivo: _appAtivo, ...entrada } = base;
  it('vale com modalidade com cadência, execução, sensor e permissão', () => {
    expect(cadenciaDisponivel(entrada)).toBe(true);
  });
  it('falha se qualquer condição falta', () => {
    expect(cadenciaDisponivel({ ...entrada, tipo: 'bike' })).toBe(false);
    expect(cadenciaDisponivel({ ...entrada, tipo: null })).toBe(false);
    expect(cadenciaDisponivel({ ...entrada, origem: 'rascunho' })).toBe(false);
    expect(cadenciaDisponivel({ ...entrada, origem: null })).toBe(false);
    expect(cadenciaDisponivel({ ...entrada, disponivel: false })).toBe(false);
    expect(cadenciaDisponivel({ ...entrada, permissao: 'negada' })).toBe(false);
  });
});
