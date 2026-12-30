// pdfLayout sobre os itens reais das fichas de teste (tests/fixtures/treino-pdf,
// gravados por extrair-itens.mjs): o texto que vai para a IA traz cada exercício
// com a prescrição, na ordem de leitura.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FICHAS } from './fixtures/importPaths.ts';
import { IMPORT_LIMITS } from './importPipeline.ts';
import { joinPdfPages, layoutPdf, type RawPdfPage } from './pdfLayout.ts';

const json = (ficha: string, arquivo: string) =>
  JSON.parse(readFileSync(join(FICHAS, ficha, arquivo), 'utf8'));

const ler = (ficha: string) => layoutPdf(json(ficha, 'itens.json').pages as RawPdfPage[]);
const textoDe = (ficha: string) => joinPdfPages(ler(ficha).pages);

/** Trecho de cada exercício como está escrito na ficha, na ordem de leitura. */
const ESPERADO: Record<string, string[]> = {
  '01-planilha': [
    'Supino reto com barra | 4 | 10-8 | 90s',
    'Supino inclinado halteres | 3 | 12 | 60s',
    'Crucifixo na máquina | 3 | 15 | 45s',
    'Tríceps corda | 3 | 12 | 45s',
    'Tríceps testa | 3 | 10 | 60s',
    'Puxada frontal | 4 | 10 | 90s',
    'Remada curvada | 4 | 8-10 | 90s',
    'Remada baixa | 3 | 12 | 60s',
    'Rosca direta | 3 | 12 | 60s',
    'Rosca martelo | 3 | 12 | 60s',
    'Agachamento livre | 4 | 10 | 120s',
    'Leg press 45° | 4 | 12 | 90s',
    'Cadeira extensora | 3 | 15 | 45s',
    'Mesa flexora | 3 | 12 | 60s',
    'Panturrilha em pé | 4 | 20 | 30s',
  ],
  '02-texto-corrido': [
    'supino reto 4x10-8',
    'supino inclinado com halteres 3x12',
    'crucifixo reto 3x15',
    'tríceps na polia 3x12',
    'puxada frontal 4x10',
    'remada unilateral 3x12',
    'pulldown com corda 3x15',
    'rosca direta 3x10',
    'agachamento livre 4x8',
    'leg press 45° 4x12',
    'stiff 3x10',
    'panturrilha sentado 4x20',
  ],
  '03-dias-semana': [
    'Supino reto com barra 4x10-8 descanso 90s',
    'Bi-set 3x12: Supino inclinado com halteres',
    '+ Crucifixo reto com halteres',
    'Tríceps corda 3x12 drop set',
    'Tríceps testa 3x10 cadência 3010',
    'Puxada frontal 4x10',
    'Remada baixa 3x8 rest-pause',
    'Tri-set 3x15: Rosca direta com barra',
    '/ Rosca martelo',
    '/ Rosca concentrada',
    'Agachamento livre 4x10 cadência 4010',
    'Leg press 45° 4x12 descanso 1min',
    'Cadeira extensora 3x15 drop set',
    'Prancha 3x40"',
  ],
  '04-app-personal': [
    'Agachamento no Smith - 4x10 - descanso 90s',
    'Leg press 45° - 4x12 - descanso 90s',
    'Cadeira extensora - 3x15 - descanso 45s',
    'Cadeira abdutora - 3x20 - descanso 45s',
    'Puxada frente - 4x10 - descanso 60s',
    'Supino reto com halteres - 4x10 - descanso 60s',
    'Desenvolvimento com halteres - 3x12 - descanso 60s',
    'Elevação lateral - 3x15 - descanso 45s',
    'Elevação pélvica - 4x12 - descanso 90s',
    'Stiff com barra - 3x10 - descanso 60s',
    'Mesa flexora - 3x12 - descanso 45s',
    'Prancha - 3x30" - descanso 30s',
  ],
  '05-duas-colunas': [
    'Supino reto 4x10',
    'Supino inclinado 3x12',
    'Crucifixo 3x15',
    'Desenvolvimento 4x10',
    'Elevação lateral 3x15',
    'Tríceps pulley 3x12',
    'Puxada frontal 4x10',
    'Remada baixa 3x12',
    'Remada cavalinho 3x10',
    'Rosca direta 4x10',
    'Rosca martelo 3x12',
    'Encolhimento 3x15',
  ],
  // Ficha abreviada: os nomes do esperado.json são os normalizados pela IA.
  '06-abreviacoes': [
    'pulldown 4x12',
    'remada cav. 3x10',
    "supino inc. HBC 4x8 a 10 1'30\"",
    'rosca alt. HBC 3xF',
    "leg 45 4x15 desc 1'30\"",
    'extensora 3x12',
    'mesa flex. 3x12',
    'desenv. HBC 3x10',
  ],
  '07-aquecimento-cardio': [
    'Esteira 8 min',
    'Mobilidade de ombros 2x15',
    'Agachamento goblet 3x12',
    'Supino na máquina 3x12',
    'Remada sentada 3x12',
    'Bicicleta ergométrica 20 min',
  ],
};

type Esperado = { workouts: { exercises: { names: string[] }[] }[] };

describe('pdfLayout nas fichas de teste', () => {
  it.each(Object.keys(ESPERADO))('%s: exercícios e prescrições na ordem', (ficha) => {
    const texto = textoDe(ficha);
    let cursor = 0;
    for (const trecho of ESPERADO[ficha]) {
      const achado = texto.indexOf(trecho, cursor);
      expect(achado, trecho).toBeGreaterThanOrEqual(0);
      cursor = achado + trecho.length;
    }
  });

  // Garante que a lista acima não esqueceu exercício do esperado.json.
  it.each(Object.keys(ESPERADO))('%s: um trecho por exercício do esperado.json', (ficha) => {
    const exercicios = (json(ficha, 'esperado.json') as Esperado).workouts.flatMap((w) => w.exercises);
    expect(ESPERADO[ficha]).toHaveLength(exercicios.length);
    if (ficha === '06-abreviacoes') return;
    exercicios.forEach(({ names }, i) => {
      const trecho = ESPERADO[ficha][i].toLowerCase();
      expect(names.some((n) => trecho.includes(n.toLowerCase())), trecho).toBe(true);
    });
  });

  it('01: a tabela sai com " | " entre as colunas, inclusive o cabeçalho e a observação', () => {
    const linhas = textoDe('01-planilha').split('\n');
    expect(linhas).toContain('Exercício | Séries | Reps | Descanso | Obs.');
    expect(linhas).toContain('Supino reto com barra | 4 | 10-8 | 90s | Subir a carga');
  });

  it('04: remove o rodapé repetido e marca as três páginas', () => {
    const cru = JSON.stringify(json('04-app-personal', 'itens.json'));
    expect(cru).toContain('Gerado por AppPersonal — página 3 de 3');
    const texto = textoDe('04-app-personal');
    expect(texto).not.toContain('Gerado por AppPersonal');
    expect(texto.match(/^--- Página \d+ ---$/gm)).toEqual([
      '--- Página 1 ---',
      '--- Página 2 ---',
      '--- Página 3 ---',
    ]);
  });

  it('05: o Treino A vem inteiro antes do Treino B', () => {
    const texto = textoDe('05-duas-colunas');
    expect(texto.indexOf('Treino B')).toBeGreaterThan(texto.indexOf('Tríceps pulley 3x12'));
  });

  it('08: escaneada, as duas páginas ficam sem texto', () => {
    const { pages, pagesWithoutText } = ler('08-escaneado');
    expect(pagesWithoutText).toEqual([1, 2]);
    expect(pages.some((p) => p.hasText)).toBe(false);
  });

  it('09: não é treino, mas é página com texto', () => {
    const { pages, pagesWithoutText } = ler('09-sem-treino');
    expect(pagesWithoutText).toEqual([]);
    expect(pages.map((p) => p.hasText)).toEqual([true]);
  });

  // A folga até o limite é o que deixa a ficha passar numa importação só.
  it.each(['01-planilha', '04-app-personal', '05-duas-colunas'])('%s cabe no limite de entrada', (ficha) => {
    expect(IMPORT_LIMITS.inputText).toBe(4000);
    expect(textoDe(ficha).length).toBeLessThan(3500);
  });
});
