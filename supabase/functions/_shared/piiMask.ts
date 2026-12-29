/**
 * Mascara dados pessoais no texto da ficha antes de ele ir à IA (CA-17).
 *
 * O telefone é reconhecido pelo FORMATO (último bloco de 4 dígitos), não pela
 * quantidade de dígitos separados: "15-12-10-8" e "2024-01-15" têm 8 dígitos e
 * são prescrição e data.
 */

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;

/** 000.000.000-00 ou 11 dígitos seguidos (sem "+", que é telefone com país). */
const CPF = /(?<![\d+])(?:\d{3}\.\d{3}\.\d{3}-\d{2}|\d{11})(?!\d)/g;

// Separador dentro do telefone: espaço ou hífen, nunca quebra de linha.
const SEP = '(?:[ \\t\\u00a0]?-[ \\t\\u00a0]?|[ \\t\\u00a0])?';
const PAIS = `(?:\\+?55${SEP})?`;
const DDD = `(?:\\(\\s?\\d{2}\\s?\\)${SEP}|\\d{2}${SEP})?`;
const NUMERO = `(?:9${SEP}\\d{4}|[2-9]\\d{3})${SEP}\\d{4}`;

const UM_TELEFONE = `(?:${PAIS}${DDD}${NUMERO}|\\+?\\d{8,13})`;

const TELEFONE = new RegExp(
  // Não começa nem termina no meio de outro número, data ou sequência. Vários
  // telefones unidos por barra ("98765-4321/3265-4321") entram de uma vez.
  `(?<!\\d|\\d[-/.,])${UM_TELEFONE}(?:/${UM_TELEFONE})*(?!\\d|[-/.,]\\d)`,
  'g',
);

export function maskPersonalData(texto: string): string {
  // A ordem importa: e-mail pode conter dígitos e CPF tem 11, como um celular.
  return texto
    .replace(EMAIL, '[e-mail]')
    .replace(CPF, '[cpf]')
    .replace(TELEFONE, (lista) => lista.replace(/[^/]+/g, '[telefone]'));
}
