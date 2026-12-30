import { describe, expect, it } from 'vitest';
import {
  ATIVIDADE_MAX_MIN,
  ATIVIDADE_MIN_MIN,
  MAX_ATIVIDADES,
  MSG_CHECKIN,
  TOTAL_MAX_MIN,
  TOTAL_MIN_MIN,
  aplicarAtividades,
  cabecalhoInicial,
  calcularInicioETotal,
  editarInicio,
  editarTotal,
  formatarDuracao,
  horaDeMinutos,
  minutosDaHora,
  montarPayloadCheckin,
  paraPontuacao,
  parseHorasMinutos,
  pendenciasCheckin,
  recalcular,
  separarHorasMinutos,
  validarAtividadeCheckin,
  validarCheckin,
  errosVisiveis,
  horaSugeridaAtividade,
  type AtividadeRascunho,
} from './desafioCheckin';
import { MSG_LANCAMENTO } from './challengeLancamento';
import { calcularPontosCheckin, type RegraPontuacao } from './challengeScoring';

const catalogo = (key: string, kind: string, label: string, max_kmh: number | null = null) => ({
  key,
  label,
  kind,
  max_kmh,
  category: 'Teste',
  sort: 1,
});
const MUSCULACAO = catalogo('musculacao', 'tempo', 'Musculação');
const ESTEIRA = catalogo('esteira', 'dist', 'Esteira', 25);
const OUTRO = catalogo('outro', 'outro', 'Outro');

const ativ = (p: Partial<AtividadeRascunho> = {}): AtividadeRascunho => ({
  uid: 'u1',
  atividade: MUSCULACAO,
  nomeOutro: '',
  inicioMin: 22 * 60,
  duracaoMin: 60,
  distanciaM: null,
  calorias: null,
  ...p,
});

// Exemplo do dono: Musculação 22:00 1 h + Esteira 23:00 30 min.
const TREINO = [ativ(), ativ({ uid: 'u2', atividade: ESTEIRA, inicioMin: 23 * 60, duracaoMin: 30 })];

const AGORA = new Date(2026, 11, 22, 23, 45);
const dados = (p: Partial<Parameters<typeof validarCheckin>[0]> = {}) => ({
  titulo: 'Treino de hoje pago',
  dia: '2026-12-22',
  inicioMin: 1320,
  totalMin: 90,
  atividades: TREINO,
  allowOther: true,
  agora: AGORA,
  ...p,
});

describe('limites', () => {
  it('são os do contrato', () => {
    expect([MAX_ATIVIDADES, ATIVIDADE_MIN_MIN, ATIVIDADE_MAX_MIN, TOTAL_MIN_MIN, TOTAL_MAX_MIN]).toEqual([5, 1, 300, 1, 600]);
  });
});

describe('horas e minutos', () => {
  it('parseHorasMinutos', () => {
    expect(parseHorasMinutos('1', '30')).toBe(90);
    expect(parseHorasMinutos('', '')).toBeNull();
    expect(parseHorasMinutos('', '45')).toBe(45);
    expect(parseHorasMinutos('2', '')).toBe(120);
    expect(parseHorasMinutos('1', '60')).toBeNaN();
    expect(parseHorasMinutos('a', '10')).toBeNaN();
    expect(parseHorasMinutos('1', '1,5')).toBeNaN();
    expect(parseHorasMinutos('-1', '0')).toBeNaN();
  });
  it('separarHorasMinutos preenche os dois campos', () => {
    expect(separarHorasMinutos(90)).toEqual({ horas: '1', minutos: '30' });
    expect(separarHorasMinutos(30)).toEqual({ horas: '0', minutos: '30' });
    expect(separarHorasMinutos(null)).toEqual({ horas: '', minutos: '' });
  });
  it('formatarDuracao', () => {
    expect(formatarDuracao(30)).toBe('30 min');
    expect(formatarDuracao(60)).toBe('1 h');
    expect(formatarDuracao(90)).toBe('1 h 30');
    expect(formatarDuracao(65)).toBe('1 h 05');
  });
  it('hora do dia em minutos, ida e volta', () => {
    expect(horaDeMinutos(1320)).toBe('22:00');
    expect(horaDeMinutos(7 * 60 + 5)).toBe('07:05');
    expect(minutosDaHora('22:00')).toBe(1320);
    expect(minutosDaHora('7:05')).toBe(425);
    expect(minutosDaHora('24:00')).toBeNull();
    expect(minutosDaHora('')).toBeNull();
  });
});

describe('início e total', () => {
  it('a mais cedo e a soma (exemplo do dono), em qualquer ordem', () => {
    expect(calcularInicioETotal(TREINO)).toEqual({ inicioMin: 1320, totalMin: 90 });
    expect(calcularInicioETotal([...TREINO].reverse())).toEqual({ inicioMin: 1320, totalMin: 90 });
    expect(calcularInicioETotal([])).toEqual({ inicioMin: null, totalMin: null });
  });
  it('aplicarAtividades preenche o que é automático', () => {
    const cab = aplicarAtividades(cabecalhoInicial(), TREINO);
    expect(cab).toEqual({ inicioMin: 1320, totalMin: 90, inicioManual: false, totalManual: false });
    expect(aplicarAtividades(cab, [])).toMatchObject({ inicioMin: null, totalMin: null });
  });
  it('edição manual para de recalcular só o campo editado', () => {
    const cab = editarTotal(aplicarAtividades(cabecalhoInicial(), TREINO), 100);
    expect(cab).toMatchObject({ totalMin: 100, totalManual: true, inicioManual: false });
    expect(aplicarAtividades(cab, [TREINO[1]])).toMatchObject({ inicioMin: 1380, totalMin: 100 });
    const cab2 = editarInicio(aplicarAtividades(cabecalhoInicial(), TREINO), 1300);
    expect(cab2).toMatchObject({ inicioMin: 1300, inicioManual: true, totalManual: false });
    expect(aplicarAtividades(cab2, [TREINO[1]])).toMatchObject({ inicioMin: 1300, totalMin: 30 });
  });
  it('recalcular volta os dois ao automático', () => {
    const manual = editarInicio(editarTotal(cabecalhoInicial(), 10), 5);
    expect(recalcular(manual, TREINO)).toEqual({ inicioMin: 1320, totalMin: 90, inicioManual: false, totalManual: false });
  });
});

describe('validarAtividadeCheckin', () => {
  it('aceita a atividade válida', () => {
    expect(validarAtividadeCheckin(ativ(), false)).toBeNull();
  });
  it('duração de 1 min a 5 h', () => {
    for (const duracaoMin of [0, 301, NaN, 1.5]) {
      expect(validarAtividadeCheckin(ativ({ duracaoMin }), true)).toBe('A duração vai de 1 min a 5 h.');
    }
    expect(validarAtividadeCheckin(ativ({ duracaoMin: 300 }), true)).toBeNull();
  });
  it('hora de início precisa ser do dia', () => {
    for (const inicioMin of [-1, 1440, NaN]) {
      expect(validarAtividadeCheckin(ativ({ inicioMin }), true)).toBe(MSG_LANCAMENTO.hora);
    }
  });
  it('velocidade, distância e calorias', () => {
    const e = { atividade: ESTEIRA, duracaoMin: 30 };
    expect(validarAtividadeCheckin(ativ({ ...e, distanciaM: 20000 }), true)).toBe(MSG_LANCAMENTO.velocidade);
    expect(validarAtividadeCheckin(ativ({ ...e, distanciaM: NaN }), true)).toBe(MSG_LANCAMENTO.distancia);
    expect(validarAtividadeCheckin(ativ({ ...e, calorias: 700 }), true)).toBe(MSG_LANCAMENTO.calorias);
    expect(validarAtividadeCheckin(ativ({ ...e, distanciaM: 4000, calorias: 300 }), true)).toBeNull();
  });
  it('Outro', () => {
    expect(validarAtividadeCheckin(ativ({ atividade: OUTRO, nomeOutro: 'Stand up' }), false)).toBe(MSG_LANCAMENTO.outroDesligado);
    expect(validarAtividadeCheckin(ativ({ atividade: OUTRO, nomeOutro: '  ' }), true)).toBe(MSG_LANCAMENTO.outroSemNome);
    expect(validarAtividadeCheckin(ativ({ atividade: OUTRO, nomeOutro: 'Stand up' }), true)).toBeNull();
  });
});

describe('pendenciasCheckin', () => {
  it('diz o que falta', () => {
    expect(pendenciasCheckin({ titulo: '  ', atividades: [], totalMin: null })).toEqual({
      titulo: 'Dê um título ao lançamento.',
      atividades: 'Adicione pelo menos uma atividade.',
      total: 'Informe o tempo total.',
    });
    expect(pendenciasCheckin({ titulo: 'x', atividades: TREINO, totalMin: 0 })).toEqual({ total: 'Informe o tempo total.' });
    expect(pendenciasCheckin({ titulo: 'x', atividades: TREINO, totalMin: NaN })).toEqual({ total: 'Informe o tempo total.' });
  });
  it('vazio quando dá para lançar', () => {
    expect(pendenciasCheckin({ titulo: 'x', atividades: TREINO, totalMin: 90 })).toEqual({});
  });
});

describe('validarCheckin', () => {
  it('aceita o exemplo do dono', () => {
    expect(validarCheckin(dados())).toBeNull();
  });
  it('título de 1 a 60', () => {
    expect(validarCheckin(dados({ titulo: '  ' }))).toBe(MSG_CHECKIN.semTitulo);
    expect(validarCheckin(dados({ titulo: 'a'.repeat(61) }))).toBe(MSG_LANCAMENTO.titulo);
    expect(validarCheckin(dados({ titulo: ` ${'a'.repeat(60)} ` }))).toBeNull();
  });
  it('1 a 5 atividades, cada uma válida', () => {
    expect(validarCheckin(dados({ atividades: [] }))).toBe('Adicione pelo menos uma atividade.');
    expect(validarCheckin(dados({ atividades: Array(6).fill(TREINO[0]) }))).toBe('Você pode lançar até 5 atividades.');
    expect(validarCheckin(dados({ atividades: [TREINO[0], ativ({ duracaoMin: 0 })] }))).toBe(MSG_CHECKIN.duracao);
    expect(validarCheckin(dados({ atividades: [ativ({ atividade: OUTRO, nomeOutro: 'x' })], allowOther: false }))).toBe(MSG_LANCAMENTO.outroDesligado);
  });
  it('total de 1 min a 10 h', () => {
    for (const totalMin of [null, 0, 601, NaN]) {
      expect(validarCheckin(dados({ totalMin }))).toBe('O tempo total vai de 1 min a 10 h.');
    }
    expect(validarCheckin(dados({ totalMin: 600 }))).toBeNull();
  });
  it('início obrigatório e nada no futuro', () => {
    expect(validarCheckin(dados({ inicioMin: null }))).toBe(MSG_LANCAMENTO.hora);
    expect(validarCheckin(dados({ inicioMin: 23 * 60 + 50 }))).toBe(MSG_LANCAMENTO.futuro);
    expect(validarCheckin(dados({ agora: new Date(2026, 11, 22, 22, 30) }))).toBe(MSG_LANCAMENTO.futuro);
  });
});

describe('montarPayloadCheckin', () => {
  const iso = (h: number, m = 0) => new Date(2026, 11, 22, h, m).toISOString();
  const ids = { challengeId: 'c', entryId: 'e', checkinId: 'k', dia: '2026-12-22' };

  it('monta o JSON do contrato', () => {
    const p = montarPayloadCheckin({
      ...ids,
      titulo: '  Treino de hoje pago ',
      inicioMin: 1320,
      totalMin: 90,
      atividades: [
        ativ({ distanciaM: 1000, calorias: 0 }),
        ativ({ uid: 'u2', atividade: ESTEIRA, inicioMin: 1380, duracaoMin: 30, distanciaM: 4000, calorias: 300 }),
        ativ({ uid: 'u3', atividade: OUTRO, nomeOutro: ' Stand up paddle ', duracaoMin: 20, distanciaM: 100, calorias: 50 }),
      ],
    });
    expect(p).toEqual({
      challenge_id: 'c',
      entry_id: 'e',
      checkin_id: 'k',
      title: 'Treino de hoje pago',
      started_at: iso(22),
      total_minutes: 90,
      activities: [
        { activity_key: 'musculacao', started_at: iso(22), duration_min: 60 },
        { activity_key: 'esteira', started_at: iso(23), duration_min: 30, distance_m: 4000, calories: 300 },
        { activity_key: 'outro', activity_label: 'Stand up paddle', started_at: iso(22), duration_min: 20 },
      ],
    });
  });

  const base = { ...ids, titulo: 'Treino', inicioMin: 1320, totalMin: 60, atividades: [ativ()] };
  const semFoto = montarPayloadCheckin(base);
  const takenAt = '2026-12-21T12:00:00.000Z';

  it('leva a data e o nome da foto', () => {
    expect(montarPayloadCheckin({ ...base, foto: { takenAt, nomeOriginal: 'IMG_1.HEIC' } })).toEqual({
      ...semFoto,
      photo_taken_at: takenAt,
      photo_original_name: 'IMG_1.HEIC',
    });
  });

  it('só manda o dado da foto que existe', () => {
    expect(montarPayloadCheckin({ ...base, foto: { takenAt, nomeOriginal: null } })).toStrictEqual({
      ...semFoto,
      photo_taken_at: takenAt,
    });
    expect(montarPayloadCheckin({ ...base, foto: { takenAt: null, nomeOriginal: 'a.jpg' } })).toStrictEqual({
      ...semFoto,
      photo_original_name: 'a.jpg',
    });
  });

  it('sem dado de foto, o payload é o de sempre', () => {
    expect(montarPayloadCheckin({ ...base, foto: { takenAt: null, nomeOriginal: null } })).toStrictEqual(semFoto);
    expect(Object.keys(semFoto)).not.toContain('photo_taken_at');
    expect(Object.keys(semFoto)).not.toContain('photo_original_name');
  });
});

describe('paraPontuacao', () => {
  it('gera o check-in pontuável (exemplo do dono = 44)', () => {
    const c = paraPontuacao(90, TREINO);
    expect(c).toEqual({
      total_minutes: 90,
      atividades: [
        { activity_key: 'musculacao', kind: 'tempo', distance_m: null, calories: null, rotulo: 'musculação' },
        { activity_key: 'esteira', kind: 'dist', distance_m: null, calories: null, rotulo: 'esteira' },
      ],
    });
    const regra: RegraPontuacao = {
      points_per_entry: 10,
      points_per_time: 1,
      time_step_min: 10,
      points_per_km: 0,
      points_per_100kcal: 0,
      daily_points_cap: 100,
      activity_rules: { musculacao: 15, esteira: 10 },
    };
    expect(calcularPontosCheckin(regra, c)).toBe(44);
  });
  it('total ausente vira 0', () => {
    expect(paraPontuacao(null, []).total_minutes).toBe(0);
    expect(paraPontuacao(NaN, []).total_minutes).toBe(0);
  });
});

describe('errosVisiveis', () => {
  const erros = { titulo: 'sem título', atividades: 'sem atividade', total: 'sem total' };

  it('formulário recém-aberto não mostra erro', () => {
    expect(errosVisiveis(erros, {}, false)).toEqual({});
  });

  it('mostra só o erro do campo já tocado', () => {
    expect(errosVisiveis(erros, { titulo: true }, false)).toEqual({ titulo: 'sem título' });
  });

  it('depois da tentativa de lançar mostra todos', () => {
    expect(errosVisiveis(erros, {}, true)).toEqual(erros);
  });
});

describe('horaSugeridaAtividade', () => {
  const ativ = (inicioMin: number, duracaoMin: number) => ({ inicioMin, duracaoMin }) as AtividadeRascunho;

  it('sem atividades, usa o início do lançamento', () => {
    expect(horaSugeridaAtividade([], 1320)).toBe(1320);
  });

  it('sugere o fim da última atividade', () => {
    expect(horaSugeridaAtividade([ativ(600, 30), ativ(1320, 60)], 600)).toBe(1380);
  });

  it('não passa de 23:59', () => {
    expect(horaSugeridaAtividade([ativ(1380, 90)], 1380)).toBe(1439);
  });
});
