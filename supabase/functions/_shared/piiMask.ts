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

const ROTULO =
  '(?:nome(?: completo| d[oa] (?:alun[oa]|paciente|cliente|atleta))?|alun[oa]|paciente|cliente|atleta)(?: ?\\([ao]\\))?';
// ":" ou travessão com espaço de um lado (sem ele é palavra composta).
const DOIS_PONTOS = '(?:[ \\t]*:|[ \\t]+[-–—]|[-–—](?=[ \\t]))[*_ \\t]*(?:\\|[ \\t]*)?';
// Onde o nome acaba: outro campo da ficha, mesmo sem separador antes.
const FIM = '(?:treino|idade|data|objetivo|prof|personal|peso|altura|sexo|n[ií]vel|cref|tel|ficha|dia|semana)(?!\\p{L})';
const PALAVRA = `(?!${FIM})\\p{L}+(?:['’-]\\p{L}+)*\\.?(?![\\p{L}\\p{N}])(?![ \\t]*:)`;

const NOME = new RegExp(
  `(?<![\\p{L}\\p{N}-])(${ROTULO}${DOIS_PONTOS})(${PALAVRA}(?: ${PALAVRA})*)`,
  'giu',
);

function maskName(texto: string): string {
  return texto.replace(NOME, (trecho, rotulo: string, nome: string, em: number) => {
    const resto = texto.slice(em + trecho.length);
    // "Nome: Supino 4x10" é exercício.
    if (/^nome(?! d[oa] )/i.test(rotulo) && /^[ \t]*\d+[ \t]*x/i.test(resto)) return trecho;
    // No meio da frase ("orientar o aluno: manter"), só vale com maiúscula.
    const inicioDeLinha = /(?:^|\n)[^\p{L}\p{N}\n]*$/u.test(texto.slice(0, em));
    return inicioDeLinha || /^\p{Lu}/u.test(nome) ? `${rotulo}[aluno]` : trecho;
  });
}

export function maskPersonalData(texto: string): string {
  // A ordem importa: e-mail pode conter dígitos e CPF tem 11, como um celular.
  return maskName(texto)
    .replace(EMAIL, '[e-mail]')
    .replace(CPF, '[cpf]')
    .replace(TELEFONE, (lista) => lista.replace(/[^/]+/g, '[telefone]'));
}
