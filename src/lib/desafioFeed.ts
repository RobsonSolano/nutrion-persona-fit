// Regras puras do feed de Atividades do desafio (`challenge_feed_v2`). Sem efeito colateral.
import { formatHora, valido, virgula } from './cardioFormat';
import { formatarDuracao } from './desafioCheckin';
import type { AtividadeDoLancamento, LancamentoFeedV2 } from '@/types/desafios';

/** Itens por página do feed (o servidor limita pelo mesmo valor). */
export const TAMANHO_PAGINA_FEED = 30;

/** Cursor do feed: `started_at` e `entry_id` do último item recebido. */
export type CursorFeed = { before: string; beforeId: string };

/** "Esteira · 30 min · 4,0 km · 300 kcal"; km e kcal só quando maiores que zero. */
export function linhaAtividade(a: AtividadeDoLancamento): string {
  const partes = [a.label, formatarDuracao(a.duration_min)];
  if (valido(a.distance_m) && a.distance_m > 0) partes.push(`${virgula(a.distance_m / 1000, 1)} km`);
  if (valido(a.calories) && a.calories > 0) partes.push(`${Math.round(a.calories)} kcal`);
  return partes.join(' · ');
}

/** "22:00 · 1 h 30": hora local de início e tempo total. */
export function resumoLancamento(
  item: Pick<LancamentoFeedV2, 'started_at' | 'total_minutes'>,
): string {
  const total = formatarDuracao(item.total_minutes);
  const inicio = new Date(item.started_at);
  if (Number.isNaN(inicio.getTime())) return total;
  return `${formatHora(inicio)} · ${total}`;
}

/** Próximo cursor; `undefined` quando a página veio incompleta (acabou). */
export function cursorDoFeed(ultimaPagina: LancamentoFeedV2[]): CursorFeed | undefined {
  if (ultimaPagina.length < TAMANHO_PAGINA_FEED) return undefined;
  const fim = ultimaPagina[ultimaPagina.length - 1];
  return { before: fim.started_at, beforeId: fim.entry_id };
}

/** Caminhos das fotos de uma página, para assinar tudo numa chamada só. */
export function caminhosDasFotos(itens: LancamentoFeedV2[]): string[] {
  return itens.flatMap((i) => (i.photo_path ? [i.photo_path] : []));
}

/** Preenche `photo_url`; sem foto (ou sem URL assinada) fica `null`. */
export function comUrlsDeFoto(
  itens: LancamentoFeedV2[],
  urls: Record<string, string>,
): LancamentoFeedV2[] {
  return itens.map((i) => ({ ...i, photo_url: (i.photo_path && urls[i.photo_path]) || null }));
}

export type UrlEmCache = { url: string; expiraEm: number };

/** Separa o que ainda tem URL assinada válida do que precisa ser assinado. */
export function separarUrlsEmCache(
  caminhos: string[],
  cache: ReadonlyMap<string, UrlEmCache>,
  agora: number,
): { urls: Record<string, string>; faltando: string[] } {
  const urls: Record<string, string> = {};
  const faltando: string[] = [];
  for (const caminho of caminhos) {
    const salva = cache.get(caminho);
    if (salva && salva.expiraEm > agora) urls[caminho] = salva.url;
    else faltando.push(caminho);
  }
  return { urls, faltando };
}
