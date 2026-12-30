// Textos de Desafios montados em função pura (testáveis sem RN).
import { quandoFoiIso } from './cardioFormat';

/** "Pediu hoje · 15:21": o dia entra no meio da frase, então começa em minúscula. */
export function pediuQuando(iso: string, agora: Date): string {
  const quando = quandoFoiIso(iso, agora);
  if (!quando) return 'Pediu';
  return `Pediu ${quando.charAt(0).toLowerCase()}${quando.slice(1)}`;
}

/** Rótulo de acessibilidade da contagem de pedidos: "1 pendente" / "2 pendentes". */
export function pendentesAcessivel(n: number): string {
  return n === 1 ? '1 pendente' : `${n} pendentes`;
}
