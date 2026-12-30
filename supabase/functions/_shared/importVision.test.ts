import { describe, expect, it } from 'vitest';
import {
  VISION_MAX_TOKENS,
  VISION_MAX_WAIT_MS,
  VISION_MIN_TOKENS,
  VISION_OTPM,
  VISION_WINDOW_MS,
  buildTranscriptionPayload,
  countWorkoutHeadings,
  fichaMuitoGrandeBody,
  joinTranscriptions,
  planVisionCall,
  prepareMaterial,
  transcribeImages,
} from './importVision.ts';
import { isRequestTooLarge } from './groqRetry.ts';
import { IMPORT_LIMITS } from './importPipeline.ts';

const FICHA_3 = [
  'FICHA DE TREINO - HIPERTROFIA',
  'SEGUNDA - Peito e tríceps',
  'Supino reto com barra 4x10-8',
  'QUARTA - Costas e bíceps',
  'Puxada frontal 4x10',
  'SEXTA - Pernas e abdômen',
  'Agachamento livre 4x10',
].join('\n');

describe('limites da visão', () => {
  it('max_tokens da transcrição cabe no limite de saída por minuto do plano grátis', () => {
    expect(VISION_OTPM).toBe(1000);
    expect(VISION_MAX_TOKENS).toBeLessThan(VISION_OTPM);
    expect(VISION_MIN_TOKENS).toBeLessThan(VISION_MAX_TOKENS);
  });
});

describe('buildTranscriptionPayload', () => {
  it('pede só a transcrição em texto, sem schema, com max_tokens baixo', () => {
    const p = buildTranscriptionPayload({ base64: 'AAA', mime: 'image/png' }, 700);
    expect(p.max_tokens).toBe(700);
    expect(p.temperature).toBe(0);
    expect(p).not.toHaveProperty('response_format');
    expect(p).not.toHaveProperty('model');
    expect(p.messages[0].role).toBe('system');
    expect(p.messages[0].content).toMatch(/transcrev|copie/i);
    const partes = p.messages[1].content as { type: string; image_url?: { url: string } }[];
    expect(partes.find((x) => x.type === 'image_url')?.image_url?.url).toBe('data:image/png;base64,AAA');
  });

  it('jpeg é o padrão e o prompt é curto', () => {
    const p = buildTranscriptionPayload({ base64: 'BBB' }, VISION_MAX_TOKENS);
    const partes = p.messages[1].content as { type: string; image_url?: { url: string } }[];
    expect(partes.find((x) => x.type === 'image_url')?.image_url?.url).toBe('data:image/jpeg;base64,BBB');
    expect((p.messages[0].content as string).length).toBeLessThan(800);
  });
});

describe('joinTranscriptions', () => {
  it('junta na ordem com marcador por imagem e ignora página vazia', () => {
    expect(joinTranscriptions(['Treino A\nSupino 3x10', '  ', 'Treino B'])).toBe(
      '--- imagem 1 ---\nTreino A\nSupino 3x10\n\n--- imagem 3 ---\nTreino B',
    );
  });

  it('página "SEM TEXTO" não entra', () => {
    expect(joinTranscriptions(['SEM TEXTO', 'Treino A'])).toBe('--- imagem 2 ---\nTreino A');
    expect(joinTranscriptions(['SEM TEXTO.'])).toBe('');
  });
});

describe('countWorkoutHeadings', () => {
  it('conta títulos por dia da semana, letra ou número', () => {
    expect(countWorkoutHeadings(FICHA_3)).toBe(3);
    expect(countWorkoutHeadings('TREINO A\npulldown 4x12\n\nTREINO B\nleg 45')).toBe(2);
    expect(countWorkoutHeadings('Dia 1\nsupino\nDia 2\nremada\nTreino 3\nagachamento')).toBe(3);
  });

  it('não confunde cabeçalho nem exercício com treino', () => {
    expect(countWorkoutHeadings('FICHA DE TREINO - HIPERTROFIA\nSupino 3x10\nTreino de força')).toBe(0);
  });
});

describe('prepareMaterial', () => {
  it('dentro do limite passa igual (a máscara fica no buildImportPayload)', () => {
    expect(prepareMaterial('Treino A\nSupino 3x10', null)).toEqual({ ok: true, material: 'Treino A\nSupino 3x10' });
  });

  it('acima do limite de entrada é ficha muito grande', () => {
    const grande = Array.from({ length: 400 }, (_, i) => `Exercício ${i} 3x10`).join('\n');
    expect(grande.length).toBeGreaterThan(IMPORT_LIMITS.inputText);
    expect(prepareMaterial(grande, null)).toEqual({ ok: false });
  });

  it('com "os primeiros treinos" corta na última linha inteira dentro do limite', () => {
    const grande = Array.from({ length: 400 }, (_, i) => `Exercício ${i} 3x10`).join('\n');
    const r = prepareMaterial(grande, 5);
    if (!r.ok) throw new Error('esperava ok');
    expect(r.material.length).toBeLessThanOrEqual(IMPORT_LIMITS.inputText);
    expect(grande.startsWith(r.material)).toBe(true);
    expect(grande[r.material.length]).toBe('\n');
  });
});

describe('isRequestTooLarge', () => {
  const corpo = (message: string, type = 'tokens') =>
    JSON.stringify({ error: { message, type, code: 'rate_limit_exceeded' } });

  it('429 "Request too large" (OTPM/TPM) e 413 são ficha grande', () => {
    expect(
      isRequestTooLarge(429, corpo('Request too large for model `qwen/qwen3.8-27b` ... output tokens per minute (OTPM): Limit 1000, Requested 2201.')),
    ).toBe(true);
    expect(isRequestTooLarge(413, '<html>Request Entity Too Large</html>')).toBe(true);
  });

  it('429 de janela cheia (tente de novo em Xs) não é', () => {
    expect(isRequestTooLarge(429, corpo('Rate limit reached for model ... Please try again in 7.5s.'))).toBe(false);
    expect(isRequestTooLarge(500, corpo('Request too large'))).toBe(false);
  });
});

describe('planVisionCall', () => {
  const t0 = 1_000_000;

  it('sem uso na janela: chamada cheia sem esperar', () => {
    expect(planVisionCall([], t0)).toEqual({ waitMs: 0, maxTokens: VISION_MAX_TOKENS });
  });

  it('com sobra na janela: usa a sobra sem esperar', () => {
    expect(planVisionCall([{ at: t0 - 10_000, tokens: 300 }], t0)).toEqual({
      waitMs: 0,
      maxTokens: VISION_OTPM - 300,
    });
  });

  it('sobra pequena: espera o uso antigo sair da janela e faz chamada cheia', () => {
    expect(planVisionCall([{ at: t0 - 10_000, tokens: 800 }], t0)).toEqual({
      waitMs: VISION_WINDOW_MS - 10_000,
      maxTokens: VISION_MAX_TOKENS,
    });
  });

  it('cheia forçada: espera até caber a chamada cheia', () => {
    const uso = [
      { at: t0 - 50_000, tokens: 200 },
      { at: t0 - 5_000, tokens: 300 },
    ];
    expect(planVisionCall(uso, t0)).toEqual({ waitMs: 0, maxTokens: 500 });
    // sair só o de 200 deixa 700 livres (< 900): espera o de 300 também.
    expect(planVisionCall(uso, t0, true)).toEqual({ waitMs: VISION_WINDOW_MS - 5_000, maxTokens: VISION_MAX_TOKENS });
  });
});

// ---------------------------------------------------------------------------
// transcribeImages: rede e relógio falsos

type Fake = { status?: number; content?: string; finish?: string; tokens?: number; body?: string; retryAfter?: string };

function fakeGroq(respostas: Fake[]) {
  let clock = 0;
  const chamadas: { maxTokens: number; at: number }[] = [];
  const esperas: number[] = [];
  const call = async (payload: { max_tokens: number }) => {
    chamadas.push({ maxTokens: payload.max_tokens, at: clock });
    const r = respostas.shift();
    if (!r) throw new Error('chamada a mais');
    clock += 2_000;
    if (r.status && r.status !== 200) {
      return new Response(r.body ?? '{}', {
        status: r.status,
        headers: r.retryAfter ? { 'retry-after': r.retryAfter } : {},
      });
    }
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: r.content ?? '' }, finish_reason: r.finish ?? 'stop' }],
        usage: { completion_tokens: r.tokens ?? 200, total_tokens: (r.tokens ?? 200) + 1000 },
      }),
    );
  };
  return {
    chamadas,
    esperas,
    deps: {
      call,
      now: () => clock,
      sleep: async (ms: number) => {
        esperas.push(ms);
        clock += ms;
      },
    },
  };
}

const img = { base64: 'AAA' };
const tooLargeBody = JSON.stringify({ error: { message: 'Request too large for model', type: 'tokens' } });

describe('transcribeImages', () => {
  it('uma imagem: transcreve e devolve o texto e os tokens', async () => {
    const g = fakeGroq([{ content: ' Treino A\nSupino 3x10 ', tokens: 250 }]);
    const r = await transcribeImages([img], null, g.deps);
    expect(r).toEqual({ ok: true, pages: ['Treino A\nSupino 3x10'], tokens: 1250 });
    expect(g.chamadas).toEqual([{ maxTokens: VISION_MAX_TOKENS, at: 0 }]);
  });

  it('várias imagens em ordem, usando a sobra da janela sem esperar', async () => {
    const g = fakeGroq([
      { content: 'p1', tokens: 200 },
      { content: 'p2', tokens: 200 },
      { content: 'p3', tokens: 200 },
    ]);
    const r = await transcribeImages([img, img, img], null, g.deps);
    expect(r.ok && r.pages).toEqual(['p1', 'p2', 'p3']);
    expect(g.chamadas.map((c) => c.maxTokens)).toEqual([VISION_MAX_TOKENS, 800, 600]);
    expect(g.esperas).toEqual([]);
  });

  it('corte com max_tokens reduzido: espera a janela e refaz a página cheia', async () => {
    const g = fakeGroq([
      { content: 'p1', tokens: 500 },
      { content: 'p2 cortad', tokens: 500, finish: 'length' },
      { content: 'p2 inteira', tokens: 700 },
    ]);
    const r = await transcribeImages([img, img], null, g.deps);
    expect(r.ok && r.pages).toEqual(['p1', 'p2 inteira']);
    expect(g.chamadas.map((c) => c.maxTokens)).toEqual([VISION_MAX_TOKENS, 500, VISION_MAX_TOKENS]);
    expect(g.esperas).toHaveLength(1);
  });

  it('página cortada com max_tokens cheio é ficha muito grande', async () => {
    const g = fakeGroq([{ content: 'Treino A\nSupino 3x10\nRem', tokens: VISION_MAX_TOKENS, finish: 'length' }]);
    const r = await transcribeImages([img], null, g.deps);
    expect(r).toMatchObject({ ok: false, error: 'ficha_muito_grande', reason: 'transcricao', pages: [] });
  });

  it('com "os primeiros treinos", a página cortada vale até a última linha inteira e para ali', async () => {
    const g = fakeGroq([{ content: 'Treino A\nSupino 3x10\nRem', tokens: VISION_MAX_TOKENS, finish: 'length' }]);
    const r = await transcribeImages([img, img], 5, g.deps);
    expect(r).toEqual({ ok: true, pages: ['Treino A\nSupino 3x10'], tokens: VISION_MAX_TOKENS + 1000 });
    expect(g.chamadas).toHaveLength(1);
  });

  it('espera total acima do limite: para com ficha muito grande', async () => {
    const g = fakeGroq([
      { content: 'p1', tokens: 850 },
      { content: 'p2', tokens: 850 },
      { content: 'p3', tokens: 850 },
    ]);
    const r = await transcribeImages([img, img, img], null, g.deps);
    expect(r).toMatchObject({ ok: false, error: 'ficha_muito_grande', reason: 'paginas', pages: ['p1', 'p2'] });
    expect(g.esperas.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(VISION_MAX_WAIT_MS);
  });

  it('espera acima do limite com "os primeiros treinos": segue com as páginas lidas', async () => {
    const g = fakeGroq([
      { content: 'p1', tokens: 850 },
      { content: 'p2', tokens: 850 },
    ]);
    const r = await transcribeImages([img, img, img], 5, g.deps);
    expect(r).toEqual({ ok: true, pages: ['p1', 'p2'], tokens: 2 * (850 + 1000) });
  });

  it('429 "Request too large" é ficha muito grande', async () => {
    const g = fakeGroq([{ status: 429, body: tooLargeBody }]);
    const r = await transcribeImages([img], null, g.deps);
    expect(r).toMatchObject({ ok: false, error: 'ficha_muito_grande', reason: 'limite_tokens', pages: [] });
  });

  it('429 de janela cheia: espera o retry-after e tenta de novo uma vez', async () => {
    const g = fakeGroq([
      { status: 429, body: '{"error":{"message":"Rate limit reached"}}', retryAfter: '12' },
      { content: 'p1' },
    ]);
    const r = await transcribeImages([img], null, g.deps);
    expect(r.ok && r.pages).toEqual(['p1']);
    expect(g.esperas).toEqual([12_000]);
  });

  it('429 de janela cheia duas vezes (ou espera longa demais) devolve rate_limit', async () => {
    const g = fakeGroq([{ status: 429, body: '{}', retryAfter: '600' }]);
    expect(await transcribeImages([img], null, g.deps)).toMatchObject({
      ok: false,
      error: 'rate_limit',
      retryAfterSeconds: 600,
    });
  });

  it('outro erro da Groq devolve ai_failed com o status', async () => {
    const g = fakeGroq([{ status: 400, body: '{"error":{"message":"bad image"}}' }]);
    expect(await transcribeImages([img], null, g.deps)).toMatchObject({ ok: false, error: 'ai_failed', status: 400 });
  });
});

describe('fichaMuitoGrandeBody', () => {
  it('corpo tipado com páginas e treinos detectados', () => {
    expect(
      fichaMuitoGrandeBody({ reason: 'transcricao', pages: 3, material: FICHA_3 }),
    ).toEqual({
      error: 'ficha_muito_grande',
      reason: 'transcricao',
      detail: expect.stringContaining('Ficha muito grande'),
      pages: 3,
      workouts_detected: 3,
    });
  });

  it('leitura interrompida: não informa a contagem parcial de treinos', () => {
    const body = fichaMuitoGrandeBody({ reason: 'paginas', pages: 4, material: FICHA_3, partial: true });
    expect(body.pages).toBe(4);
    expect(body.workouts_detected).toBeNull();
  });

  it('sem título reconhecível, treinos detectados é null', () => {
    expect(fichaMuitoGrandeBody({ reason: 'entrada', pages: 0, material: 'supino' }).workouts_detected).toBeNull();
  });
});
