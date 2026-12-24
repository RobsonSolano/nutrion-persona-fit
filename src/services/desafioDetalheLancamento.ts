import { supabase } from './supabase';
import { urlsAssinadas } from './desafioMidia';
import { captureError } from '@/lib/sentry';
import type { DetalheLancamento } from '@/types/desafios';

/**
 * `challenge_entry_detail`, com a URL da foto assinada. O servidor responde
 * `desafio_nao_encontrado` para quem não é membro ativo.
 */
export async function buscarDetalheLancamento(entryId: string): Promise<DetalheLancamento> {
  const { data, error } = await supabase.rpc('challenge_entry_detail', { p_entry_id: entryId });
  if (error) throw error;
  if (!data) throw new Error('desafio_nao_encontrado');
  const detalhe = data as unknown as DetalheLancamento;
  const path = detalhe.photo_path;
  // Falha ao assinar não derruba a tela: ela aparece sem a foto.
  let urls: Record<string, string> = {};
  if (path) {
    try {
      urls = await urlsAssinadas([path]);
    } catch (e) {
      captureError(e, { acao: 'desafio-fotos-assinar' });
    }
  }
  return { ...detalhe, photo_url: (path && urls[path]) || null };
}
