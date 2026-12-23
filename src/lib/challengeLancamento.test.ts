import { describe, expect, it } from 'vitest';
import {
  MSG_LANCAMENTO,
  agruparPorCategoria,
  diasPermitidos,
  favoritosDoCatalogo,
  filtrarCatalogo,
  montarPayloadLancamento,
  parseCalorias,
  podeApagar,
  regraDoDesafio,
  validarLancamento,
} from './challengeLancamento';
import type { AtividadeCatalogo } from '@/types/desafios';

const cat = (key: string, label: string, category: string, kind: string, max_kmh: number | null = null, sort = 1): AtividadeCatalogo => ({
  key,
  label,
  category,
  kind,
  max_kmh,
  sort,
});

const CATALOGO: AtividadeCatalogo[] = [
  cat('musculacao', 'Musculação', 'Musculação', 'tempo', null, 10),
  cat('corrida', 'Corrida', 'Corrida e caminhada', 'dist', 25, 20),
  cat('caminhada', 'Caminhada', 'Corrida e caminhada', 'dist', 9, 30),
  cat('ciclismo', 'Ciclismo', 'Ciclismo', 'dist', 60, 50),
  cat('yoga', 'Yoga', 'Mente e corpo', 'tempo', null, 150),
  cat('futebol', 'Futebol', 'Esportes', 'tempo', null, 220),
  cat('outro', 'Outro', 'Outro', 'outro', null, 999),
];

describe('diasPermitidos', () => {
  it('aprovado hoje com janela 1: só hoje', () => {
    expect(
      diasPermitidos({ hojeIso: '2026-12-20', backlogDays: 1, startsOn: '2026-12-01', joinedOn: '2026-12-20' }),
    ).toEqual(['2026-12-20']);
  });

  it('aprovado anteontem com janela 1: ontem e hoje', () => {
    expect(
      diasPermitidos({ hojeIso: '2026-12-20', backlogDays: 1, startsOn: '2026-12-01', joinedOn: '2026-12-18' }),
    ).toEqual(['2026-12-19', '2026-12-20']);
  });

  it('desafio que começou hoje: só hoje', () => {
    expect(
      diasPermitidos({ hojeIso: '2026-12-20', backlogDays: 7, startsOn: '2026-12-20', joinedOn: '2026-12-10' }),
    ).toEqual(['2026-12-20']);
  });

  it('janela 0: só hoje; janela 7 com entrada antiga: 8 dias em ordem crescente', () => {
    expect(
      diasPermitidos({ hojeIso: '2026-12-20', backlogDays: 0, startsOn: '2026-12-01', joinedOn: '2026-12-01' }),
    ).toEqual(['2026-12-20']);
    const dias = diasPermitidos({ hojeIso: '2026-12-20', backlogDays: 7, startsOn: '2026-12-01', joinedOn: '2026-12-01' });
    expect(dias).toHaveLength(8);
    expect(dias[0]).toBe('2026-12-13');
    expect(dias[7]).toBe('2026-12-20');
  });

  it('atravessa virada de mês', () => {
    expect(
      diasPermitidos({ hojeIso: '2027-01-01', backlogDays: 2, startsOn: '2026-12-01', joinedOn: '2026-12-01' }),
    ).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
  });

  it('desafio ainda não começou: nenhum dia', () => {
    expect(
      diasPermitidos({ hojeIso: '2026-12-20', backlogDays: 1, startsOn: '2026-12-25', joinedOn: '2026-12-20' }),
    ).toEqual([]);
  });
});

describe('validarLancamento', () => {
  const corrida = { key: 'corrida', kind: 'dist', max_kmh: 25 };
  const base = {
    atividade: corrida,
    duration_min: 40,
    distance_m: 6000 as number | null,
    calories: null as number | null,
    titulo: '',
    nomeOutro: '',
    allowOther: true,
  };

  it('lançamento válido → null', () => {
    expect(validarLancamento(base)).toBeNull();
  });

  it('duração obrigatória, inteira, de 1 a 300', () => {
    expect(validarLancamento({ ...base, duration_min: 0 })).toBe(MSG_LANCAMENTO.duracao);
    expect(validarLancamento({ ...base, duration_min: NaN })).toBe(MSG_LANCAMENTO.duracao);
    expect(validarLancamento({ ...base, duration_min: 12.5 })).toBe(MSG_LANCAMENTO.duracao);
    expect(validarLancamento({ ...base, duration_min: 301 })).toBe(MSG_LANCAMENTO.duracao);
    expect(validarLancamento({ ...base, duration_min: 300, distance_m: null })).toBeNull();
  });

  it('corrida 10 km em 20 min → ritmo impossível', () => {
    expect(validarLancamento({ ...base, duration_min: 20, distance_m: 10000 })).toBe(
      'Esse ritmo não parece real. Confira a distância e o tempo.',
    );
  });

  it('velocidade exatamente no teto passa; acima não', () => {
    // caminhada max 9 km/h: 9 km em 60 min passa, 9,1 não
    const cam = { key: 'caminhada', kind: 'dist', max_kmh: 9 };
    expect(validarLancamento({ ...base, atividade: cam, duration_min: 60, distance_m: 9000 })).toBeNull();
    expect(validarLancamento({ ...base, atividade: cam, duration_min: 60, distance_m: 9100 })).toBe(MSG_LANCAMENTO.velocidade);
  });

  it('distância negativa ou absurda → mensagem; sem teto de velocidade (natação) aceita', () => {
    expect(validarLancamento({ ...base, distance_m: -1 })).toBe(MSG_LANCAMENTO.distancia);
    expect(validarLancamento({ ...base, distance_m: 1_000_001, duration_min: 300 })).toBe(MSG_LANCAMENTO.distancia);
    const nat = { key: 'natacao', kind: 'dist', max_kmh: null };
    expect(validarLancamento({ ...base, atividade: nat, duration_min: 10, distance_m: 50000 })).toBeNull();
  });

  it('distância é ignorada para atividade que não é de distância', () => {
    const musc = { key: 'musculacao', kind: 'tempo', max_kmh: null };
    expect(validarLancamento({ ...base, atividade: musc, distance_m: 999999 })).toBeNull();
  });

  it('calorias: 0–2000 e até 1.200 kcal/h', () => {
    expect(validarLancamento({ ...base, calories: 2001, duration_min: 300 })).toBe(MSG_LANCAMENTO.calorias);
    expect(validarLancamento({ ...base, calories: -5 })).toBe(MSG_LANCAMENTO.calorias);
    expect(validarLancamento({ ...base, calories: 801, duration_min: 40 })).toBe(MSG_LANCAMENTO.calorias); // 1201,5/h
    expect(validarLancamento({ ...base, calories: 800, duration_min: 40 })).toBeNull(); // 1200/h
  });

  it('título até 60 caracteres (após trim)', () => {
    expect(validarLancamento({ ...base, titulo: 'a'.repeat(61) })).toBe(MSG_LANCAMENTO.titulo);
    expect(validarLancamento({ ...base, titulo: `  ${'a'.repeat(60)}  ` })).toBeNull();
  });

  it('Outro exige nome de 1 a 40 caracteres e desafio que aceita Outro', () => {
    const outro = { key: 'outro', kind: 'outro', max_kmh: null };
    const f = { ...base, atividade: outro, distance_m: null };
    expect(validarLancamento({ ...f, nomeOutro: '' })).toBe(MSG_LANCAMENTO.outroSemNome);
    expect(validarLancamento({ ...f, nomeOutro: '   ' })).toBe(MSG_LANCAMENTO.outroSemNome);
    expect(validarLancamento({ ...f, nomeOutro: 'x'.repeat(41) })).toBe(MSG_LANCAMENTO.outroSemNome);
    expect(validarLancamento({ ...f, nomeOutro: 'Stand up paddle' })).toBeNull();
    expect(validarLancamento({ ...f, nomeOutro: 'Stand up paddle', allowOther: false })).toBe(MSG_LANCAMENTO.outroDesligado);
  });
});

describe('montarPayloadLancamento', () => {
  const quando = '2026-12-20T21:20:00.000Z';

  it('dist: manda distância e calorias; título aparado', () => {
    expect(
      montarPayloadLancamento({
        challengeId: 'c1',
        atividade: { key: 'corrida', kind: 'dist' },
        occurredAtIso: quando,
        duration_min: 40,
        distance_m: 6000,
        calories: 380,
        titulo: '  Parque  ',
        nomeOutro: 'ignorado',
      }),
    ).toEqual({
      challenge_id: 'c1',
      activity_key: 'corrida',
      occurred_at: quando,
      duration_min: 40,
      distance_m: 6000,
      calories: 380,
      title: 'Parque',
    });
  });

  it('não-dist: sem distância; sem calorias/título vazios', () => {
    const p = montarPayloadLancamento({
      challengeId: 'c1',
      atividade: { key: 'musculacao', kind: 'tempo' },
      occurredAtIso: quando,
      duration_min: 50,
      distance_m: 5000,
      calories: null,
      titulo: '   ',
      nomeOutro: '',
    });
    expect(p).toEqual({ challenge_id: 'c1', activity_key: 'musculacao', occurred_at: quando, duration_min: 50 });
    expect('distance_m' in p).toBe(false);
  });

  it('dist com distância 0 ou nula: não envia distance_m', () => {
    const f = {
      challengeId: 'c1',
      atividade: { key: 'corrida', kind: 'dist' },
      occurredAtIso: quando,
      duration_min: 30,
      calories: null,
      titulo: '',
      nomeOutro: '',
    };
    expect('distance_m' in montarPayloadLancamento({ ...f, distance_m: 0 })).toBe(false);
    expect('distance_m' in montarPayloadLancamento({ ...f, distance_m: null })).toBe(false);
  });

  it('Outro: manda activity_label aparado e nunca distância nem calorias', () => {
    const p = montarPayloadLancamento({
      challengeId: 'c1',
      atividade: { key: 'outro', kind: 'outro' },
      occurredAtIso: quando,
      duration_min: 45,
      distance_m: 3000,
      calories: 300,
      titulo: '',
      nomeOutro: '  Stand up paddle ',
    });
    expect(p).toEqual({
      challenge_id: 'c1',
      activity_key: 'outro',
      activity_label: 'Stand up paddle',
      occurred_at: quando,
      duration_min: 45,
    });
  });
});

describe('filtrarCatalogo', () => {
  it('sem busca devolve tudo; esconde Outro quando o desafio não aceita', () => {
    expect(filtrarCatalogo(CATALOGO, '', true)).toHaveLength(CATALOGO.length);
    expect(filtrarCatalogo(CATALOGO, '', false).map((a) => a.key)).not.toContain('outro');
  });

  it('busca sem acento e sem caixa', () => {
    expect(filtrarCatalogo(CATALOGO, 'MUSCULACAO', true).map((a) => a.key)).toEqual(['musculacao']);
    expect(filtrarCatalogo(CATALOGO, '  corr', true).map((a) => a.key)).toEqual(['corrida']);
    expect(filtrarCatalogo(CATALOGO, 'zzz', true)).toEqual([]);
  });

  it('bons hábitos nunca entram', () => {
    const comHabito = [...CATALOGO, cat('agua', 'Beber água', 'Hábitos', 'habito')];
    expect(filtrarCatalogo(comHabito, '', true).map((a) => a.key)).not.toContain('agua');
  });
});

describe('agruparPorCategoria', () => {
  it('segue a ordem da spec e omite categoria vazia', () => {
    const grupos = agruparPorCategoria([...CATALOGO].reverse());
    expect(grupos.map((g) => g.categoria)).toEqual([
      'Musculação',
      'Corrida e caminhada',
      'Ciclismo',
      'Mente e corpo',
      'Esportes',
      'Outro',
    ]);
    expect(grupos[1].itens.map((a) => a.key)).toEqual(['corrida', 'caminhada']); // por sort
  });

  it('categoria desconhecida vai para o fim', () => {
    const grupos = agruparPorCategoria([cat('x', 'X', 'Nova', 'tempo', null, 5), ...CATALOGO]);
    expect(grupos[grupos.length - 1].categoria).toBe('Nova');
  });
});

describe('favoritosDoCatalogo', () => {
  it('mantém a ordem das chaves e ignora as que não estão no catálogo', () => {
    expect(favoritosDoCatalogo(['yoga', 'inexistente', 'corrida'], CATALOGO).map((a) => a.key)).toEqual([
      'yoga',
      'corrida',
    ]);
    expect(favoritosDoCatalogo([], CATALOGO)).toEqual([]);
  });
});

describe('parseCalorias', () => {
  it('vazio é opcional, inteiro vira número e o resto é inválido', () => {
    expect(parseCalorias('')).toBeNull();
    expect(parseCalorias('  ')).toBeNull();
    expect(parseCalorias(' 350 ')).toBe(350);
    expect(parseCalorias('3,5')).toBeNaN();
    expect(parseCalorias('abc')).toBeNaN();
  });
});

describe('podeApagar', () => {
  const agora = new Date('2026-12-20T12:00:00.000Z');
  it('autor com menos de 24 h', () => {
    expect(podeApagar({ autorId: 'u1', meuId: 'u1', createdAtIso: '2026-12-20T11:00:00.000Z', agora })).toBe(true);
    expect(podeApagar({ autorId: 'u1', meuId: 'u1', createdAtIso: '2026-12-19T12:00:01.000Z', agora })).toBe(true);
  });
  it('24 h ou mais: não', () => {
    expect(podeApagar({ autorId: 'u1', meuId: 'u1', createdAtIso: '2026-12-19T12:00:00.000Z', agora })).toBe(false);
    expect(podeApagar({ autorId: 'u1', meuId: 'u1', createdAtIso: '2026-12-10T12:00:00.000Z', agora })).toBe(false);
  });
  it('outra pessoa ou data inválida: não', () => {
    expect(podeApagar({ autorId: 'u2', meuId: 'u1', createdAtIso: '2026-12-20T11:00:00.000Z', agora })).toBe(false);
    expect(podeApagar({ autorId: 'u1', meuId: '', createdAtIso: '2026-12-20T11:00:00.000Z', agora })).toBe(false);
    expect(podeApagar({ autorId: 'u1', meuId: 'u1', createdAtIso: 'lixo', agora })).toBe(false);
  });
});

describe('regraDoDesafio', () => {
  it('converte activity_rules em mapa', () => {
    const r = regraDoDesafio({
      points_per_entry: 10,
      points_per_time: 1,
      time_step_min: 10,
      points_per_km: 0,
      points_per_100kcal: 0,
      daily_points_cap: 100,
      activity_rules: [{ activity_key: 'corrida', label: 'Corrida', points: 15 }],
    });
    expect(r.activity_rules).toEqual({ corrida: 15 });
    expect(r.daily_points_cap).toBe(100);
  });
});
