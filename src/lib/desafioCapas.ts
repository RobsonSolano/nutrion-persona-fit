// Capas prontas do desafio (Fase 1). Desenhadas em código, sem imagem externa.
export const CAPAS = ['neon', 'violeta', 'pista'] as const;

export type CapaPreset = (typeof CAPAS)[number];

export const CAPA_PADRAO: CapaPreset = 'neon';

const ROTULOS: Record<CapaPreset, string> = {
  neon: 'Capa neon',
  violeta: 'Capa violeta',
  pista: 'Capa pista',
};

/** Valor desconhecido (ou de versão futura) cai na capa padrão. */
export function capaValida(valor: unknown): CapaPreset {
  return (CAPAS as readonly unknown[]).includes(valor)
    ? (valor as CapaPreset)
    : CAPA_PADRAO;
}

/** Rótulo de acessibilidade; com foto, o nome da capa pronta não vale. */
export function rotuloCapa(valor: unknown, comFoto = false): string {
  if (comFoto) return 'Capa do desafio (foto)';
  return ROTULOS[capaValida(valor)];
}
