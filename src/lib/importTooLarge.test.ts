import { describe, expect, it } from 'vitest';
import {
  FIRST_WORKOUTS,
  FIRST_WORKOUTS_LABEL,
  FichaMuitoGrandeError,
  fichaMuitoGrandeAlert,
  SEND_SEPARATELY_LABEL,
  fichaMuitoGrandeFromInvokeError,
  parseFichaMuitoGrande,
  SEND_SEPARATELY_ALERT,
  SEND_SEPARATELY_PDF_ALERT,
} from './importTooLarge';

const corpo = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({ error: 'ficha_muito_grande', reason: 'transcricao', pages: 3, read_pages: 1, workouts_detected: 8, ...extra });

describe('parseFichaMuitoGrande', () => {
  it('413 ficha_muito_grande vira erro tipado com páginas e treinos', () => {
    const e = parseFichaMuitoGrande(413, corpo());
    expect(e).toBeInstanceOf(FichaMuitoGrandeError);
    expect(e).toMatchObject({ pages: 3, workoutsDetected: 8 });
  });

  it('campos ausentes viram null', () => {
    expect(parseFichaMuitoGrande(413, '{"error":"ficha_muito_grande"}')).toMatchObject({
      pages: null,
      workoutsDetected: null,
    });
  });

  it('outros status ou corpos não são', () => {
    expect(parseFichaMuitoGrande(429, corpo())).toBeNull();
    expect(parseFichaMuitoGrande(413, '{"error":"x"}')).toBeNull();
    expect(parseFichaMuitoGrande(413, '<html>')).toBeNull();
  });
});

describe('fichaMuitoGrandeFromInvokeError', () => {
  it('lê o corpo do FunctionsHttpError.context', async () => {
    const error = { context: new Response(corpo(), { status: 413 }) };
    expect(await fichaMuitoGrandeFromInvokeError(error)).toBeInstanceOf(FichaMuitoGrandeError);
  });

  it('não consome o corpo de outro erro', async () => {
    const ctx = new Response('{"error":"rate_limit"}', { status: 413 });
    expect(await fichaMuitoGrandeFromInvokeError({ context: ctx })).toBeNull();
    expect(await ctx.text()).toContain('rate_limit');
    expect(await fichaMuitoGrandeFromInvokeError(new Error('x'))).toBeNull();
  });
});

describe('fichaMuitoGrandeAlert', () => {
  it('oferece os 5 primeiros e enviar separados, citando o que foi detectado', () => {
    const a = fichaMuitoGrandeAlert(new FichaMuitoGrandeError({ pages: 3, workoutsDetected: 8 }), false);
    expect(FIRST_WORKOUTS).toBe(5);
    expect(a.title).toBe('Ficha muito grande');
    expect(a.message).toContain('8 treinos em 3 imagens');
    expect(a.canFirst).toBe(true);
    expect(FIRST_WORKOUTS_LABEL).toBe('Importar os 5 primeiros treinos');
    expect(SEND_SEPARATELY_LABEL).toBe('Enviar os treinos separados');
  });

  it('sem contagem, mensagem genérica; uma imagem não cita imagens', () => {
    expect(fichaMuitoGrandeAlert(new FichaMuitoGrandeError({}), false).message).toMatch(/^A ficha passou/);
    expect(
      fichaMuitoGrandeAlert(new FichaMuitoGrandeError({ pages: 1, workoutsDetected: 7 }), false).message,
    ).toContain('Encontrei 7 treinos, mais');
  });

  it('5 treinos ou menos: "os 5 primeiros" não ajuda e some', () => {
    const a = fichaMuitoGrandeAlert(new FichaMuitoGrandeError({ workoutsDetected: 4 }), false);
    expect(a.canFirst).toBe(false);
  });

  it('já tentou os 5 primeiros: só resta enviar separados', () => {
    const a = fichaMuitoGrandeAlert(new FichaMuitoGrandeError({ workoutsDetected: 8 }), true);
    expect(a.canFirst).toBe(false);
    expect(a.message).toContain('Mesmo só com os 5 primeiros');
  });
});

describe('SEND_SEPARATELY_ALERT', () => {
  it('explica uma foto/página por treino', () => {
    expect(SEND_SEPARATELY_ALERT.title).toBe('Envie os treinos separados');
    expect(SEND_SEPARATELY_ALERT.message).toMatch(/uma foto .*por treino/i);
  });
});

describe('fichaMuitoGrandeAlert com PDF', () => {
  const err = new FichaMuitoGrandeError({ pages: 14, workoutsDetected: 8 });

  it('cita páginas no PDF e mantém "imagens" por padrão', () => {
    expect(fichaMuitoGrandeAlert(err, false, 'pdf').message).toContain('8 treinos em 14 páginas');
    expect(fichaMuitoGrandeAlert(err, false).message).toContain('8 treinos em 14 imagens');
  });

  it('uma página não é citada', () => {
    const uma = new FichaMuitoGrandeError({ pages: 1, workoutsDetected: 8 });
    expect(fichaMuitoGrandeAlert(uma, false, 'pdf').message).toContain('Encontrei 8 treinos, mais');
  });
});

describe('SEND_SEPARATELY_PDF_ALERT', () => {
  it('orienta dividir o PDF ou mandar foto', () => {
    expect(SEND_SEPARATELY_PDF_ALERT).toEqual({
      title: 'Envie os treinos separados',
      message:
        'Divida o PDF em partes menores ou mande as páginas de cada treino como foto. Cada envio com resultado conta como uma importação do dia.',
      type: 'info',
    });
  });
});
