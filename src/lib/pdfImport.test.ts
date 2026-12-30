import { describe, expect, it } from 'vitest';
import {
  PDF_MAX_BYTES,
  PDF_MAX_PAGES,
  PDF_MAX_SCANNED_PAGES,
  checkPdfLimits,
  firstPagesToRender,
  keepPdfSourcePages,
  pdfTooLargeAlert,
  PDF_SCANNED_ALERT,
  formatPdfSize,
  noWorkoutsMessage,
  pdfErrorAlert,
  pdfErrorFromInvokeError,
  pdfLimitAlert,
  PdfImportError,
} from './pdfImport';
import { FichaMuitoGrandeError, fichaMuitoGrandeAlert } from './importTooLarge';

const MB = 1_000_000;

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
    expect(formatPdfSize(820_000)).toBe('820 KB');
    expect(formatPdfSize(2.4 * MB)).toBe('2,4 MB');
    expect(formatPdfSize(MB)).toBe('1,0 MB');
    expect(formatPdfSize(10)).toBe('1 KB');
    expect(formatPdfSize(MB - 1)).toBe('1,0 MB');
    expect(formatPdfSize(11_025_675)).toBe('11,0 MB');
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

  it('tamanho com renderizador: oferece os 5 primeiros', () => {
    expect(pdfLimitAlert('tamanho', { size: 13.6 * MB, pages: 3 }, { canRender: true })).toEqual({
      title: 'Ficha muito grande',
      message:
        'O PDF tem 13,6 MB e o limite é 10 MB. Você pode importar só os 5 primeiros treinos (as primeiras páginas vão como imagem) ou enviar os treinos separados.',
      canFirst: true,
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

describe('pdfTooLargeAlert', () => {
  const pdf = { size: 9 * MB, pages: 3 };

  it('413 com páginas usa o aviso de ficha grande do PDF', () => {
    const err = new FichaMuitoGrandeError({ pages: 3, workoutsDetected: 8 });
    expect(pdfTooLargeAlert(err, { firstTried: false, pdf, canRender: true })).toEqual(
      fichaMuitoGrandeAlert(err, false, 'pdf'),
    );
  });

  it('413 com 0 páginas é o arquivo grande demais para a edge', () => {
    const err = new FichaMuitoGrandeError({ pages: 0 });
    expect(pdfTooLargeAlert(err, { firstTried: false, pdf, canRender: false })).toEqual({
      title: 'Ficha muito grande',
      message: 'O PDF passou do limite de 10 MB. Divida o PDF ou mande as páginas do treino como foto.',
      canFirst: false,
    });
    expect(pdfTooLargeAlert(err, { firstTried: false, pdf, canRender: true }).canFirst).toBe(true);
    expect(pdfTooLargeAlert(err, { firstTried: true, pdf, canRender: true }).canFirst).toBe(false);
  });
});

describe('firstPagesToRender', () => {
  it('as primeiras 6, ou menos se o PDF tiver menos', () => {
    expect(firstPagesToRender(20)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(firstPagesToRender(2)).toEqual([1, 2]);
  });
});

describe('keepPdfSourcePages', () => {
  const resposta = {
    general_notes: 'x',
    workouts: [{ name: 'A', source_pages: [2] }, { name: 'B' }],
  };

  it('PDF mantém a página de origem', () => {
    expect(keepPdfSourcePages(resposta, true)).toBe(resposta);
  });

  it('foto e texto perdem a página de origem (não há "página N" na prévia)', () => {
    expect(keepPdfSourcePages(resposta, false)).toEqual({
      general_notes: 'x',
      workouts: [
        { name: 'A', source_pages: [] },
        { name: 'B', source_pages: [] },
      ],
    });
  });
});

describe('PDF escaneado sem renderizador', () => {
  it('manda as páginas como foto', () => {
    expect(PDF_SCANNED_ALERT).toEqual({
      title: 'PDF escaneado',
      message: 'Este PDF tem páginas escaneadas. Mande essas páginas como foto.',
      type: 'info',
    });
  });
});
