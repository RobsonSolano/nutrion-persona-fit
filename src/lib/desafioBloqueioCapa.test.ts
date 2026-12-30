import { describe, expect, it } from 'vitest';
import { capaTravada, mostraMenuCapa, podeBloquearNoRanking } from './desafioBloqueioCapa';

describe('podeBloquearNoRanking', () => {
  it('libera a linha de outra pessoa', () => {
    expect(podeBloquearNoRanking('b', 'a')).toBe(true);
  });

  it('não abre nada na própria linha', () => {
    expect(podeBloquearNoRanking('a', 'a')).toBe(false);
  });

  it('não abre nada enquanto não sei quem sou', () => {
    expect(podeBloquearNoRanking('b', '')).toBe(false);
  });
});

describe('mostraMenuCapa', () => {
  const base = { my_role: 'member' as const, cover_path: 'c/cover.webp', pode_denunciar_capa: true };

  it('aparece para quem não é dono e pode denunciar a capa por foto', () => {
    expect(mostraMenuCapa(base)).toBe(true);
  });

  it('não aparece para o dono', () => {
    expect(mostraMenuCapa({ ...base, my_role: 'owner' })).toBe(false);
  });

  it('não aparece sem capa por foto', () => {
    expect(mostraMenuCapa({ ...base, cover_path: null })).toBe(false);
  });

  it('não aparece quando já denunciei ou o servidor é antigo', () => {
    expect(mostraMenuCapa({ ...base, pode_denunciar_capa: false })).toBe(false);
    expect(mostraMenuCapa({ ...base, pode_denunciar_capa: undefined })).toBe(false);
  });
});

describe('capaTravada', () => {
  it('trava só quando o servidor manda a capa em moderação', () => {
    expect(capaTravada({ capa_em_moderacao: true })).toBe(true);
    expect(capaTravada({ capa_em_moderacao: false })).toBe(false);
    expect(capaTravada({})).toBe(false);
    expect(capaTravada(undefined)).toBe(false);
  });
});
