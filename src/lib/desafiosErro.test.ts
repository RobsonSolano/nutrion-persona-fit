import { describe, expect, it } from 'vitest';
import { CODIGOS_DESAFIO, lancarSeErroDesafio, mensagemDesafio } from './desafiosErro';
import { parseError } from './friendlyError';

// Lista completa do contrato banco <-> app (tasks.md), exceto needs_upgrade.
const CONTRATO = [
  'desafios_indisponivel',
  'desafios_termos_pendentes',
  'desafio_nome_invalido',
  'desafio_descricao_invalida',
  'desafio_datas_invalidas',
  'desafio_pontuacao_invalida',
  'desafio_config_invalida',
  'desafio_nao_encontrado',
  'desafio_sem_permissao',
  'desafio_regras_travadas',
  'desafio_codigo_invalido',
  'desafio_muitas_tentativas',
  'desafio_lotado',
  'desafio_encerrado',
  'desafio_ja_participa',
  'desafio_pedido_recusado',
  'desafio_pedido_inexistente',
  'desafio_dono_nao_sai',
  'lancamento_atividade_invalida',
  'lancamento_outro_desligado',
  'lancamento_outro_sem_nome',
  'lancamento_titulo_longo',
  'lancamento_fora_do_periodo',
  'lancamento_fora_da_janela',
  'lancamento_limite_diario',
  'lancamento_duracao_invalida',
  'lancamento_distancia_invalida',
  'lancamento_velocidade_impossivel',
  'lancamento_calorias_invalidas',
  'lancamento_prazo_apagar',
  'desafio_capa_sem_arquivo',
  'desafio_midia_falhou',
  'lancamento_sem_foto',
  'lancamento_sem_titulo',
  'lancamento_atividades_quantidade',
  'lancamento_total_invalido',
  'lancamento_atividade_outro_dia',
  'lancamento_prazo_editar',
  'denuncia_invalida',
  'denuncia_duplicada',
  'denuncia_motivo_invalido',
  'denuncia_detalhe_invalido',
  'bloqueio_invalido',
  'lancamento_em_moderacao',
  'capa_em_moderacao',
  'denuncia_nao_encontrada',
  'denuncia_acao_invalida',
  'desafios_bloqueado',
];

describe('mensagemDesafio', () => {
  it('todo código do contrato tem mensagem', () => {
    for (const codigo of CONTRATO) {
      const r = mensagemDesafio(codigo);
      expect(r, codigo).not.toBeNull();
      expect(r!.message.length, codigo).toBeGreaterThan(5);
      expect(CODIGOS_DESAFIO, codigo).toContain(codigo);
    }
    expect(CODIGOS_DESAFIO).toHaveLength(CONTRATO.length);
  });

  it('desafios_indisponivel não casa com desafio_... por engano', () => {
    expect(mensagemDesafio('desafios_indisponivel')?.message).toBe(
      'Desafios ainda não estão disponíveis para você.',
    );
    expect(mensagemDesafio('desafio_nao_encontrado')?.message).not.toBe(
      mensagemDesafio('desafios_indisponivel')?.message,
    );
  });

  it('mensagens sugeridas', () => {
    expect(mensagemDesafio('desafio_codigo_invalido')?.message).toBe(
      'Código inválido. Confira com quem te convidou.',
    );
    expect(mensagemDesafio('desafio_lotado')?.message).toBe(
      'Este desafio já está com 40 participantes.',
    );
    expect(mensagemDesafio('desafio_dono_nao_sai')?.message).toContain('exclua o desafio');
  });

  it('mensagens da capa e das fotos', () => {
    expect(mensagemDesafio('desafio_capa_sem_arquivo')).toEqual({
      title: 'Capa',
      message: 'Não encontramos a foto enviada. Tente de novo.',
    });
    expect(mensagemDesafio('desafio_midia_falhou')).toEqual({
      title: 'Fotos do desafio',
      message: 'Não deu para apagar as fotos do desafio agora. Tente de novo.',
    });
  });

  it('reconhece o código dentro do texto do erro do Postgres', () => {
    expect(mensagemDesafio('P0001: DESAFIO_ENCERRADO ')?.message).toBe(
      'Este desafio já foi encerrado.',
    );
  });

  it('needs_upgrade vai ao paywall, não tem mensagem; texto qualquer é null', () => {
    expect(mensagemDesafio('needs_upgrade:challenge_multi')).toBeNull();
    expect(mensagemDesafio('qualquer coisa')).toBeNull();
    expect(mensagemDesafio('')).toBeNull();
  });
});

describe('códigos do lançamento com foto', () => {
  it('têm os textos do contrato', () => {
    expect(mensagemDesafio('lancamento_sem_foto')).toEqual({ title: 'Foto', message: 'O lançamento precisa de uma foto. Tente enviar de novo.' });
    expect(mensagemDesafio('lancamento_sem_titulo')).toEqual({ title: 'Título', message: 'Dê um título ao lançamento.' });
    expect(mensagemDesafio('lancamento_atividades_quantidade')).toEqual({ title: 'Atividades', message: 'O lançamento precisa ter de 1 a 5 atividades.' });
    expect(mensagemDesafio('lancamento_total_invalido')).toEqual({ title: 'Tempo total', message: 'O tempo total deve ser de 1 min a 10 h.' });
    expect(mensagemDesafio('lancamento_atividade_outro_dia')).toEqual({ title: 'Atividades', message: 'Todas as atividades precisam ser no mesmo dia do lançamento.' });
    expect(mensagemDesafio('lancamento_prazo_editar')).toEqual({ title: 'Prazo', message: 'O prazo para editar este lançamento já passou.' });
  });
});

describe('códigos da moderação', () => {
  it('têm os textos do contrato', () => {
    expect(mensagemDesafio('denuncia_invalida')).toEqual({ title: 'Denúncia', message: 'Não é possível denunciar este conteúdo.' });
    expect(mensagemDesafio('denuncia_duplicada')).toEqual({ title: 'Denúncia', message: 'Você já denunciou este conteúdo.' });
    expect(mensagemDesafio('denuncia_motivo_invalido')).toEqual({ title: 'Denúncia', message: 'Escolha um motivo para a denúncia.' });
    expect(mensagemDesafio('denuncia_detalhe_invalido')).toEqual({ title: 'Denúncia', message: 'Conte o que aconteceu em até 200 caracteres.' });
    expect(mensagemDesafio('bloqueio_invalido')).toEqual({ title: 'Bloquear', message: 'Não é possível bloquear esta pessoa.' });
    expect(mensagemDesafio('lancamento_em_moderacao')).toEqual({ title: 'Moderação', message: 'Este lançamento está em moderação e não pode ser editado nem removido.' });
    expect(mensagemDesafio('capa_em_moderacao')).toEqual({ title: 'Capa', message: 'A capa recebeu denúncias e não pode ser trocada até a revisão.' });
    expect(mensagemDesafio('denuncia_nao_encontrada')).toEqual({ title: 'Denúncias', message: 'Esta denúncia já foi resolvida.' });
    expect(mensagemDesafio('denuncia_acao_invalida')).toEqual({ title: 'Denúncias', message: 'Essa ação não vale para este conteúdo.' });
    expect(mensagemDesafio('desafios_bloqueado')).toEqual({ title: 'Desafios', message: 'Sua conta não pode criar nem entrar em desafios.' });
  });
});

describe('friendlyError consulta mensagemDesafio', () => {
  it('traduz código de desafio', () => {
    expect(parseError({ message: 'desafio_lotado' }).message).toBe(
      'Este desafio já está com 40 participantes.',
    );
  });
});

describe('lancarSeErroDesafio', () => {
  it('lança o código quando a RPC devolve { erro }', () => {
    expect(() => lancarSeErroDesafio({ erro: 'desafio_muitas_tentativas' })).toThrow(
      'desafio_muitas_tentativas',
    );
    try {
      lancarSeErroDesafio({ erro: 'desafio_codigo_invalido' });
    } catch (e) {
      expect(parseError(e).message).toBe('Código inválido. Confira com quem te convidou.');
    }
  });
  it('devolve o dado quando não há erro', () => {
    const ok = { challenge_id: 'x', status: 'pending' };
    expect(lancarSeErroDesafio(ok)).toBe(ok);
    expect(lancarSeErroDesafio(null)).toBeNull();
  });
});
