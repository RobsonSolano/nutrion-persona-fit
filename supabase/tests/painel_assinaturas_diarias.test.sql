-- =====================================================================
-- Teste da foto diária de planos + série de assinaturas do painel (2026-12-10)
-- Spec: .specs/features/2026-12-10-painel-assinaturas-diarias/spec.md
--
-- Transacional + ROLLBACK: não polui o banco. Rodar contra o LOCAL:
--   docker exec -i supabase_db_nutrion psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < supabase/tests/painel_assinaturas_diarias.test.sql
-- Saída esperada ao final: NOTICE "PAINEL_ASSINATURAS_DIARIAS: ALL PASS".
--
-- Os números da série são comparados com uma leitura feita ANTES de semear
-- (delta), pra não depender do banco estar vazio. Prefixo de UUID: a5500000-...
-- =====================================================================
begin;

create function public._t_err(p_sql text)
returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end;
$$;

create function public._t_as(p_uid text)
returns void language sql as $$
  select set_config('request.jwt.claims',
    case when p_uid is null then '' else
      format('{"sub":"%s","role":"authenticated"}', p_uid) end, true);
$$;

-- Valor da série num dia; null (dia sem foto) vira -1 pra comparar.
create function public._t_day(p_series json, p_day date, p_field text)
returns int language sql as $$
  select coalesce((e ->> p_field)::int, -1)
    from json_array_elements(p_series) e
   where (e ->> 'day')::date = p_day;
$$;

-- Quanto o campo subiu no dia entre a leitura de antes e a de depois.
create function public._t_delta(p_after json, p_before json, p_day date, p_field text)
returns int language sql as $$
  select public._t_day(p_after, p_day, p_field) - greatest(public._t_day(p_before, p_day, p_field), 0);
$$;

-- O admin fica fora do prefixo: o trigger de auth.users cria perfil pra ele.
insert into auth.users (id, email) values
  ('a55aaaaa-0000-0000-0000-000000000000', 'admin@assinaturas-teste.local');
insert into public.admin_users (id, full_name) values ('a55aaaaa-0000-0000-0000-000000000000', 'Admin');

-- Série ANTES de semear (base pros deltas). Período: hoje-5 .. hoje.
create temp table t_before as
select public._sp_date(now()) as today,
       null::json as s_real, null::json as s_test, null::json as s_premium;
do $$
begin
  perform public._t_as('a55aaaaa-0000-0000-0000-000000000000');
  update t_before set
    s_real    = public.admin_subscription_series(today - 5, today, null, false),
    s_test    = public.admin_subscription_series(today - 5, today, null, true),
    s_premium = public.admin_subscription_series(today - 5, today, 'premium', false);
end $$;

set local session_replication_role = replica;

insert into auth.users (id, email) values
  ('a5500000-0000-0000-0000-000000000001', 'loja@assinaturas-teste.local'),
  ('a5500000-0000-0000-0000-000000000002', 'bloqueado@assinaturas-teste.local'),
  ('a5500000-0000-0000-0000-000000000003', 'parceria@assinaturas-teste.local'),
  ('a5500000-0000-0000-0000-000000000004', 'trial@assinaturas-teste.local'),
  ('a5500000-0000-0000-0000-000000000005', 'gratis@assinaturas-teste.local'),
  ('a5500000-0000-0000-0000-000000000006', 'conta-teste@example.com');

insert into public.profiles (id, role, coach_id, user_number) values
  ('a5500000-0000-0000-0000-000000000001','comum', null, 9801), -- assina pela loja
  ('a5500000-0000-0000-0000-000000000002','comum', null, 9802), -- paga por fora, bloqueado
  ('a5500000-0000-0000-0000-000000000003','comum', null, 9803), -- parceria premium
  ('a5500000-0000-0000-0000-000000000004','comum', null, 9804), -- trial de servidor
  ('a5500000-0000-0000-0000-000000000005','comum', null, 9805), -- grátis, sem linha
  ('a5500000-0000-0000-0000-000000000006','comum', null, 9806); -- conta de teste que assina

insert into public.subscriptions
  (user_id, tier, source, status, trial_end, period_end, monthly_amount, external_recurring, trial_consumed) values
  ('a5500000-0000-0000-0000-000000000001','pro',    'store_play',  'active',   null, now() + interval '20 days', null,  null, false),
  ('a5500000-0000-0000-0000-000000000002','pro',    'external',    'active',   null, null,                       29.90, true, false),
  ('a5500000-0000-0000-0000-000000000003','premium','partner',     'active',   null, null,                       null,  null, false),
  ('a5500000-0000-0000-0000-000000000004','pro',    'server_trial','in_trial', now() + interval '3 days', null, null,  null, true),
  ('a5500000-0000-0000-0000-000000000006','pro',    'store_play',  'active',   null, now() + interval '20 days', null,  null, false);

insert into public.access_blocks (user_id, note) values ('a5500000-0000-0000-0000-000000000002', 'teste');

set local session_replication_role = origin;

do $$
declare
  b t_before;
  n int;
  s json;
  m json;
  r record;
begin
  select * into b from t_before;

  -- _admin_users_base.paying não sai mais null pra quem não tem plano manual.
  select * into r from public._admin_users_base(true, 'a5500000-0000-0000-0000-000000000005');
  assert r.paying is false, format('0: paying do grátis veio %s', r.paying);
  raise notice 'OK 0: paying sem null';

  -- [SUBS]-03: foto de hoje, uma linha por pessoa, bloqueado não paga.
  perform public.admin_take_plan_snapshot();
  select count(*) into n from public.admin_plan_snapshots
   where day = b.today and user_id::text like 'a5500000%';
  assert n = 6, format('3: esperado 6 linhas na foto, veio %s', n);

  select * into r from public.admin_plan_snapshots where day = b.today and user_id = 'a5500000-0000-0000-0000-000000000001';
  assert r.paying and r.plan_kind = 'store' and r.tier = 'pro' and not r.is_test, format('3: loja %s', row_to_json(r));
  select * into r from public.admin_plan_snapshots where day = b.today and user_id = 'a5500000-0000-0000-0000-000000000002';
  assert not r.paying and r.plan_kind = 'external', format('3: bloqueado %s', row_to_json(r));
  select * into r from public.admin_plan_snapshots where day = b.today and user_id = 'a5500000-0000-0000-0000-000000000003';
  assert not r.paying and r.plan_kind = 'partner' and r.tier = 'premium', format('3: parceria %s', row_to_json(r));
  select * into r from public.admin_plan_snapshots where day = b.today and user_id = 'a5500000-0000-0000-0000-000000000004';
  assert not r.paying and r.plan_kind = 'trial', format('3: trial %s', row_to_json(r));
  select * into r from public.admin_plan_snapshots where day = b.today and user_id = 'a5500000-0000-0000-0000-000000000005';
  assert not r.paying and r.plan_kind = 'free' and r.tier = 'free', format('3: grátis %s', row_to_json(r));
  select * into r from public.admin_plan_snapshots where day = b.today and user_id = 'a5500000-0000-0000-0000-000000000006';
  assert r.paying and r.is_test, format('3: conta de teste %s', row_to_json(r));
  raise notice 'OK 1: foto do dia';

  -- [SUBS]-03: refazer o mesmo dia substitui a foto.
  perform public.admin_take_plan_snapshot();
  select count(*) into n from public.admin_plan_snapshots
   where day = b.today and user_id::text like 'a5500000%';
  assert n = 6, format('3: refazer duplicou: %s linhas', n);
  raise notice 'OK 2: foto idempotente';

  -- [SUBS]-03: a foto de hoje bate com os cards (mesma regra de admin_metrics).
  perform public._t_as('a55aaaaa-0000-0000-0000-000000000000');
  m := public.admin_metrics(b.today, b.today, null, false) -> 'plans';
  select count(*) filter (where paying) as paying, count(*) filter (where plan_kind = 'trial') as trial,
         count(*) filter (where plan_kind = 'partner') as partner
    into r
    from public.admin_plan_snapshots where day = b.today and not is_test;
  assert r.paying = (m ->> 'paying')::int, format('3: foto paying %s x cards %s', r.paying, m ->> 'paying');
  assert r.trial = coalesce((m -> 'by_kind' ->> 'trial')::int, 0), format('3: foto trial %s x cards %s', r.trial, m -> 'by_kind');
  assert r.partner = coalesce((m -> 'by_kind' ->> 'partner')::int, 0), format('3: foto partner %s x cards %s', r.partner, m -> 'by_kind');
  raise notice 'OK 3: foto bate com os cards';

  -- Foto de um dia passado (hoje-2), pra série ter histórico.
  perform public.admin_take_plan_snapshot(b.today - 2);

  -- [SUBS]-05: só admin chama a série; a foto não é exposta ao app.
  perform public._t_as('a5500000-0000-0000-0000-000000000001');
  assert public._t_err(format('select public.admin_subscription_series(%L, %L)', b.today - 5, b.today)) = 'forbidden',
    '5: não admin deveria levar forbidden';
  perform public._t_as(null);
  assert public._t_err(format('select public.admin_subscription_series(%L, %L)', b.today - 5, b.today)) = 'forbidden',
    '5: anônimo deveria levar forbidden';
  assert not has_function_privilege('authenticated', 'public.admin_take_plan_snapshot(date)', 'execute'),
    '3: authenticated não pode tirar a foto';
  assert not has_function_privilege('anon', 'public.admin_take_plan_snapshot(date)', 'execute'),
    '3: anon não pode tirar a foto';
  raise notice 'OK 4: acesso';

  perform public._t_as('a55aaaaa-0000-0000-0000-000000000000');

  -- [SUBS]-05: um item por dia; sem contas de teste; dia passado com foto: +1 de cada.
  s := public.admin_subscription_series(b.today - 5, b.today, null, false);
  assert json_array_length(s) = 6, format('5: esperado 6 dias, veio %s', json_array_length(s));
  assert public._t_delta(s, b.s_real, b.today - 2, 'paying') = 1, format('5: hoje-2 paying %s', public._t_day(s, b.today - 2, 'paying'));
  assert public._t_delta(s, b.s_real, b.today - 2, 'trial') = 1, '5: hoje-2 trial';
  assert public._t_delta(s, b.s_real, b.today - 2, 'partner') = 1, '5: hoje-2 partner';
  -- Hoje fica de fora (o painel usa admin_metrics), mesmo com foto de hoje gravada.
  assert public._t_day(s, b.today, 'paying') = -1, '5: hoje deveria vir null';
  -- Dia sem foto nova segue como estava (null se não havia foto).
  assert public._t_day(s, b.today - 5, 'paying') = public._t_day(b.s_real, b.today - 5, 'paying'), '5: dia sem foto';
  raise notice 'OK 5: série sem contas de teste';

  -- [SUBS]-05: com contas de teste entra a conta de teste que assina.
  s := public.admin_subscription_series(b.today - 5, b.today, null, true);
  assert public._t_delta(s, b.s_test, b.today - 2, 'paying') = 2, '5: com teste, hoje-2 paying';
  raise notice 'OK 6: série com contas de teste';

  -- [SUBS]-05: filtro de plano (dia com foto conta zero, não null).
  s := public.admin_subscription_series(b.today - 5, b.today, 'premium', false);
  assert public._t_delta(s, b.s_premium, b.today - 2, 'partner') = 1, '5: premium partner';
  assert public._t_delta(s, b.s_premium, b.today - 2, 'paying') = 0, '5: premium paying';
  assert public._t_day(s, b.today - 2, 'paying') >= 0, '5: premium paying deveria ser zero, não null';
  raise notice 'OK 7: filtro de plano';

  -- [SUBS]-05: período longo demais.
  assert public._t_err(format('select public.admin_subscription_series(%L, %L)', b.today - 500, b.today)) = 'period_too_long',
    '5: período longo';
  raise notice 'OK 8: período longo';

  raise notice 'PAINEL_ASSINATURAS_DIARIAS: ALL PASS';
end $$;

rollback;
