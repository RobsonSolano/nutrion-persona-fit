import { describe, expect, it } from 'vitest';
import {
  MODOS_PRONTOS,
  calcularPontos,
  calcularPontosCheckin,
  explicarPontos,
  explicarPontosCheckin,
  formasLigadas,
  regraDoModo,
  validarPersonalizado,
  type AtividadePontuavel,
  type CheckinPontuavel,
  type FormPersonalizado,
  type Lancamento,
  type RegraPontuacao,
} from './challengeScoring';

const lanc = (p: Partial<Lancamento>): Lancamento => ({
  activity_key: 'corrida',
  kind: 'dist',
  duration_min: 0,
  distance_m: null,
  calories: null,
  ...p,
});

const PERSONALIZADO: RegraPontuacao = {
  points_per_entry: 10,
  points_per_time: 1,
  time_step_min: 10,
  points_per_km: 0,
  points_per_100kcal: 0,
  daily_points_cap: 100,
  activity_rules: { corrida: 15 },
};

describe('modos prontos', () => {
  it('tabela dos 4 modos', () => {
    expect(MODOS_PRONTOS.presenca.points_per_entry).toBe(10);
    expect(MODOS_PRONTOS.presenca.daily_points_cap).toBe(20);
    expect(MODOS_PRONTOS.minutos).toMatchObject({ points_per_time: 10, time_step_min: 10, daily_points_cap: 120 });
    expect(MODOS_PRONTOS.calorias).toMatchObject({ points_per_100kcal: 10, daily_points_cap: 100 });
    expect(MODOS_PRONTOS.distancia).toMatchObject({ points_per_km: 10, daily_points_cap: null });
  });
  it('regraDoModo devolve cópia', () => {
    const r = regraDoModo('presenca');
    r.activity_rules.x = 1;
    expect(regraDoModo('presenca').activity_rules).toEqual({});
  });
});

describe('calcularPontos (9 casos da spec)', () => {
  it('1 Presença, corrida 40 min 5 km 300 kcal -> 10', () => {
    expect(calcularPontos(regraDoModo('presenca'), lanc({ duration_min: 40, distance_m: 5000, calories: 300 }))).toBe(10);
  });
  it('2 Minutos, musculação 45 min -> 40', () => {
    expect(calcularPontos(regraDoModo('minutos'), lanc({ activity_key: 'musculacao', kind: 'tempo', duration_min: 45 }))).toBe(40);
  });
  it('3 Calorias, corrida 30 min 350 kcal -> 30', () => {
    expect(calcularPontos(regraDoModo('calorias'), lanc({ duration_min: 30, calories: 350 }))).toBe(30);
  });
  it('4 Distância, corrida 5.500 m -> 55', () => {
    expect(calcularPontos(regraDoModo('distancia'), lanc({ duration_min: 30, distance_m: 5500 }))).toBe(55);
  });
  it('5 Distância, musculação 60 min -> 0', () => {
    expect(calcularPontos(regraDoModo('distancia'), lanc({ activity_key: 'musculacao', kind: 'tempo', duration_min: 60, distance_m: 3000 }))).toBe(0);
  });
  it('6 Personalizado, corrida 40 min -> 29', () => {
    expect(calcularPontos(PERSONALIZADO, lanc({ duration_min: 40 }))).toBe(29);
  });
  it('7 Personalizado com outro = 5, Outro 25 min -> 17', () => {
    const r = { ...PERSONALIZADO, activity_rules: { corrida: 15, outro: 5 } };
    expect(calcularPontos(r, lanc({ activity_key: 'outro', kind: 'outro', duration_min: 25 }))).toBe(17);
  });
  it('8 Personalizado, yoga 30 min sem regra -> 13', () => {
    expect(calcularPontos(PERSONALIZADO, lanc({ activity_key: 'yoga', kind: 'tempo', duration_min: 30 }))).toBe(13);
  });
  it('9 Calorias, Outro 60 min 500 kcal -> 0', () => {
    expect(calcularPontos(regraDoModo('calorias'), lanc({ activity_key: 'outro', kind: 'outro', duration_min: 60, calories: 500 }))).toBe(0);
  });
  it('km em inteiro: 1.999 m a 10 por km -> 19', () => {
    expect(calcularPontos(regraDoModo('distancia'), lanc({ distance_m: 1999 }))).toBe(19);
  });
  it('km exato sem erro de ponto flutuante: 4.600 m a 3 por km -> 13', () => {
    const r = { ...regraDoModo('distancia'), points_per_km: 3 };
    expect(calcularPontos(r, lanc({ distance_m: 4600 }))).toBe(13);
  });
  it('tempo ignora km; outro ignora km e kcal', () => {
    const r: RegraPontuacao = { ...regraDoModo('distancia'), points_per_100kcal: 10 };
    expect(calcularPontos(r, lanc({ kind: 'tempo', distance_m: 5000, calories: 200 }))).toBe(20);
    expect(calcularPontos(r, lanc({ kind: 'outro', activity_key: 'outro', distance_m: 5000, calories: 200 }))).toBe(0);
  });
  it('valores nulos ou negativos não pontuam', () => {
    expect(calcularPontos(regraDoModo('minutos'), lanc({ duration_min: -5 }))).toBe(0);
    expect(calcularPontos(regraDoModo('calorias'), lanc({ calories: null }))).toBe(0);
  });
  it('forma de tempo sem passo vale 0', () => {
    const r = { ...PERSONALIZADO, time_step_min: null };
    expect(calcularPontos(r, lanc({ duration_min: 40 }))).toBe(25);
  });
});

describe('formasLigadas', () => {
  it('lista as formas com valor', () => {
    expect(formasLigadas(PERSONALIZADO)).toEqual(['lancamento', 'atividade', 'tempo']);
    expect(formasLigadas(regraDoModo('distancia'))).toEqual(['km']);
    expect(formasLigadas(regraDoModo('calorias'))).toEqual(['kcal']);
  });
});

describe('explicarPontos', () => {
  it('monta o exemplo da spec', () => {
    const e = explicarPontos(PERSONALIZADO, lanc({ duration_min: 40, rotuloAtividade: 'corrida' }));
    expect(e.total).toBe(29);
    expect(e.texto).toBe('10 por lançamento + 15 da corrida + 4 por tempo = 29 pts');
    expect(e.parcelas).toHaveLength(3);
  });
  it('sem pontos', () => {
    expect(explicarPontos(regraDoModo('distancia'), lanc({ kind: 'tempo', distance_m: 100 })).texto).toBe('0 pts');
  });
  it('singular', () => {
    const r = { ...PERSONALIZADO, points_per_entry: 1, points_per_time: 0, time_step_min: null, activity_rules: {} };
    expect(explicarPontos(r, lanc({})).texto).toBe('1 por lançamento = 1 pt');
  });
});

describe('validarPersonalizado', () => {
  const base: FormPersonalizado = {
    porLancamento: { ligado: true, pontos: 10 },
    porAtividade: { ligado: true, regras: { corrida: 15 } },
    porTempo: { ligado: true, pontos: 1, passoMin: 10 },
    maximoPorDia: 100,
  };
  it('aceita e monta a regra', () => {
    const r = validarPersonalizado(base);
    expect(r).toEqual({
      ok: true,
      regra: {
        points_per_entry: 10,
        points_per_time: 1,
        time_step_min: 10,
        points_per_km: 0,
        points_per_100kcal: 0,
        daily_points_cap: 100,
        activity_rules: { corrida: 15 },
      },
    });
  });
  it('forma desligada grava zero/nulo', () => {
    const r = validarPersonalizado({
      ...base,
      porLancamento: { ligado: false, pontos: 99 },
      porAtividade: { ligado: false, regras: { corrida: 5 } },
      porTempo: { ligado: true, pontos: 2, passoMin: 30 },
    });
    expect(r.ok && r.regra).toMatchObject({ points_per_entry: 0, activity_rules: {}, points_per_time: 2, time_step_min: 30 });
    const r2 = validarPersonalizado({ ...base, porTempo: { ligado: false, pontos: 3, passoMin: 10 } });
    expect(r2.ok && r2.regra).toMatchObject({ points_per_time: 0, time_step_min: null });
  });
  it('atividade com 0 é descartada', () => {
    const r = validarPersonalizado({ ...base, porAtividade: { ligado: true, regras: { corrida: 15, yoga: 0 } } });
    expect(r.ok && r.regra.activity_rules).toEqual({ corrida: 15 });
  });
  it('sem forma ligada', () => {
    const r = validarPersonalizado({
      ...base,
      porLancamento: { ligado: false, pontos: null },
      porAtividade: { ligado: false, regras: {} },
      porTempo: { ligado: false, pontos: null, passoMin: null },
    });
    expect(r).toMatchObject({ ok: false, erro: 'sem_forma', mensagem: 'Ligue pelo menos uma forma de pontuar.' });
  });
  it('sem valor numa forma ligada', () => {
    expect(validarPersonalizado({ ...base, porLancamento: { ligado: true, pontos: null } })).toMatchObject({
      ok: false, erro: 'sem_valor', mensagem: 'Informe os pontos de cada forma ligada.',
    });
    expect(validarPersonalizado({ ...base, porAtividade: { ligado: true, regras: { corrida: 0 } } })).toMatchObject({ erro: 'sem_valor' });
    expect(validarPersonalizado({ ...base, porTempo: { ligado: true, pontos: null, passoMin: 10 } })).toMatchObject({ erro: 'sem_valor' });
  });
  it('N fora da lista', () => {
    expect(validarPersonalizado({ ...base, porTempo: { ligado: true, pontos: 1, passoMin: 7 } })).toMatchObject({ ok: false, erro: 'passo_invalido' });
    expect(validarPersonalizado({ ...base, porTempo: { ligado: true, pontos: 1, passoMin: null } })).toMatchObject({ erro: 'passo_invalido' });
  });
  it('sem máximo por dia', () => {
    expect(validarPersonalizado({ ...base, maximoPorDia: null })).toMatchObject({
      ok: false, erro: 'sem_maximo', mensagem: 'Informe o máximo de pontos por dia.',
    });
  });
  it('valor fora do limite ou não inteiro', () => {
    expect(validarPersonalizado({ ...base, porLancamento: { ligado: true, pontos: 1001 } })).toMatchObject({ erro: 'fora_do_limite' });
    expect(validarPersonalizado({ ...base, porTempo: { ligado: true, pontos: 1001, passoMin: 10 } })).toMatchObject({ erro: 'fora_do_limite' });
    expect(validarPersonalizado({ ...base, porAtividade: { ligado: true, regras: { corrida: 1001 } } })).toMatchObject({ erro: 'fora_do_limite' });
    expect(validarPersonalizado({ ...base, maximoPorDia: 10001 })).toMatchObject({ erro: 'fora_do_limite' });
    expect(validarPersonalizado({ ...base, maximoPorDia: 0 })).toMatchObject({ erro: 'sem_maximo' });
    expect(validarPersonalizado({ ...base, porLancamento: { ligado: true, pontos: 2.5 } })).toMatchObject({ erro: 'fora_do_limite' });
  });
});

describe('explicarPontos (redação do Outro)', () => {
  it('Outro vira "por atividade (Outro)"', () => {
    const r = { ...PERSONALIZADO, points_per_entry: 0, points_per_time: 0, time_step_min: null, activity_rules: { outro: 5 } };
    const e = explicarPontos(r, lanc({ activity_key: 'outro', kind: 'outro', rotuloAtividade: 'outro' }));
    expect(e.texto).toBe('5 por atividade (Outro) = 5 pts');
  });
});

const ativ = (p: Partial<AtividadePontuavel> = {}): AtividadePontuavel => ({
  activity_key: 'corrida',
  kind: 'dist',
  distance_m: null,
  calories: null,
  ...p,
});

// Exemplo do dono: "Treino de hoje pago", Musculação 1 h + Esteira 30 min.
const TREINO: CheckinPontuavel = {
  total_minutes: 90,
  atividades: [
    ativ({ activity_key: 'musculacao', kind: 'tempo' }),
    ativ({ activity_key: 'esteira' }),
  ],
};
const DONO: RegraPontuacao = { ...PERSONALIZADO, activity_rules: { musculacao: 15, esteira: 10 } };

describe('calcularPontosCheckin (várias atividades)', () => {
  it('exemplo do dono: Presença 10, Minutos 90, Personalizado 44', () => {
    expect(calcularPontosCheckin(regraDoModo('presenca'), TREINO)).toBe(10);
    expect(calcularPontosCheckin(regraDoModo('minutos'), TREINO)).toBe(90);
    expect(calcularPontosCheckin(DONO, TREINO)).toBe(44);
  });
  it('soma os km das corridas antes do floor', () => {
    const c = { total_minutes: 30, atividades: [ativ({ distance_m: 2550 }), ativ({ distance_m: 2550 })] };
    expect(calcularPontosCheckin(regraDoModo('distancia'), c)).toBe(51);
  });
  it('soma as kcal antes do floor', () => {
    const c = { total_minutes: 30, atividades: [ativ({ calories: 150 }), ativ({ activity_key: 'musculacao', kind: 'tempo', calories: 150 })] };
    expect(calcularPontosCheckin(regraDoModo('calorias'), c)).toBe(30);
  });
  it('Outro e hábito não somam km nem kcal', () => {
    const r: RegraPontuacao = { ...regraDoModo('distancia'), points_per_100kcal: 10 };
    const c = {
      total_minutes: 30,
      atividades: [
        ativ({ activity_key: 'outro', kind: 'outro', distance_m: 5000, calories: 500 }),
        ativ({ activity_key: 'agua', kind: 'habito', distance_m: 5000, calories: 500 }),
      ],
    };
    expect(calcularPontosCheckin(r, c)).toBe(0);
  });
  it('mesma modalidade 2x soma 2x; sem regra vale 0', () => {
    const r = { ...PERSONALIZADO, points_per_entry: 0, points_per_time: 0, time_step_min: null };
    expect(calcularPontosCheckin(r, { total_minutes: 60, atividades: [ativ(), ativ()] })).toBe(30);
    expect(calcularPontosCheckin(r, { total_minutes: 60, atividades: [ativ({ activity_key: 'yoga', kind: 'tempo' })] })).toBe(0);
  });
  it('com 1 atividade é igual à conta antiga nos 9 casos da spec', () => {
    const comOutro = { ...PERSONALIZADO, activity_rules: { corrida: 15, outro: 5 } };
    const musculacao = { activity_key: 'musculacao', kind: 'tempo' as const };
    const outro = { activity_key: 'outro', kind: 'outro' as const };
    const casos: [RegraPontuacao, Lancamento][] = [
      [regraDoModo('presenca'), lanc({ duration_min: 40, distance_m: 5000, calories: 300 })],
      [regraDoModo('minutos'), lanc({ ...musculacao, duration_min: 45 })],
      [regraDoModo('calorias'), lanc({ duration_min: 30, calories: 350 })],
      [regraDoModo('distancia'), lanc({ duration_min: 30, distance_m: 5500 })],
      [regraDoModo('distancia'), lanc({ ...musculacao, duration_min: 60, distance_m: 3000 })],
      [PERSONALIZADO, lanc({ duration_min: 40 })],
      [comOutro, lanc({ ...outro, duration_min: 25 })],
      [PERSONALIZADO, lanc({ activity_key: 'yoga', kind: 'tempo', duration_min: 30 })],
      [regraDoModo('calorias'), lanc({ ...outro, duration_min: 60, calories: 500 })],
    ];
    for (const [r, l] of casos) {
      expect(calcularPontosCheckin(r, { total_minutes: l.duration_min, atividades: [l] })).toBe(calcularPontos(r, l));
    }
  });
});

describe('explicarPontosCheckin', () => {
  it('com 1 atividade, o texto é o de hoje', () => {
    const e = explicarPontosCheckin(PERSONALIZADO, { total_minutes: 40, atividades: [ativ({ rotulo: 'corrida' })] });
    expect(e.texto).toBe('10 por lançamento + 15 da corrida + 4 por tempo = 29 pts');
  });
  it('com várias, a parcela vira "das atividades"', () => {
    const e = explicarPontosCheckin(DONO, TREINO);
    expect(e.total).toBe(44);
    expect(e.texto).toBe('10 por lançamento + 25 das atividades + 9 por tempo = 44 pts');
  });
  it('sem atividade nem pontos', () => {
    const r = regraDoModo('distancia');
    expect(explicarPontosCheckin(r, { total_minutes: 0, atividades: [] }).texto).toBe('0 pts');
  });
});
