// Tradução dos códigos de erro dos Desafios (texto exato do `raise exception`
// nas migrations) para mensagens em pt-BR. `needs_upgrade:challenge_multi` não
// entra aqui: vai ao paywall (NeedsUpgradeError).

export type MensagemDesafio = { title: string; message: string };

const MENSAGENS: Record<string, MensagemDesafio> = {
  desafios_indisponivel: { title: 'Desafios', message: 'Desafios ainda não estão disponíveis para você.' },
  desafios_termos_pendentes: { title: 'Regras de convivência', message: 'Aceite as regras de convivência para continuar.' },
  desafio_nome_invalido: { title: 'Nome do desafio', message: 'O nome deve ter de 3 a 40 caracteres.' },
  desafio_descricao_invalida: { title: 'Descrição', message: 'A descrição pode ter até 280 caracteres.' },
  desafio_datas_invalidas: { title: 'Datas', message: 'Confira as datas: o início é de hoje em diante e o fim não pode ser antes do início.' },
  desafio_pontuacao_invalida: { title: 'Pontuação', message: 'Confira a pontuação: use números inteiros dentro dos limites e ao menos uma atividade que pontue.' },
  desafio_config_invalida: { title: 'Configuração', message: 'Confira as configurações do desafio e tente de novo.' },
  desafio_nao_encontrado: { title: 'Desafio', message: 'Não encontramos este desafio.' },
  desafio_sem_permissao: { title: 'Sem permissão', message: 'Só o organizador pode fazer isso.' },
  desafio_regras_travadas: { title: 'Regras travadas', message: 'As regras de pontuação não podem mais ser alteradas, pois já há lançamentos.' },
  desafio_codigo_invalido: { title: 'Código inválido', message: 'Código inválido. Confira com quem te convidou.' },
  desafio_muitas_tentativas: { title: 'Muitas tentativas', message: 'Muitas tentativas. Tente de novo daqui a pouco.' },
  desafio_lotado: { title: 'Desafio lotado', message: 'Este desafio já está com 40 participantes.' },
  desafio_encerrado: { title: 'Desafio encerrado', message: 'Este desafio já foi encerrado.' },
  desafio_ja_participa: { title: 'Você já participa', message: 'Você já participa deste desafio ou já pediu entrada.' },
  desafio_pedido_recusado: { title: 'Entrada não permitida', message: 'Não foi possível pedir entrada neste desafio.' },
  desafio_pedido_inexistente: { title: 'Pedido', message: 'Este pedido de entrada não existe mais.' },
  desafio_dono_nao_sai: { title: 'Organizador', message: 'O organizador não sai do próprio desafio. Para encerrar, exclua o desafio.' },
  lancamento_atividade_invalida: { title: 'Atividade', message: 'Escolha uma atividade válida.' },
  lancamento_outro_desligado: { title: 'Atividade', message: 'Este desafio não aceita a atividade "Outro".' },
  lancamento_outro_sem_nome: { title: 'Atividade', message: 'Dê um nome à atividade (até 40 caracteres).' },
  lancamento_titulo_longo: { title: 'Título', message: 'O título pode ter até 60 caracteres.' },
  lancamento_fora_do_periodo: { title: 'Data', message: 'Essa data está fora do período do desafio.' },
  lancamento_fora_da_janela: { title: 'Data', message: 'Essa data está fora do prazo para lançar.' },
  lancamento_limite_diario: { title: 'Limite do dia', message: 'Você já chegou ao máximo de lançamentos de hoje neste desafio.' },
  lancamento_duracao_invalida: { title: 'Duração', message: 'A duração deve ser de 1 a 300 minutos.' },
  lancamento_distancia_invalida: { title: 'Distância', message: 'Confira a distância informada.' },
  lancamento_velocidade_impossivel: { title: 'Confira os números', message: 'Esse ritmo não parece real. Confira a distância e o tempo.' },
  lancamento_calorias_invalidas: { title: 'Calorias', message: 'Confira as calorias informadas.' },
  lancamento_prazo_apagar: { title: 'Prazo', message: 'O prazo para apagar este lançamento já passou.' },
  lancamento_prazo_editar: { title: 'Prazo', message: 'O prazo para editar este lançamento já passou.' },
  lancamento_sem_foto: { title: 'Foto', message: 'O lançamento precisa de uma foto. Tente enviar de novo.' },
  lancamento_sem_titulo: { title: 'Título', message: 'Dê um título ao lançamento.' },
  lancamento_atividades_quantidade: { title: 'Atividades', message: 'O lançamento precisa ter de 1 a 5 atividades.' },
  lancamento_total_invalido: { title: 'Tempo total', message: 'O tempo total deve ser de 1 min a 10 h.' },
  lancamento_atividade_outro_dia: { title: 'Atividades', message: 'Todas as atividades precisam ser no mesmo dia do lançamento.' },
  desafio_capa_sem_arquivo: { title: 'Capa', message: 'Não encontramos a foto enviada. Tente de novo.' },
  desafio_midia_falhou: { title: 'Fotos do desafio', message: 'Não deu para apagar as fotos do desafio agora. Tente de novo.' },
  denuncia_invalida: { title: 'Denúncia', message: 'Não é possível denunciar este conteúdo.' },
  denuncia_duplicada: { title: 'Denúncia', message: 'Você já denunciou este conteúdo.' },
  denuncia_motivo_invalido: { title: 'Denúncia', message: 'Escolha um motivo para a denúncia.' },
  denuncia_detalhe_invalido: { title: 'Denúncia', message: 'Conte o que aconteceu em até 200 caracteres.' },
  bloqueio_invalido: { title: 'Bloquear', message: 'Não é possível bloquear esta pessoa.' },
  lancamento_em_moderacao: { title: 'Moderação', message: 'Este lançamento está em moderação e não pode ser editado nem removido.' },
  capa_em_moderacao: { title: 'Capa', message: 'A capa recebeu denúncias e não pode ser trocada até a revisão.' },
  denuncia_nao_encontrada: { title: 'Denúncias', message: 'Esta denúncia já foi resolvida.' },
  denuncia_acao_invalida: { title: 'Denúncias', message: 'Essa ação não vale para este conteúdo.' },
  desafios_bloqueado: { title: 'Desafios', message: 'Sua conta não pode criar nem entrar em desafios.' },
};

export const CODIGOS_DESAFIO: string[] = Object.keys(MENSAGENS);

// Mais longos primeiro: um código nunca "ganha" de outro que o contenha.
const ORDEM = [...CODIGOS_DESAFIO].sort((a, b) => b.length - a.length);

/** Procura um código dos Desafios no texto do erro (sem diferenciar caixa). */
export function mensagemDesafio(raw: string): MensagemDesafio | null {
  const lower = (raw ?? '').toLowerCase();
  if (!lower) return null;
  const codigo = ORDEM.find((c) => lower.includes(c));
  return codigo ? MENSAGENS[codigo] : null;
}

/**
 * `challenge_preview` e `request_join_challenge` devolvem `{ erro }` (em vez de
 * lançar) para código inválido e excesso de tentativas, para a tentativa ser
 * contada mesmo assim. O serviço chama isto com o `data` da RPC: lança um Error
 * cujo texto é o código, que `friendlyError` traduz como qualquer outro.
 */
export function lancarSeErroDesafio<T>(data: T): T {
  const erro = (data as { erro?: unknown } | null)?.erro;
  if (typeof erro === 'string' && erro) throw new Error(erro);
  return data;
}

/** O servidor respondeu `desafio_nao_encontrado` (desafio inexistente ou sem vínculo). */
export function ehDesafioNaoEncontrado(err: unknown): boolean {
  const msg = (err as { message?: unknown } | null)?.message;
  return typeof msg === 'string' && msg.includes('desafio_nao_encontrado');
}
