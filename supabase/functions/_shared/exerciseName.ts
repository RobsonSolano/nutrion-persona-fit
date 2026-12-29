/**
 * Nome de exercício novo em capitalização de frase (CA-01). Ficha impressa
 * costuma vir em caixa alta, e o catálogo não pode herdar isso.
 */

import { normalizeExerciseName } from './exerciseMatch.ts';

/** Siglas que continuam em maiúsculas. Sempre escritas em maiúsculas aqui. */
export const EXERCISE_ACRONYMS: readonly string[] = [
  'RDL',
  'TRX',
  'KB',
  'HIIT',
  'BB',
  'EMOM',
  'AMRAP',
  'HBC',
];

export function toSentenceCaseExerciseName(nome: string): string {
  return (
    nome
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase()
      // A primeira letra, mesmo depois de número ou símbolo ("45° Leg press").
      // `\p{Ll}` deixa de fora o "º"/"ª" de "1º exercício".
      .replace(/\p{Ll}/u, (letra) => letra.toUpperCase())
      .replace(/[\p{L}\p{N}]+/gu, (palavra) => {
        const maiuscula = palavra.toUpperCase();
        return EXERCISE_ACRONYMS.includes(maiuscula) ? maiuscula : palavra;
      })
  );
}

/** Chave que junta o mesmo exercício escrito de formas diferentes. */
export function exerciseNameKey(nome: string): string {
  // Nome só com palavras ignoradas normaliza para vazio: cai no nome cru.
  return normalizeExerciseName(nome) || nome.trim().toLowerCase();
}
