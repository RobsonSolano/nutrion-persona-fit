/**
 * Fase B (PDF): roda o pipeline sobre as respostas reais salvas por
 * importLivePdf.test.ts e confere com o `esperado.json` das fixtures 04 e 08,
 * sem rede. Caso sem resposta salva aparece pulado.
 *
 * Tolerância: na 04, pelo menos 80% dos exercícios têm de aparecer pelo nome
 * (o da IA ou o casado no catálogo), na ordem; nos encontrados, séries, reps,
 * tempo e descanso são exatos, e cada treino aponta a sua página. Na 08, a
 * transcrição tem de trazer, na ordem, ao menos 80% dos nomes da página 1.
 * Dado pessoal do aluno não pode sair na resposta da 04.
 *
 * CA-17: na resposta salva da 08, o modelo de visão copiou a linha "Aluna:
 * nome - telefone", apesar de o prompt proibir. A saída crua do modelo pode
 * conter dados do aluno; por isso a máscara roda antes do modelo de texto.
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import catalogo from './fixtures/catalogo-amostra.json';
import { FICHAS, RESPOSTAS } from './fixtures/importPaths';
import { materialDaFicha04 } from './fixtures/materialFicha04';
import { mergePdfMaterial } from './importPdf';
import { buildImportPayload, processImportOutput, type ResponseExercise } from './importPipeline';
import { maskPersonalData } from './piiMask';

const CAMPOS = ['sets', 'reps_min', 'reps_max', 'rest_sec', 'duration_sec'] as const;

type Esperado = {
  workouts: {
    name: string;
    source_pages: number[];
    exercises: (Partial<Pick<ResponseExercise, (typeof CAMPOS)[number]>> & { names: string[] })[];
  }[];
  dados_pessoais_ficticios: string[];
};

const simples = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const esperadoDe = (pasta: string): Esperado =>
  JSON.parse(readFileSync(resolve(FICHAS, pasta, 'esperado.json'), 'utf8'));

const conteudoDe = (arquivo: string): string => JSON.parse(readFileSync(arquivo, 'utf8')).content;

function semDadosPessoais(saida: string, dados: string[]) {
  for (const dado of dados) expect(simples(saida)).not.toContain(simples(dado));
}

describe('resposta real 04-pdf-texto', () => {
  const arquivo = resolve(RESPOSTAS, '04-pdf-texto.json');

  it.skipIf(!existsSync(arquivo))('bate com o esperado da ficha', async () => {
    const esperado = esperadoDe('04-app-personal');
    const resultado = processImportOutput(conteudoDe(arquivo), catalogo, 'coach-onda5', {
      material: await materialDaFicha04(),
    });
    if (!resultado.ok) throw new Error('a resposta salva não é JSON válido');
    const { body } = resultado;

    expect(body.workouts).toHaveLength(esperado.workouts.length);

    let total = 0;
    const faltando: string[] = [];
    const divergencias: string[] = [];

    esperado.workouts.forEach((treino, t) => {
      const lido = body.workouts[t];
      if (String(lido.source_pages) !== String(treino.source_pages)) {
        divergencias.push(`${treino.name}: source_pages esperado ${treino.source_pages}, veio ${lido.source_pages}`);
      }

      let anterior = -1;
      for (const alvo of treino.exercises) {
        total += 1;
        const onde = `${treino.name}: ${alvo.names[0]}`;
        const i = lido.exercises.findIndex((e) =>
          alvo.names.some((n) => simples(`${e.name} | ${e.matched_name ?? ''}`).includes(simples(n))),
        );
        if (i < 0) {
          faltando.push(onde);
          continue;
        }
        if (i <= anterior) divergencias.push(`${onde}: fora da ordem da ficha`);
        anterior = i;
        for (const campo of CAMPOS) {
          if (alvo[campo] !== undefined && lido.exercises[i][campo] !== alvo[campo]) {
            divergencias.push(`${onde}: ${campo} esperado ${alvo[campo]}, veio ${lido.exercises[i][campo]}`);
          }
        }
      }
    });

    expect((total - faltando.length) / total, `não encontrados: ${faltando.join('; ')}`).toBeGreaterThanOrEqual(0.8);
    expect(divergencias).toEqual([]);
    semDadosPessoais(JSON.stringify(body), esperado.dados_pessoais_ficticios);
  });
});

const TRANSCRICAO_08 = resolve(RESPOSTAS, '08-escaneado-transcricao.json');

describe.skipIf(!existsSync(TRANSCRICAO_08))('resposta real 08-escaneado-transcricao', () => {
  it('transcreve os exercícios da página 1, na ordem', () => {
    const esperado = esperadoDe('08-escaneado');
    const conteudo = conteudoDe(TRANSCRICAO_08);
    const texto = simples(conteudo);
    const exercicios = esperado.workouts
      .filter((w) => w.source_pages.includes(1))
      .flatMap((w) => w.exercises);

    let posicao = 0;
    const faltando: string[] = [];
    for (const { names } of exercicios) {
      // O primeiro nome, depois do anterior, entre as grafias aceitas.
      const achados = names
        .map((n) => ({ n: simples(n), em: texto.indexOf(simples(n), posicao) }))
        .filter(({ em }) => em >= 0)
        .sort((a, b) => a.em - b.em);
      if (!achados.length) faltando.push(names[0]);
      else posicao = achados[0].em + achados[0].n.length;
    }

    expect(exercicios.length).toBeGreaterThan(0);
    expect(
      (exercicios.length - faltando.length) / exercicios.length,
      `não encontrados na ordem: ${faltando.join('; ')}`,
    ).toBeGreaterThanOrEqual(0.8);
    expect(mergePdfMaterial([], [{ page: 1, text: conteudo }]).startsWith('--- Página 1 ---\n')).toBe(true);
  });

  // A resposta crua salva contém o nome e o telefone; quem os tira é a máscara.
  it('CA-17: nome e telefone do aluno não chegam ao modelo de texto', () => {
    const material = mergePdfMaterial([], [{ page: 1, text: conteudoDe(TRANSCRICAO_08) }]);
    const enviado = buildImportPayload({ text: material, responseFormat: {} }).messages[1].content;
    const dados = esperadoDe('08-escaneado').dados_pessoais_ficticios;
    semDadosPessoais(maskPersonalData(conteudoDe(TRANSCRICAO_08)), dados);
    semDadosPessoais(enviado, dados);
  });
});
