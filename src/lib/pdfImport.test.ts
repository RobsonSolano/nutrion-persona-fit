import { describe, expect, it } from 'vitest';
import {
  PDF_MAX_BYTES,
  PDF_MAX_PAGES,
  PDF_MAX_SCANNED_PAGES,
  checkPdfLimits,
  formatPdfSize,
  noWorkoutsMessage,
  pdfErrorAlert,
  pdfErrorFromInvokeError,
  pdfLimitAlert,
  PdfImportError,
} from './pdfImport';

const MB = 1024 * 1024;

describe('limites', () => {
  it('iguais aos do contrato', () => {
    expect([PDF_MAX_BYTES, PDF_MAX_PAGES, PDF_MAX_SCANNED_PAGES]).toEqual([10 * MB, 12, 6]);
  });

  it('no limite passa', () => {
    expect(checkPdfLimits({ size: PDF_MAX_BYTES, pages: PDF_MAX_PAGES })).toEqual({ ok: true });
  });

  it('um byte a mais reprova por tamanho, antes das páginas', () => {
    expect(checkPdfLimits({ size: PDF_MAX_BYTES + 1, pages: 40 })).toEqual({ ok: false, reason: 'tamanho' });
  });

  it('13 páginas reprova; páginas desconhecidas passam', () => {
    expect(checkPdfLimits({ size: MB, pages: 13 })).toEqual({ ok: false, reason: 'paginas' });
    expect(checkPdfLimits({ size: MB, pages: null })).toEqual({ ok: true });
  });
});

describe('formatPdfSize', () => {
  it('KB abaixo de 1 MB, MB com vírgula acima', () => {
    expect(formatPdfSize(820 * 1024)).toBe('820 KB');
    expect(formatPdfSize(2.4 * MB)).toBe('2,4 MB');
    expect(formatPdfSize(MB)).toBe('1,0 MB');
    expect(formatPdfSize(10)).toBe('1 KB');
    expect(formatPdfSize(MB - 1)).toBe('1,0 MB');
  });
});

describe('pdfLimitAlert', () => {
  it('tamanho: sem a opção dos primeiros', () => {
    expect(pdfLimitAlert('tamanho', { size: 13.6 * MB, pages: 3 })).toEqual({
      title: 'Ficha muito grande',
      message:
        'O PDF tem 13,6 MB e o limite é 10 MB. Divida o PDF ou mande as páginas do treino como foto.',
      canFirst: false,
    });
  });

  it('tamanho: pouco acima do limite não vira "10,0 MB"', () => {
    expect(pdfLimitAlert('tamanho', { size: PDF_MAX_BYTES + 1, pages: null }).message).toContain('tem 10,1 MB');
  });

  it('páginas: oferece os 5 primeiros', () => {
    expect(pdfLimitAlert('paginas', { size: MB, pages: 20 })).toEqual({
      title: 'Ficha muito grande',
      message:
        'O PDF tem 20 páginas e o limite é 12. Você pode importar só os 5 primeiros treinos ou enviar os treinos separados.',
      canFirst: true,
    });
  });
});

describe('noWorkoutsMessage', () => {
  it('só pede para atualizar o app quando não há seletor de PDF', () => {
    expect(noWorkoutsMessage(true)).toMatch(/uma página por foto\.$/);
    expect(noWorkoutsMessage(false)).toBe(`${noWorkoutsMessage(true)} Se for PDF, atualize o app.`);
  });
});

describe('erros do PDF vindos da edge', () => {
  const invoke = (status: number, body: unknown) => ({
    context: new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
  });

  it('422 com senha e 422 inválido viram PdfImportError', async () => {
    const protegido = await pdfErrorFromInvokeError(invoke(422, { error: 'pdf_protegido' }));
    expect(protegido).toBeInstanceOf(PdfImportError);
    expect(protegido?.kind).toBe('protegido');
    expect((await pdfErrorFromInvokeError(invoke(422, { error: 'pdf_invalido' })))?.kind).toBe('invalido');
  });

  it('outros erros não são do PDF', async () => {
    expect(await pdfErrorFromInvokeError(invoke(400, { error: 'pdf_protegido' }))).toBeNull();
    expect(await pdfErrorFromInvokeError(invoke(422, { error: 'outro' }))).toBeNull();
    expect(await pdfErrorFromInvokeError(invoke(422, 'não é json'))).toBeNull();
    expect(await pdfErrorFromInvokeError(new Error('rede'))).toBeNull();
    expect(await pdfErrorFromInvokeError(null)).toBeNull();
  });

  it('textos dos avisos', () => {
    expect(pdfErrorAlert('protegido')).toEqual({
      title: 'PDF protegido',
      message: 'PDF protegido por senha; exporte sem senha.',
      type: 'warning',
    });
    expect(pdfErrorAlert('invalido')).toEqual({
      title: 'Não consegui abrir o PDF',
      message: 'Exporte o PDF de novo e tente outra vez, ou mande as páginas como foto.',
      type: 'warning',
    });
  });
});
