import { describe, expect, it } from 'vitest';
import { composeNotes, parsePrescription, type Prescription } from './prescription.ts';

const VAZIO: Prescription = {
  sets: null,
  reps_min: null,
  reps_max: null,
  duration_sec: null,
  rest_sec: null,
  cadence: null,
  technique: null,
  is_cardio: false,
  superset_label: null,
  pyramid_text: null,
};

/** Compara o resultado inteiro: o que não foi citado tem que vir null. */
function ler(texto: string, esperado: Partial<Prescription>) {
  expect(parsePrescription(texto), texto).toEqual({ ...VAZIO, ...esperado });
}

describe('parsePrescription: séries e repetições', () => {
  it('3x12 em todas as grafias', () => {
    for (const t of ['3x12', '3X12', '3×12', '3 x 12', '3x12 reps', '3x 12 rep', '3 séries de 12', '3 SERIES DE 12', '3 séries x 12', '3 série de 12']) {
      ler(t, { sets: 3, reps_min: 12, reps_max: 12 });
    }
  });

  it('faixa de reps, também invertida', () => {
    for (const t of ['4x10-8', '4x8-10', '4x8 a 10', '4 x 8 A 10 reps', '4x10/8', '4 séries de 8 a 10']) {
      ler(t, { sets: 4, reps_min: 8, reps_max: 10 });
    }
  });

  it('reps sem número de séries', () => {
    ler('15 reps', { reps_min: 15, reps_max: 15 });
    ler('8-12', { reps_min: 8, reps_max: 12 });
    ler('10 a 12 repetições', { reps_min: 10, reps_max: 12 });
  });

  it('lista de reps é pirâmide, não faixa', () => {
    for (const t of ['12-10-8', '12/10/8', '12 - 10 - 8']) {
      ler(t, { sets: 3, reps_min: 8, reps_max: 12, technique: 'piramide', pyramid_text: '12-10-8' });
    }
    ler('4x 15-12-10-8', { sets: 4, reps_min: 8, reps_max: 15, technique: 'piramide', pyramid_text: '15-12-10-8' });
  });

  it('até a falha deixa as reps vazias', () => {
    for (const t of ['3x até a falha', '3xF', '3 x f', '3X FALHA', '3 séries até a falha']) {
      ler(t, { sets: 3, technique: 'falha' });
    }
  });

  it('fora da faixa vira null', () => {
    ler('30x12', { reps_min: 12, reps_max: 12 });
    ler('3x200', { sets: 3 });
    ler('0x0', {});
  });
});

describe('parsePrescription: duração, descanso e cadência', () => {
  it('isometria e prancha contam tempo', () => {
    ler('isometria 30s', { duration_sec: 30, technique: 'isometria' });
    ler('prancha 3x30"', { sets: 3, duration_sec: 30, technique: 'isometria' });
    ler('Prancha 3 x 45 seg', { sets: 3, duration_sec: 45, technique: 'isometria' });
    ler('isometria 3 séries 20s', { sets: 3, duration_sec: 20, technique: 'isometria' });
    ler('prancha 1\'30"', { duration_sec: 90, technique: 'isometria' });
  });

  it('série x tempo em todas as grafias', () => {
    for (const t of ['Prancha 3×40"', 'prancha 3x40s', 'prancha 3 x 40"', 'prancha 3x0:40']) {
      ler(t, { sets: 3, duration_sec: 40, technique: 'isometria' });
    }
    ler('3x1:30', { sets: 3, duration_sec: 90 });
  });

  it('séries x tempo sem a palavra isometria é só duração', () => {
    ler('3x30s', { sets: 3, duration_sec: 30 });
    ler('45”', { duration_sec: 45 });
  });

  it('descanso em todas as grafias', () => {
    ler('descanso 60s', { rest_sec: 60 });
    ler('Descanso: 1 min', { rest_sec: 60 });
    ler('intervalo de 45 segundos', { rest_sec: 45 });
    ler('desc. 90', { rest_sec: 90 });
    ler('1\'30"', { rest_sec: 90 });
    ler('1’30”', { rest_sec: 90 });
    ler('1min30', { rest_sec: 90 });
    ler('1 min e 30 seg', { rest_sec: 90 });
    ler('60 a 90s de descanso', { rest_sec: 60 });
  });

  it('tempo solto depois de séries x reps é descanso', () => {
    ler('3x12 60s', { sets: 3, reps_min: 12, reps_max: 12, rest_sec: 60 });
    ler('4x10-8 - 1\'', { sets: 4, reps_min: 8, reps_max: 10, rest_sec: 60 });
    ler('3xF 1min30', { sets: 3, technique: 'falha', rest_sec: 90 });
    ler('prancha 3x30" descanso 20s', { sets: 3, duration_sec: 30, rest_sec: 20, technique: 'isometria' });
  });

  it('não confunde o começo da lista de reps com os segundos', () => {
    ler('descanso 1min 12-10-8', {
      sets: 3, reps_min: 8, reps_max: 12, rest_sec: 60, technique: 'piramide', pyramid_text: '12-10-8',
    });
    ler('1 min 10 a 12 reps', { reps_min: 10, reps_max: 12, rest_sec: 60 });
  });

  it('cadência com a palavra ou no formato 3-0-1-0', () => {
    for (const t of ['cadência 3010', 'Cadencia: 3010', 'cadência 3-0-1-0', '3-0-1-0']) {
      ler(t, { cadence: '3010' });
    }
    ler('3x10 (2-0-2-0)', { sets: 3, reps_min: 10, reps_max: 10, cadence: '2020' });
  });

  it('número solto não é cadência', () => {
    ler('3010', {});
  });
});

describe('parsePrescription: técnica e cárdio', () => {
  it('cada técnica pelo nome', () => {
    const casos = [
      ['bi-set', 'bi_set'], ['Biset', 'bi_set'], ['conjugado', 'bi_set'],
      ['tri-set', 'tri_set'], ['TRISET', 'tri_set'], ['circuito', 'circuito'],
      ['drop set', 'drop_set'], ['drop-set', 'drop_set'], ['dropset', 'drop_set'],
      ['rest-pause', 'rest_pause'], ['rest pause', 'rest_pause'], ['pirâmide', 'piramide'],
    ] as const;
    for (const [texto, technique] of casos) ler(texto, { technique });
  });

  it('guarda com quem é o conjunto', () => {
    ler('3x12 bi-set com Rosca Direta', {
      sets: 3, reps_min: 12, reps_max: 12, technique: 'bi_set', superset_label: 'Rosca Direta',
    });
    ler('conjugado com tríceps testa, descanso 1min', {
      technique: 'bi_set', superset_label: 'tríceps testa', rest_sec: 60,
    });
    ler('tri-set c/ elevação lateral e frontal 3x15', {
      sets: 3, reps_min: 15, reps_max: 15, technique: 'tri_set', superset_label: 'elevação lateral e frontal',
    });
  });

  it('cárdio vira duração', () => {
    ler('20 min esteira', { is_cardio: true, duration_sec: 1200 });
    ler('bike 15\'', { is_cardio: true, duration_sec: 900 });
    ler('Elíptico: 10 minutos', { is_cardio: true, duration_sec: 600 });
    ler('corrida 5x 1min', { is_cardio: true, sets: 5, duration_sec: 60 });
  });

  it('nome que só parece cárdio, com repetições, é força', () => {
    ler('abdominal bicicleta 3x20', { sets: 3, reps_min: 20, reps_max: 20 });
    ler('abdominal bicicleta 3x20 40s', { sets: 3, reps_min: 20, reps_max: 20, rest_sec: 40 });
    ler('tríceps corda 4x12', { sets: 4, reps_min: 12, reps_max: 12 });
  });
});

describe('parsePrescription: texto sem prescrição', () => {
  it('devolve tudo vazio e nunca lança', () => {
    for (const t of ['', '   ', 'Supino reto', 'Aluno: fulano 29/12/2026', 'x', '---']) ler(t, {});
    ler(null as unknown as string, {});
    ler(undefined as unknown as string, {});
  });
});

describe('composeNotes', () => {
  it('ordem fixa: técnica, descanso, cadência, carga, observação', () => {
    expect(
      composeNotes({
        technique: 'drop_set', pyramid_text: null, rest_sec: 90, cadence: '3010',
        load_text: '20 kg', notes: 'Segurar no pico',
      }),
    ).toBe('Drop set · Descanso 1min30 · Cadência 3010 · Carga: 20 kg · Segurar no pico');
  });

  it('rótulo de cada técnica', () => {
    const casos = [
      ['bi_set', 'Bi-set'], ['tri_set', 'Tri-set'], ['circuito', 'Circuito'], ['drop_set', 'Drop set'],
      ['rest_pause', 'Rest-pause'], ['piramide', 'Pirâmide'], ['isometria', 'Isometria'], ['falha', 'Até a falha'],
    ] as const;
    for (const [technique, rotulo] of casos) expect(composeNotes({ technique })).toBe(rotulo);
    expect(composeNotes({ technique: 'piramide', pyramid_text: '12-10-8' })).toBe('Pirâmide 12-10-8');
  });

  it('formato do descanso', () => {
    expect(composeNotes({ rest_sec: 45 })).toBe('Descanso 45s');
    expect(composeNotes({ rest_sec: 60 })).toBe('Descanso 1min');
    expect(composeNotes({ rest_sec: 65 })).toBe('Descanso 1min05');
    expect(composeNotes({ rest_sec: 120 })).toBe('Descanso 2min');
  });

  it('sem nenhuma parte devolve null', () => {
    expect(composeNotes({})).toBeNull();
    expect(composeNotes({ technique: 'normal', rest_sec: 0, cadence: ' ', load_text: '', notes: '  ' })).toBeNull();
    expect(composeNotes({ technique: 'outro', pyramid_text: null, rest_sec: null })).toBeNull();
  });
});

describe('composeNotes: tempo que não cabe em minutos', () => {
  it('guarda os segundos', () => {
    expect(composeNotes({ technique: 'isometria', sets: 3, duration_sec: 40 })).toBe(
      'Isometria · 40s por série',
    );
    expect(composeNotes({ duration_sec: 90 })).toBe('Duração 1min30');
    expect(composeNotes({ sets: 3, duration_sec: 60 })).toBeNull();
  });
});
