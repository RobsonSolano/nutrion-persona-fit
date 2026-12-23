import { describe, expect, it, vi } from 'vitest';
import {
  MSG_FOTO_COPIA,
  ehArquivoDuplicado,
  entryIdDoAlvo,
  erroDoTotal,
  executarEnvio,
  type DepsEnvio,
  type EstadoEnvio,
} from './desafioEnvio';
import type { ItemLancarCheckin } from './desafioLancarEm';

const item = (id: string, entry = `e-${id}`): ItemLancarCheckin => ({
  id,
  name: `Desafio ${id}`,
  payload: {
    challenge_id: id,
    entry_id: entry,
    checkin_id: 'ck',
    title: 'Treino',
    started_at: '2026-12-22T22:00:00.000Z',
    total_minutes: 60,
    activities: [],
  },
});

const duplicado = { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' };
const recusa = { code: 'P0001', message: 'lancamento_limite_diario' };
const semRede = { code: '', message: 'TypeError: Network request failed' };

function falsos(p: Partial<DepsEnvio> = {}) {
  return {
    enviarFoto: vi.fn(async () => {}),
    copiarFoto: vi.fn(async () => {}),
    apagarFoto: vi.fn(async () => {}),
    lancar: vi.fn(async () => ({ points_counted: 44 })),
    capturar: vi.fn(),
    ...p,
  } satisfies DepsEnvio;
}

const estado = (incertos: Record<string, string> = {}): EstadoEnvio => ({ checkinId: 'ck', incertos });

const rodar = (itens: ItemLancarCheckin[], deps: DepsEnvio, e = estado()) =>
  executarEnvio({ itens, userId: 'u', fotoUri: 'file://foto.webp', estado: e, deps });

describe('ehArquivoDuplicado', () => {
  it('reconhece o 409 do storage', () => {
    expect(ehArquivoDuplicado(duplicado)).toBe(true);
    expect(ehArquivoDuplicado({ status: 409, message: 'x' })).toBe(true);
    expect(ehArquivoDuplicado(new Error('The resource already exists'))).toBe(true);
  });

  it('outros erros não', () => {
    expect(ehArquivoDuplicado(semRede)).toBe(false);
    expect(ehArquivoDuplicado(null)).toBe(false);
    expect(ehArquivoDuplicado({ statusCode: '403', message: 'row-level security' })).toBe(false);
  });
});

describe('entryIdDoAlvo', () => {
  it('reusa o id do envio sem resposta; senão gera outro', () => {
    expect(entryIdDoAlvo(estado({ a: 'antigo' }), 'a', () => 'novo')).toBe('antigo');
    expect(entryIdDoAlvo(estado({ a: 'antigo' }), 'b', () => 'novo')).toBe('novo');
  });
});

describe('erroDoTotal', () => {
  it('diz o que há de errado no tempo total', () => {
    expect(erroDoTotal(null)).toBe('Informe o tempo total.');
    expect(erroDoTotal(0)).toBe('Informe o tempo total.');
    expect(erroDoTotal(NaN)).toBe('Os minutos vão de 0 a 59.');
    expect(erroDoTotal(601)).toBe('O tempo total vai de 1 min a 10 h.');
    expect(erroDoTotal(90)).toBeUndefined();
  });
});

describe('executarEnvio', () => {
  it('sobe uma vez, copia para os outros e lança em todos', async () => {
    const deps = falsos();
    const r = await rodar([item('a'), item('b')], deps);
    expect(deps.enviarFoto).toHaveBeenCalledTimes(1);
    expect(deps.enviarFoto).toHaveBeenCalledWith('a/u/e-a.webp', 'file://foto.webp');
    expect(deps.copiarFoto).toHaveBeenCalledTimes(1);
    expect(deps.copiarFoto).toHaveBeenCalledWith('a/u/e-a.webp', 'b/u/e-b.webp');
    expect(deps.lancar).toHaveBeenCalledTimes(2);
    expect(r.resultados).toEqual([
      { id: 'a', name: 'Desafio a', ok: true, pontos: 44 },
      { id: 'b', name: 'Desafio b', ok: true, pontos: 44 },
    ]);
    expect(r.estado.incertos).toEqual({});
    expect(deps.apagarFoto).not.toHaveBeenCalled();
  });

  it('falha no envio da foto: erro geral, nada é lançado', async () => {
    const deps = falsos({ enviarFoto: vi.fn(async () => Promise.reject(semRede)) });
    await expect(rodar([item('a')], deps)).rejects.toBe(semRede);
    expect(deps.lancar).not.toHaveBeenCalled();
    expect(deps.apagarFoto).toHaveBeenCalledTimes(1);
    expect(deps.apagarFoto).toHaveBeenCalledWith('a/u/e-a.webp');
  });

  it('falha no envio não apaga a foto de um lançamento que pode já existir', async () => {
    const deps = falsos({ enviarFoto: vi.fn(async () => Promise.reject(semRede)) });
    await expect(rodar([item('a')], deps, estado({ a: 'e-a' }))).rejects.toBe(semRede);
    expect(deps.apagarFoto).not.toHaveBeenCalled();
  });

  it('foto já enviada (duplicado) segue para o lançamento', async () => {
    const deps = falsos({
      enviarFoto: vi.fn(async () => Promise.reject(duplicado)),
      copiarFoto: vi.fn(async () => Promise.reject(duplicado)),
    });
    const r = await rodar([item('a'), item('b')], deps);
    expect(deps.lancar).toHaveBeenCalledTimes(2);
    expect(r.resultados.every((x) => x.ok)).toBe(true);
  });

  it('falha na cópia derruba só aquele desafio', async () => {
    const deps = falsos({ copiarFoto: vi.fn(async () => Promise.reject(semRede)) });
    const r = await rodar([item('a'), item('b')], deps);
    expect(deps.lancar).toHaveBeenCalledTimes(1);
    expect(r.resultados[1]).toEqual({ id: 'b', name: 'Desafio b', ok: false, mensagem: MSG_FOTO_COPIA });
    expect(deps.apagarFoto).toHaveBeenCalledTimes(1);
    expect(deps.apagarFoto).toHaveBeenCalledWith('b/u/e-b.webp');
    expect(r.estado.incertos).toEqual({});
  });

  it('recusa do servidor apaga a foto e descarta o id', async () => {
    const deps = falsos({ lancar: vi.fn(async () => Promise.reject(recusa)) });
    const r = await rodar([item('a')], deps, estado({ a: 'e-a' }));
    expect(r.resultados[0]).toMatchObject({ ok: false });
    expect(deps.apagarFoto).toHaveBeenCalledTimes(1);
    expect(deps.apagarFoto).toHaveBeenCalledWith('a/u/e-a.webp');
    expect(r.estado.incertos).toEqual({});
  });

  it('sem resposta: guarda o id e não apaga a foto', async () => {
    const deps = falsos({ lancar: vi.fn(async () => Promise.reject(semRede)) });
    const r = await rodar([item('a')], deps);
    expect(r.resultados[0]).toMatchObject({ ok: false });
    expect(deps.apagarFoto).not.toHaveBeenCalled();
    expect(r.estado).toEqual(estado({ a: 'e-a' }));
  });

  it('mantém o id sem resposta de um desafio que ficou de fora da nova tentativa', async () => {
    const r = await rodar([item('b')], falsos(), estado({ a: 'e-a' }));
    expect(r.estado.incertos).toEqual({ a: 'e-a' });
  });
});
