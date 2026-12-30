// Regra pura dos pushes transacionais dos Desafios (sem Deno, testável no
// vitest). Sem IA: texto fixo. Fora do teto de pushes de IA (ver pushAi.ts).

export const TIPOS_PUSH_DESAFIOS = [
  'challenge_join_request',
  'challenge_join_approved',
  'challenge_content_reported',
] as const;

export type TipoPushDesafio = (typeof TIPOS_PUSH_DESAFIOS)[number];

export function ehTipoPushDesafio(e: string): e is TipoPushDesafio {
  return (TIPOS_PUSH_DESAFIOS as readonly string[]).includes(e);
}

/** Janela mínima entre dois pushes de pedido do mesmo desafio. */
export const JANELA_PEDIDO_MIN = 30;

const NOME_MAX = 50;

function nomeCurto(nome: string): string {
  const n = nome.trim();
  if (n.length <= NOME_MAX) return n;
  return `${n.slice(0, NOME_MAX - 1).trimEnd()}…`;
}

export function textoPedidoEntrada(
  qtdPendentes: number,
  nomeDesafio: string,
): { title: string; body: string } {
  const nome = nomeCurto(nomeDesafio);
  const body =
    qtdPendentes === 1
      ? `1 pessoa pediu para entrar no ${nome}`
      : `${qtdPendentes} pessoas pediram para entrar no ${nome}`;
  return { title: 'Pedidos para entrar', body };
}

export function textoAprovado(nomeDesafio: string): {
  title: string;
  body: string;
} {
  return {
    title: 'Você entrou no desafio',
    body: `Seu pedido para entrar no ${nomeCurto(nomeDesafio)} foi aprovado.`,
  };
}

export function textoConteudoDenunciado(nomeDesafio: string): {
  title: string;
  body: string;
} {
  return {
    title: 'Denúncia no desafio',
    body: `Um lançamento no ${nomeCurto(nomeDesafio)} foi ocultado por denúncias. Toque para revisar.`,
  };
}

/**
 * O organizador só é avisado de lançamento ocultado, que não é dele, e a
 * pedido de quem denunciou. `lancamento` é null quando não existe no desafio.
 */
export function podeAvisarDenuncia({
  lancamento,
  donoId,
  chamadorDenunciou,
}: {
  lancamento: { user_id: string; hidden_at: string | null } | null;
  donoId: string;
  chamadorDenunciou: boolean;
}): boolean {
  if (!lancamento?.hidden_at) return false;
  return lancamento.user_id !== donoId && chamadorDenunciou;
}

/** Só depois de 30 min do último envio (data inválida não bloqueia). */
export function podeEnviarPedido(
  ultimoEnvioIso: string | null,
  agora: Date,
): boolean {
  if (!ultimoEnvioIso) return true;
  const t = new Date(ultimoEnvioIso).getTime();
  if (Number.isNaN(t)) return true;
  return agora.getTime() - t >= JANELA_PEDIDO_MIN * 60000;
}
