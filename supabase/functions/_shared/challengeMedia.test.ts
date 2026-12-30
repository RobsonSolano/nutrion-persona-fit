import { describe, expect, it, vi } from 'vitest';
import {
  apagarPastaParticipante,
  apagarPrefixoDesafio,
  emLotes,
  limparEncerrados,
  separarItens,
  type StorageMidia,
} from './challengeMedia.ts';

const CID = 'de5af19e-0000-0000-000c-000000000001';
const OUTRO = 'de5af19e-0000-0000-000c-000000000002';
const UID = 'de5af19e-0000-0000-0000-000000000001';
const OUTRO_UID = 'de5af19e-0000-0000-0000-000000000002';

/** Storage falso: guarda os caminhos e lista um nível por vez, como a API (pasta = id nulo). */
function storageFalso(caminhos: string[], falhas: { list?: string; remove?: string } = {}) {
  const objetos = new Set(caminhos);
  const lotes: number[] = [];
  const storage: StorageMidia = {
    async list(prefixo, { limit, offset }) {
      if (falhas.list) return { data: null, error: { message: falhas.list } };
      const itens = new Map<string, { name: string; id: string | null }>();
      for (const c of [...objetos].sort()) {
        if (!c.startsWith(`${prefixo}/`)) continue;
        const [nome, ...resto] = c.slice(prefixo.length + 1).split('/');
        itens.set(nome, { name: nome, id: resto.length ? null : `id-${nome}` });
      }
      return { data: [...itens.values()].slice(offset, offset + limit), error: null };
    },
    async remove(paths) {
      if (falhas.remove) return { error: { message: falhas.remove } };
      lotes.push(paths.length);
      for (const p of paths) objetos.delete(p);
      return { error: null };
    },
  };
  return { storage, objetos, lotes };
}

describe('separarItens', () => {
  it('item com id nulo é pasta; devolve caminhos completos', () => {
    expect(
      separarItens(CID, [
        { name: 'cover.webp', id: 'a' },
        { name: UID, id: null },
      ]),
    ).toEqual({ arquivos: [`${CID}/cover.webp`], pastas: [`${CID}/${UID}`] });
  });
});

describe('emLotes', () => {
  it('quebra em pedaços do tamanho pedido', () => {
    expect(emLotes([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(emLotes([], 100)).toEqual([]);
  });
});

describe('apagarPrefixoDesafio', () => {
  it('apaga a capa e a subpasta do usuário, sem tocar em outro desafio', async () => {
    const f = storageFalso([
      `${CID}/cover.webp`,
      `${CID}/${UID}/1.webp`,
      `${CID}/${UID}/2.webp`,
      `${OUTRO}/cover.webp`,
    ]);
    await expect(apagarPrefixoDesafio(f.storage, CID)).resolves.toEqual({ apagados: 3 });
    expect([...f.objetos]).toEqual([`${OUTRO}/cover.webp`]);
  });

  it('pagina a listagem de 1000 em 1000 e remove em lotes de 100', async () => {
    const f = storageFalso(Array.from({ length: 2050 }, (_, i) => `${CID}/${UID}/${i}.webp`));
    await expect(apagarPrefixoDesafio(f.storage, CID)).resolves.toEqual({ apagados: 2050 });
    expect(f.objetos.size).toBe(0);
    expect(Math.max(...f.lotes)).toBe(100);
    expect(f.lotes).toHaveLength(21);
  });

  it('erro de list vira erro, sem lançar', async () => {
    const f = storageFalso([`${CID}/cover.webp`], { list: 'caiu' });
    await expect(apagarPrefixoDesafio(f.storage, CID)).resolves.toEqual({
      apagados: 0,
      erro: 'caiu',
    });
  });

  it('erro de remove vira erro, sem lançar', async () => {
    const f = storageFalso([`${CID}/cover.webp`], { remove: 'negado' });
    await expect(apagarPrefixoDesafio(f.storage, CID)).resolves.toEqual({
      apagados: 0,
      erro: 'negado',
    });
  });

  it('exceção do storage vira erro', async () => {
    const storage: StorageMidia = {
      list: () => Promise.reject(new Error('sem rede')),
      remove: async () => ({ error: null }),
    };
    await expect(apagarPrefixoDesafio(storage, CID)).resolves.toEqual({
      apagados: 0,
      erro: 'sem rede',
    });
  });

  it('id que não é uuid não apaga nada (prefixo vazio varreria o bucket)', async () => {
    const f = storageFalso([`${CID}/cover.webp`]);
    for (const ruim of ['', '/', '..', CID.slice(0, 8)]) {
      const r = await apagarPrefixoDesafio(f.storage, ruim);
      expect(r).toEqual({ apagados: 0, erro: 'desafio_id_invalido' });
    }
    expect(f.objetos.size).toBe(1);
  });
});

describe('apagarPastaParticipante', () => {
  it('apaga só a pasta da pessoa: capa, outros participantes e outros desafios ficam', async () => {
    const ficam = [`${CID}/cover.webp`, `${CID}/${OUTRO_UID}/1.webp`, `${OUTRO}/${UID}/1.webp`];
    const f = storageFalso([`${CID}/${UID}/1.webp`, `${CID}/${UID}/2.webp`, ...ficam]);
    await expect(apagarPastaParticipante(f.storage, CID, UID)).resolves.toEqual({ apagados: 2 });
    expect([...f.objetos].sort()).toEqual([...ficam].sort());
  });

  it('pagina a listagem e remove em lotes de 100', async () => {
    const f = storageFalso(Array.from({ length: 1050 }, (_, i) => `${CID}/${UID}/${i}.webp`));
    await expect(apagarPastaParticipante(f.storage, CID, UID)).resolves.toEqual({ apagados: 1050 });
    expect(f.objetos.size).toBe(0);
    expect(Math.max(...f.lotes)).toBe(100);
    expect(f.lotes).toHaveLength(11);
  });

  it('pasta vazia não chama o remove', async () => {
    const f = storageFalso([`${CID}/cover.webp`]);
    await expect(apagarPastaParticipante(f.storage, CID, UID)).resolves.toEqual({ apagados: 0 });
    expect(f.lotes).toEqual([]);
  });

  it('id que não é uuid é recusado sem chamar o storage', async () => {
    const storage = { list: vi.fn(), remove: vi.fn() };
    for (const [cid, uid] of [
      ['', UID],
      [CID, ''],
      ['..', UID],
      [CID, `${UID}/x`],
    ]) {
      await expect(apagarPastaParticipante(storage, cid, uid)).resolves.toEqual({
        apagados: 0,
        erro: 'caminho_invalido',
      });
    }
    expect(storage.list).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('falha no list, no remove ou exceção viram erro, sem lançar', async () => {
    const caminho = [`${CID}/${UID}/1.webp`];
    await expect(
      apagarPastaParticipante(storageFalso(caminho, { list: 'caiu' }).storage, CID, UID),
    ).resolves.toEqual({ apagados: 0, erro: 'caiu' });
    await expect(
      apagarPastaParticipante(storageFalso(caminho, { remove: 'negado' }).storage, CID, UID),
    ).resolves.toEqual({ apagados: 0, erro: 'negado' });
    const semRede: StorageMidia = {
      list: () => Promise.reject(new Error('sem rede')),
      remove: async () => ({ error: null }),
    };
    await expect(apagarPastaParticipante(semRede, CID, UID)).resolves.toEqual({
      apagados: 0,
      erro: 'sem rede',
    });
  });
});

describe('limparEncerrados', () => {
  const base = (pendentes: string[], storage: StorageMidia) => ({
    listarPendentes: vi.fn(async () => pendentes),
    registrarTentativa: vi.fn(async (_id: string) => {}),
    apagarPrefixo: vi.fn((id: string) => apagarPrefixoDesafio(storage, id)),
    marcarLimpo: vi.fn(async (_id: string) => {}),
    limite: 20,
    prazoMs: 40_000,
  });

  it('limpa o pendente, marca como limpo e não toca no desafio em andamento', async () => {
    const f = storageFalso([`${CID}/cover.webp`, `${CID}/${UID}/1.webp`, `${OUTRO}/cover.webp`]);
    const deps = base([CID], f.storage);
    await expect(limparEncerrados(deps)).resolves.toEqual({
      processados: 1,
      limpos: 1,
      falhas: 0,
    });
    expect(deps.listarPendentes).toHaveBeenCalledWith(20);
    expect(deps.marcarLimpo.mock.calls).toEqual([[CID]]);
    expect([...f.objetos]).toEqual([`${OUTRO}/cover.webp`]);
  });

  it('falha no remove não marca como limpo', async () => {
    const deps = base([CID], storageFalso([`${CID}/cover.webp`], { remove: 'negado' }).storage);
    await expect(limparEncerrados(deps)).resolves.toEqual({
      processados: 1,
      limpos: 0,
      falhas: 1,
    });
    expect(deps.marcarLimpo).not.toHaveBeenCalled();
  });

  it('sem pendentes (segunda execução) não faz nada', async () => {
    const deps = base([], storageFalso([]).storage);
    await expect(limparEncerrados(deps)).resolves.toEqual({
      processados: 0,
      limpos: 0,
      falhas: 0,
    });
    expect(deps.registrarTentativa).not.toHaveBeenCalled();
    expect(deps.apagarPrefixo).not.toHaveBeenCalled();
    expect(deps.marcarLimpo).not.toHaveBeenCalled();
  });

  it('registra a tentativa antes de apagar e segue para o próximo quando um falha', async () => {
    const ordem: string[] = [];
    const deps = {
      ...base([CID, OUTRO], storageFalso([]).storage),
      registrarTentativa: async (id: string) => void ordem.push(`tentativa ${id}`),
      apagarPrefixo: async (id: string) => {
        ordem.push(`apagar ${id}`);
        if (id === CID) throw new Error('estourou');
        return { apagados: 0 };
      },
    };
    await expect(limparEncerrados(deps)).resolves.toEqual({
      processados: 2,
      limpos: 1,
      falhas: 1,
    });
    expect(ordem).toEqual([
      `tentativa ${CID}`,
      `apagar ${CID}`,
      `tentativa ${OUTRO}`,
      `apagar ${OUTRO}`,
    ]);
  });

  it('erro ao marcar como limpo conta como falha', async () => {
    const deps = {
      ...base([CID], storageFalso([]).storage),
      marcarLimpo: async () => {
        throw new Error('rpc');
      },
    };
    await expect(limparEncerrados(deps)).resolves.toEqual({
      processados: 1,
      limpos: 0,
      falhas: 1,
    });
  });

  it('erro ao registrar a tentativa não impede a limpeza', async () => {
    const deps = {
      ...base([CID], storageFalso([`${CID}/cover.webp`]).storage),
      registrarTentativa: async () => {
        throw new Error('rpc ausente');
      },
    };
    await expect(limparEncerrados(deps)).resolves.toEqual({
      processados: 1,
      limpos: 1,
      falhas: 0,
    });
  });

  it('para quando o prazo acaba', async () => {
    let relogio = 0;
    const deps = {
      ...base([CID, OUTRO], storageFalso([]).storage),
      apagarPrefixo: async () => {
        relogio += 50_000;
        return { apagados: 0 };
      },
      agora: () => relogio,
    };
    await expect(limparEncerrados(deps)).resolves.toEqual({
      processados: 1,
      limpos: 1,
      falhas: 0,
    });
  });
});
