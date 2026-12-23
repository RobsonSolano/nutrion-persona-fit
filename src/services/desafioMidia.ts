import { supabase } from './supabase';
import { BUCKET_MIDIA, VALIDADE_URL_S } from '@/lib/desafioMidia';
import { separarUrlsEmCache, type UrlEmCache } from '@/lib/desafioFeed';

/** URL temporária de uma foto do bucket privado; a RLS do storage decide quem lê. */
export async function urlAssinada(path: string, segundos = VALIDADE_URL_S): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET_MIDIA).createSignedUrl(path, segundos);
  if (error) throw error;
  return data.signedUrl;
}

// Token novo muda a `uri` e o Image baixa a foto de novo. O caminho da foto do
// lançamento nunca é sobrescrito, então dá para reaproveitar a URL assinada.
const cacheUrls = new Map<string, UrlEmCache>();
/** Renova 10 min antes de vencer (como em `useCapaUrl`). */
const REUSO_URL_MS = (VALIDADE_URL_S - 10 * 60) * 1000;

/** URLs temporárias em lote (caminho → URL). Caminho sem URL fica de fora. */
export async function urlsAssinadas(paths: string[]): Promise<Record<string, string>> {
  const agora = Date.now();
  const { urls, faltando } = separarUrlsEmCache(paths, cacheUrls, agora);
  if (faltando.length === 0) return urls;
  const { data, error } = await supabase.storage.from(BUCKET_MIDIA).createSignedUrls(faltando, VALIDADE_URL_S);
  if (error) throw error;
  for (const item of data ?? []) {
    if (!item.path || !item.signedUrl || item.error) continue;
    urls[item.path] = item.signedUrl;
    cacheUrls.set(item.path, { url: item.signedUrl, expiraEm: agora + REUSO_URL_MS });
  }
  return urls;
}

/** A foto não carregou: a próxima busca assina de novo. */
export function esquecerUrlAssinada(path: string): void {
  cacheUrls.delete(path);
}
