import { describe, expect, it, vi } from 'vitest';
import {
  executarEdicao,
  montarPayloadEdicao,
  rascunhoDoDetalhe,
  type DepsEdicao,
  diasSelecionaveis,
} from './desafioEdicao';
import type { AtividadeCatalogo, DetalheLancamento, PayloadEdicaoCheckin } from '@/types/desafios';

const cat = (key: string, label: string, kind = 'tempo'): AtividadeCatalogo => ({
  key,
  label,
  kind,
  category: 'x',
  max_kmh: null,
  sort: 1,
});
const catalogo = [cat('musculacao', 'Musculação'), cat('esteira', 'Esteira', 'dist'), cat('outro', 'Outro')];

/** Instante no fuso do aparelho, como o app grava. */
const local = (h: number, m: number) => new Date(2026, 11, 22, h, m).toISOString();

type Atividade = DetalheLancamento['activities'][number];
const atividade = (p: Partial<Atividade> = {}): Atividade => ({
  position: 0,
  activity_key: 'musculacao',
  label: 'Musculação',
  kind: 'tempo',
  is_outro: false,
  started_at: local(22, 0),
  duration_min: 60,
  distance_m: null,
  calories: null,
  points: 0,
  ...p,
});

const detalhe = (p: Partial<DetalheLancamento> = {}) =>
  ({
    title: 'Treino',
    local_day: '2026-12-22',
    started_at: local(22, 0),
    total_minutes: 90,
    activities: [
      atividade(),
      atividade({
        position: 1,
        activity_key: 'esteira',
        label: 'Esteira',
        kind: 'dist',
        started_at: local(23, 0),
        duration_min: 30,
        distance_m: 3000,
        calories: 200,
      }),
    ],
    ...p,
  }) as DetalheLancamento;

describe('rascunhoDoDetalhe', () => {
  it('preenche o formulário; início e total automáticos quando batem com as atividades', () => {
    const r = rascunhoDoDetalhe(detalhe(), catalogo);
    expect(r.titulo).toBe('Treino');
    expect(r.dia).toBe('2026-12-22');
    expect(r.cabecalho).toEqual({ inicioMin: 1320, totalMin: 90, inicioManual: false, totalManual: false });
    expect(r.atividades[0].atividade).toBe(catalogo[0]);
    expect(r.atividades[1]).toMatchObject({
      nomeOutro: '',
      inicioMin: 1380,
      duracaoMin: 30,
      distanciaM: 3000,
      calorias: 200,
    });
    expect(new Set(r.atividades.map((a) => a.uid)).size).toBe(2);
  });

  it('marca como manual só o que difere do calculado', () => {
    const r = rascunhoDoDetalhe(detalhe({ started_at: local(21, 50), total_minutes: 100 }), catalogo);
    expect(r.cabecalho).toEqual({ inicioMin: 1310, totalMin: 100, inicioManual: true, totalManual: true });
  });

  it('Outro leva o nome; atividade fora do catálogo é montada pelo detalhe', () => {
    const r = rascunhoDoDetalhe(
      detalhe({
        activities: [
          atividade({ activity_key: 'outro', label: 'Peteca', is_outro: true }),
          atividade({ position: 1, activity_key: 'sumiu', label: 'Antiga', kind: 'dist' }),
        ],
      }),
      catalogo,
    );
    expect(r.atividades[0].nomeOutro).toBe('Peteca');
    expect(r.atividades[0].atividade.label).toBe('Outro');
    expect(r.atividades[1].atividade).toMatchObject({ key: 'sumiu', label: 'Antiga', kind: 'dist' });
  });
});

const form = () => {
  const r = rascunhoDoDetalhe(detalhe(), catalogo);
  return {
    titulo: ' Treino ',
    dia: r.dia,
    inicioMin: 1320,
    totalMin: 90,
    atividades: r.atividades,
  };
};

describe('montarPayloadEdicao', () => {
  it('sem foto nova não leva ids nem dados de foto', () => {
    expect(montarPayloadEdicao(form())).toEqual({
      title: 'Treino',
      started_at: local(22, 0),
      total_minutes: 90,
      activities: [
        { activity_key: 'musculacao', started_at: local(22, 0), duration_min: 60 },
        { activity_key: 'esteira', started_at: local(23, 0), duration_min: 30, distance_m: 3000, calories: 200 },
      ],
    });
  });

  it('com foto nova leva o id, a data e o nome', () => {
    const p = montarPayloadEdicao({
      ...form(),
      fotoNova: { id: 'novo', meta: { takenAt: '2026-12-22T01:00:00.000Z', nomeOriginal: 'a.jpg' } },
    });
    expect(p).toMatchObject({
      photo_file_id: 'novo',
      photo_taken_at: '2026-12-22T01:00:00.000Z',
      photo_original_name: 'a.jpg',
    });
  });

  it('data e nome nulos ficam de fora', () => {
    const p = montarPayloadEdicao({
      ...form(),
      fotoNova: { id: 'novo', meta: { takenAt: null, nomeOriginal: null } },
    });
    expect(p.photo_file_id).toBe('novo');
    expect(p).not.toHaveProperty('photo_taken_at');
    expect(p).not.toHaveProperty('photo_original_name');
  });
});

const semFotoNova = montarPayloadEdicao(form());
const comFotoNova: PayloadEdicaoCheckin = { ...semFotoNova, photo_file_id: 'novo' };

function falsos(p: Partial<DepsEdicao<number>> = {}) {
  const ordem: string[] = [];
  const deps = {
    enviarFoto: vi.fn(async (path: string) => void ordem.push(`enviar ${path}`)),
    apagarFoto: vi.fn(async (path: string) => void ordem.push(`apagar ${path}`)),
    editar: vi.fn(async () => {
      ordem.push('editar');
      return 44;
    }),
    ...p,
  } satisfies DepsEdicao<number>;
  return { deps, ordem };
}

const rodar = (deps: DepsEdicao<number>, payload = comFotoNova) =>
  executarEdicao({
    entryId: 'e',
    challengeId: 'c',
    userId: 'u',
    payload,
    fotoNovaUri: payload.photo_file_id ? 'file://nova.webp' : null,
    fotoAntiga: 'c/u/velha.webp',
    deps,
  });

describe('executarEdicao', () => {
  it('sem foto nova só edita', async () => {
    const { deps, ordem } = falsos();
    await expect(rodar(deps, semFotoNova)).resolves.toBe(44);
    expect(ordem).toEqual(['editar']);
    expect(deps.editar).toHaveBeenCalledWith('e', semFotoNova);
  });

  it('com foto nova sobe, edita e apaga a antiga', async () => {
    const { deps, ordem } = falsos();
    await rodar(deps);
    expect(ordem).toEqual(['enviar c/u/novo.webp', 'editar', 'apagar c/u/velha.webp']);
    expect(deps.enviarFoto).toHaveBeenCalledWith('c/u/novo.webp', 'file://nova.webp');
    expect(deps.editar).toHaveBeenCalledWith('e', comFotoNova);
  });

  it('arquivo que já subiu numa tentativa anterior é aceito', async () => {
    const { deps } = falsos({
      enviarFoto: vi.fn(async () => {
        throw { statusCode: '409', message: 'The resource already exists' };
      }),
    });
    await expect(rodar(deps)).resolves.toBe(44);
  });

  it('falha no envio não edita nem apaga', async () => {
    const { deps } = falsos({
      enviarFoto: vi.fn(async () => {
        throw new Error('Network request failed');
      }),
    });
    await expect(rodar(deps)).rejects.toThrow('Network request failed');
    expect(deps.editar).not.toHaveBeenCalled();
    expect(deps.apagarFoto).not.toHaveBeenCalled();
  });

  it('recusa do servidor apaga a foto nova e mantém a antiga', async () => {
    const recusa = { code: 'P0001', message: 'lancamento_prazo_editar' };
    const { deps } = falsos({
      editar: vi.fn(async () => {
        throw recusa;
      }),
    });
    await expect(rodar(deps)).rejects.toBe(recusa);
    expect(vi.mocked(deps.apagarFoto).mock.calls).toEqual([['c/u/novo.webp']]);
  });

  it('sem resposta não apaga nada', async () => {
    const semRede = { code: '', message: 'TypeError: Network request failed' };
    const { deps } = falsos({
      editar: vi.fn(async () => {
        throw semRede;
      }),
    });
    await expect(rodar(deps)).rejects.toBe(semRede);
    expect(deps.apagarFoto).not.toHaveBeenCalled();
  });
});

describe('diasSelecionaveis', () => {
  const permitidos = ['2026-12-22', '2026-12-23'];

  it('inclui o dia já gravado, em ordem', () => {
    expect(diasSelecionaveis(permitidos, '2026-12-20')).toEqual(['2026-12-20', ...permitidos]);
  });

  it('não repete o dia que já está na janela', () => {
    expect(diasSelecionaveis(permitidos, '2026-12-22')).toEqual(permitidos);
  });

  it('sem dia gravado, devolve os da janela', () => {
    expect(diasSelecionaveis(permitidos, undefined)).toEqual(permitidos);
  });
});
