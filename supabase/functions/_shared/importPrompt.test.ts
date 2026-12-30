import { describe, expect, it } from 'vitest';
import { IMPORT_FEW_SHOT, IMPORT_PROMPT_VERSION, buildImportSystemPrompt } from './importPrompt.ts';
import { GROUP_SLUGS, MODALITIES, TECHNIQUES, validateImportOutput } from './importSchema.ts';
import { parsePrescription } from './prescription.ts';

// CA-11: toda variação de ficha listada na spec precisa de exemplo.
const ETIQUETAS = [
  'tabela', 'texto_corrido', 'dia_semana', 'abc', 'um_por_pagina', 'varios_na_pagina',
  'bi_set', 'tri_set', 'drop_set', 'rest_pause', 'piramide', 'isometria', 'cadencia',
  'aquecimento', 'cardio', 'observacoes', 'dados_aluno',
];

const treinos = () => IMPORT_FEW_SHOT.flatMap((e) => e.saida.workouts);
const exercicios = () => treinos().flatMap((w) => w.exercises);

describe('exemplos few-shot da importação', () => {
  it('tem versão e de 7 a 10 exemplos curtos', () => {
    expect(IMPORT_PROMPT_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}\.\d+$/);
    expect(IMPORT_FEW_SHOT.length).toBeGreaterThanOrEqual(7);
    expect(IMPORT_FEW_SHOT.length).toBeLessThanOrEqual(10);
    for (const e of IMPORT_FEW_SHOT) {
      expect(e.entrada.split('\n').length, e.titulo).toBeLessThanOrEqual(12);
    }
  });

  it('cobre todas as variações do CA-11, só com etiquetas conhecidas', () => {
    const cobertas = new Set(IMPORT_FEW_SHOT.flatMap((e) => e.cobre));
    expect([...cobertas].sort()).toEqual([...ETIQUETAS].sort());
  });

  // Chave fora do schema, valor fora das listas fechadas ou das faixas do
  // CA-10 faz a saída do validador (T05) diferir do exemplo.
  it('cada saída passa idêntica pelo validador do schema', () => {
    for (const e of IMPORT_FEW_SHOT) {
      expect(validateImportOutput(e.saida), e.titulo).toStrictEqual(e.saida);
    }
  });

  it('todo treino tem exercícios, e grupo e técnica preenchidos em cada um', () => {
    for (const w of treinos()) expect(w.exercises.length).toBeGreaterThan(0);
    for (const x of exercicios()) {
      expect(x.group_slug, x.name_raw).not.toBeNull();
      expect(x.technique, x.name_raw).not.toBeNull();
    }
  });

  // O validador (T05) preenche e compara estes campos com o parser: a T09 exige
  // que cada exemplo saia idêntico dele.
  it('os números de cada exercício batem com o que o parser lê do reps_text', () => {
    const campos = ['sets', 'reps_min', 'reps_max', 'duration_sec', 'rest_sec', 'cadence', 'technique'] as const;
    for (const x of exercicios()) {
      if (x.reps_text === null) continue;
      const lido = parsePrescription(x.reps_text);
      for (const c of campos) {
        if (lido[c] !== null) expect(x[c], `${x.name_raw} (${x.reps_text}) ${c}`).toBe(lido[c]);
      }
      if (lido.is_cardio) expect(x.is_cardio, x.name_raw).toBe(true);
    }
  });

  it('não devolve dado pessoal do cabeçalho', () => {
    const exemplo = IMPORT_FEW_SHOT.find((e) => e.cobre.includes('dados_aluno'))!;
    const dados = ['Marcos', 'Teste Lima', '90000-1234', 'marcos.teste@exemplo.com', '000.111.222-33'];
    for (const d of dados) expect(exemplo.entrada).toContain(d);
    for (const e of IMPORT_FEW_SHOT) {
      const saida = JSON.stringify(e.saida);
      for (const d of [...dados, '34 anos', '82 kg']) expect(saida).not.toContain(d);
    }
  });
});

describe('buildImportSystemPrompt', () => {
  const prompt = buildImportSystemPrompt();

  it('manda ignorar os dados pessoais do aluno', () => {
    expect(prompt).toContain(
      'Ignore os dados do aluno (nome, contato, documento, idade, peso, medidas) e nunca os devolva',
    );
  });

  it('entende o marcador de página do PDF e o de imagem', () => {
    expect(prompt).toContain(
      "source_pages e page: número da página do PDF (marcador '--- Página N ---') ou da imagem ('--- imagem N ---'), a partir de 1; em texto puro, [] e null.",
    );
  });

  it('um exemplo mostra o marcador de página virando source_pages', () => {
    const exemplo = IMPORT_FEW_SHOT.find((e) => e.entrada.includes('--- Página 1 ---'))!;
    expect(exemplo.entrada).toContain('--- Página 2 ---');
    expect(exemplo.saida.workouts.map((w) => w.source_pages)).toEqual([[1], [2]]);
  });

  it('traz a regra do group_slug por exercício e a tabela do CA-11', () => {
    expect(prompt).toContain('group_slug em CADA exercício');
    expect(prompt).toContain('12-10-8 = 3 séries, 8–12, técnica piramide');
    for (const trecho of ['4x10-8', '3xF', 'cadência 3010', '1min30', '20 min esteira', 'superset_group']) {
      expect(prompt).toContain(trecho);
    }
    for (const t of TECHNIQUES) expect(prompt).toContain(t);
    for (const g of GROUP_SLUGS) expect(prompt).toContain(g);
    for (const m of MODALITIES) expect(prompt).toContain(m);
  });

  it('leva cada exemplo com o JSON numa linha só', () => {
    const linhas = prompt.split('\n');
    for (const e of IMPORT_FEW_SHOT) {
      expect(prompt).toContain(e.entrada);
      expect(linhas).toContain(`Saída: ${JSON.stringify(e.saida)}`);
    }
  });

  // ~3.500 tokens (caracteres/4): a entrada real (fixture 3) deu 4,8k com o material.
  it('cabe no orçamento de tokens', () => {
    expect(prompt.length).toBeLessThanOrEqual(14000);
  });
});
