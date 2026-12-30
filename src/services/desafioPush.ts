import { supabase } from './supabase';
import { captureError } from '@/lib/sentry';

// Pushes transacionais dos Desafios. "Dispara e esquece": nunca lança erro
// nem atrasa a tela; o servidor valida quem pode disparar cada evento.

type CorpoPush = {
  event:
    | 'challenge_join_request'
    | 'challenge_join_approved'
    | 'challenge_content_reported';
  challenge_id: string;
  user_id?: string;
  entry_id?: string;
};

async function disparar(corpo: CorpoPush): Promise<void> {
  try {
    const { error } = await supabase.functions.invoke(
      'send-push-notification',
      { body: corpo },
    );
    if (error) throw error;
  } catch (e) {
    captureError(e, { evento: corpo.event });
  }
}

/** Quem pediu entrada avisa o organizador (máx. 1 push por desafio a cada 30 min). */
export function notificarPedidoEntrada(challengeId: string): void {
  void disparar({ event: 'challenge_join_request', challenge_id: challengeId });
}

/** O organizador avisa quem foi aprovado. */
export function notificarAprovacao(challengeId: string, userId: string): void {
  void disparar({
    event: 'challenge_join_approved',
    challenge_id: challengeId,
    user_id: userId,
  });
}

/** Quem fez a denúncia que ocultou o lançamento avisa o organizador. */
export function notificarConteudoDenunciado(
  challengeId: string,
  entryId: string,
): void {
  void disparar({
    event: 'challenge_content_reported',
    challenge_id: challengeId,
    entry_id: entryId,
  });
}
