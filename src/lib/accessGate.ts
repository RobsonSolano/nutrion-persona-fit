// Gate de acesso do app. A decisão vive no servidor (RPC my_access_gate):
// bloqueio por falta de pagamento (access_blocks, só o painel admin escreve)
// vence a suspensão por limite de alunos do plano.

/**
 * payment = a própria conta (professor) bloqueada; coach = aluno de professor
 * bloqueado; suspended = aluno além do limite de alunos do plano do professor.
 */
export type AccessGateKind = 'payment' | 'coach' | 'suspended';
export type AccessBlockKind = Exclude<AccessGateKind, 'suspended'>;

const KINDS: readonly unknown[] = ['payment', 'coach', 'suspended'];

/**
 * Lê a resposta da RPC. Qualquer coisa fora do esperado é acesso normal:
 * o bloqueio nunca pode acontecer por engano (fail-open).
 */
export function parseAccessGate(data: unknown): AccessGateKind | null {
  return KINDS.includes(data) ? (data as AccessGateKind) : null;
}

/** Pra onde mandar quem não tem acesso (null = segue normal). */
export function gateRoute(kind: AccessGateKind | null): '/blocked' | '/suspended' | null {
  if (!kind) return null;
  return kind === 'suspended' ? '/suspended' : '/blocked';
}

export const ACCESS_BLOCK_COPY: Record<AccessBlockKind, { title: string; body: string }> = {
  payment: {
    title: 'Acesso bloqueado',
    body: 'Acesso bloqueado por falta de pagamento. Regularize e tente novamente.',
  },
  coach: {
    title: 'Acesso indisponível',
    body: 'Acesso indisponível. Procure seu professor.',
  },
};
