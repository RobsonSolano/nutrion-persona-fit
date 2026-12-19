// Plano de fallback usado quando Groq está fora ou em rate-limit.
// Não substitui um plano por IA — é uma rede de segurança pro user não
// ficar travado no onboarding/regeneração com erro.
//
// Estratégia: metas pela mesma conta do plano da IA (planGoals.ts) e rotinas
// pelo mesmo esqueleto (planSkeleton.ts), montadas só com o catálogo pelo
// reparo (repairPlan com zero exercícios da IA). Assim o plano reserva também
// respeita gênero, frequência, atividade externa, "sem academia" e restrição.
// Antes era Full Body A/B/C fixo com barra para qualquer pessoa. O reserva
// entra quando a Groq falha ou a cota de tokens/minuto estoura (2 planos no
// mesmo minuto) — raro com o volume atual, mas quem cai nele não pode
// receber treino incoerente.

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  defaultSkeleton,
  fetchCatalog,
  withExternalNote,
  type PlanContext,
  type PlanInput,
  type PlanOut,
} from './plan-generator.ts';
import { computeGoals, type PlanGoals } from './planGoals.ts';
import { skeletonModalities } from './planSkeleton.ts';
import { catalogForSkeleton, repairPlan } from './planValidation.ts';
import {
  avisoRestricaoDetectada,
  resolveBodyRestrictions,
} from './bodyRestrictions.ts';

function fallbackRationale(treinos: string): string {
  return `**Plano gerado em modo de segurança.** Por instabilidade momentânea na IA, geramos um plano base seguro pra você não ficar parado. Quando quiser, regenere pra ter um plano 100% personalizado.

- **Treinos:** ${treinos}
- **Nutrição:** TMB calculada com Mifflin-St Jeor, ajustada ao seu objetivo.
- **Hidratação:** ~35 ml por kg de peso corporal.

> Esse plano é genérico e baseado em recomendações gerais. Pra contexto e contraindicações específicas, regenere quando voltar ao normal ou consulte um profissional.`;
}

/** Mesma conta de metas do plano da IA (planGoals). Sem dado do corpo,
 *  completa com valores médios para o plano reserva nunca ficar sem meta. */
export function fallbackGoals(
  input: PlanInput,
  currentYear: number = new Date().getFullYear(),
): PlanGoals {
  // Com os 4 campos preenchidos, computeGoals nunca devolve null.
  return computeGoals(
    {
      ...input,
      weight_kg: input.weight_kg || 70,
      height_cm: input.height_cm || 170,
      birth_year: input.birth_year || currentYear - 30,
      sex: input.sex ?? 'o',
    },
    currentYear,
  )!;
}

/** Plano sem IA: metas calculadas + rotinas do esqueleto montadas com o
 *  catálogo. Quem só cuida da alimentação não recebe rotina (igual à IA).
 *
 *  `context` é o que generatePlan já calculou antes de a IA falhar
 *  (esqueleto, catálogo filtrado, restrições): com ele, não monta o esqueleto
 *  nem busca o catálogo de novo. Sem ele (circuito aberto), faz tudo aqui.
 *  Só `skeleton` (ex.: alvo específico com circuito aberto) busca o catálogo
 *  desse esqueleto. */
export async function buildFallbackPlan(
  // deno-lint-ignore no-explicit-any
  supabase: SupabaseClient<any, 'public', any>,
  input: PlanInput,
  context?: Partial<PlanContext>,
): Promise<PlanOut> {
  const goals = fallbackGoals(input);

  // O fallback também obedece restrição corporal: o catálogo vem filtrado por
  // requires_lower_limbs e o esqueleto troca inferiores por superiores.
  const restrictions = context?.restrictions ?? resolveBodyRestrictions(input);
  const comAviso = (texto: string) => {
    const aviso = avisoRestricaoDetectada(restrictions);
    return aviso ? `${texto}\n\n${aviso}` : texto;
  };

  const skeleton =
    context?.skeleton === undefined ? defaultSkeleton(input, restrictions) : context.skeleton;
  if (!skeleton) {
    return {
      ...goals,
      routines: [],
      rationale: comAviso(
        fallbackRationale('nenhum — seu plano é só de alimentação, como você escolheu.'),
      ),
    };
  }

  const catalog =
    context?.catalog ??
    catalogForSkeleton(
      await fetchCatalog(
        supabase,
        skeletonModalities(skeleton),
        restrictions,
        input.visible_owner_id ?? null,
      ),
      skeleton,
    );
  const routines = repairPlan([], skeleton, catalog).filter((r) => r.exercises.length > 0);

  const treinos =
    routines.length === 0
      ? 'não conseguimos montar seus treinos agora. Regenere o plano daqui a pouco.'
      : `${routines.map((r) => r.name).join(', ')}, com exercícios básicos e volume moderado.${
          restrictions.blockLowerLimbs
            ? ' Sem exercício de perna, conforme o que você declarou.'
            : ''
        }`;

  return {
    ...goals,
    routines,
    rationale: comAviso(withExternalNote(fallbackRationale(treinos), skeleton)),
  };
}
