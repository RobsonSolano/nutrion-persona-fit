import { supabase } from './supabase';
import type { AtividadeCatalogo } from '@/types/desafios';

/** Catálogo de atividades ativas, na ordem de exibição. */
export async function listarCatalogoAtividades(): Promise<AtividadeCatalogo[]> {
  const { data, error } = await supabase
    .from('activity_types')
    .select('key, label, category, kind, max_kmh, sort')
    .eq('active', true)
    .order('sort', { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as AtividadeCatalogo[];
}
