export type PermissaoLocalizacao = 'concedida' | 'nao_perguntada' | 'negada';

export type DecisaoInicioGps =
  | 'abrir_gps_ativo'
  | 'bloquear_musculacao'
  | 'iniciar'
  | 'pedir_permissao';

/** O que fazer ao tocar em "Iniciar com GPS" (CA-10, CA-16), por prioridade. */
export function decidirInicioGps(p: {
  gpsAtivo: boolean;
  musculacaoAtiva: boolean;
  permissao: PermissaoLocalizacao;
}): DecisaoInicioGps {
  if (p.gpsAtivo) return 'abrir_gps_ativo';
  if (p.musculacaoAtiva) return 'bloquear_musculacao';
  if (p.permissao === 'concedida') return 'iniciar';
  return 'pedir_permissao';
}
