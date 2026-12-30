import { describe, expect, it } from 'vitest';
import {
  PAGE_MIN_CHARS,
  joinPdfPages,
  layoutPdf,
  toPdfTextItems,
  usefulCharCount,
  type RawPdfPage,
  type RawPdfTextItem,
} from './pdfLayout.ts';

const W = 595;
const H = 842;
const FONTE = 10;

/** Item no formato cru do PDF.js; `top` é a distância a partir do topo. */
function item(str: string, x: number, top: number, width = str.length * 5): RawPdfTextItem {
  return { str, width, height: FONTE, transform: [FONTE, 0, 0, FONTE, x, H - top] };
}

/** Uma linha por vez: cada célula é [x, texto]. */
function linha(top: number, ...celulas: [number, string][]): RawPdfTextItem[] {
  return celulas.map(([x, str]) => item(str, x, top));
}

function pagina(items: RawPdfTextItem[], page = 1): RawPdfPage {
  return { page, width: W, height: H, items };
}

const texto = (items: RawPdfTextItem[]) => layoutPdf([pagina(items)]).pages[0].text;

const EXERCICIOS = [
  'Supino reto com barra',
  'Crucifixo inclinado',
  'Tríceps na polia alta',
  'Puxada frontal aberta',
  'Remada curvada pronada',
  'Agachamento livre',
];

describe('toPdfTextItems', () => {
  it('converte para coordenadas a partir de cima', () => {
    expect(toPdfTextItems(pagina([item('Supino', 40, 72, 30)], 3))).toEqual([
      { page: 3, str: 'Supino', x: 40, y: 72, w: 30, h: 10 },
    ]);
  });

  it('usa transform[3] quando não há altura', () => {
    const cru = { str: 'a', width: 5, height: 0, transform: [12, 0, 0, -12, 1, 800] };
    expect(toPdfTextItems(pagina([cru]))[0].h).toBe(12);
  });

  it('descarta itens só de espaço e com transform incompleto', () => {
    const itens = [
      { str: '   ', width: 200, height: 0, transform: [10, 0, 0, 10, 40, 700] },
      { str: 'quebrado', width: 5, height: 10, transform: [10, 0] },
      { str: 'sem transform', width: 5, height: 10 } as unknown as RawPdfTextItem,
      item('ok', 40, 100),
    ];
    expect(toPdfTextItems(pagina(itens)).map((i) => i.str)).toEqual(['ok']);
  });
});

describe('usefulCharCount', () => {
  it('conta letras (com acento) e dígitos, sem pontuação', () => {
    expect(usefulCharCount('Série 4x10')).toBe(9);
    expect(usefulCharCount('... --- ||| • * _ ()')).toBe(0);
  });
});

describe('layoutPdf: linhas', () => {
  it('junta itens com y próximo em uma linha, em ordem de x', () => {
    const itens = [item('reto', 72, 102, 20), item('Supino', 40, 100, 30), item('barra', 95, 98, 25)];
    expect(texto(itens)).toBe('Supino reto barra');
  });

  it('cola pedaços da mesma palavra', () => {
    expect(texto([item('Agacha', 40, 100, 30), item('mento', 70, 100, 25)])).toBe('Agachamento');
  });

  it('separa linhas diferentes', () => {
    expect(texto([item('de baixo', 40, 114), item('de cima', 40, 100)])).toBe('de cima\nde baixo');
  });
});

describe('layoutPdf: tabela', () => {
  const tabela = [
    ...linha(100, [40, 'Supino reto'], [250, '4'], [300, '10-8'], [370, '60s'], [430, 'subir carga']),
    ...linha(114, [40, 'Crucifixo'], [250, '3'], [300, '12'], [370, '45s'], [430, 'controlar']),
    ...linha(128, [40, 'Tríceps polia'], [250, '3'], [300, '15'], [370, '45s'], [430, 'sem pausa']),
  ];

  it('separa com " | " as lacunas que se repetem em 3 linhas ou mais', () => {
    expect(texto(tabela).split('\n')[0]).toBe('Supino reto | 4 | 10-8 | 60s | subir carga');
  });

  it('lacuna isolada vira só espaço', () => {
    expect(texto(linha(100, [40, 'Aluno'], [300, 'Objetivo']))).toBe('Aluno Objetivo');
  });

  it('tabela larga não é confundida com duas colunas de página', () => {
    const larga = EXERCICIOS.flatMap((nome, i) =>
      linha(100 + i * 14, [40, nome], [250, '4'], [300, '10-12'], [370, '60s'], [430, 'controlar a descida']),
    );
    const linhas = texto(larga).split('\n');
    expect(linhas).toHaveLength(EXERCICIOS.length);
    expect(linhas[0]).toBe('Supino reto com barra | 4 | 10-12 | 60s | controlar a descida');
  });

  it('tabela com coluna de texto no meio da página também não vira duas colunas', () => {
    const itens = EXERCICIOS.flatMap((nome, i) =>
      linha(100 + i * 14, [40, nome], [260, 'Peitoral maior'], [400, '4'], [450, '10-12']),
    );
    expect(texto(itens).split('\n')[0]).toBe('Supino reto com barra | Peitoral maior | 4 | 10-12');
  });
});

describe('layoutPdf: duas colunas de página', () => {
  const corpo = EXERCICIOS.flatMap((nome, i) =>
    linha(130 + i * 14, [40, `${nome} A`], [320, `${nome} B`]),
  );

  it('lê a coluna esquerda inteira antes da direita, mantendo o título no topo', () => {
    const titulo = item('FICHA DE TREINO COMPLETA DO SEMESTRE', 180, 100, 240);
    expect(texto([titulo, ...corpo]).split('\n')).toEqual([
      'FICHA DE TREINO COMPLETA DO SEMESTRE',
      ...EXERCICIOS.map((n) => `${n} A`),
      ...EXERCICIOS.map((n) => `${n} B`),
    ]);
  });

  it('funciona com as colunas desalinhadas na vertical', () => {
    const itens = EXERCICIOS.flatMap((nome, i) => [
      item(`${nome} A`, 40, 130 + i * 14),
      item(`${nome} B`, 320, 137 + i * 14),
    ]);
    expect(texto(itens).split('\n')).toEqual([
      ...EXERCICIOS.map((n) => `${n} A`),
      ...EXERCICIOS.map((n) => `${n} B`),
    ]);
  });
});

// Limites conhecidos da leitura por posição. Os testes registram o que sai hoje:
// se uma mudança melhorar um deles, atualize a expectativa.
describe('pdfLayout: limites conhecidos', () => {
  const NOMES = ['Supino reto', 'Crucifixo inclinado', 'Puxada frontal', 'Remada curvada', 'Agachamento livre'];
  const MUSCULOS = ['Peitoral maior', 'Peitoral superior', 'Grande dorsal', 'Romboides todos', 'Quadríceps femoral'];

  it('tabela só de texto com a 2ª coluna no meio é lida como duas colunas de página', () => {
    const itens = NOMES.flatMap((nome, i) => [
      item(nome, 40, 130 + i * 14),
      item(MUSCULOS[i], 300, 130 + i * 14),
    ]);
    expect(texto(itens).split('\n')).toEqual([...NOMES, ...MUSCULOS]);
  });

  it('título atravessando o vão no meio da página impede a separação das colunas', () => {
    const bloco = (topo: number) =>
      NOMES.slice(0, 3).flatMap((nome, i) => [
        item(`${nome} A`, 40, topo + i * 14),
        item(`${nome} B`, 320, topo + i * 14),
      ]);
    const titulo = item('TREINOS DA SEGUNDA QUINZENA DO MÊS', 180, 200, 240);
    const linhas = texto([...bloco(130), titulo, ...bloco(230)]).split('\n');
    expect(linhas[0]).toBe('Supino reto A | Supino reto B');
    expect(linhas).toContain('TREINOS DA SEGUNDA QUINZENA DO MÊS');
  });
});

describe('layoutPdf: cabeçalho e rodapé', () => {
  const conteudo = (n: number) =>
    EXERCICIOS.slice(0, 3).flatMap((nome, i) => linha(200 + i * 14, [40, `${nome} ${n}`]));
  const com = (n: number) =>
    pagina(
      [...linha(30, [40, 'Academia Exemplo']), ...conteudo(n), ...linha(810, [260, `página ${n} de 2`])],
      n,
    );

  it('remove o que se repete (sem contar dígitos) em todas as páginas', () => {
    const { pages } = layoutPdf([com(1), com(2)]);
    for (const p of pages) {
      expect(p.text).not.toContain('Academia');
      expect(p.text).not.toContain('página');
      expect(p.text).toContain('Supino');
    }
  });

  it('mantém quando há só uma página', () => {
    expect(layoutPdf([com(1)]).pages[0].text).toContain('Academia Exemplo');
  });

  it('mantém o que não aparece em todas', () => {
    const outra = pagina(conteudo(3), 3);
    expect(layoutPdf([com(1), com(2), outra]).pages[0].text).toContain('Academia Exemplo');
  });

  it('não remove linha repetida no meio da página', () => {
    const meio = (n: number) => pagina([...conteudo(n), ...linha(400, [40, 'Descanso 60s'])], n);
    expect(layoutPdf([meio(1), meio(2)]).pages[0].text).toContain('Descanso 60s');
  });

  it('página só com cabeçalho e rodapé longos fica sem texto', () => {
    const cabecalho = linha(30, [40, 'Academia Exemplo Unidade Centro - Ficha de acompanhamento']);
    const escaneada = pagina(cabecalho, 3);
    const cheia = (n: number) => pagina([...cabecalho, ...conteudo(n)], n);
    const r = layoutPdf([cheia(1), cheia(2), escaneada]);
    expect(r.pagesWithoutText).toEqual([3]);
    expect(r.pages[2]).toEqual({ page: 3, text: '', hasText: false });
  });
});

describe('layoutPdf: páginas sem texto', () => {
  it('menos de PAGE_MIN_CHARS caracteres úteis = sem texto', () => {
    const r = layoutPdf([
      pagina([item('a'.repeat(PAGE_MIN_CHARS - 1), 40, 100), item('.....', 40, 120)], 1),
      pagina([item('a'.repeat(PAGE_MIN_CHARS), 40, 100)], 2),
      pagina([], 3),
    ]);
    expect(r.pages.map((p) => p.hasText)).toEqual([false, true, false]);
    expect(r.pagesWithoutText).toEqual([1, 3]);
  });

  it('entrada vazia ou malformada não lança', () => {
    expect(layoutPdf([])).toEqual({ pages: [], pagesWithoutText: [] });
    const semItens = { page: 1, width: W, height: H } as unknown as RawPdfPage;
    expect(layoutPdf([semItens]).pagesWithoutText).toEqual([1]);
  });
});

describe('joinPdfPages', () => {
  it('ordena e marca cada página', () => {
    expect(joinPdfPages([{ page: 2, text: 'dois' }, { page: 1, text: 'um' }])).toBe(
      '--- Página 1 ---\num\n\n--- Página 2 ---\ndois',
    );
  });

  it('corta em linha inteira', () => {
    const junto = joinPdfPages([{ page: 1, text: 'primeira linha\nsegunda linha' }], 40);
    expect(junto).toBe('--- Página 1 ---\nprimeira linha');
  });

  it('padrão de 40000 caracteres', () => {
    const junto = joinPdfPages([{ page: 1, text: 'linha de dez\n'.repeat(5000) }]);
    expect(junto.length).toBeLessThanOrEqual(40000);
    expect(junto.endsWith('linha de dez')).toBe(true);
  });

  it('sem páginas devolve vazio', () => {
    expect(joinPdfPages([])).toBe('');
  });
});

describe('desempenho', () => {
  it('12 páginas de 80 linhas em menos de 100 ms', () => {
    const paginas = Array.from({ length: 12 }, (_, p) =>
      pagina(
        Array.from({ length: 80 }, (_, i) =>
          linha(40 + i * 9.5, [40, 'Supino reto'], [250, '4'], [300, '10'], [370, '60s'], [430, 'carga']),
        ).flat(),
        p + 1,
      ),
    );
    const inicio = performance.now();
    layoutPdf(paginas);
    expect(performance.now() - inicio).toBeLessThan(100);
  });
});
