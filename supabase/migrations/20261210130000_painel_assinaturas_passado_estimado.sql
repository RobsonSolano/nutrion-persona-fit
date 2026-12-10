-- =====================================================================
-- Persona Fit — Painel: passado estimado da foto diária de planos (2026-12-10)
-- Spec: .specs/features/2026-12-10-painel-assinaturas-diarias/spec.md (SUBS-07)
--
-- A foto diária só existe a partir de 2026-12-10. Pra o gráfico não começar
-- vazio, preenche os dias anteriores com uma ESTIMATIVA tirada do estado
-- atual de `subscriptions` (o banco não guarda histórico):
--   loja (Play/Apple)  → desde a criação da conta (cria a conta e assina);
--                        ativa = até hoje; cancelada/expirada = até period_end
--   pago por fora      → desde external_since; deixa de pagar no dia do
--                        bloqueio por falta de pagamento (access_blocks)
--   parceria, trial    → desde a última mudança da linha (updated_at);
--                        parceria até period_end, trial até trial_end
-- Fica de fora o que a tabela já perdeu: planos trocados ou cancelados
-- antes (ex.: trial que virou parceria conta só a parceria). Não sobrescreve
-- foto de verdade (on conflict do nothing).
-- =====================================================================

with planos as (
  select s.user_id, s.tier,
         case when s.source in ('store_play','store_apple','stripe') then 'store'
              when s.source = 'server_trial' then 'trial'
              else s.source end as plan_kind,
         case s.source
           when 'external' then coalesce(s.external_since, public._sp_date(s.updated_at))
           when 'server_trial' then public._sp_date(s.updated_at)
           when 'partner' then public._sp_date(s.updated_at)
           else public._sp_date(p.created_at) end as inicio,
         -- Último dia com plano na foto das 23:55 (vence no dia = já não conta).
         case when s.source = 'server_trial' then public._sp_date(s.trial_end) - 1
              when s.source in ('store_play','store_apple','stripe') and s.status in ('active','in_trial') then null
              else public._sp_date(s.period_end) - 1 end as fim,
         public._sp_date(ab.blocked_at) as bloqueado_em
    from public.subscriptions s
    join public.profiles p on p.id = s.user_id
    left join public.access_blocks ab on ab.user_id = s.user_id
   where s.source in ('store_play','store_apple','stripe','server_trial','partner','external')
     and s.tier in ('pro','premium','elite')
),
pessoas as (
  select p.id, public._sp_date(p.created_at) as desde, public._is_test_email(u.email) as is_test
    from public.profiles p join auth.users u on u.id = p.id
),
dias as (
  select generate_series((select min(desde) from pessoas), public._sp_date(now()) - 1, interval '1 day')::date as day
)
insert into public.admin_plan_snapshots (day, user_id, is_test, tier, plan_kind, paying)
select d.day, pe.id, pe.is_test,
       coalesce(pl.tier, 'free'),
       coalesce(pl.plan_kind, 'free'),
       coalesce(pl.plan_kind in ('store','external')
                and (pl.bloqueado_em is null or d.day < pl.bloqueado_em), false)
  from dias d
  join pessoas pe on pe.desde <= d.day
  left join planos pl on pl.user_id = pe.id
                     and d.day between pl.inicio and coalesce(pl.fim, d.day)
on conflict (day, user_id) do nothing;
