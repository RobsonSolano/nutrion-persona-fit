// Regras puras da foto do lançamento (DS-20 e DS-60). Sem efeito colateral:
// quem chama o manipulator e o storage aplica estes parâmetros.
import type { Action } from 'expo-image-manipulator';

export const LANCAMENTO_LADO_MAIOR = 1080;
export const LANCAMENTO_QUALIDADE = 0.7;

/** Ações do manipulator: reduz o lado maior, sem recorte e sem ampliar. */
export function acoesLancamento(largura: number, altura: number): Action[] {
  if (Math.max(largura, altura) <= LANCAMENTO_LADO_MAIOR) return [];
  return altura > largura
    ? [{ resize: { height: LANCAMENTO_LADO_MAIOR } }]
    : [{ resize: { width: LANCAMENTO_LADO_MAIOR } }];
}

export function caminhoFotoLancamento(challengeId: string, userId: string, entryId: string): string {
  return `${challengeId}/${userId}/${entryId}.webp`;
}

export type AlvoFoto = { challengeId: string; entryId: string };
export type CopiaFoto = { challengeId: string; de: string; para: string };
export type PlanoFotos = { envio: string; copias: CopiaFoto[] };

/** A foto sobe uma vez (1º desafio) e é copiada para a pasta de cada outro. */
export function planoFotos(userId: string, alvos: AlvoFoto[]): PlanoFotos {
  const [primeiro, ...outros] = alvos;
  if (!primeiro) throw new Error('Nenhum desafio para receber a foto.');
  const envio = caminhoFotoLancamento(primeiro.challengeId, userId, primeiro.entryId);
  return {
    envio,
    copias: outros.map((a) => ({
      challengeId: a.challengeId,
      de: envio,
      para: caminhoFotoLancamento(a.challengeId, userId, a.entryId),
    })),
  };
}
