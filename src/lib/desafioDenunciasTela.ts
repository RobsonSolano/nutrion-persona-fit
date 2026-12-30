// Regras puras da tela "Denúncias" do organizador e do atalho na tela do desafio.
import { rotuloDiaFeed } from './challengePeriods';
import { horaDeInicio } from './desafioFeed';
import { ACOES_ORGANIZADOR } from './desafioModeracao';
import type { AcaoOrganizador, DenunciaOrganizador, DesafioDetalhe } from '@/types/desafios';

/** "Remover foto" só existe quando há foto visível (o servidor também recusa). */
export function acoesDaDenuncia(d: Pick<DenunciaOrganizador, 'photo_path'>) {
  return ACOES_ORGANIZADOR.filter((a) => a.valor !== 'remover_foto' || !!d.photo_path);
}

/** Por ação, para uma ação nova exigir a escolha em vez de cair em "danger" sem ninguém notar. */
const VARIANTE_CONFIRMACAO: Record<AcaoOrganizador, 'primary' | 'danger'> = {
  manter: 'primary',
  remover_foto: 'danger',
  remover_participante: 'danger',
  banir: 'danger',
};

/** Cor do botão que confirma a ação. */
export function varianteDaConfirmacao(acao: AcaoOrganizador) {
  return VARIANTE_CONFIRMACAO[acao];
}

/** Número do atalho "Denúncias" (denúncias abertas, como vem do servidor); 0 esconde o atalho. */
export function denunciasARevisar(
  d: Pick<DesafioDetalhe, 'my_role' | 'reports_open'> | undefined,
): number {
  return d?.my_role === 'owner' ? (d.reports_open ?? 0) : 0;
}

/** "Hoje · 07:05". */
export function quandoDaDenuncia(
  d: Pick<DenunciaOrganizador, 'local_day' | 'started_at'>,
  hojeIso: string,
): string {
  return [rotuloDiaFeed(d.local_day, hojeIso), horaDeInicio(d.started_at)].filter(Boolean).join(' · ');
}
