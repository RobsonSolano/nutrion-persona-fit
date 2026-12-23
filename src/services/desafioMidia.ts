import { supabase } from './supabase';
import { BUCKET_MIDIA, VALIDADE_URL_S } from '@/lib/desafioMidia';

/** URL temporária de uma foto do bucket privado; a RLS do storage decide quem lê. */
export async function urlAssinada(path: string, segundos = VALIDADE_URL_S): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET_MIDIA).createSignedUrl(path, segundos);
  if (error) throw error;
  return data.signedUrl;
}
