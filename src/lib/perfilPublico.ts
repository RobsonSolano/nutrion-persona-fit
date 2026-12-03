/**
 * Perfil público do professor (descoberta): o que falta para aparecer na busca e o estado
 * do card da Home. Lógica pura — a checagem final é do servidor (is_coach_discoverable).
 */

export type CamposPerfilPublico = {
  is_public?: boolean | null;
  state_uf?: string | null;
  city?: string | null;
  specialties?: string[] | null;
  service_mode?: string | null;
};

/** O que falta preencher para poder aparecer na busca. Vazio = pronto. */
export function faltaParaPerfilPublico(coach: CamposPerfilPublico): string[] {
  const falta: string[] = [];
  if (!coach.state_uf) falta.push('estado');
  if (!coach.city) falta.push('cidade');
  if (!coach.specialties || coach.specialties.length === 0) falta.push('especialidades');
  if (!coach.service_mode) falta.push('tipo de atendimento');
  return falta;
}

export type EstadoBusca =
  | { tipo: 'carregando' }
  | { tipo: 'erro' }
  | { tipo: 'incompleto'; falta: string[] }
  | { tipo: 'desligado' }
  | { tipo: 'visivel' };

/**
 * Estado do card "Você (não) aparece na busca". `undefined` = ainda sem resposta (carregando,
 * ou erro se `opts.erro`); `null` = sem linha de professor, tratado como perfil vazio.
 * Antes o carregamento virava o item pendente "carregando" ("Falta preencher: carregando.").
 */
export function estadoBusca(
  coach: CamposPerfilPublico | null | undefined,
  opts: { erro?: boolean } = {},
): EstadoBusca {
  if (coach === undefined) return opts.erro ? { tipo: 'erro' } : { tipo: 'carregando' };
  const dados = coach ?? {};
  const falta = faltaParaPerfilPublico(dados);
  if (falta.length > 0) return { tipo: 'incompleto', falta };
  if (!dados.is_public) return { tipo: 'desligado' };
  return { tipo: 'visivel' };
}

export function textoBusca(estado: EstadoBusca): { titulo: string; subtitulo: string } {
  switch (estado.tipo) {
    case 'carregando':
      return { titulo: 'Aparecer na busca', subtitulo: 'Conferindo seu perfil…' };
    case 'erro':
      return {
        titulo: 'Aparecer na busca',
        subtitulo: 'Não consegui conferir agora. Toque para ver no seu perfil.',
      };
    case 'incompleto':
      return {
        titulo: 'Você não aparece na busca',
        subtitulo: `Falta preencher: ${estado.falta.join(', ')}.`,
      };
    case 'desligado':
      return {
        titulo: 'Você não aparece na busca',
        subtitulo: 'Ative "aparecer na busca" no seu perfil.',
      };
    case 'visivel':
      return {
        titulo: 'Você aparece na busca',
        subtitulo: 'Alunos podem te encontrar por região e especialidade.',
      };
  }
}
