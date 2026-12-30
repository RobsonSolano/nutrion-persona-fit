import { supabase } from './supabase';
import { apagarFotoLancamento } from './desafioFotoLancamento';
import { esquecerUrlAssinada, urlsAssinadas } from './desafioMidia';
import { captureError } from '@/lib/sentry';
import type {
  AcaoOrganizador,
  AlvoDenuncia,
  DenunciaOrganizador,
  MotivoDenuncia,
  ResultadoDenuncia,
  ResultadoResolucao,
  UsuarioBloqueado,
} from '@/types/desafios';

/** `id` é o lançamento (`entry`) ou o desafio (`cover`). O servidor valida tudo. */
export async function denunciar(
  alvo: AlvoDenuncia,
  id: string,
  motivo: MotivoDenuncia,
  detalhe: string | null,
): Promise<ResultadoDenuncia> {
  const { data, error } = await supabase.rpc('report_content', {
    p_target: alvo,
    p_id: id,
    p_reason: motivo,
    p_details: detalhe,
  });
  if (error) throw error;
  return data as unknown as ResultadoDenuncia;
}

export async function bloquearUsuario(userId: string): Promise<void> {
  const { error } = await supabase.rpc('block_user', { p_user_id: userId });
  if (error) throw error;
}

export async function desbloquearUsuario(userId: string): Promise<void> {
  const { error } = await supabase.rpc('unblock_user', { p_user_id: userId });
  if (error) throw error;
}

export async function listarBloqueados(): Promise<UsuarioBloqueado[]> {
  const { data, error } = await supabase.rpc('list_blocked_users');
  if (error) throw error;
  return (data ?? []) as UsuarioBloqueado[];
}

/** Só o organizador; as fotos vêm com URL assinada. */
export async function listarDenuncias(challengeId: string): Promise<DenunciaOrganizador[]> {
  const { data, error } = await supabase.rpc('list_challenge_reports', { p_challenge_id: challengeId });
  if (error) throw error;
  const itens = (data ?? []) as unknown as DenunciaOrganizador[];
  // Falha ao assinar não derruba a fila: ela aparece sem as fotos.
  let urls: Record<string, string> = {};
  try {
    urls = await urlsAssinadas(itens.flatMap((i) => (i.photo_path ? [i.photo_path] : [])));
  } catch (e) {
    captureError(e, { acao: 'desafio-denuncias-fotos-assinar' });
  }
  return itens.map((i) => ({ ...i, photo_url: (i.photo_path && urls[i.photo_path]) || null }));
}

/** Na remoção de foto, também apaga o arquivo do storage (a RLS decide quem pode). */
export async function resolverDenuncia(
  entryId: string,
  acao: AcaoOrganizador,
): Promise<ResultadoResolucao> {
  const { data, error } = await supabase.rpc('resolve_report', { p_entry_id: entryId, p_action: acao });
  if (error) throw error;
  const resultado = data as unknown as ResultadoResolucao;
  if (resultado.foto_para_apagar) {
    // Não lança: a denúncia já foi resolvida.
    await apagarFotoLancamento(resultado.foto_para_apagar);
    esquecerUrlAssinada(resultado.foto_para_apagar);
  }
  return resultado;
}
