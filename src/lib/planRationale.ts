// "Por que esse plano": a explicação que a IA escreve ao gerar o plano.
// Antes ela só aparecia na tela final do onboarding e se perdia; agora fica em
// profiles.plan_rationale e aparece num bloco na tela Meus Treinos.
// Lógica pura → testável sem RN.

const LIMITE_PREVIA = 120;

/** Texto sem a marcação de markdown que a IA usa (negrito, listas, citações, títulos). */
function semMarkdown(texto: string): string {
  return texto
    .replace(/^\s*(#{1,6}\s*|>\s*|[-*+]\s+|\d+\.\s+)/gm, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Prévia de uma linha para o bloco fechado: primeira frase, sem markdown, até
 * ~120 caracteres sem cortar palavra. Ponto seguido de dígito não encerra a
 * frase ("1.620 kcal").
 */
export function rationalePreview(texto: string): string {
  const limpo = semMarkdown(texto);
  const frase = /^.*?[.!?](?=\s|$)/.exec(limpo)?.[0] ?? limpo;
  if (frase.length <= LIMITE_PREVIA) return frase;
  const corte = frase.slice(0, LIMITE_PREVIA);
  const ultimoEspaco = corte.lastIndexOf(' ');
  return `${(ultimoEspaco > 0 ? corte.slice(0, ultimoEspaco) : corte).replace(/[\s,;:]+$/, '')}…`;
}

/** O bloco só faz sentido com explicação salva e com treinos na lista. */
export function shouldShowPlanRationale(
  rationale: string | null | undefined,
  routinesCount: number,
): boolean {
  return !!rationale?.trim() && routinesCount > 0;
}
