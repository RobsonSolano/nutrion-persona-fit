// Limpeza das fotos dos Desafios pela API do Storage (nunca delete em storage.objects,
// que não apaga o arquivo de verdade). Usada pelo job diário, pelo excluir desafio e
// pela exclusão de conta. Sem import Deno: testada no vitest com um storage falso.

export const BUCKET_MIDIA = 'challenge-media';

const PAGINA = 1000;
const LOTE_REMOCAO = 100;
/** Subpastas (uma por participante) listadas ao mesmo tempo. */
const PASTAS_EM_PARALELO = 10;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Pasta vem com `id` nulo na listagem. */
export type ItemStorage = { name: string; id: string | null };

/** O mínimo de `supabase.storage.from(bucket)` que a rotina usa. */
export type StorageMidia = {
  list(
    prefixo: string,
    opcoes: { limit: number; offset: number },
  ): Promise<{ data: ItemStorage[] | null; error: { message: string } | null }>;
  remove(caminhos: string[]): Promise<{ error: { message: string } | null }>;
};

export type ResultadoApagar = { apagados: number; erro?: string };

export function ehUuid(valor: unknown): valor is string {
  return typeof valor === 'string' && UUID.test(valor);
}

export function separarItens(
  prefixo: string,
  itens: ItemStorage[],
): { arquivos: string[]; pastas: string[] } {
  const arquivos: string[] = [];
  const pastas: string[] = [];
  for (const item of itens) {
    (item.id === null ? pastas : arquivos).push(`${prefixo}/${item.name}`);
  }
  return { arquivos, pastas };
}

export function emLotes<T>(lista: T[], tamanho: number): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < lista.length; i += tamanho) lotes.push(lista.slice(i, i + tamanho));
  return lotes;
}

const mensagem = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Lista tudo antes de remover: apagar no meio da paginação deslocaria o offset. */
async function listarArquivos(storage: StorageMidia, prefixo: string): Promise<string[]> {
  const arquivos: string[] = [];
  for (let offset = 0; ; offset += PAGINA) {
    const { data, error } = await storage.list(prefixo, { limit: PAGINA, offset });
    if (error) throw new Error(error.message);
    const itens = separarItens(prefixo, data ?? []);
    arquivos.push(...itens.arquivos);
    for (const grupo of emLotes(itens.pastas, PASTAS_EM_PARALELO)) {
      const listas = await Promise.all(grupo.map((pasta) => listarArquivos(storage, pasta)));
      arquivos.push(...listas.flat());
    }
    if ((data?.length ?? 0) < PAGINA) return arquivos;
  }
}

/** Lista e remove em lotes tudo de `{prefixo}/`. Quem chama já validou o prefixo. */
async function apagarPasta(storage: StorageMidia, prefixo: string): Promise<ResultadoApagar> {
  let apagados = 0;
  try {
    for (const lote of emLotes(await listarArquivos(storage, prefixo), LOTE_REMOCAO)) {
      const { error } = await storage.remove(lote);
      if (error) return { apagados, erro: error.message };
      apagados += lote.length;
    }
    return { apagados };
  } catch (err) {
    return { apagados, erro: mensagem(err) };
  }
}

/** Apaga tudo de `{challengeId}/`, com subpastas. Não lança: a falha volta em `erro`. */
export async function apagarPrefixoDesafio(
  storage: StorageMidia,
  challengeId: string,
): Promise<ResultadoApagar> {
  // Um prefixo vazio ou estranho varreria outras pastas do bucket.
  if (!ehUuid(challengeId)) return { apagados: 0, erro: 'desafio_id_invalido' };
  return apagarPasta(storage, challengeId);
}

/** Apaga só as fotos de uma pessoa em `{challengeId}/{userId}/`. Não lança. */
export async function apagarPastaParticipante(
  storage: StorageMidia,
  challengeId: string,
  userId: string,
): Promise<ResultadoApagar> {
  if (!ehUuid(challengeId) || !ehUuid(userId)) return { apagados: 0, erro: 'caminho_invalido' };
  return apagarPasta(storage, `${challengeId}/${userId}`);
}

export type DepsLimpeza = {
  listarPendentes(limite: number): Promise<string[]>;
  /** Manda o desafio para o fim da fila: um que falha sempre não trava os outros. */
  registrarTentativa(challengeId: string): Promise<void>;
  apagarPrefixo(challengeId: string): Promise<ResultadoApagar>;
  marcarLimpo(challengeId: string): Promise<void>;
  limite: number;
  prazoMs: number;
  agora?: () => number;
  registrarFalha?: (challengeId: string, erro: string) => void;
};

export async function limparEncerrados(
  deps: DepsLimpeza,
): Promise<{ processados: number; limpos: number; falhas: number }> {
  const agora = deps.agora ?? Date.now;
  const inicio = agora();
  const resumo = { processados: 0, limpos: 0, falhas: 0 };

  for (const id of await deps.listarPendentes(deps.limite)) {
    if (agora() - inicio >= deps.prazoMs) break;
    resumo.processados++;

    // Antes de apagar: assim a tentativa fica registrada mesmo se a função for morta no meio.
    try {
      await deps.registrarTentativa(id);
    } catch (err) {
      deps.registrarFalha?.(id, mensagem(err));
    }

    try {
      const { erro } = await deps.apagarPrefixo(id);
      if (erro) throw new Error(erro);
      await deps.marcarLimpo(id);
      resumo.limpos++;
    } catch (err) {
      resumo.falhas++;
      deps.registrarFalha?.(id, mensagem(err));
    }
  }
  return resumo;
}
