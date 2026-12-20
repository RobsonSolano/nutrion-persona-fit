import type { FaseGps } from '@/stores/useCardioGpsStore';

export type EstadoBotaoCardio = 'carregando' | 'liberado' | 'em-breve';

/** `undefined` = a RPC ainda não respondeu (não pisca "Em breve"). */
export function estadoBotaoCardio(liberado: boolean | undefined): EstadoBotaoCardio {
  if (liberado === undefined) return 'carregando';
  return liberado ? 'liberado' : 'em-breve';
}

/**
 * Guarda das rotas de iniciar cárdio. Gravação em andamento, rascunho a
 * recuperar e resumo pendente sempre podem seguir (nunca perde dado).
 * Resposta ainda pendente não barra: o botão só existia para quem já estava liberado.
 */
export function podeEntrarNoCardio({
  liberado,
  fase,
}: {
  liberado: boolean | undefined;
  fase: FaseGps;
}): boolean {
  if (fase !== 'ocioso') return true;
  return liberado !== false;
}
