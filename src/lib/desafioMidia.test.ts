import { describe, expect, it } from 'vitest';
import {
  BUCKET_MIDIA,
  CAPA_ALTURA,
  CAPA_LARGURA,
  CAPA_QUALIDADE,
  FORMATO_FILTRO,
  LIMITE_ALVO_BYTES,
  LIMITE_BUCKET_BYTES,
  QUALIDADE_SEGUNDA_TENTATIVA,
  acoesCapa,
  cabeNoBucket,
  caminhoCapa,
  deveBloquearFoto,
  qualidadeDaTentativa,
  recorte16x9,
} from './desafioMidia';

describe('constantes da capa', () => {
  it('seguem a spec', () => {
    expect(BUCKET_MIDIA).toBe('challenge-media');
    expect([CAPA_LARGURA, CAPA_ALTURA]).toEqual([1280, 720]);
    expect(CAPA_QUALIDADE).toBe(0.75);
    expect(QUALIDADE_SEGUNDA_TENTATIVA).toBe(0.55);
    expect(LIMITE_ALVO_BYTES).toBe(300 * 1024);
    expect(LIMITE_BUCKET_BYTES).toBe(500 * 1024);
    expect(FORMATO_FILTRO).toBe('webp');
  });

  it('caminhoCapa usa nome fixo na pasta do desafio', () => {
    expect(caminhoCapa('abc')).toBe('abc/cover.webp');
  });
});

describe('recorte16x9', () => {
  it('foto em pé corta em cima e embaixo, centralizado', () => {
    expect(recorte16x9(3000, 4000)).toEqual({ originX: 0, originY: 1156, width: 3000, height: 1687 });
  });

  it('panorâmica corta nas laterais, centralizado', () => {
    expect(recorte16x9(4000, 1000)).toEqual({ originX: 1111, originY: 0, width: 1777, height: 1000 });
  });

  it('imagem já 16:9 fica inteira', () => {
    expect(recorte16x9(1920, 1080)).toEqual({ originX: 0, originY: 0, width: 1920, height: 1080 });
  });

  it('devolve inteiros e nunca passa da imagem', () => {
    for (const [l, a] of [[1, 1], [2, 1], [333, 777], [1366, 768], [4032, 3024], [999, 562]]) {
      const r = recorte16x9(l, a);
      for (const v of Object.values(r)) expect(Number.isInteger(v)).toBe(true);
      expect(r.width).toBeGreaterThan(0);
      expect(r.height).toBeGreaterThan(0);
      expect(r.originX + r.width).toBeLessThanOrEqual(l);
      expect(r.originY + r.height).toBeLessThanOrEqual(a);
    }
  });
});

describe('acoesCapa', () => {
  it('recorta e reduz para 1280 x 720', () => {
    expect(acoesCapa(4032, 3024)).toEqual([
      { crop: recorte16x9(4032, 3024) },
      { resize: { width: 1280, height: 720 } },
    ]);
  });

  it('recorte com 1280 de largura ainda passa pelo resize', () => {
    expect(acoesCapa(1280, 960)).toHaveLength(2);
  });

  it('não amplia quando o recorte é menor que 1280 de largura', () => {
    expect(acoesCapa(800, 600)).toEqual([{ crop: recorte16x9(800, 600) }]);
    // Imagem larga, mas baixa: o recorte fica estreito.
    expect(acoesCapa(3000, 500)).toEqual([{ crop: recorte16x9(3000, 500) }]);
  });
});

describe('compressão', () => {
  it('primeira tentativa usa 0,75', () => {
    expect(qualidadeDaTentativa(null)).toBe(0.75);
  });

  it('refaz com 0,55 só quando a primeira passou de 300 KB', () => {
    expect(qualidadeDaTentativa(300 * 1024 + 1)).toBe(0.55);
    expect(qualidadeDaTentativa(300 * 1024)).toBeNull();
    expect(qualidadeDaTentativa(10_000)).toBeNull();
  });

  it('cabeNoBucket respeita o limite de 500 KB', () => {
    expect(cabeNoBucket(512000)).toBe(true);
    expect(cabeNoBucket(512001)).toBe(false);
  });
});

describe('deveBloquearFoto', () => {
  it('bloqueia só o veredito reprovada', () => {
    expect(deveBloquearFoto({ veredito: 'reprovada' })).toBe(true);
    expect(deveBloquearFoto({ veredito: 'reprovada', motivo: 'nudez' })).toBe(true);
  });

  it('publica em qualquer outro caso', () => {
    for (const r of [
      { veredito: 'aprovada' },
      { veredito: 'indefinido' },
      { veredito: 'REPROVADA' },
      {},
      null,
      undefined,
      'reprovada',
      42,
    ]) {
      expect(deveBloquearFoto(r), JSON.stringify(r)).toBe(false);
    }
  });
});
