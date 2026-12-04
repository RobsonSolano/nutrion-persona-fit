-- =====================================================================
-- Persona Fit — Painel: inadimplentes fora dos pagantes (2026-12-04)
--
-- Quem está em access_blocks (bloqueado por falta de pagamento) continuava
-- contando como pagante e na receita estimada do mês. Agora sai de
-- paying, paying_by, external_revenue, external_one_off,
-- external_missing_amount (aviso da receita), store_by_plan e
-- trial_converted, e aparece em plans.delinquent:
--   count          → bloqueados que teriam plano pago
--   monthly_amount → soma do valor mensal recorrente deles (o que deixou
--                    de entrar)
--
-- _admin_users_base fica como está (o bloqueio é olhado só aqui), então
-- admin_list_users, admin_user etc. não mudam. Resto de admin_metrics
-- igual a 20261014200000_pago_por_fora_recorrencia.sql. create or replace
-- mantém os grants.
-- =====================================================================

create or replace function public.admin_metrics(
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
    with b as (
      select b.*,
             exists (select 1 from public.access_blocks ab where ab.user_id = b.id) as blocked
        from public._admin_users_base(p_include_test) b
       where p_tier is null or b.tier = p_tier
    ),
    -- Quem conta como pagante: bloqueado por falta de pagamento não paga.
    pb as (select * from b where not blocked),
    act as (
      select distinct a.user_id, a.d
        from public._admin_activity(least(p_from, p_to - 29), p_to) a
        join b on b.id = a.user_id
    ),
    ai as (
      select l.user_id, l.feature, l.status
        from public.ai_usage_log l
        join b on b.id = l.user_id
       where l.day between p_from and p_to
    )
    select json_build_object(
      'base', json_build_object(
        'total', (select count(*) from b),
        'by_role', (select coalesce(json_object_agg(role, n), '{}'::json)
                      from (select role, count(*) n from b group by role) x),
        'signups', (select count(*) from b where public._sp_date(created_at) between p_from and p_to),
        'deletions', (select count(*) from public.account_deletion_log
                       where deleted_at >= public._sp_start(p_from)
                         and deleted_at < public._sp_start(p_to + 1)),
        'suspended', (select count(*) from b where suspended_at is not null)
      ),
      'plans', json_build_object(
        'by_tier', (select coalesce(json_object_agg(tier, n), '{}'::json)
                      from (select tier, count(*) n from b group by tier) x),
        'by_kind', (select coalesce(json_object_agg(plan_kind, n), '{}'::json)
                      from (select plan_kind, count(*) n from b group by plan_kind) x),
        -- Quem paga: pela loja (mesmo que o professor dê um plano maior) ou por fora.
        'paying', (select count(*) from pb where paying),
        'paying_by', json_build_object(
          'store', (select count(*) from pb where store_active),
          'external', (select count(*) from pb where manual = 'external')),
        -- Recorrente entra na receita do mês; avulso é pagamento único, fica à parte.
        'external_revenue', (select coalesce(sum(monthly_amount), 0) from pb
                              where manual = 'external' and external_recurring),
        'external_one_off', (select coalesce(sum(monthly_amount), 0) from pb
                              where manual = 'external' and not external_recurring),
        'external_missing_amount', (select count(*) from pb where manual = 'external' and monthly_amount is null),
        'store_by_plan', (select coalesce(json_agg(json_build_object('role', role, 'tier', own_tier, 'count', n)), '[]'::json)
                            from (select role, own_tier, count(*) n from pb
                                   where store_active group by role, own_tier) x),
        'trial_started', (select count(*) from b where trial_consumed),
        'trial_converted', (select count(*) from pb where trial_consumed and paying),
        -- Inadimplentes: bloqueados que teriam plano pago e o que deixou de entrar por mês.
        'delinquent', json_build_object(
          'count', (select count(*) from b where blocked and paying),
          'monthly_amount', (select coalesce(sum(monthly_amount), 0) from b
                              where blocked and manual = 'external' and external_recurring))
      ),
      'engagement', json_build_object(
        'dau', (select count(distinct user_id) from act where d = p_to),
        'wau', (select count(distinct user_id) from act where d between p_to - 6 and p_to),
        'mau', (select count(distinct user_id) from act where d between p_to - 29 and p_to),
        'active_period', (select count(distinct user_id) from act where d between p_from and p_to)
      ),
      'ai', json_build_object(
        'total', (select count(*) from ai),
        'errors', (select count(*) from ai where status = 'error'),
        'users', (select count(distinct user_id) from ai),
        'by_feature', (select coalesce(json_object_agg(feature, n), '{}'::json)
                         from (select feature, count(*) n from ai group by feature) x),
        'top_users', (select coalesce(json_agg(t), '[]'::json) from (
                        select b.id, b.full_name, b.email, count(*) as total
                          from ai join b on b.id = ai.user_id
                         group by b.id, b.full_name, b.email
                         order by count(*) desc limit 5) t)
      ),
      'coaches', json_build_object(
        'total', (select count(*) from b where role = 'professor'),
        'top', (select coalesce(json_agg(t), '[]'::json) from (
                  select c.id, c.full_name, c.email, c.tier, c.plan_kind,
                         (select count(*) from public.profiles s where s.coach_id = c.id) as students
                    from b c where c.role = 'professor'
                   order by students desc, c.full_name limit 5) t),
        'enrollments', (select coalesce(json_object_agg(status, n), '{}'::json) from (
                          select r.status, count(*) n from public.coach_enrollment_requests r
                           where r.created_at >= public._sp_start(p_from)
                             and r.created_at < public._sp_start(p_to + 1)
                           group by r.status) x),
        'ratings', (select json_build_object('avg', round(avg(stars)::numeric, 2), 'count', count(*))
                      from public.coach_ratings)
      )
    )
  );
end;
$$;
