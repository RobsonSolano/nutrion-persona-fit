import { describe, expect, it } from 'vitest';
import { MSG_CARDIO } from './cardioActivity';
import { INSTABILIDADE, friendlyMessage, parseError } from './friendlyError';

describe('parseError', () => {
  it('não mostra o erro do Groq do print de 2026-11-09', () => {
    const err = new Error(
      "502 · 400: Failed to validate JSON. Please adjust your prompt. See 'failed_generation' for more details.",
    );
    expect(parseError(err)).toEqual({
      title: 'Instabilidade',
      message: INSTABILIDADE,
    });
  });

  it('5xx genérico vira instabilidade', () => {
    expect(parseError(new Error('500 · boom')).message).toBe(INSTABILIDADE);
  });

  it('rate limit mantém os segundos do servidor', () => {
    const r = parseError(new Error('rate_limit · Aguarda ~45s e tenta de novo.'));
    expect(r.title).toBe('Muitas requisições');
    expect(r.message).toContain('~45s');
  });

  it('cota diária tipada (DailyLimitError tem message "daily_limit") não vaza o código', () => {
    const r = parseError(new Error('daily_limit'));
    expect(r.title).toBe('Limite diário');
    expect(r.message).not.toContain('daily_limit');
  });

  it('sem conexão', () => {
    expect(parseError(new TypeError('Network request failed')).title).toBe(
      'Sem conexão',
    );
  });

  it('mensagem já amigável do próprio app passa intacta', () => {
    const msg =
      'Essa foto ainda está grande demais pra IA processar. Tenta uma foto menor ou mais simples.';
    expect(parseError(new Error(msg)).message).toBe(msg);
  });

  describe('defesa: texto técnico sem prefixo HTTP não chega ao usuário', () => {
    it.each([
      'Failed to validate JSON',
      'new row violates row-level security policy for table "food_logs"',
      'duplicate key value violates unique constraint "x_pkey"',
      "Cannot read properties of undefined (reading 'id')",
      'undefined is not an object (evaluating x.y)',
      'JSON Parse error: Unexpected character: <',
      'Edge Function returned a non-2xx status code',
    ])('%s', (raw) => {
      expect(parseError(new Error(raw)).message).toBe(INSTABILIDADE);
    });
  });

  it('valor não-Error também é tratado', () => {
    expect(parseError('500 · x').message).toBe(INSTABILIDADE);
  });
});

describe('friendlyMessage', () => {
  // Para telas que usam Alert.alert(título de contexto, mensagem): troca só a
  // mensagem crua, o título "Não consegui salvar" etc. continua da tela.
  it('traduz erro técnico', () => {
    expect(
      friendlyMessage(new Error('new row violates row-level security policy')),
    ).toBe(INSTABILIDADE);
  });

  it('mantém mensagem amigável', () => {
    expect(friendlyMessage(new Error('Sessão expirada. Faça login de novo.'))).toBe(
      'Sua sessão expirou. Faça login novamente pra continuar.',
    );
  });

  it('erro sem mensagem não vira tela vazia', () => {
    expect(friendlyMessage(new Error(''))).toBe(INSTABILIDADE);
    expect(friendlyMessage(undefined)).toBe(INSTABILIDADE);
  });
});

describe('parseError — cárdio', () => {
  const casos: [string, string][] = [
    ['cardio_tipo_invalido', MSG_CARDIO.tipo],
    ['cardio_origem_invalida', MSG_CARDIO.origem],
    ['cardio_duracao_invalida', MSG_CARDIO.duracaoServidor],
    ['cardio_distancia_invalida', MSG_CARDIO.distancia],
    ['cardio_velocidade_impossivel', MSG_CARDIO.velocidade],
    ['cardio_rpm_invalido', MSG_CARDIO.rpm],
    ['cardio_calorias_invalidas', MSG_CARDIO.calorias],
    ['cardio_data_futura', MSG_CARDIO.futuro],
  ];

  it.each(casos)('traduz %s', (codigo, mensagem) => {
    const r = parseError(new Error(`${codigo}`));
    expect(r.title).toBe('Confira os números');
    expect(r.message).toBe(mensagem);
  });

  it('reconhece o código dentro da mensagem do Postgres', () => {
    const r = parseError(new Error('cardio_velocidade_impossivel (P0001)'));
    expect(r.title).toBe('Confira os números');
  });
});

describe('parseError (GPS e objetos simples)', () => {
  it.each([
    ['cardio_tempo_movimento_invalido', MSG_CARDIO.tempoMovimento],
    ['cardio_rota_invalida', MSG_CARDIO.rota],
    ['cardio_parciais_invalidas', MSG_CARDIO.parciais],
  ])('traduz %s', (codigo, mensagem) => {
    const r = parseError(new Error(codigo));
    expect(r.title).toBe('Confira os números');
    expect(r.message).toBe(mensagem);
  });

  it('lê message de objeto simples do supabase-js', () => {
    const r = parseError({ message: 'cardio_rota_invalida', details: null, hint: null, code: '22023' });
    expect(r.title).toBe('Confira os números');
    expect(r.message).toBe(MSG_CARDIO.rota);
  });

  it('código da Fase 1 em objeto simples', () => {
    const r = parseError({ message: 'cardio_data_futura', details: null, hint: null, code: '22023' });
    expect(r.title).toBe('Confira os números');
    expect(r.message).toBe(MSG_CARDIO.futuro);
  });

  it('erro de rede em objeto simples vira Sem conexão', () => {
    const r = parseError({
      message: 'TypeError: Network request failed',
      details: 'TypeError: Network request failed',
      hint: '',
      code: '',
    });
    expect(r.title).toBe('Sem conexão');
  });

  it('objeto sem message e null não lançam', () => {
    expect(() => parseError({ code: '1' })).not.toThrow();
    expect(() => parseError(null)).not.toThrow();
    expect(() => parseError(undefined)).not.toThrow();
  });
});
