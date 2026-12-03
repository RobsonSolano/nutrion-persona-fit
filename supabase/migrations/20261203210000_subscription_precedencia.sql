-- =====================================================================
-- Persona Fit — Precedência entre loja e plano manual (2026-12-03)
-- Backlog: "Webhook do RevenueCat pode sobrescrever plano manual ativo".
--
-- O revenuecat-webhook fazia upsert direto em subscriptions com
-- source = store_*, sem olhar o que já existia. Um evento atrasado da
-- loja (ex.: EXPIRATION de uma assinatura antiga) trocava uma parceria ou
-- um "pago por fora" vigente por uma loja expirada, e a pessoa perdia o
-- plano. O painel já protege o outro sentido (admin_set_manual_plan
-- recusa quem tem loja ativa).
--
-- Regra (única, aqui): com plano manual vigente (partner | external e
-- period_end nulo ou futuro), o estado da loja só entra se der acesso
-- agora (tier pago, status active/in_trial/canceled e period_end nulo ou
-- futuro) E o tier for igual ou maior que o do manual. Senão a linha fica
-- como está. Sem plano manual vigente: o mesmo upsert de antes (mesmas
-- colunas; não toca trial_consumed, trial_end, note nem campos do pago
-- por fora).
-- =====================================================================

create or replace function public.store_upsert_subscription(
  p_user_id uuid,
  p_source text,
  p_tier text,
  p_status text,
  p_period_end timestamptz)
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_cur record;
  v_manual_active boolean;
  v_store_grants boolean;
begin
  if p_source not in ('store_play', 'store_apple') then
    raise exception 'invalid_source' using errcode = '22023';
  end if;

  -- Trava a linha para dois eventos simultâneos não decidirem sobre o mesmo estado.
  select source, tier, period_end
    into v_cur
    from public.subscriptions
   where user_id = p_user_id
   for update;

  v_manual_active := found
    and v_cur.source in ('partner', 'external')
    and (v_cur.period_end is null or v_cur.period_end > now());

  if v_manual_active then
    v_store_grants := public._tier_rank(p_tier) >= public._tier_rank('pro')
      and p_status in ('active', 'in_trial', 'canceled')
      and (p_period_end is null or p_period_end > now());
    if not (v_store_grants and public._tier_rank(p_tier) >= public._tier_rank(v_cur.tier)) then
      return 'kept_manual';
    end if;
  end if;

  insert into public.subscriptions (user_id, source, rc_app_user_id, tier, status, period_end, updated_at)
  values (p_user_id, p_source, p_user_id::text, p_tier, p_status, p_period_end, now())
  on conflict (user_id) do update set
    source = excluded.source,
    rc_app_user_id = excluded.rc_app_user_id,
    tier = excluded.tier,
    status = excluded.status,
    period_end = excluded.period_end,
    updated_at = excluded.updated_at;

  return 'applied';
end;
$$;

comment on function public.store_upsert_subscription(uuid, text, text, text, timestamptz) is
  'Escrita da loja (revenuecat-webhook) em subscriptions. Plano manual vigente só cede para loja que dá acesso agora com tier igual ou maior. Devolve applied | kept_manual.';

revoke all on function public.store_upsert_subscription(uuid, text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.store_upsert_subscription(uuid, text, text, text, timestamptz)
  to service_role;
