-- =====================================================================
-- Teste de store_upsert_subscription (precedência loja x plano manual, 2026-12-03)
-- Backlog: "Webhook do RevenueCat pode sobrescrever plano manual ativo".
--
-- Transacional + ROLLBACK: não polui o banco. Rodar contra o LOCAL:
--   docker exec -i supabase_db_nutrion psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < supabase/tests/subscription_precedencia.test.sql
-- Saída esperada ao final: NOTICE "SUBSCRIPTION_PRECEDENCIA: ALL PASS".
--
-- Dados do teste: prefixo de UUID b111ce00-...
-- Seeding com session_replication_role = replica (pula triggers de
-- profiles e a FK para auth.users), como em resolve_entitlement.test.sql.
-- =====================================================================
begin;
set local session_replication_role = replica;

insert into public.profiles (id, role, coach_id, user_number) values
  ('b111ce00-0000-0000-0000-000000000001','comum',     null, 9101), -- parceria sem fim + EXPIRATION
  ('b111ce00-0000-0000-0000-000000000002','comum',     null, 9102), -- pago por fora vigente + cancelada vencida
  ('b111ce00-0000-0000-0000-000000000003','professor', null, 9103), -- parceria premium + compra pro (tier menor)
  ('b111ce00-0000-0000-0000-000000000004','comum',     null, 9104), -- parceria pro + compra pro ativa
  ('b111ce00-0000-0000-0000-000000000005','comum',     null, 9105), -- loja ativa + EXPIRATION
  ('b111ce00-0000-0000-0000-000000000006','comum',     null, 9106), -- sem linha + compra
  ('b111ce00-0000-0000-0000-000000000007','comum',     null, 9107), -- parceria vencida + EXPIRATION
  ('b111ce00-0000-0000-0000-000000000008','comum',     null, 9108), -- trial de servidor consumido + compra
  ('b111ce00-0000-0000-0000-000000000009','comum',     null, 9109), -- pago por fora vigente + RENEWAL atrasado (vencido)
  ('b111ce00-0000-0000-0000-000000000010','comum',     null, 9110); -- pago por fora vencido + compra

insert into public.subscriptions
  (user_id, tier, source, status, trial_end, period_end, note, monthly_amount, trial_consumed) values
  ('b111ce00-0000-0000-0000-000000000001','premium','partner',     'active',   null, null,                       'parceria', null, false),
  ('b111ce00-0000-0000-0000-000000000002','pro',    'external',    'active',   null, now() + interval '10 days', null,       39.90, false),
  ('b111ce00-0000-0000-0000-000000000003','premium','partner',     'active',   null, null,                       null,       null, false),
  ('b111ce00-0000-0000-0000-000000000004','pro',    'partner',     'active',   null, now() + interval '3 days',  'parceria', null, false),
  ('b111ce00-0000-0000-0000-000000000005','pro',    'store_play',  'active',   null, now() + interval '20 days', null,       null, false),
  ('b111ce00-0000-0000-0000-000000000007','premium','partner',     'active',   null, now() - interval '1 day',   null,       null, false),
  ('b111ce00-0000-0000-0000-000000000008','pro',    'server_trial','in_trial', now() - interval '1 day', null,  null,       null, true),
  ('b111ce00-0000-0000-0000-000000000009','pro',    'external',    'active',   null, null,                       null,       29.90, false),
  ('b111ce00-0000-0000-0000-000000000010','pro',    'external',    'active',   null, now() - interval '2 days',  null,       29.90, false);

set local session_replication_role = origin;

do $$
declare
  r text;
  s record;
  e json;
  v_err text;
begin
  -- 1. Manual ativo + EXPIRATION da loja: mantém a parceria.
  r := public.store_upsert_subscription('b111ce00-0000-0000-0000-000000000001', 'store_play', 'free', 'expired', now() - interval '5 days');
  assert r = 'kept_manual', format('1: esperado kept_manual, veio %s', r);
  select * into s from public.subscriptions where user_id = 'b111ce00-0000-0000-0000-000000000001';
  assert s.source = 'partner' and s.tier = 'premium' and s.status = 'active' and s.period_end is null,
    format('1: linha mudou: %s/%s/%s/%s', s.source, s.tier, s.status, s.period_end);
  e := public._resolve_entitlement('b111ce00-0000-0000-0000-000000000001');
  assert e ->> 'tier' = 'premium' and e ->> 'manual' = 'partner', format('1: entitlement %s', e);

  -- 2. Pago por fora vigente + cancelada já vencida: mantém o pago por fora.
  r := public.store_upsert_subscription('b111ce00-0000-0000-0000-000000000002', 'store_apple', 'pro', 'canceled', now() - interval '1 hour');
  assert r = 'kept_manual', format('2: esperado kept_manual, veio %s', r);
  select * into s from public.subscriptions where user_id = 'b111ce00-0000-0000-0000-000000000002';
  assert s.source = 'external' and s.monthly_amount = 39.90, format('2: linha mudou: %s/%s', s.source, s.monthly_amount);

  -- 3. Parceria premium + compra pro na loja (tier menor): mantém a parceria.
  r := public.store_upsert_subscription('b111ce00-0000-0000-0000-000000000003', 'store_play', 'pro', 'active', now() + interval '30 days');
  assert r = 'kept_manual', format('3: esperado kept_manual, veio %s', r);
  select * into s from public.subscriptions where user_id = 'b111ce00-0000-0000-0000-000000000003';
  assert s.source = 'partner' and s.tier = 'premium', format('3: linha mudou: %s/%s', s.source, s.tier);

  -- 4. Parceria pro + compra pro ativa (mesmo tier): a loja assume (quem paga não fica sem o plano).
  r := public.store_upsert_subscription('b111ce00-0000-0000-0000-000000000004', 'store_play', 'pro', 'active', now() + interval '30 days');
  assert r = 'applied', format('4: esperado applied, veio %s', r);
  select * into s from public.subscriptions where user_id = 'b111ce00-0000-0000-0000-000000000004';
  assert s.source = 'store_play' and s.tier = 'pro' and s.status = 'active',
    format('4: esperado loja, veio %s/%s/%s', s.source, s.tier, s.status);
  e := public._resolve_entitlement('b111ce00-0000-0000-0000-000000000004');
  assert (e ->> 'store_active')::boolean and e ->> 'tier' = 'pro', format('4: entitlement %s', e);

  -- 5. Loja normal: ativa + EXPIRATION → atualiza para free/expired.
  r := public.store_upsert_subscription('b111ce00-0000-0000-0000-000000000005', 'store_play', 'free', 'expired', now() - interval '1 minute');
  assert r = 'applied', format('5: esperado applied, veio %s', r);
  select * into s from public.subscriptions where user_id = 'b111ce00-0000-0000-0000-000000000005';
  assert s.source = 'store_play' and s.tier = 'free' and s.status = 'expired', format('5: %s/%s/%s', s.source, s.tier, s.status);

  -- 6. Loja normal: sem linha + INITIAL_PURCHASE → cria a linha.
  r := public.store_upsert_subscription('b111ce00-0000-0000-0000-000000000006', 'store_apple', 'premium', 'in_trial', now() + interval '7 days');
  assert r = 'applied', format('6: esperado applied, veio %s', r);
  select * into s from public.subscriptions where user_id = 'b111ce00-0000-0000-0000-000000000006';
  assert s.source = 'store_apple' and s.tier = 'premium' and s.status = 'in_trial'
         and s.rc_app_user_id = 'b111ce00-0000-0000-0000-000000000006',
    format('6: %s/%s/%s/%s', s.source, s.tier, s.status, s.rc_app_user_id);

  -- 7. Manual expirado + EXPIRATION da loja: a loja assume.
  r := public.store_upsert_subscription('b111ce00-0000-0000-0000-000000000007', 'store_play', 'free', 'expired', now() - interval '1 hour');
  assert r = 'applied', format('7: esperado applied, veio %s', r);
  select * into s from public.subscriptions where user_id = 'b111ce00-0000-0000-0000-000000000007';
  assert s.source = 'store_play' and s.tier = 'free' and s.status = 'expired', format('7: %s/%s/%s', s.source, s.tier, s.status);

  -- 8. Não toca trial_consumed nem trial_end (anti-abuso do trial de servidor).
  r := public.store_upsert_subscription('b111ce00-0000-0000-0000-000000000008', 'store_play', 'pro', 'active', now() + interval '30 days');
  assert r = 'applied', format('8: esperado applied, veio %s', r);
  select * into s from public.subscriptions where user_id = 'b111ce00-0000-0000-0000-000000000008';
  assert s.trial_consumed and s.trial_end is not null and s.source = 'store_play',
    format('8: trial_consumed=%s trial_end=%s source=%s', s.trial_consumed, s.trial_end, s.source);

  -- 9. Pago por fora sem fim + RENEWAL atrasado com validade já vencida: mantém o manual.
  r := public.store_upsert_subscription('b111ce00-0000-0000-0000-000000000009', 'store_play', 'elite', 'active', now() - interval '3 days');
  assert r = 'kept_manual', format('9: esperado kept_manual, veio %s', r);

  -- 10. Pago por fora vencido + compra ativa: a loja assume.
  r := public.store_upsert_subscription('b111ce00-0000-0000-0000-000000000010', 'store_play', 'pro', 'active', now() + interval '30 days');
  assert r = 'applied', format('10: esperado applied, veio %s', r);

  -- 11. Origem inválida é recusada.
  begin
    perform public.store_upsert_subscription('b111ce00-0000-0000-0000-000000000005', 'partner', 'pro', 'active', null);
    v_err := null;
  exception when others then
    v_err := sqlstate || ':' || sqlerrm;
  end;
  assert v_err = '22023:invalid_source', format('11: esperado 22023:invalid_source, veio %s', v_err);

  -- 12. Só o servidor chama (webhook com service_role).
  assert not has_function_privilege('anon', 'public.store_upsert_subscription(uuid, text, text, text, timestamptz)', 'execute'),
    '12: anon não pode executar';
  assert not has_function_privilege('authenticated', 'public.store_upsert_subscription(uuid, text, text, text, timestamptz)', 'execute'),
    '12: authenticated não pode executar';
  assert has_function_privilege('service_role', 'public.store_upsert_subscription(uuid, text, text, text, timestamptz)', 'execute'),
    '12: service_role precisa executar';

  raise notice 'SUBSCRIPTION_PRECEDENCIA: ALL PASS';
end $$;

rollback;
