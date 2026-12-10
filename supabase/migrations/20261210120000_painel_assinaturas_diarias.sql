-- =====================================================================
-- Persona Fit — Painel: foto diária dos planos + série de assinaturas (2026-12-10)
-- Spec: .specs/features/2026-12-10-painel-assinaturas-diarias/spec.md
--
-- `subscriptions` guarda só o plano de hoje, então não dá pra saber quantos
-- assinavam num dia passado. A partir de agora, todo dia às 23:55 (SP) o
-- pg_cron grava a situação de plano de cada pessoa em admin_plan_snapshots.
-- Sem estimar o passado: a série começa no dia desta migration.
--
-- admin_subscription_series devolve um item por dia do período, ANTES de hoje:
--   paying  → pagantes (loja ou por fora), sem bloqueados por falta de pagamento
--   trial   → em trial
--   partner → parceria (plano dado pelo admin)
-- Dia sem foto sai com null. O ponto de hoje o painel monta com admin_metrics
-- (os mesmos números dos cards), sem recalcular o entitlement de todo mundo.
--
-- De quebra, _admin_users_base.paying deixa de sair null (era
-- `store_active or manual = 'external'` com manual null): agora é false.
-- Resto da função igual a 20261014200000_pago_por_fora_recorrencia.sql;
-- mesma assinatura, então create or replace mantém dependências e grants.
-- =====================================================================

create or replace function public._admin_users_base(p_include_test boolean, p_uid uuid default null)
returns table (
  id uuid, email text, full_name text, avatar_url text, role text, coach_id uuid,
  created_at timestamptz, suspended_at timestamptz, last_sign_in_at timestamptz,
  tier text, plan_kind text, store_active boolean, manual text, paying boolean, own_tier text,
  source text, status text, trial_end timestamptz, period_end timestamptz,
  note text, monthly_amount numeric, external_since date, external_recurring boolean,
  external_billing_day smallint, trial_consumed boolean)
language sql
stable
security definer
set search_path = public
as $$
  select p.*,
         x.e ->> 'tier',
         case x.e ->> 'via' when 'none' then 'free' else x.e ->> 'via' end,
         x.store_active,
         x.e ->> 'manual',
         -- Paga = loja ativa ou pago por fora vigente (mesmo herdando plano maior).
         x.store_active or coalesce(x.e ->> 'manual' = 'external', false),
         s.tier, s.source, s.status, s.trial_end, s.period_end, s.note, s.monthly_amount,
         s.external_since, s.external_recurring, s.external_billing_day,
         coalesce(s.trial_consumed, false)
    from public._admin_people(p_include_test, p_uid) p
    cross join lateral (
      select e, coalesce((e ->> 'store_active')::boolean, false) as store_active
        from (select public._resolve_entitlement(p.id) as e) r
    ) x
    left join public.subscriptions s on s.user_id = p.id;
$$;
revoke all on function public._admin_users_base(boolean, uuid) from public;

-- ---------------------------------------------------------------------
-- 1. Foto: uma linha por pessoa por dia
-- ---------------------------------------------------------------------
create table if not exists public.admin_plan_snapshots (
  day date not null,
  -- Sem FK: a foto continua valendo depois que a conta é excluída.
  user_id uuid not null,
  is_test boolean not null,
  tier text not null,
  plan_kind text not null,
  -- Paga (loja ou por fora) e não está bloqueado por falta de pagamento.
  paying boolean not null,
  primary key (day, user_id)
);

comment on table public.admin_plan_snapshots is
  'Painel: situação de plano de cada pessoa no fim do dia (pg_cron 23:55 SP). Só as funções admin_* leem/escrevem.';

-- Sem policies: só funções security definer acessam.
alter table public.admin_plan_snapshots enable row level security;

-- Grava (ou refaz) a foto do dia. Chamada pelo pg_cron; não é exposta ao app.
-- "Bloqueado não paga" é a mesma regra de admin_metrics (20261204120000);
-- o teste confere que a foto de hoje bate com os cards.
create or replace function public.admin_take_plan_snapshot(p_day date default null)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.admin_plan_snapshots where day = coalesce(p_day, public._sp_date(now()));
  insert into public.admin_plan_snapshots (day, user_id, is_test, tier, plan_kind, paying)
    select coalesce(p_day, public._sp_date(now())), b.id, public._is_test_email(b.email), b.tier, b.plan_kind,
           b.paying and not exists (select 1 from public.access_blocks ab where ab.user_id = b.id)
      from public._admin_users_base(true) b;
$$;
revoke all on function public.admin_take_plan_snapshot(date) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Série do gráfico (dias antes de hoje)
-- ---------------------------------------------------------------------
create or replace function public.admin_subscription_series(
  p_from date, p_to date, p_tier text default null, p_include_test boolean default false)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._admin_assert();
  perform public._admin_check_period(p_from, p_to);

  return (
    -- Filtro de plano dentro do count: dia com foto conta zero, dia sem foto fica null.
    with agg as (
      select s.day,
             count(*) filter (where s.paying and (p_tier is null or s.tier = p_tier)) as paying,
             count(*) filter (where s.plan_kind = 'trial' and (p_tier is null or s.tier = p_tier)) as trial,
             count(*) filter (where s.plan_kind = 'partner' and (p_tier is null or s.tier = p_tier)) as partner
        from public.admin_plan_snapshots s
       where s.day between p_from and p_to
         and s.day < public._sp_date(now())
         and (p_include_test or not s.is_test)
       group by s.day
    )
    select coalesce(json_agg(json_build_object(
             'day', d.day, 'paying', agg.paying, 'trial', agg.trial, 'partner', agg.partner
           ) order by d.day), '[]'::json)
      from (select generate_series(p_from, p_to, interval '1 day')::date as day) d
      left join agg on agg.day = d.day
  );
end;
$$;
revoke all on function public.admin_subscription_series(date, date, text, boolean) from public, anon;
grant execute on function public.admin_subscription_series(date, date, text, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Agenda: todo dia 23:55 em SP (02:55 UTC; Brasil sem horário de verão)
--    Idempotente: remove o job pelo nome antes de recriar.
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron indisponível — foto diária de planos não agendada (esperado em ambiente local).';
    return;
  end if;

  perform cron.unschedule(jobid) from cron.job where jobname = 'nutrion-painel-foto-planos';
  perform cron.schedule('nutrion-painel-foto-planos', '55 2 * * *',
                        'select public.admin_take_plan_snapshot()');
end $$;

-- Primeira foto: hoje.
select public.admin_take_plan_snapshot();
