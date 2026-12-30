// Regras puras da moderação dos Desafios (denúncia, máscara e ações do organizador). Sem efeito colateral.
import type {
  AcaoOrganizador,
  ContagemMotivo,
  ModeracaoItem,
  MotivoDenuncia,
} from '@/types/desafios';

export const MOTIVOS_DENUNCIA: { valor: MotivoDenuncia; rotulo: string }[] = [
  { valor: 'nudez', rotulo: 'Nudez ou conteúdo sexual' },
  { valor: 'violencia', rotulo: 'Violência' },
  { valor: 'odio_assedio', rotulo: 'Ódio ou assédio' },
  { valor: 'spam', rotulo: 'Spam ou propaganda' },
  { valor: 'nao_e_atividade', rotulo: 'Foto que não é da atividade' },
  { valor: 'outro', rotulo: 'Outro' },
];

export const DETALHE_DENUNCIA_MAX = 200;

export type ValidacaoDenuncia = { ok: true; detalhe: string | null } | { ok: false; erro: string };

/** Mesmas regras do `report_content`; o servidor é quem garante. */
export function validarDenuncia(
  motivo: MotivoDenuncia | null | undefined,
  detalhe: string,
): ValidacaoDenuncia {
  if (!motivo) return { ok: false, erro: 'Escolha um motivo.' };
  const texto = detalhe.trim();
  if (texto.length > DETALHE_DENUNCIA_MAX) return { ok: false, erro: 'Use até 200 caracteres.' };
  if (motivo === 'outro' && !texto) return { ok: false, erro: 'Conte o que aconteceu.' };
  return { ok: true, detalhe: texto || null };
}

export function rotuloMotivo(reason: MotivoDenuncia): string {
  return MOTIVOS_DENUNCIA.find((m) => m.valor === reason)?.rotulo ?? 'Outro';
}

export const TEXTO_DENUNCIADO = 'Você denunciou este conteúdo';
export const TEXTO_OCULTO = 'Conteúdo em revisão';
export const TEXTO_EM_REVISAO_AUTOR =
  'Seu lançamento recebeu denúncias e está em revisão. Só você vê a foto e o título até o organizador revisar. Os pontos continuam contando.';
export const TEXTO_FOTO_REMOVIDA = 'Foto removida pela moderação.';
/** Remover participante ou banir: estado final, para todos (inclusive o autor, se voltar). */
export const TEXTO_REMOVIDO = 'Removido pela moderação';

const TEXTOS_MODERACAO: Record<ModeracaoItem, string> = {
  denunciado: TEXTO_DENUNCIADO,
  oculto: TEXTO_OCULTO,
  em_revisao: TEXTO_EM_REVISAO_AUTOR,
  removido: TEXTO_REMOVIDO,
};

export function textoModeracao(m: ModeracaoItem | null | undefined): string | null {
  return m ? TEXTOS_MODERACAO[m] : null;
}

/** Foto e textos livres escondidos para quem vê (o autor em revisão continua vendo; removido, não). */
export function conteudoMascarado(m: ModeracaoItem | null | undefined): boolean {
  return m === 'denunciado' || m === 'oculto' || m === 'removido';
}

export type OpcaoMenuLancamento = 'denunciar' | 'bloquear';

export function opcoesMenuLancamento(d: {
  is_mine: boolean;
  pode_denunciar?: boolean;
}): OpcaoMenuLancamento[] {
  if (d.is_mine) return [];
  return d.pode_denunciar ? ['denunciar', 'bloquear'] : ['bloquear'];
}

export function resumoMotivos(motivos: ContagemMotivo[]): string {
  return motivos
    .map((m) => (m.count > 1 ? `${rotuloMotivo(m.reason)} (${m.count})` : rotuloMotivo(m.reason)))
    .join(' · ');
}

export function textoDenunciantes(n: number): string {
  return n === 1 ? '1 pessoa denunciou' : `${n} pessoas denunciaram`;
}

const ROTULOS_ACAO: Record<AcaoOrganizador, string> = {
  manter: 'Manter',
  remover_foto: 'Remover foto',
  remover_participante: 'Remover participante',
  banir: 'Banir',
};

/** Na ordem em que aparecem na tela. */
export const ACOES_ORGANIZADOR = (Object.keys(ROTULOS_ACAO) as AcaoOrganizador[]).map((valor) => ({
  valor,
  rotulo: ROTULOS_ACAO[valor],
}));

export function confirmacaoAcao(
  acao: AcaoOrganizador,
  nome: string | null | undefined,
): { rotulo: string; titulo: string; mensagem: string } {
  const quem = nome?.trim() || 'A pessoa';
  const textos: Record<AcaoOrganizador, { titulo: string; mensagem: string }> = {
    manter: {
      titulo: 'Manter o lançamento?',
      mensagem:
        'A foto e o título voltam a aparecer para todos, menos para quem denunciou, e as denúncias são encerradas.',
    },
    remover_foto: {
      titulo: 'Remover a foto?',
      mensagem: 'A foto é apagada. O lançamento e os pontos continuam.',
    },
    remover_participante: {
      titulo: `Remover ${quem}?`,
      mensagem: `${quem} sai do desafio e pode pedir para entrar de novo.`,
    },
    banir: {
      titulo: `Banir ${quem}?`,
      mensagem: `${quem} sai do desafio e não consegue pedir para entrar de novo.`,
    },
  };
  return { rotulo: ROTULOS_ACAO[acao], ...textos[acao] };
}
