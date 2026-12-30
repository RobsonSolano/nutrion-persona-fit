// Regras puras das fotos dos Desafios (capa por foto). Sem efeito colateral:
// quem chama o manipulator e o storage aplica estes parâmetros.
import type { Action } from 'expo-image-manipulator';

export const BUCKET_MIDIA = 'challenge-media';
/** Validade da URL assinada; o cache do app é calculado a partir daqui. */
export const VALIDADE_URL_S = 60 * 60;

export const CAPA_LARGURA = 1280;
export const CAPA_ALTURA = 720;
export const CAPA_QUALIDADE = 0.75;
export const QUALIDADE_SEGUNDA_TENTATIVA = 0.55;
/** Acima disso, a imagem é refeita com qualidade menor. */
export const LIMITE_ALVO_BYTES = 300 * 1024;
/** `file_size_limit` do bucket: acima disso o upload é recusado. */
export const LIMITE_BUCKET_BYTES = 500 * 1024;

/** Formato da imagem mandada ao filtro de nudez (o que sobe é sempre WebP). */
export const FORMATO_FILTRO: 'webp' | 'jpeg' = 'webp';

/** Caminho fixo: reenviar a capa sobrescreve a anterior. */
export function caminhoCapa(challengeId: string): string {
  return `${challengeId}/cover.webp`;
}

export type Recorte = { originX: number; originY: number; width: number; height: number };

/** Maior recorte 16:9 centralizado que cabe na imagem. */
export function recorte16x9(largura: number, altura: number): Recorte {
  const maisLarga = largura * 9 >= altura * 16;
  const width = maisLarga ? Math.max(1, Math.floor((altura * 16) / 9)) : Math.floor(largura);
  const height = maisLarga ? Math.floor(altura) : Math.max(1, Math.floor((largura * 9) / 16));
  return {
    originX: Math.floor((largura - width) / 2),
    originY: Math.floor((altura - height) / 2),
    width,
    height,
  };
}

/** Ações do manipulator para a capa. Nunca amplia a imagem. */
export function acoesCapa(largura: number, altura: number): Action[] {
  const crop = recorte16x9(largura, altura);
  if (crop.width < CAPA_LARGURA) return [{ crop }];
  return [{ crop }, { resize: { width: CAPA_LARGURA, height: CAPA_ALTURA } }];
}

/**
 * Qualidade da próxima exportação: `null` na chamada = primeira tentativa;
 * `null` no retorno = a primeira coube, não precisa refazer.
 */
export function qualidadeDaTentativa(bytesDaPrimeira: number | null): number | null {
  if (bytesDaPrimeira === null) return CAPA_QUALIDADE;
  return bytesDaPrimeira > LIMITE_ALVO_BYTES ? QUALIDADE_SEGUNDA_TENTATIVA : null;
}

export function cabeNoBucket(bytes: number): boolean {
  return bytes <= LIMITE_BUCKET_BYTES;
}

/** Só a reprovação explícita bloqueia; qualquer outra resposta publica. */
export function deveBloquearFoto(resposta: unknown): boolean {
  return (resposta as { veredito?: unknown } | null | undefined)?.veredito === 'reprovada';
}
