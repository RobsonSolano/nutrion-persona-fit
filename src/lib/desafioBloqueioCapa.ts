// Regras puras do bloqueio pelo ranking e da capa em moderação. O servidor é quem garante.
import type { DesafioDetalhe } from '@/types/desafios';

/** Aviso de sucesso do bloqueio, igual no ranking e no lançamento. */
export const ALERTA_BLOQUEADO = {
  title: 'Pessoa bloqueada',
  message: 'Você não vai mais ver os lançamentos dessa pessoa.',
  type: 'success',
} as const;

/** A própria linha (ou sem usuário carregado) não abre o menu. */
export function podeBloquearNoRanking(userId: string, meuUserId: string): boolean {
  return !!meuUserId && userId !== meuUserId;
}

/** Botão "…" sobre a capa: só para quem não é dono, com capa por foto ainda não denunciada. */
export function mostraMenuCapa(
  d: Pick<DesafioDetalhe, 'my_role' | 'cover_path' | 'pode_denunciar_capa'>,
): boolean {
  return d.my_role !== 'owner' && !!d.cover_path && d.pode_denunciar_capa === true;
}

/** Capa com denúncia aberta ou oculta: o dono não troca nem remove. */
export function capaTravada(
  d: Pick<DesafioDetalhe, 'capa_em_moderacao'> | null | undefined,
): boolean {
  return d?.capa_em_moderacao === true;
}
