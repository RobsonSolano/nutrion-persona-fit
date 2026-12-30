import { describe, expect, it } from 'vitest';
import {
  CARDIO_MODALIDADES,
  MAX_VELOCIDADE_GPS_MPS,
  PESO_PADRAO_KG,
  estimarCalorias,
  modalidade,
  montarInicio,
  montarPayloadGps,
  MSG_CARDIO,
  montarPayloadManual,
  notaEstimativa,
  novoUuidV4,
  parseDistanciaKm,
  parseHora,
  rotuloModalidade,
  validarLancamentoManual,
  validarPayloadGps,
  type FormManual,
} from './cardioActivity';

const agora = new Date(2026, 11, 19, 12, 0);

function form(over: Partial<FormManual> = {}): FormManual {
  return {
    tipo: 'corrida',
    inicio: new Date(2026, 11, 19, 7, 30),
    elapsedS: 40 * 60,
    distanciaM: 6500,
    rpm: null,
    calorias: 400,
    notas: '',
    ...over,
  };
}

describe('catálogo de modalidades', () => {
  it('tem as 8 modalidades na ordem da spec', () => {
    expect(CARDIO_MODALIDADES.map((m) => m.tipo)).toEqual([
      'corrida', 'caminhada', 'bike', 'esteira',
      'bike_ergometrica', 'eliptico', 'remo', 'outro',
    ]);
  });

  it('GPS só em corrida, caminhada e bike', () => {
    expect(CARDIO_MODALIDADES.filter((m) => m.gps).map((m) => m.tipo)).toEqual([
      'corrida', 'caminhada', 'bike',
    ]);
  });

  it('distância some só em outro; RPM só na ergométrica; km/h só nas bikes', () => {
    expect(CARDIO_MODALIDADES.filter((m) => !m.temDistancia).map((m) => m.tipo)).toEqual(['outro']);
    expect(CARDIO_MODALIDADES.filter((m) => m.temRpm).map((m) => m.tipo)).toEqual(['bike_ergometrica']);
    expect(CARDIO_MODALIDADES.filter((m) => m.usaKmh).map((m) => m.tipo)).toEqual(['bike', 'bike_ergometrica']);
  });

  it('temCadencia só em corrida e caminhada', () => {
    expect(CARDIO_MODALIDADES.filter((m) => m.temCadencia).map((m) => m.tipo)).toEqual(['corrida', 'caminhada']);
  });

  it('MET e tetos conforme a spec', () => {
    expect(modalidade('corrida').met).toBe(9.8);
    expect(modalidade('bike_ergometrica').met).toBe(6.8);
    expect(modalidade('outro').met).toBe(5.0);
    expect(modalidade('remo').tetoVelocidadeMps).toBe(7);
    expect(modalidade('bike').tetoVelocidadeMps).toBe(25);
    expect(modalidade('outro').tetoVelocidadeMps).toBeNull();
  });

  it('rotuloModalidade com chave desconhecida vira Cárdio', () => {
    expect(rotuloModalidade('corrida')).toBe('Corrida');
    expect(rotuloModalidade('bike_ergometrica')).toBe('Bike ergométrica');
    expect(rotuloModalidade('natacao')).toBe('Cárdio');
  });
});

describe('estimarCalorias', () => {
  it('corrida com distância usa ACSM (10 km em 60 min, 70 kg)', () => {
    // v = 10000/60 = 166,667 m/min; VO2 = 0,2*166,667+3,5 = 36,833; MET = 10,5238
    // kcal = 10,5238 * 70 * 1 = 736,67 -> 737
    const r = estimarCalorias({ tipo: 'corrida', elapsedS: 3600, distanceM: 10000, pesoKg: 70 });
    expect(r).toEqual({ kcal: 737, pesoUsadoKg: 70, pesoPadrao: false, metodo: 'acsm' });
  });

  it('caminhada com distância usa ACSM (3 km em 30 min, 80 kg)', () => {
    // v = 100 m/min; VO2 = 0,1*100+3,5 = 13,5; MET = 3,857; kcal = 3,857*80*0,5 = 154,29
    const r = estimarCalorias({ tipo: 'caminhada', elapsedS: 1800, distanceM: 3000, pesoKg: 80 });
    expect(r.metodo).toBe('acsm');
    expect(r.kcal).toBe(154);
  });

  it('demais modalidades usam MET fixo (eliptico 40 min, 70 kg)', () => {
    // 5,0 * 70 * (2/3) = 233,33
    const r = estimarCalorias({ tipo: 'eliptico', elapsedS: 2400, distanceM: null, pesoKg: 70 });
    expect(r).toEqual({ kcal: 233, pesoUsadoKg: 70, pesoPadrao: false, metodo: 'met' });
  });

  it('bike usa MET mesmo com distância', () => {
    // 8,0 * 70 * 1 = 560
    const r = estimarCalorias({ tipo: 'bike', elapsedS: 3600, distanceM: 20000, pesoKg: 70 });
    expect(r.metodo).toBe('met');
    expect(r.kcal).toBe(560);
  });

  it('corrida sem distância cai no MET (9,8 * 70 * 0,5 = 343)', () => {
    const r = estimarCalorias({ tipo: 'corrida', elapsedS: 1800, distanceM: null, pesoKg: 70 });
    expect(r.metodo).toBe('met');
    expect(r.kcal).toBe(343);
    expect(estimarCalorias({ tipo: 'corrida', elapsedS: 1800, distanceM: 0, pesoKg: 70 }).metodo).toBe('met');
  });

  it('sem peso, zero ou inválido usa 70 kg e marca pesoPadrao', () => {
    for (const peso of [null, undefined, 0, -5, NaN]) {
      const r = estimarCalorias({ tipo: 'outro', elapsedS: 3600, distanceM: null, pesoKg: peso });
      expect(r.pesoUsadoKg).toBe(PESO_PADRAO_KG);
      expect(r.pesoPadrao).toBe(true);
      expect(r.kcal).toBe(350);
    }
  });

  it('duração zero dá 0 kcal', () => {
    expect(estimarCalorias({ tipo: 'corrida', elapsedS: 0, distanceM: 1000, pesoKg: 70 }).kcal).toBe(0);
  });
});

describe('notaEstimativa', () => {
  it('peso padrão', () => {
    const r = estimarCalorias({ tipo: 'outro', elapsedS: 600, distanceM: null, pesoKg: null });
    expect(notaEstimativa(r)).toBe('estimado com 70 kg');
  });
  it('peso do perfil', () => {
    const r = estimarCalorias({ tipo: 'outro', elapsedS: 600, distanceM: null, pesoKg: 82.5 });
    expect(notaEstimativa(r)).toBe('estimado com 82,5 kg do perfil');
  });
});

describe('parseDistanciaKm', () => {
  it('aceita vírgula e ponto', () => {
    expect(parseDistanciaKm('6,5')).toEqual({ metros: 6500, erro: null });
    expect(parseDistanciaKm('6.5')).toEqual({ metros: 6500, erro: null });
    expect(parseDistanciaKm(' 10 ')).toEqual({ metros: 10000, erro: null });
    expect(parseDistanciaKm('0,005')).toEqual({ metros: 5, erro: null });
  });
  it('vazio é null sem erro', () => {
    expect(parseDistanciaKm('')).toEqual({ metros: null, erro: null });
    expect(parseDistanciaKm('   ')).toEqual({ metros: null, erro: null });
  });
  it('formato inválido devolve erro', () => {
    for (const t of ['abc', '1,2,3', '-3', '6,5km', ',']) {
      const r = parseDistanciaKm(t);
      expect(r.metros).toBeNull();
      expect(r.erro).toBe('Distância inválida. Use só números, como 6,5.');
    }
  });
});

describe('parseHora e montarInicio', () => {
  it('aceita 7:30 e 07:30', () => {
    expect(parseHora('7:30')).toEqual({ horas: 7, minutos: 30 });
    expect(parseHora('07:30')).toEqual({ horas: 7, minutos: 30 });
    expect(parseHora('00:00')).toEqual({ horas: 0, minutos: 0 });
    expect(parseHora('23:59')).toEqual({ horas: 23, minutos: 59 });
  });
  it('recusa fora do intervalo ou formato', () => {
    for (const t of ['24:00', '12:60', '7', '', 'ab:cd', '7:5', '1:2:3']) {
      expect(parseHora(t)).toBeNull();
    }
  });
  it('monta Date local', () => {
    const d = montarInicio('2026-12-19', { horas: 7, minutos: 30 });
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(11);
    expect(d.getDate()).toBe(19);
    expect(d.getHours()).toBe(7);
    expect(d.getMinutes()).toBe(30);
  });
});

describe('validarLancamentoManual', () => {
  it('formulário correto passa', () => {
    expect(validarLancamentoManual(form(), agora)).toBeNull();
  });
  it('duração 0', () => {
    expect(validarLancamentoManual(form({ elapsedS: 0 }), agora)).toBe('Informe a duração.');
  });
  it('24 h passa, 24 h + 1 min não', () => {
    expect(validarLancamentoManual(form({ elapsedS: 86400, distanciaM: null }), agora)).toBeNull();
    expect(validarLancamentoManual(form({ elapsedS: 86400 + 60, distanciaM: null }), agora)).toBe(
      'A duração máxima é de 24 horas.',
    );
  });
  it('distância negativa', () => {
    expect(validarLancamentoManual(form({ distanciaM: -1 }), agora)).toBe('Distância inválida.');
  });
  it('1.000 km passa no limite, +1 m não', () => {
    const base = { tipo: 'bike' as const, elapsedS: 86400 };
    expect(validarLancamentoManual(form({ ...base, distanciaM: 1_000_000 }), agora)).toBeNull();
    expect(validarLancamentoManual(form({ ...base, distanciaM: 1_000_001 }), agora)).toBe(
      'A distância máxima é de 1.000 km.',
    );
  });
  it('distância em outro é recusada', () => {
    expect(validarLancamentoManual(form({ tipo: 'outro', distanciaM: 100 }), agora)).toBe('Distância inválida.');
    expect(validarLancamentoManual(form({ tipo: 'outro', distanciaM: 0 }), agora)).toBeNull();
    expect(validarLancamentoManual(form({ tipo: 'outro', distanciaM: null }), agora)).toBeNull();
  });
  it('velocidade impossível em caminhada (10 km em 30 min = 5,5 m/s > 4)', () => {
    expect(
      validarLancamentoManual(form({ tipo: 'caminhada', elapsedS: 1800, distanciaM: 10000 }), agora),
    ).toBe('Essa distância não combina com o tempo informado. Confira os números.');
  });
  it('velocidade exatamente no teto passa', () => {
    expect(
      validarLancamentoManual(form({ tipo: 'caminhada', elapsedS: 1000, distanciaM: 4000 }), agora),
    ).toBeNull();
  });
  it('RPM só na ergométrica e 0..300', () => {
    expect(validarLancamentoManual(form({ rpm: 80 }), agora)).toBe('RPM inválido.');
    const erg = { tipo: 'bike_ergometrica' as const, distanciaM: null };
    expect(validarLancamentoManual(form({ ...erg, rpm: 80 }), agora)).toBeNull();
    expect(validarLancamentoManual(form({ ...erg, rpm: 300 }), agora)).toBeNull();
    expect(validarLancamentoManual(form({ ...erg, rpm: 301 }), agora)).toBe('RPM inválido.');
    expect(validarLancamentoManual(form({ ...erg, rpm: -1 }), agora)).toBe('RPM inválido.');
  });
  it('calorias 0..20000', () => {
    expect(validarLancamentoManual(form({ calorias: 20000 }), agora)).toBeNull();
    expect(validarLancamentoManual(form({ calorias: 20001 }), agora)).toBe('Calorias inválidas.');
    expect(validarLancamentoManual(form({ calorias: -1 }), agora)).toBe('Calorias inválidas.');
    expect(validarLancamentoManual(form({ calorias: null }), agora)).toBeNull();
  });
  it('início no futuro (tolerância de 5 min)', () => {
    const msg = 'A data e a hora não podem estar no futuro.';
    expect(validarLancamentoManual(form({ inicio: new Date(2026, 11, 19, 12, 5) }), agora)).toBeNull();
    expect(validarLancamentoManual(form({ inicio: new Date(2026, 11, 19, 12, 6) }), agora)).toBe(msg);
    expect(validarLancamentoManual(form({ inicio: new Date(2026, 11, 20, 7, 0) }), agora)).toBe(msg);
  });
});

describe('montarPayloadManual', () => {
  const extra = {
    clientId: '11111111-2222-4333-8444-555555555555',
    devicePlatform: 'ios' as const,
    appVersion: '1.4.0',
    caloriasEditadas: false,
  };

  it('tem exatamente os campos do contrato', () => {
    const p = montarPayloadManual({ ...form(), ...extra });
    expect(Object.keys(p).sort()).toEqual(
      [
        'activity_type', 'app_version', 'avg_rpm', 'calories_kcal', 'calories_source',
        'client_id', 'day', 'device_platform', 'distance_m', 'elapsed_s', 'notes',
        'routine_name', 'source', 'started_at',
      ].sort(),
    );
    expect(p).toMatchObject({
      client_id: extra.clientId,
      activity_type: 'corrida',
      source: 'manual',
      day: '2026-12-19',
      elapsed_s: 2400,
      distance_m: 6500,
      calories_kcal: 400,
      calories_source: 'estimated',
      avg_rpm: null,
      notes: null,
      routine_name: 'Corrida · 6,50 km',
      device_platform: 'ios',
      app_version: '1.4.0',
    });
    expect(p.started_at).toBe(new Date(2026, 11, 19, 7, 30).toISOString());
  });

  it('day é o dia local, mesmo quando o UTC já virou', () => {
    const p = montarPayloadManual({ ...form({ inicio: new Date(2026, 11, 19, 23, 30) }), ...extra });
    expect(p.day).toBe('2026-12-19');
  });

  it('calorias editadas viram user', () => {
    expect(montarPayloadManual({ ...form(), ...extra, caloriasEditadas: true }).calories_source).toBe('user');
  });

  it('sem calorias, calories_source é null', () => {
    const p = montarPayloadManual({ ...form({ calorias: null }), ...extra });
    expect(p.calories_kcal).toBeNull();
    expect(p.calories_source).toBeNull();
  });

  it('outro: sem distância, rótulo com minutos', () => {
    const p = montarPayloadManual({
      ...form({ tipo: 'outro', distanciaM: 500, elapsedS: 40 * 60, notas: '  pular corda  ' }),
      ...extra,
    });
    expect(p.distance_m).toBeNull();
    expect(p.routine_name).toBe('Outro · 40 min');
    expect(p.notes).toBe('pular corda');
  });

  it('elíptico sem distância: "Elíptico · 40 min"; com 1h30: "1h30"', () => {
    expect(
      montarPayloadManual({ ...form({ tipo: 'eliptico', distanciaM: null }), ...extra }).routine_name,
    ).toBe('Elíptico · 40 min');
    expect(
      montarPayloadManual({ ...form({ tipo: 'eliptico', distanciaM: null, elapsedS: 5400 }), ...extra })
        .routine_name,
    ).toBe('Elíptico · 1h30');
  });

  it('distância 0 conta como sem distância', () => {
    const p = montarPayloadManual({ ...form({ distanciaM: 0 }), ...extra });
    expect(p.distance_m).toBeNull();
    expect(p.routine_name).toBe('Corrida · 40 min');
  });

  it('avg_rpm só na ergométrica', () => {
    expect(montarPayloadManual({ ...form({ rpm: 80 }), ...extra }).avg_rpm).toBeNull();
    expect(
      montarPayloadManual({ ...form({ tipo: 'bike_ergometrica', rpm: 80, distanciaM: null }), ...extra })
        .avg_rpm,
    ).toBe(80);
  });

  it('notas vazias viram null e appVersion pode ser null', () => {
    const p = montarPayloadManual({ ...form({ notas: '   ' }), ...extra, appVersion: null });
    expect(p.notes).toBeNull();
    expect(p.app_version).toBeNull();
  });
});

describe('novoUuidV4', () => {
  it('tem formato v4', () => {
    expect(novoUuidV4()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });
  it('é único em 1.000 chamadas', () => {
    const s = new Set<string>();
    for (let i = 0; i < 1000; i++) s.add(novoUuidV4());
    expect(s.size).toBe(1000);
  });
});

describe('montarPayloadGps', () => {
  const base = {
    clientId: '11111111-2222-4333-8444-555555555555',
    tipo: 'corrida' as const,
    inicio: new Date(2026, 11, 19, 7, 30),
    elapsedS: 1800.4,
    movingS: 1700.6,
    distanciaM: 5078.6,
    maxVelocidadeMps: 4.123456,
    calorias: 350.4,
    rota: {
      polyline: '_p~iF~ps|U',
      bbox: { minLat: -23.6, minLng: -46.7, maxLat: -23.5, maxLng: -46.6 },
      startLat: -23.58,
      startLng: -46.65,
    },
    splits: [{ km: 1, duration_s: 330 }],
    qualidade: { points: 900, discarded: 12, avg_accuracy_m: 8.5 },
    notas: '  boa  ',
    devicePlatform: 'android' as const,
    appVersion: '1.6.0',
  };

  it('monta o payload completo com arredondamentos', () => {
    const p = montarPayloadGps(base);
    expect(p).toEqual({
      client_id: base.clientId,
      activity_type: 'corrida',
      source: 'gps',
      started_at: base.inicio.toISOString(),
      day: '2026-12-19',
      elapsed_s: 1800,
      moving_s: 1700,
      distance_m: 5079,
      max_speed_mps: 4.123,
      elevation_gain_m: null,
      calories_kcal: 350,
      calories_source: 'estimated',
      avg_rpm: null,
      notes: 'boa',
      routine_name: 'Corrida · 5,08 km',
      device_platform: 'android',
      app_version: '1.6.0',
      route_polyline: '_p~iF~ps|U',
      route_bbox: base.rota.bbox,
      start_lat: -23.58,
      start_lng: -46.65,
      splits: base.splits,
      gps_quality: base.qualidade,
      steps: null,
      avg_cadence_spm: null,
    });
  });

  it('rota com quebras manda route_breaks; sem quebras (ou vazias) não manda o campo', () => {
    const com = montarPayloadGps({ ...base, rota: { ...base.rota, quebras: [12, 40] } });
    expect(com.route_breaks).toEqual([12, 40]);
    expect('route_breaks' in montarPayloadGps({ ...base, rota: { ...base.rota, quebras: [] } })).toBe(false);
    expect('route_breaks' in montarPayloadGps(base)).toBe(false);
  });

  it('cadência: arredonda, limita e zera fora da faixa ou sem temCadencia', () => {
    const c = montarPayloadGps({ ...base, cadencia: { passos: 5120.4, mediaSpm: 168.4 } });
    expect(c.steps).toBe(5120);
    expect(c.avg_cadence_spm).toBe(168);
    const fora = montarPayloadGps({ ...base, cadencia: { passos: 200001, mediaSpm: 301 } });
    expect(fora.steps).toBeNull();
    expect(fora.avg_cadence_spm).toBeNull();
    const baixa = montarPayloadGps({ ...base, cadencia: { passos: -1, mediaSpm: 0.2 } });
    expect(baixa.steps).toBeNull();
    expect(baixa.avg_cadence_spm).toBeNull();
    const naoNum = montarPayloadGps({ ...base, cadencia: { passos: NaN, mediaSpm: NaN } });
    expect(naoNum.steps).toBeNull();
    expect(naoNum.avg_cadence_spm).toBeNull();
    const bike = montarPayloadGps({ ...base, tipo: 'bike', cadencia: { passos: 100, mediaSpm: 100 } });
    expect(bike.steps).toBeNull();
    expect(bike.avg_cadence_spm).toBeNull();
    const nula = montarPayloadGps({ ...base, cadencia: null });
    expect(nula.steps).toBeNull();
    expect(nula.avg_cadence_spm).toBeNull();
    expect(montarPayloadGps({ ...base, tipo: 'caminhada', cadencia: { passos: 10, mediaSpm: 100 } }).steps).toBe(10);
  });

  it('trunca o tempo (mesma regra do formatTempo): 1168,7 s grava 1168', () => {
    const p = montarPayloadGps({ ...base, elapsedS: 1168.9, movingS: 1168.7 });
    expect(p.moving_s).toBe(1168);
    expect(p.elapsed_s).toBe(1168);
  });

  it('limita moving_s ao elapsed_s e ao mínimo 1', () => {
    expect(montarPayloadGps({ ...base, elapsedS: 600, movingS: 900 }).moving_s).toBe(600);
    expect(montarPayloadGps({ ...base, movingS: 0 }).moving_s).toBe(1);
  });

  it('distância menor que 1 m vira null; sem calorias, fonte null', () => {
    const p = montarPayloadGps({ ...base, distanciaM: 0.4, calorias: null });
    expect(p.distance_m).toBeNull();
    expect(p.calories_kcal).toBeNull();
    expect(p.calories_source).toBeNull();
    expect(p.routine_name).toMatch(/^Corrida · /);
  });

  it('rota null zera os campos de rota; notas vazias viram null', () => {
    const p = montarPayloadGps({ ...base, rota: null, qualidade: null, notas: ' ' });
    expect(p.route_polyline).toBeNull();
    expect(p.route_bbox).toBeNull();
    expect(p.start_lat).toBeNull();
    expect(p.start_lng).toBeNull();
    expect(p.gps_quality).toBeNull();
    expect(p.notes).toBeNull();
  });

  it('bike com nome "Bike · 12,40 km"', () => {
    const p = montarPayloadGps({ ...base, tipo: 'bike', distanciaM: 12400 });
    expect(p.routine_name).toBe('Bike · 12,40 km');
  });

  it('usa o dia local perto da meia-noite', () => {
    const p = montarPayloadGps({ ...base, inicio: new Date(2026, 11, 19, 23, 50) });
    expect(p.day).toBe('2026-12-19');
    const q = montarPayloadGps({ ...base, inicio: new Date(2026, 11, 20, 0, 5) });
    expect(q.day).toBe('2026-12-20');
  });

  it('tipo sem GPS lança cardio_origem_invalida', () => {
    expect(() => montarPayloadGps({ ...base, tipo: 'esteira' })).toThrow('cardio_origem_invalida');
  });

  it('max_speed_mps null permanece null', () => {
    expect(montarPayloadGps({ ...base, maxVelocidadeMps: null }).max_speed_mps).toBeNull();
  });
});

describe('MSG_CARDIO (GPS)', () => {
  it('tem as mensagens novas', () => {
    expect(MSG_CARDIO.tempoMovimento).toBe('O tempo em movimento não combina com a duração total.');
    expect(MSG_CARDIO.rota).toBe('Não foi possível ler o trajeto gravado. Tente salvar de novo.');
    expect(MSG_CARDIO.parciais).toBe('As parciais por km vieram inválidas. Tente salvar de novo.');
  });
});

describe('velocidade média: GPS só tem limite de sanidade', () => {
  const baseGps = {
    clientId: '11111111-2222-4333-8444-555555555555',
    inicio: new Date(2026, 11, 20, 7, 0),
    movingS: 1000,
    maxVelocidadeMps: null,
    calorias: null,
    rota: null,
    splits: [],
    qualidade: null,
    notas: '',
    devicePlatform: 'android' as const,
    appVersion: '1.6.0',
  };

  it('caminhada GPS acima do teto da modalidade e abaixo do limite de sanidade é válida', () => {
    // 4,35 m/s (ritmo 3'50"/km): acima do teto manual de 4 m/s.
    const p = montarPayloadGps({ ...baseGps, tipo: 'caminhada', elapsedS: 1000, distanciaM: 4350 });
    expect(validarPayloadGps(p)).toBeNull();
  });

  it('GPS acima do limite de sanidade é recusado', () => {
    const d = (MAX_VELOCIDADE_GPS_MPS + 1) * 1000;
    const p = montarPayloadGps({ ...baseGps, tipo: 'corrida', elapsedS: 1000, distanciaM: d });
    expect(validarPayloadGps(p)).toBe(MSG_CARDIO.velocidade);
  });

  it('manual acima do teto da modalidade continua recusado', () => {
    const msg = validarLancamentoManual(
      form({ tipo: 'caminhada', elapsedS: 1000, distanciaM: 4350 }),
      agora,
    );
    expect(msg).toBe(MSG_CARDIO.velocidade);
  });
});
