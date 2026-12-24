// Envio do lançamento com foto (spec 2026-12-20-desafios, T31). Lógica pura:
// storage, RPC e Sentry entram por `DepsEnvio`.
import { MSG_CHECKIN, TOTAL_MAX_MIN } from './desafioCheckin';
import { MSG_MINUTOS } from './desafioAtividadeForm';
import { planoFotos } from './desafioFotoLancamento';
import type { ItemLancarCheckin, ResultadoPorDesafio } from './desafioLancarEm';
import { friendlyMessage, mensagemDoErro } from './friendlyError';
import type { PayloadCheckin } from '@/types/desafios';

export const MSG_FOTO_COPIA = 'Não deu para enviar a foto para este desafio.';

export type EstadoEnvio = {
  /** Igual em todos os desafios e tentativas deste lançamento. */
  checkinId: string;
  /**
   * `challenge_id` → `entry_id` das chamadas que ficaram sem resposta: o
   * lançamento pode ter sido gravado, então a nova tentativa repete o id.
   */
  incertos: Record<string, string>;
};

export type DepsEnvio = {
  enviarFoto: (path: string, uri: string) => Promise<void>;
  copiarFoto: (de: string, para: string) => Promise<void>;
  /** Melhor esforço, nunca lança. */
  apagarFoto: (path: string) => Promise<void>;
  lancar: (payload: PayloadCheckin) => Promise<{ points_counted: number }>;
  capturar: (erro: unknown, challengeId: string) => void;
};

export type PedidoEnvio = {
  itens: ItemLancarCheckin[];
  userId: string;
  fotoUri: string;
  estado: EstadoEnvio;
};

export type ResultadoEnvio = { resultados: ResultadoPorDesafio[]; estado: EstadoEnvio };

/** O storage recusou porque o arquivo já está lá. */
export function ehArquivoDuplicado(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const { status, statusCode } = err as { status?: unknown; statusCode?: unknown };
  if (String(statusCode) === '409' || String(status) === '409') return true;
  return /already exists|duplicate/i.test(mensagemDoErro(err));
}

/** Erro com código veio do banco (nada foi gravado); sem código, não se sabe. */
export function recusadoPeloServidor(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const { code } = err as { code?: unknown };
  return typeof code === 'string' && code !== '';
}

export function entryIdDoAlvo(estado: EstadoEnvio, challengeId: string, novoId: () => string): string {
  return estado.incertos[challengeId] ?? novoId();
}

/** Erro do campo "Tempo total"; `undefined` = válido. */
export function erroDoTotal(totalMin: number | null): string | undefined {
  if (Number.isNaN(totalMin)) return MSG_MINUTOS;
  if (!totalMin) return MSG_CHECKIN.semTotal;
  return totalMin > TOTAL_MAX_MIN ? MSG_CHECKIN.total : undefined;
}

export async function colocarArquivo(acao: () => Promise<void>): Promise<void> {
  try {
    await acao();
  } catch (e) {
    // Sobrou de uma tentativa anterior com o mesmo id e a mesma foto.
    if (!ehArquivoDuplicado(e)) throw e;
  }
}

/**
 * Sobe a foto uma vez, copia para os outros desafios e lança em cada um.
 * Lança erro só quando o primeiro envio falha (nada foi gravado).
 */
export async function executarEnvio(p: PedidoEnvio & { deps: DepsEnvio }): Promise<ResultadoEnvio> {
  const { itens, deps, estado } = p;
  const plano = planoFotos(
    p.userId,
    itens.map((i) => ({ challengeId: i.id, entryId: i.payload.entry_id })),
  );
  const caminhos = [plano.envio, ...plano.copias.map((c) => c.para)];
  // Foto de id que vai ser descartado não fica para trás.
  const descartar = async (indice: number) => {
    if (!estado.incertos[itens[indice].id]) await deps.apagarFoto(caminhos[indice]);
  };

  try {
    await colocarArquivo(() => deps.enviarFoto(plano.envio, p.fotoUri));
  } catch (e) {
    await descartar(0);
    throw e;
  }

  const semFoto = new Set<number>();
  await Promise.all(
    plano.copias.map(async (c, i) => {
      try {
        await colocarArquivo(() => deps.copiarFoto(c.de, c.para));
      } catch (e) {
        deps.capturar(e, c.challengeId);
        semFoto.add(i + 1);
      }
    }),
  );

  const incertos = { ...estado.incertos };
  const resultados = await Promise.all(
    itens.map(async (it, i): Promise<ResultadoPorDesafio> => {
      const base = { id: it.id, name: it.name };
      if (semFoto.has(i)) {
        await descartar(i);
        return { ...base, ok: false, mensagem: MSG_FOTO_COPIA };
      }
      try {
        const r = await deps.lancar(it.payload);
        delete incertos[it.id];
        return { ...base, ok: true, pontos: r.points_counted };
      } catch (e) {
        deps.capturar(e, it.id);
        if (recusadoPeloServidor(e)) {
          delete incertos[it.id];
          await deps.apagarFoto(caminhos[i]);
        } else {
          incertos[it.id] = it.payload.entry_id;
        }
        return { ...base, ok: false, mensagem: friendlyMessage(e) };
      }
    }),
  );

  return { resultados, estado: { checkinId: estado.checkinId, incertos } };
}
