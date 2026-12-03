-- =====================================================================
-- Teste dos jobs de lembrete de push (20261203200000_push_lembretes) — 2026-12-03
-- Cobre: os 5 jobs `nutrion-*` existem com o horário certo, chamam a function
-- certa com o X-Cron-Secret lido do Vault (nenhum segredo/JWT no comando),
-- timeout de 150s, e rodar a migration de novo não duplica job.
--
-- O stack local não habilita pg_cron/pg_net (a migration se pula sozinha), então
-- o teste habilita os dois DENTRO da transação e roda a migration de verdade.
-- Transacional + ROLLBACK: não agenda nada nem polui o banco. Rodar contra o LOCAL:
--   supabase start -x vector
--   docker cp supabase/migrations/20261203200000_push_lembretes.sql \
--     supabase_db_nutrion:/tmp/push_lembretes.sql
--   docker exec -i supabase_db_nutrion psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < supabase/tests/push_lembretes.test.sql
-- Saída esperada ao final: NOTICE "PUSH_LEMBRETES: ALL PASS".
-- =====================================================================
begin;

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Duas vezes: a segunda prova a idempotência (remove pelo nome e recria).
\i /tmp/push_lembretes.sql
\i /tmp/push_lembretes.sql

do $$
declare
  esperado text[][] := array[
    ['nutrion-streak-warning',      '0 21 * * *',  'cron-streak-warning'],
    ['nutrion-streak-celebrations', '0 22 * * *',  'cron-streak-celebrations'],
    ['nutrion-water-reminder',      '45 22 * * *', 'cron-water-reminder'],
    ['nutrion-daily-workout-check', '30 23 * * *', 'cron-daily-workout-check'],
    ['nutrion-protein-reminder',    '15 0 * * *',  'cron-protein-reminder']
  ];
  i int;
  v_count int;
  v_schedule text;
  v_command text;
  v_active boolean;
begin
  for i in 1 .. array_length(esperado, 1) loop
    select count(*) into v_count from cron.job where jobname = esperado[i][1];
    assert v_count = 1,
      format('%s: esperava 1 job (idempotente), achou %s', esperado[i][1], v_count);

    select schedule, command, active into v_schedule, v_command, v_active
      from cron.job where jobname = esperado[i][1];

    assert v_schedule = esperado[i][2],
      format('%s: horário %s, esperava %s', esperado[i][1], v_schedule, esperado[i][2]);
    assert v_active, format('%s: job inativo', esperado[i][1]);
    assert v_command like
      '%https://lqmxspapqkwmvwsxkkeh.supabase.co/functions/v1/' || esperado[i][3] || '''%',
      format('%s: URL da function errada', esperado[i][1]);
    assert v_command like '%''X-Cron-Secret''%',
      format('%s: sem header X-Cron-Secret', esperado[i][1]);
    assert v_command like '%vault.decrypted_secrets%' and v_command like '%''CRON_SECRET''%',
      format('%s: segredo não vem do Vault', esperado[i][1]);
    assert v_command like '%timeout_milliseconds := 150000%',
      format('%s: timeout diferente de 150s', esperado[i][1]);
    -- Nada de segredo em texto puro (o defeito dos `cron-*` manuais do 1.28.3).
    assert v_command not ilike '%authorization%' and v_command not like '%eyJ%'
      and v_command not ilike '%service_role%',
      format('%s: comando carrega credencial em texto puro', esperado[i][1]);
  end loop;

  -- A migration só mexe nos 5 lembretes.
  select count(*) into v_count from cron.job;
  assert v_count = 5, format('esperava só os 5 jobs de lembrete, achou %s', v_count);

  raise notice 'PUSH_LEMBRETES: ALL PASS';
end $$;

rollback;
