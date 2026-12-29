/**
 * Nome de exercício novo em capitalização de frase (CA-01). Ficha impressa
 * costuma vir em caixa alta, e o catálogo não pode herdar isso.
 */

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
      // Só quando o texto começa por letra (pontuação à parte): "45° leg press" fica.
      .replace(/^([^\p{L}\p{N}]*)(\p{L})/u, (_, antes: string, letra: string) => antes + letra.toUpperCase())
      .replace(/[\p{L}\p{N}]+/gu, (palavra) => {
        const maiuscula = palavra.toUpperCase();
        return EXERCISE_ACRONYMS.includes(maiuscula) ? maiuscula : palavra;
      })
  );
}
