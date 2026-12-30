-- =====================================================================
-- Persona Fit — Desafios, Fase 2 (recorte): capa por foto (T19, 2026-12-22)
--
-- Bucket privado challenge-media e policies, coluna challenges.media_purged_at,
-- RPC set_challenge_cover, cover_path em challenge_detail e my_challenges,
-- RPCs da limpeza do fim do desafio (só service_role) e o job diário (DS-21, DS-29).
--
-- Nada aqui apaga de storage.objects: a limpeza é pela API do Storage, na edge
-- function cron-challenge-media-cleanup.
--
-- Idempotente.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Coluna e bucket
-- ---------------------------------------------------------------------
alter table public.challenges
  add column if not exists media_purged_at timestamptz;

comment on column public.challenges.media_purged_at is
  'Quando a limpeza do fim do desafio apagou as fotos do storage. Nula até lá.';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('challenge-media', 'challenge-media', false, 512000, array['image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = 512000,
      allowed_mime_types = array['image/webp'];

-- ---------------------------------------------------------------------
-- 2. Helpers das policies
-- Caminhos: <challenge_id>/cover.webp e <challenge_id>/<user_id>/<entry_id>.webp
-- O authenticated precisa de execute (a policy roda como ele); só respondem sobre quem chama.
-- ---------------------------------------------------------------------
create or replace function public._challenge_media_pode_ler(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  -- Confere o formato antes do cast: nome malformado é só "não", nunca erro.
  if p_name is null
     or p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/.' then
    return false;
  end if;
  v_id := split_part(p_name, '/', 1)::uuid;

  -- Membro ativo lê a pasta toda; quem está pendente, só a capa.
  return coalesce(public.is_admin(auth.uid()), false)
    or public.is_challenge_member(v_id)
    or (p_name = v_id::text || '/cover.webp' and exists (
      select 1 from public.challenge_members m
       where m.challenge_id = v_id
         and m.user_id = auth.uid()
         and m.status = 'pending'
    ));
end;
$$;

create or replace function public._challenge_media_pode_gravar_capa(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if p_name is null
     or p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/cover\.webp$' then
    return false;
  end if;
  v_id := split_part(p_name, '/', 1)::uuid;

  return exists (
    select 1 from public.challenges c
     where c.id = v_id
       and c.owner_id = auth.uid()
       and c.media_purged_at is null
       and public._challenge_estado(c.starts_on, c.ends_on, c.timezone) <> 'encerrado'
  );
end;
$$;

revoke all on function
  public._challenge_media_pode_ler(text),
  public._challenge_media_pode_gravar_capa(text)
  from public, anon;
grant execute on function
  public._challenge_media_pode_ler(text),
  public._challenge_media_pode_gravar_capa(text)
  to authenticated;

-- ---------------------------------------------------------------------
-- 3. Policies em storage.objects
-- ---------------------------------------------------------------------
drop policy if exists "challenge_media_select" on storage.objects;
create policy "challenge_media_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'challenge-media' and public._challenge_media_pode_ler(name));

drop policy if exists "challenge_media_insert_capa" on storage.objects;
create policy "challenge_media_insert_capa" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'challenge-media' and public._challenge_media_pode_gravar_capa(name));

drop policy if exists "challenge_media_update_capa" on storage.objects;
create policy "challenge_media_update_capa" on storage.objects
  for update to authenticated
  using (bucket_id = 'challenge-media' and public._challenge_media_pode_gravar_capa(name))
  with check (bucket_id = 'challenge-media' and public._challenge_media_pode_gravar_capa(name));

drop policy if exists "challenge_media_delete_capa" on storage.objects;
create policy "challenge_media_delete_capa" on storage.objects
  for delete to authenticated
  using (bucket_id = 'challenge-media' and public._challenge_media_pode_gravar_capa(name));

-- ---------------------------------------------------------------------
-- 4. set_challenge_cover: true depois do upload, false volta à capa pronta
-- ---------------------------------------------------------------------
create or replace function public.set_challenge_cover(p_challenge_id uuid, p_tem_foto boolean)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c public.challenges;
  v_path text;
begin
  perform public._desafio_dono(p_challenge_id);
  if p_tem_foto is null then
    raise exception 'desafio_config_invalida';
  end if;

  -- Trava a linha: a limpeza não pode marcar o desafio no meio da gravação.
  select * into v_c from public.challenges c where c.id = p_challenge_id for update;
  if v_c.media_purged_at is not null
     or public._challenge_estado(v_c.starts_on, v_c.ends_on, v_c.timezone) = 'encerrado' then
    raise exception 'desafio_encerrado';
  end if;

  if p_tem_foto then
    v_path := p_challenge_id::text || '/cover.webp';
    if not exists (
         select 1 from storage.objects o
          where o.bucket_id = 'challenge-media' and o.name = v_path) then
      raise exception 'desafio_capa_sem_arquivo';
    end if;
  end if;

  update public.challenges set cover_path = v_path where id = p_challenge_id;
  return v_path;
end;
$$;

revoke all on function public.set_challenge_cover(uuid, boolean) from public, anon;
grant execute on function public.set_challenge_cover(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 5. challenge_detail e my_challenges com cover_path
--    Corpos copiados da 20261220140000 e da 20261221120000; só acrescentam o campo.
-- ---------------------------------------------------------------------
create or replace function public.challenge_detail(p_challenge_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_c public.challenges;
  v_m public.challenge_members;
  v_owner_name text;
  v_ativos int;
  v_pend int := 0;
  v_regras jsonb;
  v_estado text;
  v_joined date;
begin
  select * into v_m from public.challenge_members m
   where m.challenge_id = p_challenge_id and m.user_id = auth.uid() and m.status = 'active';
  if not found then
    raise exception 'desafio_nao_encontrado'; -- também para pendente: não revela se existe
  end if;

  select * into v_c from public.challenges c where c.id = p_challenge_id;
  select p.full_name into v_owner_name from public.profiles p where p.id = v_c.owner_id;
  select count(*)::int into v_ativos
    from public.challenge_members a where a.challenge_id = p_challenge_id and a.status = 'active';
  if v_m.role = 'owner' then
    select count(*)::int into v_pend
      from public.challenge_members q where q.challenge_id = p_challenge_id and q.status = 'pending';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('activity_key', r.activity_key, 'label', t.label, 'points', r.points)
                            order by t.sort), '[]'::jsonb)
    into v_regras
    from public.challenge_activity_rules r
    join public.activity_types t on t.key = r.activity_key
   where r.challenge_id = p_challenge_id;

  v_estado := public._challenge_estado(v_c.starts_on, v_c.ends_on, v_c.timezone);
  v_joined := (coalesce(v_m.decided_at, v_c.created_at) at time zone v_c.timezone)::date;

  return jsonb_build_object(
    'id', v_c.id, 'name', v_c.name, 'description', v_c.description, 'cover_preset', v_c.cover_preset,
    'cover_path', v_c.cover_path,
    'owner_id', v_c.owner_id, 'owner_name', v_owner_name,
    'starts_on', v_c.starts_on, 'ends_on', v_c.ends_on, 'timezone', v_c.timezone,
    'today_local', (now() at time zone v_c.timezone)::date, 'estado', v_estado,
    'main_period', v_c.main_period, 'scoring_preset', v_c.scoring_preset,
    'points_per_entry', v_c.points_per_entry, 'points_per_time', v_c.points_per_time,
    'time_step_min', v_c.time_step_min, 'points_per_km', v_c.points_per_km,
    'points_per_100kcal', v_c.points_per_100kcal, 'daily_points_cap', v_c.daily_points_cap,
    'max_entries_per_day', v_c.max_entries_per_day, 'backlog_days', v_c.backlog_days,
    'allow_other', v_c.allow_other, 'max_members', v_c.max_members, 'members_count', v_ativos,
    'my_role', v_m.role, 'my_joined_on', v_joined,
    'invite_code', case when v_m.role = 'owner' then v_c.invite_code else null end,
    'pending_requests', v_pend, 'activity_rules', v_regras
  );
end;
$$;

revoke all on function public.challenge_detail(uuid) from public, anon;
grant execute on function public.challenge_detail(uuid) to authenticated;

drop function if exists public.my_challenges();

create function public.my_challenges()
returns table (
  challenge_id uuid, name text, cover_preset text, starts_on date, ends_on date, estado text,
  my_status text, my_role text, members_count int, my_rank int, pending_requests int,
  top_members jsonb, cover_path text
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  return query
  select x.challenge_id, x.name, x.cover_preset, x.starts_on, x.ends_on, x.estado,
         x.my_status, x.my_role, x.members_count,
         case
           when x.my_status <> 'active' then null::int
           when x.estado = 'andamento' then
             (select r.rank from public._challenge_ranking(x.challenge_id, 'day', null) r
               where r.user_id = auth.uid())
           when x.estado = 'encerrado' then
             (select r.rank from public._challenge_ranking(x.challenge_id, 'all', null) r
               where r.user_id = auth.uid())
           else null::int
         end as my_rank,
         x.pending_requests,
         case
           when x.my_status <> 'active' or x.estado = 'futuro' then '[]'::jsonb
           else coalesce((
             select jsonb_agg(jsonb_build_object('user_id', t.user_id, 'full_name', t.full_name,
                                                 'avatar_url', t.avatar_url, 'points', t.points) order by t.rank)
               from (
                 select r.rank, r.user_id, r.full_name, r.avatar_url, r.points
                   from public._challenge_ranking(x.challenge_id,
                          case when x.estado = 'encerrado' then 'all' else 'day' end, null) r
                  where r.rank <= 3 and r.points > 0
               ) t
           ), '[]'::jsonb)
         end as top_members,
         x.cover_path
    from (
      select c.id as challenge_id, c.name, c.cover_preset, c.cover_path, c.starts_on, c.ends_on,
             public._challenge_estado(c.starts_on, c.ends_on, c.timezone) as estado,
             m.status as my_status, m.role as my_role,
             (select count(*)::int from public.challenge_members a
               where a.challenge_id = c.id and a.status = 'active') as members_count,
             case when m.role = 'owner' and m.status = 'active' then
               (select count(*)::int from public.challenge_members q
                 where q.challenge_id = c.id and q.status = 'pending')
             else 0 end as pending_requests
        from public.challenge_members m
        join public.challenges c on c.id = m.challenge_id
       where m.user_id = auth.uid() and m.status in ('active', 'pending')
    ) x
   order by case x.estado when 'andamento' then 0 when 'futuro' then 1 else 2 end, x.starts_on desc, x.name;
end;
$$;

revoke all on function public.my_challenges() from public, anon;
grant execute on function public.my_challenges() to authenticated;

-- ---------------------------------------------------------------------
-- 6. Limpeza do fim do desafio (só service_role)
-- ---------------------------------------------------------------------
create or replace function public.challenge_media_pendentes(p_limit int default 20)
returns table (challenge_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select c.id
    from public.challenges c
   where c.media_purged_at is null
     and c.ends_on < (now() at time zone c.timezone)::date
   order by c.ends_on, c.created_at, c.id
   limit least(greatest(coalesce(p_limit, 20), 1), 500);
$$;

-- Chamada só depois que os arquivos saíram do storage. Repetir não muda nada.
create or replace function public.challenge_media_marcar_limpo(p_challenge_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.challenge_entries e
     set photo_path = null, photo_status = 'none'
   where e.challenge_id = p_challenge_id and e.photo_path is not null;

  update public.challenges c
     set cover_path = null, media_purged_at = now()
   where c.id = p_challenge_id and c.media_purged_at is null;
end;
$$;

revoke all on function
  public.challenge_media_pendentes(int),
  public.challenge_media_marcar_limpo(uuid)
  from public, anon, authenticated;
grant execute on function
  public.challenge_media_pendentes(int),
  public.challenge_media_marcar_limpo(uuid)
  to service_role;

-- ---------------------------------------------------------------------
-- 7. Agendamento diário (03:15 UTC), segredo lido do Vault em tempo de execução
-- ---------------------------------------------------------------------
do $$
declare
  job record;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron')
     or not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise notice 'pg_cron/pg_net indisponíveis — agendamento da limpeza de mídia pulado (esperado em ambiente local).';
    return;
  end if;

  for job in
    select jobid from cron.job where jobname = 'nutrion-challenge-media-cleanup'
  loop
    perform cron.unschedule(job.jobid);
  end loop;

  perform cron.schedule(
    'nutrion-challenge-media-cleanup',
    '15 3 * * *',
    $cmd$
    select net.http_post(
      url := 'https://lqmxspapqkwmvwsxkkeh.supabase.co/functions/v1/cron-challenge-media-cleanup',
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
      timeout_milliseconds := 60000
    );
    $cmd$
  );
end $$;
