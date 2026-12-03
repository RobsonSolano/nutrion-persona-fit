-- =====================================================================
-- Teste do bloqueio por falta de pagamento ([BLQ]-01..05, my_access_gate) — 2026-12-03
--
-- Transacional + ROLLBACK: não polui o banco. Rodar contra o LOCAL:
--   supabase start
--   docker exec -i supabase_db_nutrion psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < supabase/tests/access_blocks.test.sql
-- Saída esperada ao final: NOTICE "ACCESS_BLOCKS: ALL PASS".
-- =====================================================================
begin;
set local session_replication_role = replica;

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

-- a0 = admin. a1 = professor premium pago por fora. a2, a3 = alunos dele.
-- a4 = professor de outro time. a5 = aluno do a4. a6 = usuário comum.
insert into auth.users (id, email) values
  ('b10cb10c-0000-0000-0000-000000000000', 'admin@bloqueio-teste.local'),
  ('b10cb10c-0000-0000-0000-000000000001', 'prof@bloqueio-teste.local'),
  ('b10cb10c-0000-0000-0000-000000000002', 'aluno1@bloqueio-teste.local'),
  ('b10cb10c-0000-0000-0000-000000000003', 'aluno2@bloqueio-teste.local'),
  ('b10cb10c-0000-0000-0000-000000000004', 'outroprof@bloqueio-teste.local'),
  ('b10cb10c-0000-0000-0000-000000000005', 'outroaluno@bloqueio-teste.local'),
  ('b10cb10c-0000-0000-0000-000000000006', 'comum@bloqueio-teste.local');

insert into public.admin_users (id, full_name) values
  ('b10cb10c-0000-0000-0000-000000000000', 'Admin');

insert into public.profiles (id, role, coach_id, user_number, full_name) values
  ('b10cb10c-0000-0000-0000-000000000001', 'professor', null, 9801, 'Prof Atrasado'),
  ('b10cb10c-0000-0000-0000-000000000002', 'aluno', 'b10cb10c-0000-0000-0000-000000000001', 9802, 'Aluno 1'),
  ('b10cb10c-0000-0000-0000-000000000003', 'aluno', 'b10cb10c-0000-0000-0000-000000000001', 9803, 'Aluno 2'),
  ('b10cb10c-0000-0000-0000-000000000004', 'professor', null, 9804, 'Outro Prof'),
  ('b10cb10c-0000-0000-0000-000000000005', 'aluno', 'b10cb10c-0000-0000-0000-000000000004', 9805, 'Outro Aluno'),
  ('b10cb10c-0000-0000-0000-000000000006', 'comum', null, 9806, 'Comum');

insert into public.subscriptions (user_id, tier, source, status, period_end, monthly_amount,
                                  external_since, external_recurring, external_billing_day) values
  ('b10cb10c-0000-0000-0000-000000000001','premium','external','active', null, 29.00, current_date - 120, true, 25),
  ('b10cb10c-0000-0000-0000-000000000004','premium','external','active', null, 29.00, current_date - 120, true, 25);

set local session_replication_role = origin;

-- Helper: chama a função como o usuário dado e devolve o resultado em texto.
create function public._t_block_of(p_uid text)
returns text language plpgsql as $$
declare v text;
begin
  perform public._t_as(p_uid);
  v := public.my_access_gate();
  perform public._t_as(null);
  return v;
end;
$$;

create function public._t_suspended(p_uid text)
returns boolean language plpgsql as $$
declare v boolean;
begin
  perform public._t_as(p_uid);
  v := public.check_and_sync_my_suspension();
  perform public._t_as(null);
  return v;
end;
$$;

do $$
declare
  r json;
  n int;
begin
  -- 1. Sem bloqueio: ninguém bloqueado nem suspenso.
  assert public._t_block_of('b10cb10c-0000-0000-0000-000000000001') is null, 'prof livre';
  assert public._t_block_of('b10cb10c-0000-0000-0000-000000000002') is null, 'aluno livre';
  assert public._t_block_of('b10cb10c-0000-0000-0000-000000000006') is null, 'comum livre';
  assert public._t_block_of(null) is null, 'anônimo livre';
  assert public._t_suspended('b10cb10c-0000-0000-0000-000000000002') = false, 'aluno não suspenso';
  raise notice 'OK 1: sem bloqueio';

  -- 2. Só admin bloqueia/desbloqueia/consulta.
  perform public._t_as('b10cb10c-0000-0000-0000-000000000006');
  assert public._t_err($q$select public.admin_block_access('b10cb10c-0000-0000-0000-000000000001', 'x')$q$)
    = 'forbidden', 'comum não bloqueia';
  assert public._t_err($q$select public.admin_unblock_access('b10cb10c-0000-0000-0000-000000000001')$q$)
    = 'forbidden', 'comum não desbloqueia';
  assert public._t_err($q$select public.admin_access_block('b10cb10c-0000-0000-0000-000000000001')$q$)
    = 'forbidden', 'comum não consulta';
  perform public._t_as('b10cb10c-0000-0000-0000-000000000001');
  assert public._t_err($q$select public.admin_unblock_access('b10cb10c-0000-0000-0000-000000000001')$q$)
    = 'forbidden', 'professor não se desbloqueia';
  perform public._t_as(null);
  raise notice 'OK 2: RPCs admin protegidas';

  -- 3. Admin bloqueia o professor: ele = payment, alunos dele = coach, resto livre.
  perform public._t_as('b10cb10c-0000-0000-0000-000000000000');
  assert public.admin_access_block('b10cb10c-0000-0000-0000-000000000001') is null, 'consulta antes = null';
  r := public.admin_block_access('b10cb10c-0000-0000-0000-000000000001', '  25/10 e 25/11 em aberto ');
  assert r ->> 'note' = '25/10 e 25/11 em aberto', 'nota aparada';
  assert r ->> 'blocked_at' is not null, 'data do bloqueio';
  assert public.admin_access_block('b10cb10c-0000-0000-0000-000000000001') ->> 'note' = '25/10 e 25/11 em aberto', 'consulta depois';
  -- idempotente: bloquear de novo não duplica nem erra
  perform public.admin_block_access('b10cb10c-0000-0000-0000-000000000001', null);
  select count(*) into n from public.access_blocks where user_id = 'b10cb10c-0000-0000-0000-000000000001';
  assert n = 1, 'bloqueio idempotente';
  assert public._t_err($q$select public.admin_block_access('b10cb10c-0000-0000-9999-000000000001', null)$q$)
    = 'user_not_found', 'usuário inexistente';
  perform public._t_as(null);

  assert public._t_block_of('b10cb10c-0000-0000-0000-000000000001') = 'payment', 'prof bloqueado';
  assert public._t_block_of('b10cb10c-0000-0000-0000-000000000002') = 'coach', 'aluno 1 bloqueado pelo prof';
  assert public._t_block_of('b10cb10c-0000-0000-0000-000000000003') = 'coach', 'aluno 2 bloqueado pelo prof';
  assert public._t_block_of('b10cb10c-0000-0000-0000-000000000004') is null, 'outro prof livre';
  assert public._t_block_of('b10cb10c-0000-0000-0000-000000000005') is null, 'outro aluno livre';
  assert public._t_block_of('b10cb10c-0000-0000-0000-000000000006') is null, 'comum livre';
  raise notice 'OK 3: bloqueio do professor alcança só os alunos dele';

  -- 4. Compat com JS antigo: aluno de prof bloqueado aparece suspenso, sem gravar suspended_at.
  assert public._t_suspended('b10cb10c-0000-0000-0000-000000000002') = true, 'aluno suspenso p/ app antigo';
  assert public._t_suspended('b10cb10c-0000-0000-0000-000000000005') = false, 'outro aluno segue livre';
  select count(*) into n from public.profiles
   where coach_id = 'b10cb10c-0000-0000-0000-000000000001' and suspended_at is not null;
  assert n = 0, 'nenhum suspended_at gravado';
  raise notice 'OK 4: compat com a suspensão do app antigo';

  -- 5. Desbloquear devolve tudo como estava.
  perform public._t_as('b10cb10c-0000-0000-0000-000000000000');
  perform public.admin_unblock_access('b10cb10c-0000-0000-0000-000000000001');
  assert public.admin_access_block('b10cb10c-0000-0000-0000-000000000001') is null, 'consulta após desbloqueio = null';
  -- desbloquear quem não está bloqueado não erra
  perform public.admin_unblock_access('b10cb10c-0000-0000-0000-000000000006');
  perform public._t_as(null);
  assert public._t_block_of('b10cb10c-0000-0000-0000-000000000001') is null, 'prof liberado';
  assert public._t_block_of('b10cb10c-0000-0000-0000-000000000002') is null, 'aluno liberado';
  assert public._t_suspended('b10cb10c-0000-0000-0000-000000000002') = false, 'aluno não suspenso';
  select count(*) into n from public.profiles where coach_id = 'b10cb10c-0000-0000-0000-000000000001';
  assert n = 2, 'alunos seguem vinculados';
  assert (select tier from public.subscriptions where user_id = 'b10cb10c-0000-0000-0000-000000000001') = 'premium',
    'assinatura intacta';
  raise notice 'OK 5: desbloqueio sem perda';
end;
$$;

-- 6. RLS: usuário comum não lê nem escreve access_blocks.
select public._t_as('b10cb10c-0000-0000-0000-000000000000');
select public.admin_block_access('b10cb10c-0000-0000-0000-000000000001', null);
select public._t_as('b10cb10c-0000-0000-0000-000000000001');
set local role authenticated;
do $$
declare n int;
begin
  begin
    select count(*) into n from public.access_blocks;
    assert n = 0, 'bloqueado não enxerga a própria linha';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.access_blocks where user_id = 'b10cb10c-0000-0000-0000-000000000001';
    get diagnostics n = row_count;
    assert n = 0, 'delete não remove nada';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.access_blocks (user_id) values ('b10cb10c-0000-0000-0000-000000000006');
    assert false, 'insert deveria falhar';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;
do $$
begin
  -- Função interna não é exposta ao app (checa o privilégio sem executar).
  assert not has_function_privilege('authenticated', 'public._access_block(uuid)', 'execute'),
    '_access_block é interna';
  assert not has_function_privilege('anon', 'public.my_access_gate()', 'execute'), 'anon sem gate';
  assert has_function_privilege('authenticated', 'public.my_access_gate()', 'execute'), 'app chama o gate';
  assert exists (select 1 from public.access_blocks where user_id = 'b10cb10c-0000-0000-0000-000000000001'),
    'bloqueio segue de pé';
  raise notice 'OK 6: RLS fechada';
  raise notice 'ACCESS_BLOCKS: ALL PASS';
end;
$$;

rollback;
