import { tierAtLeast } from '@/lib/tier';
import type { DesafioResumo } from '@/types/desafios';

/** Conta como "estar em um desafio": active/pending em desafio não encerrado. */
export function contaNoLimite(r: Pick<DesafioResumo, 'my_status' | 'estado'>): boolean {
  return (r.my_status === 'active' || r.my_status === 'pending') && r.estado !== 'encerrado';
}

/**
 * Abaixo de Premium, quem já está em 1+ desafio precisa de Premium para criar
 * ou entrar em outro. Tier indefinido não bloqueia: o servidor é a autoridade.
 */
export function precisaPremiumParaNovo({
  tier,
  desafios,
}: {
  tier: string | null | undefined;
  desafios: Pick<DesafioResumo, 'my_status' | 'estado'>[];
}): boolean {
  if (!tier) return false;
  if (tierAtLeast(tier, 'premium')) return false;
  return desafios.some(contaNoLimite);
}
