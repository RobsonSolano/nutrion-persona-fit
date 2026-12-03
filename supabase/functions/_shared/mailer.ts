// Envio de e-mail do Persona Fit por Gmail SMTP (denomailer). Único lugar que
// monta a conexão: usado pelo coach-send-credentials (credenciais do aluno) e
// pelo adminAlert (alertas para os admins).
//
// Secrets: GMAIL_USER (a conta que envia) e GMAIL_APP_PASSWORD. O endereço de
// envio é o da conta; só o nome de exibição é da marca.

import { SMTPClient } from 'https://deno.land/x/denomailer@1.6.0/mod.ts';

const GMAIL_USER = Deno.env.get('GMAIL_USER');
const GMAIL_APP_PASSWORD = Deno.env.get('GMAIL_APP_PASSWORD');

/** Nome que o destinatário vê como remetente. */
const FROM_NAME = 'Persona Fit';

export type Mail = { to: string; subject: string; content: string; html?: string };

/** true quando os dois secrets do SMTP estão configurados. */
export function gmailConfigured(): boolean {
  return Boolean(GMAIL_USER && GMAIL_APP_PASSWORD);
}

/** Abre uma conexão, envia os e-mails em ordem e para no primeiro erro.
 *  Não lança: devolve quantos saíram e o erro, se houve. */
export async function sendGmail(mails: Mail[]): Promise<{ sent: number; error: Error | null }> {
  if (!GMAIL_USER || !GMAIL_APP_PASSWORD) {
    return { sent: 0, error: new Error('missing_smtp_secret') };
  }
  let sent = 0;
  let client: SMTPClient | null = null;
  try {
    client = new SMTPClient({
      connection: {
        hostname: 'smtp.gmail.com',
        port: 465,
        tls: true,
        auth: { username: GMAIL_USER, password: GMAIL_APP_PASSWORD },
      },
    });
    for (const mail of mails) {
      await client.send({ from: `${FROM_NAME} <${GMAIL_USER}>`, ...mail });
      sent++;
    }
    return { sent, error: null };
  } catch (err) {
    return { sent, error: err instanceof Error ? err : new Error(String(err)) };
  } finally {
    // close() pode ser void ou Promise conforme a versão, e pode lançar.
    try {
      await client?.close();
    } catch {
      // conexão já fechada — nada a fazer
    }
  }
}
