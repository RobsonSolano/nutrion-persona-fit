import { describe, expect, it } from 'vitest';
import {
  ACOES_ORGANIZADOR,
  DETALHE_DENUNCIA_MAX,
  MOTIVOS_DENUNCIA,
  TEXTO_DENUNCIADO,
  TEXTO_EM_REVISAO_AUTOR,
  TEXTO_FOTO_REMOVIDA,
  TEXTO_OCULTO,
  TEXTO_REMOVIDO,
  confirmacaoAcao,
  conteudoMascarado,
  opcoesMenuLancamento,
  resumoMotivos,
  rotuloMotivo,
  textoDenunciantes,
  textoModeracao,
  validarDenuncia,
} from './desafioModeracao';

describe('MOTIVOS_DENUNCIA', () => {
  it('tem os 6 motivos na ordem, com os rótulos', () => {
    expect(MOTIVOS_DENUNCIA).toEqual([
      { valor: 'nudez', rotulo: 'Nudez ou conteúdo sexual' },
      { valor: 'violencia', rotulo: 'Violência' },
      { valor: 'odio_assedio', rotulo: 'Ódio ou assédio' },
      { valor: 'spam', rotulo: 'Spam ou propaganda' },
      { valor: 'nao_e_atividade', rotulo: 'Foto que não é da atividade' },
      { valor: 'outro', rotulo: 'Outro' },
    ]);
    expect(DETALHE_DENUNCIA_MAX).toBe(200);
  });
});

describe('validarDenuncia', () => {
  it('exige motivo', () => {
    expect(validarDenuncia(null, '')).toEqual({ ok: false, erro: 'Escolha um motivo.' });
    expect(validarDenuncia(undefined, 'x')).toEqual({ ok: false, erro: 'Escolha um motivo.' });
  });
  it('outro exige texto', () => {
    expect(validarDenuncia('outro', '')).toEqual({ ok: false, erro: 'Conte o que aconteceu.' });
    expect(validarDenuncia('outro', '   \n ')).toEqual({ ok: false, erro: 'Conte o que aconteceu.' });
  });
  it('limita a 200 caracteres depois do trim, em qualquer motivo', () => {
    const erro = { ok: false, erro: 'Use até 200 caracteres.' };
    expect(validarDenuncia('outro', 'a'.repeat(201))).toEqual(erro);
    expect(validarDenuncia('spam', 'a'.repeat(201))).toEqual(erro);
    expect(validarDenuncia('outro', `  ${'a'.repeat(200)}  `)).toEqual({ ok: true, detalhe: 'a'.repeat(200) });
  });
  it('sem texto devolve detalhe null; com texto, aparado', () => {
    expect(validarDenuncia('nudez', '')).toEqual({ ok: true, detalhe: null });
    expect(validarDenuncia('nudez', '   ')).toEqual({ ok: true, detalhe: null });
    expect(validarDenuncia('outro', '  foto de outra pessoa ')).toEqual({ ok: true, detalhe: 'foto de outra pessoa' });
  });
});

describe('textos de máscara', () => {
  it('textoModeracao', () => {
    expect(textoModeracao('denunciado')).toBe('Você denunciou este conteúdo');
    expect(textoModeracao('oculto')).toBe('Conteúdo em revisão');
    expect(textoModeracao('em_revisao')).toBe(
      'Seu lançamento recebeu denúncias e está em revisão. Só você vê a foto e o título até o organizador revisar. Os pontos continuam contando.',
    );
    expect(textoModeracao(null)).toBeNull();
    expect(textoModeracao(undefined)).toBeNull();
    expect(TEXTO_DENUNCIADO).toBe(textoModeracao('denunciado'));
    expect(TEXTO_OCULTO).toBe(textoModeracao('oculto'));
    expect(TEXTO_EM_REVISAO_AUTOR).toBe(textoModeracao('em_revisao'));
    expect(textoModeracao('removido')).toBe('Removido pela moderação');
    expect(TEXTO_REMOVIDO).toBe(textoModeracao('removido'));
    expect(TEXTO_FOTO_REMOVIDA).toBe('Foto removida pela moderação.');
  });
  it('conteudoMascarado para denunciado, oculto e removido', () => {
    expect(conteudoMascarado('denunciado')).toBe(true);
    expect(conteudoMascarado('oculto')).toBe(true);
    expect(conteudoMascarado('removido')).toBe(true);
    expect(conteudoMascarado('em_revisao')).toBe(false);
    expect(conteudoMascarado(null)).toBe(false);
    expect(conteudoMascarado(undefined)).toBe(false);
  });
});

describe('opcoesMenuLancamento', () => {
  it('o próprio lançamento não tem opções', () => {
    expect(opcoesMenuLancamento({ is_mine: true, pode_denunciar: true })).toEqual([]);
  });
  it('de outra pessoa: denunciar e bloquear', () => {
    expect(opcoesMenuLancamento({ is_mine: false, pode_denunciar: true })).toEqual(['denunciar', 'bloquear']);
  });
  it('sem pode_denunciar, só bloquear', () => {
    expect(opcoesMenuLancamento({ is_mine: false, pode_denunciar: false })).toEqual(['bloquear']);
    expect(opcoesMenuLancamento({ is_mine: false })).toEqual(['bloquear']);
  });
});

describe('motivos e denunciantes', () => {
  it('rotuloMotivo', () => {
    for (const m of MOTIVOS_DENUNCIA) expect(rotuloMotivo(m.valor)).toBe(m.rotulo);
    expect(rotuloMotivo('qualquer' as never)).toBe('Outro');
  });
  it('resumoMotivos', () => {
    expect(resumoMotivos([{ reason: 'nudez', count: 2 }, { reason: 'spam', count: 1 }])).toBe(
      'Nudez ou conteúdo sexual (2) · Spam ou propaganda',
    );
    expect(resumoMotivos([])).toBe('');
  });
  it('textoDenunciantes', () => {
    expect(textoDenunciantes(1)).toBe('1 pessoa denunciou');
    expect(textoDenunciantes(3)).toBe('3 pessoas denunciaram');
  });
});

describe('ações do organizador', () => {
  it('lista as 4 ações com rótulo', () => {
    expect(ACOES_ORGANIZADOR).toEqual([
      { valor: 'manter', rotulo: 'Manter' },
      { valor: 'remover_foto', rotulo: 'Remover foto' },
      { valor: 'remover_participante', rotulo: 'Remover participante' },
      { valor: 'banir', rotulo: 'Banir' },
    ]);
  });
  it('textos de confirmação', () => {
    expect(confirmacaoAcao('manter', 'Ana')).toEqual({
      rotulo: 'Manter',
      titulo: 'Manter o lançamento?',
      mensagem:
        'A foto e o título voltam a aparecer para todos, menos para quem denunciou, e as denúncias são encerradas.',
    });
    expect(confirmacaoAcao('remover_foto', 'Ana')).toEqual({
      rotulo: 'Remover foto',
      titulo: 'Remover a foto?',
      mensagem: 'A foto é apagada. O lançamento e os pontos continuam.',
    });
    expect(confirmacaoAcao('remover_participante', 'Ana')).toEqual({
      rotulo: 'Remover participante',
      titulo: 'Remover Ana?',
      mensagem: 'Ana sai do desafio e pode pedir para entrar de novo.',
    });
    expect(confirmacaoAcao('banir', 'Ana')).toEqual({
      rotulo: 'Banir',
      titulo: 'Banir Ana?',
      mensagem: 'Ana sai do desafio e não consegue pedir para entrar de novo.',
    });
  });
  it('nome vazio vira "A pessoa"', () => {
    for (const nome of ['', '  ', null, undefined]) {
      expect(confirmacaoAcao('banir', nome).titulo).toBe('Banir A pessoa?');
    }
  });
});
