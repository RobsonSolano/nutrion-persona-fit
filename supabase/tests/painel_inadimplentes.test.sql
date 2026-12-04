-- =====================================================================
-- Teste: inadimplentes no painel (admin_metrics × access_blocks) — 2026-12-04
--
-- Bloqueado por falta de pagamento sai de pagantes/receita e entra em
-- plans.delinquent; desbloquear volta.
--
-- Transacional + ROLLBACK: não polui o banco. Rodar contra o LOCAL:
--   supabase start
--   docker exec -i supabase_db_nutrion psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < supabase/tests/painel_inadimplentes.test.sql
-- Saída esperada ao final: NOTICE "PAINEL_INADIMPLENTES: ALL PASS".
--
-- O banco local pode ter seed: compara diferença (depois − antes).
-- =====================================================================
begin;
set local session_replication_role = replica;

-- Diferença de um número do JSON entre duas medições.
create function public._t_d(agora json, antes json, path text[])
returns numeric language sql immutable as $$
  select coalesce((agora #>> path)::numeric, 0) - coalesce((antes #>> path)::numeric, 0);
$$;

-- Quantidade de store_by_plan de um papel/plano.
create function public._t_store(m json, p_role text, p_tier text)
returns numeric language sql immutable as $$
  select coalesce(sum((x ->> 'count')::numeric), 0)
    from json_array_elements(m -> 'plans' -> 'store_by_plan') x
   where x ->> 'role' = p_role and x ->> 'tier' = p_tier;
$$;

create function public._t_as(p_uid text)
returns void language sql as $$
  select set_config('request.jwt.claims',
    case when p_uid is null then '' else
      format('{"sub":"%s","role":"authenticated"}', p_uid) end, true);
$$;

-- i0 = admin. i1 = professor por fora recorrente R$ 29 (fez trial antes).
-- i2 = comum por fora avulso R$ 50. i3 = comum Pro pela Play.
-- i4 = professor por fora recorrente R$ 40 (segue em dia). i5 = aluno do i1.
insert into auth.users (id, email) values
  ('1fad1fad-0000-0000-0000-000000000000', 'admin@inadimplentes-teste.local'),
  ('1fad1fad-0000-0000-0000-000000000001', 'prof@inadimplentes-teste.local'),
  ('1fad1fad-0000-0000-0000-000000000002', 'avulso@inadimplentes-teste.local'),
  ('1fad1fad-0000-0000-0000-000000000003', 'loja@inadimplentes-teste.local'),
  ('1fad1fad-0000-0000-0000-000000000004', 'emdia@inadimplentes-teste.local'),
  ('1fad1fad-0000-0000-0000-000000000005', 'aluno@inadimplentes-teste.local');

insert into public.admin_users (id, full_name) values
  ('1fad1fad-0000-0000-0000-000000000000', 'Admin');

set local session_replication_role = origin;
select public._t_as('1fad1fad-0000-0000-0000-000000000000');
create temp table _antes on commit drop as
  select public.admin_metrics(public._sp_date(now()) - 30, public._sp_date(now())) as m,
         public.admin_metrics(public._sp_date(now()) - 30, public._sp_date(now()), 'premium') as m_premium;
select public._t_as(null);
set local session_replication_role = replica;

insert into public.profiles (id, role, coach_id, user_number, full_name) values
  ('1fad1fad-0000-0000-0000-000000000001', 'professor', null, 9601, 'Prof Atrasado'),
  ('1fad1fad-0000-0000-0000-000000000002', 'comum',     null, 9602, 'Avulso'),
  ('1fad1fad-0000-0000-0000-000000000003', 'comum',     null, 9603, 'Loja'),
  ('1fad1fad-0000-0000-0000-000000000004', 'professor', null, 9604, 'Prof Em Dia'),
  ('1fad1fad-0000-0000-0000-000000000005', 'aluno', '1fad1fad-0000-0000-0000-000000000001', 9605, 'Aluno');

insert into public.subscriptions (user_id, tier, source, status, period_end, monthly_amount,
                                  external_since, external_recurring, external_billing_day, trial_consumed) values
  ('1fad1fad-0000-0000-0000-000000000001','premium','external','active', null, 29.00, current_date - 120, true, 25, true),
  ('1fad1fad-0000-0000-0000-000000000002','pro',    'external','active', null, 50.00, current_date - 10, false, null, false),
  ('1fad1fad-0000-0000-0000-000000000004','premium','external','active', null, 40.00, current_date - 60, true, 5, false);
insert into public.subscriptions (user_id, tier, source, status, period_end, trial_consumed) values
  ('1fad1fad-0000-0000-0000-000000000003','pro','store_play','active', now() + interval '20 days', false);

set local session_replication_role = origin;

do $$
declare
  v_today date := public._sp_date(now());
  a json;
  m0 json;
  m json;
begin
  select _antes.m into a from _antes;
  perform public._t_as('1fad1fad-0000-0000-0000-000000000000');

  -- Sem bloqueio: todos os quatro pagam.
  m0 := public.admin_metrics(v_today - 30, v_today);
  assert public._t_d(m0, a, '{plans,paying}') = 4, format('4 pagantes, veio %s', public._t_d(m0, a, '{plans,paying}'));
  assert public._t_d(m0, a, '{plans,paying_by,store}') = 1, '1 pela loja';
  assert public._t_d(m0, a, '{plans,paying_by,external}') = 3, '3 por fora';
  assert public._t_d(m0, a, '{plans,external_revenue}') = 69, format('receita +69, veio %s', public._t_d(m0, a, '{plans,external_revenue}'));
  assert public._t_d(m0, a, '{plans,external_one_off}') = 50, 'avulso +50';
  assert public._t_store(m0, 'comum', 'pro') - public._t_store(a, 'comum', 'pro') = 1, 'loja comum/pro +1';
  assert public._t_d(m0, a, '{plans,trial_converted}') = 1, 'trial convertido +1';
  assert public._t_d(m0, a, '{plans,delinquent,count}') = 0, 'nenhum inadimplente novo';
  assert public._t_d(m0, a, '{plans,delinquent,monthly_amount}') = 0, 'nada em aberto';
  raise notice 'OK 1: sem bloqueio, todos pagantes';

  -- Bloqueia o professor de R$ 29, o avulso e o da loja.
  perform public.admin_block_access('1fad1fad-0000-0000-0000-000000000001', '25/11 em aberto');
  perform public.admin_block_access('1fad1fad-0000-0000-0000-000000000002', null);
  perform public.admin_block_access('1fad1fad-0000-0000-0000-000000000003', null);
  m := public.admin_metrics(v_today - 30, v_today);
  assert public._t_d(m, a, '{plans,paying}') = 1, format('só o em dia paga, veio %s', public._t_d(m, a, '{plans,paying}'));
  assert public._t_d(m, a, '{plans,paying_by,store}') = 0, 'loja bloqueada sai';
  assert public._t_d(m, a, '{plans,paying_by,external}') = 1, 'por fora: só o em dia';
  assert public._t_d(m, a, '{plans,external_revenue}') = 40, format('receita +40, veio %s', public._t_d(m, a, '{plans,external_revenue}'));
  assert public._t_d(m, a, '{plans,external_one_off}') = 0, 'avulso bloqueado sai';
  assert public._t_store(m, 'comum', 'pro') - public._t_store(a, 'comum', 'pro') = 0, 'store_by_plan sem o bloqueado';
  assert public._t_d(m, a, '{plans,trial_converted}') = 0, 'trial convertido bloqueado sai';
  assert public._t_d(m, a, '{plans,delinquent,count}') = 3, format('3 inadimplentes, veio %s', public._t_d(m, a, '{plans,delinquent,count}'));
  assert public._t_d(m, a, '{plans,delinquent,monthly_amount}') = 29,
    format('R$ 29/mês em aberto (só recorrente), veio %s', public._t_d(m, a, '{plans,delinquent,monthly_amount}'));
  -- O resto não muda: a pessoa continua na base e no plano.
  assert public._t_d(m, m0, '{base,total}') = 0, 'base igual';
  assert (m -> 'plans' -> 'by_kind')::text = (m0 -> 'plans' -> 'by_kind')::text, 'by_kind igual';
  assert (m -> 'plans' -> 'by_tier')::text = (m0 -> 'plans' -> 'by_tier')::text, 'by_tier igual';
  assert public._t_d(m, m0, '{plans,trial_started}') = 0, 'trial_started igual';
  raise notice 'OK 2: bloqueado sai de pagantes/receita e entra em inadimplentes';

  -- Aluno do professor bloqueado (bloqueio "coach") não conta como inadimplente.
  assert public._t_d(m, a, '{plans,delinquent,count}') = 3, 'aluno herdado não entra';

  -- Filtro por plano também respeita o bloqueio.
  m := public.admin_metrics(v_today - 30, v_today, 'premium');
  assert public._t_d(m, (select m_premium from _antes), '{plans,delinquent,count}') = 1, 'premium: só o prof bloqueado';
  assert public._t_d(m, (select m_premium from _antes), '{plans,delinquent,monthly_amount}') = 29, 'premium: R$ 29 em aberto';
  assert public._t_d(m, (select m_premium from _antes), '{plans,paying}') = 1, 'premium: só o em dia paga';
  raise notice 'OK 3: filtros';

  -- Desbloqueia o professor: volta a pagar e sai de inadimplentes.
  perform public.admin_unblock_access('1fad1fad-0000-0000-0000-000000000001');
  m := public.admin_metrics(v_today - 30, v_today);
  assert public._t_d(m, a, '{plans,paying}') = 2, 'prof volta a pagar';
  assert public._t_d(m, a, '{plans,external_revenue}') = 69, 'receita volta a +69';
  assert public._t_d(m, a, '{plans,trial_converted}') = 1, 'trial convertido volta';
  assert public._t_d(m, a, '{plans,delinquent,count}') = 2, 'restam 2 inadimplentes';
  assert public._t_d(m, a, '{plans,delinquent,monthly_amount}') = 0, 'nada recorrente em aberto';

  -- Desbloqueia todos: igual a antes de bloquear.
  perform public.admin_unblock_access('1fad1fad-0000-0000-0000-000000000002');
  perform public.admin_unblock_access('1fad1fad-0000-0000-0000-000000000003');
  m := public.admin_metrics(v_today - 30, v_today);
  assert (m -> 'plans')::text = (m0 -> 'plans')::text, 'plans igual ao de antes do bloqueio';
  raise notice 'OK 4: desbloquear volta';

  perform public._t_as(null);
  raise notice 'PAINEL_INADIMPLENTES: ALL PASS';
end;
$$;

rollback;
