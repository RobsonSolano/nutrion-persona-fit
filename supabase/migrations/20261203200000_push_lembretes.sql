-- =====================================================================
-- Persona Fit — Lembretes de push voltam a chegar (água, proteína,
-- sequência, treino)
--
-- DIAGNÓSTICO (2026-12-03): os jobs `nutrion-*` de 20261001000000 estão
-- certos no formato (URL do projeto, Content-Type, X-Cron-Secret lido do
-- Vault, nada no repositório), mas as 5 functions tinham `verify_jwt` ligado.
-- O pg_cron não manda JWT, então o gateway respondia 401 antes da function e
-- nenhum lembrete saiu desde outubro (o pg_cron marca "succeeded" porque só
-- enfileira a requisição). A correção de fundo é o `verify_jwt = false` no
-- supabase/config.toml + redeploy das 5 functions; a checagem do
-- X-Cron-Secret continua dentro de cada uma (403 sem o segredo).
--
-- O QUE ESTA MIGRATION MUDA: recria os 5 jobs com timeout de 150s em vez de
-- 5s. O lote percorre todos os usuários com token, um por vez (Groq + Expo,
-- 1 a 3s cada, mais 100ms de pausa — o de inatividade leva ~3s por usuário);
-- com 5s o pg_net desistia da requisição no meio do lote. 150s é o teto de
-- duração de uma edge function (26 usuários com token hoje ≈ 80s). Nome, horário,
-- URL e headers ficam iguais aos de 20261001000000.
--
-- POR QUE NÃO HÁ LIMPEZA DE DADOS (conferido em produção, só leitura, em
-- 2026-12-03): não existe fila de push. Cada cron calcula na hora quem está
-- elegível HOJE (refeições, água e treinos do dia), o pg_cron não reexecuta
-- horários perdidos e o pg_net não repete requisição que deu 401. Os 401
-- dos últimos dois meses não deixaram nada pendente para sair de uma vez.
-- `push_history` (613 linhas) é a MEMÓRIA dos limites do `_shared/pushAi.ts`
-- (teto de 3 pushes em 24h, 30 min entre dois pushes, cooldown por tipo):
-- só as linhas `sent` contam, e as `skipped` não bloqueiam nada. Apagá-la
-- não evitaria rajada, faria o contrário: quem recebeu o lembrete de
-- inatividade hoje às 9h ficaria livre para mais 3 à noite. Por isso ela
-- fica intacta, e `push_preferences` está vazia (ninguém desligou nada).
--
-- Primeiro dia depois do deploy = um dia normal: no máximo 3 pushes por
-- usuário em 24h (os 5 jobs ficam a 45 min um do outro, das 18h às 21h15 de
-- Brasília; quem já atingiu o teto recebe `skipped/rate_limit`).
--
-- Fora daqui (backlog): `cron-inactivity-reminders` e
-- `inactivity-reminders-daily` chamam a mesma function às 12:00 UTC e um dos
-- dois dá 403. Não dá para ver qual pelo REST (schema `cron` não é exposto),
-- e o que funciona é o único lembrete que chega hoje — não mexer às cegas.
--
-- Idempotente: remove cada job pelo nome antes de recriar.
-- =====================================================================

do $$
declare
  projeto_url text := 'https://lqmxspapqkwmvwsxkkeh.supabase.co';
  job record;
  agendamentos text[][] := array[
    ['nutrion-streak-warning',      '0 21 * * *',  'cron-streak-warning'],
    ['nutrion-streak-celebrations', '0 22 * * *',  'cron-streak-celebrations'],
    ['nutrion-water-reminder',      '45 22 * * *', 'cron-water-reminder'],
    ['nutrion-daily-workout-check', '30 23 * * *', 'cron-daily-workout-check'],
    ['nutrion-protein-reminder',    '15 0 * * *',  'cron-protein-reminder']
  ];
  i int;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron')
     or not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise notice 'pg_cron/pg_net indisponíveis — agendamento dos lembretes pulado (esperado em ambiente local).';
    return;
  end if;

  for i in 1 .. array_length(agendamentos, 1) loop
    for job in select jobid from cron.job where jobname = agendamentos[i][1] loop
      perform cron.unschedule(job.jobid);
    end loop;

    perform cron.schedule(
      agendamentos[i][1],
      agendamentos[i][2],
      format(
        $cmd$
        select net.http_post(
          url := %L,
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'X-Cron-Secret', (
              select decrypted_secret
                from vault.decrypted_secrets
               where name = 'CRON_SECRET'
               limit 1
            )
          ),
          body := '{}'::jsonb,
          timeout_milliseconds := 150000
        );
        $cmd$,
        projeto_url || '/functions/v1/' || agendamentos[i][3]
      )
    );
  end loop;
end $$;
