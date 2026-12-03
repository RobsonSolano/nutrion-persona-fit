import { describe, expect, it } from 'vitest';
import { rationalePreview, shouldShowPlanRationale } from './planRationale';

describe('rationalePreview', () => {
  it('PQ03 corta na primeira frase', () => {
    expect(
      rationalePreview(
        'Dividi a semana em três treinos para você perder gordura. Cada sessão termina com cárdio.',
      ),
    ).toBe('Dividi a semana em três treinos para você perder gordura.');
  });

  it('PQ03 tira a marcação de markdown', () => {
    expect(
      rationalePreview('**Plano gerado em modo de segurança.** Por instabilidade momentânea na IA...'),
    ).toBe('Plano gerado em modo de segurança.');
    expect(rationalePreview('- **Treinos:** Full Body A e B.\n- Nutrição')).toBe(
      'Treinos: Full Body A e B.',
    );
    expect(rationalePreview('## Seu plano\n> Foco em glúteo e pernas.')).toBe(
      'Seu plano Foco em glúteo e pernas.',
    );
  });

  it('PQ03 limita o tamanho com reticências, sem cortar palavra', () => {
    const longo = `${'palavra '.repeat(40)}fim.`;
    const p = rationalePreview(longo);
    expect(p.length).toBeLessThanOrEqual(121);
    expect(p.endsWith('…')).toBe(true);
    expect(p).not.toMatch(/palavr…$/);
  });

  it('PQ03 texto vazio vira vazio', () => {
    expect(rationalePreview('   ')).toBe('');
  });
});

describe('shouldShowPlanRationale', () => {
  it('PQ02 aparece com explicação salva e treinos', () => {
    expect(shouldShowPlanRationale('Dividi a semana...', 3)).toBe(true);
  });

  it('PQ02 não aparece sem explicação ou sem treinos', () => {
    expect(shouldShowPlanRationale(null, 3)).toBe(false);
    expect(shouldShowPlanRationale('   ', 3)).toBe(false);
    expect(shouldShowPlanRationale('Dividi a semana...', 0)).toBe(false);
  });
});
