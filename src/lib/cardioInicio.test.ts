import { describe, expect, it } from 'vitest';
import { decidirInicioGps } from './cardioInicio';

const permissoes = ['concedida', 'nao_perguntada', 'negada'] as const;

describe('decidirInicioGps', () => {
  it('cárdio GPS já em andamento volta para ele, qualquer que seja o resto', () => {
    for (const musculacaoAtiva of [true, false]) {
      for (const permissao of permissoes) {
        expect(
          decidirInicioGps({ gpsAtivo: true, musculacaoAtiva, permissao }),
        ).toBe('abrir_gps_ativo');
      }
    }
  });

  it('treino de musculação ativo bloqueia antes da permissão', () => {
    for (const permissao of permissoes) {
      expect(
        decidirInicioGps({ gpsAtivo: false, musculacaoAtiva: true, permissao }),
      ).toBe('bloquear_musculacao');
    }
  });

  it('sem conflito, segue a permissão', () => {
    const base = { gpsAtivo: false, musculacaoAtiva: false };
    expect(decidirInicioGps({ ...base, permissao: 'concedida' })).toBe('iniciar');
    expect(decidirInicioGps({ ...base, permissao: 'nao_perguntada' })).toBe(
      'pedir_permissao',
    );
    expect(decidirInicioGps({ ...base, permissao: 'negada' })).toBe(
      'pedir_permissao',
    );
  });
});
