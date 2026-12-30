// Limites do zoom da foto em tela cheia (DS-71). Regra pura; o 'worklet' deixa
// os gestos chamarem direto na thread de UI.

export const ESCALA_MIN = 1;
export const ESCALA_MAX = 4;

/** Escala dentro de `minimo`..4×. */
export function limitarEscala(escala: number, minimo: number = ESCALA_MIN): number {
  'worklet';
  return Math.min(Math.max(escala, minimo), ESCALA_MAX);
}

/** Arrasto num eixo: a foto ampliada anda no máximo até a própria borda. */
export function limitarDeslocamento(valor: number, escala: number, tamanho: number): number {
  'worklet';
  const limite = (Math.max(escala - 1, 0) * tamanho) / 2;
  // `+ 0` evita devolver -0.
  return Math.min(Math.max(valor, -limite), limite) + 0;
}
