-- Recriado em 2026-12-30 a partir de supabase_migrations.schema_migrations (versão 20261229150000),
-- aplicada em produção por outra sessão (automação do Instagram) sem o arquivo no repositório.

-- =====================================================================
-- Persona Fit — Fila do Instagram aceita vídeo (Reels + feed + story)
-- Spec: .specs/features/2026-11-28-instagram-autopost (IG-06)
--
-- Todo vídeo vira 2 linhas com o mesmo MP4: slot `reel` (Reels, que também
-- aparece no feed) e slot `story-reel` (story de vídeo). Assim os posts de
-- imagem do dia (feed, story-1, story-2) continuam saindo normalmente.
--
-- Idempotente.
-- =====================================================================

alter table public.instagram_posts
  drop constraint if exists instagram_posts_slot_check,
  drop constraint if exists instagram_posts_kind_check,
  drop constraint if exists instagram_posts_slot_kind;

alter table public.instagram_posts
  add constraint instagram_posts_slot_check
    check (slot in ('feed', 'story-1', 'story-2', 'reel', 'story-reel')),
  add constraint instagram_posts_kind_check
    check (kind in ('image', 'carousel', 'story', 'reel')),
  add constraint instagram_posts_slot_kind check (
    case slot
      when 'feed' then kind in ('image', 'carousel')
      when 'reel' then kind = 'reel'
      else kind = 'story'
    end
  );

-- O bucket nasceu só com JPEG até 8 MB.
update storage.buckets
   set allowed_mime_types = array['image/jpeg', 'video/mp4'],
       file_size_limit = 52428800 -- 50 MB
 where id = 'instagram';

-- Vídeo demora mais na Meta: o cron espera a resposta por até 150 s (antes, 60 s).
do $$
declare
  job record;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron')
     or not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise notice 'pg_cron/pg_net indisponíveis — agendamento do Instagram pulado (esperado em ambiente local).';
    return;
  end if;

  for job in select jobid from cron.job where jobname = 'nutrion-instagram-publish' loop
    perform cron.unschedule(job.jobid);
  end loop;

  perform cron.schedule(
    'nutrion-instagram-publish',
    '*/5 * * * *',
    $cmd$
    select net.http_post(
      url := 'https://lqmxspapqkwmvwsxkkeh.supabase.co/functions/v1/cron-instagram-publish',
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
    )
    where exists (
      select 1 from public.instagram_posts
       where status = 'pending' and scheduled_for <= now()
    );
    $cmd$
  );
end $$;
