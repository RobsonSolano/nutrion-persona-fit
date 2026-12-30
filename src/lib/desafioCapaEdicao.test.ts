import { describe, expect, it } from 'vitest';
import { acaoCapaAoSalvar, capaEhFoto, temMudancaDeCapa } from './desafioCapaEdicao';

const base = { tinhaFoto: false, fotoNova: false, presetEscolhido: false, encerrado: false };

describe('acaoCapaAoSalvar', () => {
  it('foto nova é enviada, com ou sem foto anterior', () => {
    expect(acaoCapaAoSalvar({ ...base, fotoNova: true })).toBe('enviar');
    expect(acaoCapaAoSalvar({ ...base, fotoNova: true, tinhaFoto: true })).toBe('enviar');
  });

  it('foto nova escolhida depois de tocar numa capa pronta ainda é enviada', () => {
    expect(acaoCapaAoSalvar({ ...base, tinhaFoto: true, fotoNova: true, presetEscolhido: true })).toBe('enviar');
  });

  it('tinha foto e escolheu uma capa pronta: remove', () => {
    expect(acaoCapaAoSalvar({ ...base, tinhaFoto: true, presetEscolhido: true })).toBe('remover');
  });

  it('sem foto, trocar de capa pronta não mexe no storage', () => {
    expect(acaoCapaAoSalvar({ ...base, presetEscolhido: true })).toBe('nada');
  });

  it('desafio encerrado não muda a capa', () => {
    expect(acaoCapaAoSalvar({ ...base, encerrado: true, fotoNova: true })).toBe('nada');
    expect(
      acaoCapaAoSalvar({ ...base, encerrado: true, tinhaFoto: true, presetEscolhido: true }),
    ).toBe('nada');
  });

  it('tinha foto e não mexeu na capa: nada', () => {
    expect(acaoCapaAoSalvar({ ...base, tinhaFoto: true })).toBe('nada');
  });
});

describe('temMudancaDeCapa', () => {
  it('habilita quando há foto a enviar ou a remover', () => {
    expect(temMudancaDeCapa({ ...base, fotoNova: true })).toBe(true);
    expect(temMudancaDeCapa({ ...base, tinhaFoto: true, presetEscolhido: true })).toBe(true);
  });

  it('não habilita sem mudança na foto', () => {
    expect(temMudancaDeCapa(base)).toBe(false);
    expect(temMudancaDeCapa({ ...base, tinhaFoto: true })).toBe(false);
    expect(temMudancaDeCapa({ ...base, presetEscolhido: true })).toBe(false);
  });
});

describe('capaEhFoto', () => {
  it('foto nova ou foto salva que não foi trocada por capa pronta', () => {
    expect(capaEhFoto({ ...base, fotoNova: true })).toBe(true);
    expect(capaEhFoto({ ...base, tinhaFoto: true })).toBe(true);
  });

  it('capa pronta quando não há foto ou a foto salva vai ser removida', () => {
    expect(capaEhFoto(base)).toBe(false);
    expect(capaEhFoto({ ...base, tinhaFoto: true, presetEscolhido: true })).toBe(false);
  });
});
