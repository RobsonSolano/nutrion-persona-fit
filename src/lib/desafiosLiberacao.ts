export type EstadoEntradaDesafios = 'carregando' | 'liberado' | 'em-breve';

/**
 * Aba Desafios no rodapé: só com a flag respondendo `true` (enquanto carrega ou
 * falha, não aparece: sem piscar) e nunca para professor.
 */
export function abaDesafiosVisivel({
  liberado,
  role,
}: {
  liberado: boolean | undefined;
  role: string | null | undefined;
}): boolean {
  return liberado === true && role !== 'professor';
}

/** `undefined` = a RPC ainda não respondeu (não pisca "Em breve"). */
export function estadoEntradaDesafios(liberado: boolean | undefined): EstadoEntradaDesafios {
  if (liberado === undefined) return 'carregando';
  return liberado ? 'liberado' : 'em-breve';
}

/** Guarda das rotas /desafio/*: carregando não barra; só `false` volta à Home. */
export function podeAbrirRotaDesafio(liberado: boolean | undefined): boolean {
  return liberado !== false;
}
