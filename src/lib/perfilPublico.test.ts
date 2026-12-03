import { describe, it, expect } from 'vitest';
import { estadoBusca, faltaParaPerfilPublico, textoBusca } from './perfilPublico';

const completo = {
  is_public: true,
  state_uf: 'SP',
  city: 'São Paulo',
  specialties: ['hipertrofia'],
  service_mode: 'online' as const,
};

describe('faltaParaPerfilPublico', () => {
  it('perfil completo não falta nada', () => {
    expect(faltaParaPerfilPublico(completo)).toEqual([]);
  });

  it('lista o que está vazio, na ordem do formulário', () => {
    expect(
      faltaParaPerfilPublico({ state_uf: null, city: null, specialties: [], service_mode: null }),
    ).toEqual(['estado', 'cidade', 'especialidades', 'tipo de atendimento']);
  });

  it('nunca devolve "carregando" como se fosse um campo pendente', () => {
    expect(faltaParaPerfilPublico({})).not.toContain('carregando');
  });
});

describe('estadoBusca — card "Você (não) aparece na busca" da Home do professor', () => {
  it('ainda carregando (undefined) não vira item pendente', () => {
    expect(estadoBusca(undefined)).toEqual({ tipo: 'carregando' });
  });

  it('erro ao buscar o perfil não fica em carregamento eterno', () => {
    expect(estadoBusca(undefined, { erro: true })).toEqual({ tipo: 'erro' });
  });

  it('sem linha de professor (null) mostra tudo que falta', () => {
    expect(estadoBusca(null)).toEqual({
      tipo: 'incompleto',
      falta: ['estado', 'cidade', 'especialidades', 'tipo de atendimento'],
    });
  });

  it('com campos faltando, lista os campos mesmo com a busca ligada', () => {
    expect(estadoBusca({ ...completo, city: null })).toEqual({
      tipo: 'incompleto',
      falta: ['cidade'],
    });
  });

  it('completo mas com a busca desligada', () => {
    expect(estadoBusca({ ...completo, is_public: false })).toEqual({ tipo: 'desligado' });
  });

  it('completo e público aparece na busca', () => {
    expect(estadoBusca(completo)).toEqual({ tipo: 'visivel' });
  });
});

describe('textoBusca', () => {
  it('carregando não fala em "falta preencher"', () => {
    const t = textoBusca({ tipo: 'carregando' });
    expect(t.subtitulo).not.toMatch(/falta preencher/i);
    expect(t.subtitulo).not.toMatch(/carregando\./);
  });

  it('incompleto lista os campos', () => {
    expect(textoBusca({ tipo: 'incompleto', falta: ['estado', 'cidade'] })).toEqual({
      titulo: 'Você não aparece na busca',
      subtitulo: 'Falta preencher: estado, cidade.',
    });
  });

  it('desligado pede para ativar', () => {
    expect(textoBusca({ tipo: 'desligado' })).toEqual({
      titulo: 'Você não aparece na busca',
      subtitulo: 'Ative "aparecer na busca" no seu perfil.',
    });
  });

  it('visível confirma', () => {
    expect(textoBusca({ tipo: 'visivel' })).toEqual({
      titulo: 'Você aparece na busca',
      subtitulo: 'Alunos podem te encontrar por região e especialidade.',
    });
  });

  it('erro convida a conferir no perfil', () => {
    expect(textoBusca({ tipo: 'erro' }).subtitulo).toMatch(/perfil/);
  });
});
