// Tipos de billing no cliente — fonte única que espelha o contrato do billing-core (#1):
// RPC resolve_entitlement + 402 { error:'needs_upgrade', feature }.
// Ver .specs/features/2026-06-22-billing-core/spec.md (contrato) e
//     .specs/features/2026-06-22-paywall-ui/ (consumo).

export type Tier = 'free' | 'pro' | 'premium' | 'elite';

export type EntitlementSource =
  | 'store_play'
  | 'store_apple'
  | 'stripe'
  | 'server_trial'
  | 'grandfather'
  | 'partner' // parceria concedida pelo painel admin
  | 'external' // paga por fora da loja (Pix etc.), marcado no painel admin
  | 'none';

export type Entitlement = {
  tier: Tier;
  own_tier?: Tier; // tier da assinatura PRÓPRIA, antes de herdar do professor
  store_active?: boolean; // assinatura de loja ativa (servidor antigo não manda)
  source: EntitlementSource;
  ai_personal: boolean; // chat IA + sanity check
  ai_coach: boolean; // coach-generate-plan + coach-import-workout-ai (só professor)
  student_limit: number | null; // null só para comum/aluno; professor sempre tem número
  trial_end: string | null;
};

// Chaves de feature emitidas pelo servidor no 402 needs_upgrade.
export type FeatureKey =
  | 'chat'
  | 'sanity_check'
  | 'coach_generate_plan'
  | 'coach_import_workout'
  | 'student_limit'
  | 'coach_discovery' // busca de professores (Pessoal Premium)
  | 'challenge_multi'; // vários desafios ao mesmo tempo (Pessoal Premium)
