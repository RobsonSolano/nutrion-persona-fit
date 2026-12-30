/**
 * Roda o pipeline da edge sobre as respostas reais salvas por
 * importLive.test.ts e confere com o `esperado.json` de cada ficha, sem rede.
 * Caso sem resposta salva aparece pulado.
 *
 * Tolerância: os exercícios são procurados pelo nome (o da IA ou o casado no
 * catálogo), e pelo menos 80% têm de aparecer, na ordem da ficha. Nos
 * encontrados, séries, reps, tempos, cadência, técnica, pares e notas são
 * exatos. Todos os trechos ilegíveis têm de cair em `unparsed_segments` e
 * nenhum dado pessoal pode sair.
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import catalogo from './fixtures/catalogo-amostra.json';
import { FICHAS, RESPOSTAS } from './fixtures/importPaths';
import { processImportOutput, type ResponseExercise } from './importPipeline';

const CAMPOS = ['sets', 'reps_min', 'reps_max', 'rest_sec', 'duration_sec', 'cadence', 'technique'] as const;

type ExercicioEsperado = Partial<Pick<ResponseExercise, (typeof CAMPOS)[number]>> & {
  names: string[];
  notes?: string[];
};

type Esperado = {
  workouts: { day: string; exercises: ExercicioEsperado[]; pairs: [number, number][] }[];
  unparsed: string[];
  forbidden: string[];
};

const simples = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

describe.each([
  ['03-imagem', '03-dias-semana'],
  ['06-texto', '06-abreviacoes'],
])('resposta real %s', (caso, pasta) => {
  const arquivo = resolve(RESPOSTAS, `${caso}.json`);

  it.skipIf(!existsSync(arquivo))('bate com o esperado da ficha', () => {
    const { content } = JSON.parse(readFileSync(arquivo, 'utf8'));
    const esperado: Esperado = JSON.parse(readFileSync(resolve(FICHAS, pasta, 'esperado.json'), 'utf8'));

    const resultado = processImportOutput(content, catalogo, 'coach-onda6');
    if (!resultado.ok) throw new Error('a resposta salva não é JSON válido');
    const { body } = resultado;

    expect(body.workouts).toHaveLength(esperado.workouts.length);

    let total = 0;
    const faltando: string[] = [];
    const divergencias: string[] = [];

    esperado.workouts.forEach((treino, t) => {
      const lidos = body.workouts[t].exercises;
      const usados = new Set<number>();

      const achados = treino.exercises.map((alvo) => {
        total += 1;
        const i = lidos.findIndex(
          (e, j) =>
            !usados.has(j) &&
            alvo.names.some((n) => simples(`${e.name} | ${e.matched_name ?? ''}`).includes(simples(n))),
        );
        if (i < 0) {
          faltando.push(`${treino.day}: ${alvo.names[0]}`);
          return null;
        }
        usados.add(i);
        const lido = lidos[i];
        const onde = `${treino.day}: ${alvo.names[0]}`;
        for (const campo of CAMPOS) {
          if (alvo[campo] !== undefined && lido[campo] !== alvo[campo]) {
            divergencias.push(`${onde}: ${campo} esperado ${alvo[campo]}, veio ${lido[campo]}`);
          }
        }
        for (const nota of alvo.notes ?? []) {
          if (!simples(lido.notes ?? '').includes(simples(nota))) {
            divergencias.push(`${onde}: nota sem "${nota}" (${lido.notes})`);
          }
        }
        return { ...lido, posicao: i };
      });

      const posicoes = achados.flatMap((e) => (e ? [e.posicao] : []));
      if (posicoes.some((p, i) => i > 0 && p < posicoes[i - 1])) {
        divergencias.push(`${treino.day}: exercícios fora da ordem da ficha`);
      }
      for (const [a, b] of treino.pairs) {
        const chave = achados[a]?.pair_key;
        if (!chave || chave !== achados[b]?.pair_key) {
          divergencias.push(`${treino.day}: sem par entre os exercícios ${a + 1} e ${b + 1}`);
        }
      }
    });

    expect((total - faltando.length) / total, `não encontrados: ${faltando.join('; ')}`).toBeGreaterThanOrEqual(0.8);
    expect(divergencias).toEqual([]);

    const naoEntendidos = simples(body.unparsed_segments.map((s) => s.text).join(' | '));
    for (const trecho of esperado.unparsed) expect(naoEntendidos).toContain(simples(trecho));

    const saida = simples(JSON.stringify(body));
    for (const dado of esperado.forbidden) expect(saida).not.toContain(simples(dado));
  });
});
