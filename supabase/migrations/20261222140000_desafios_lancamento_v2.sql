-- =====================================================================
-- Persona Fit — Desafios, Fase 1.5: lançamento com foto e várias atividades (T24, 2026-12-22)
--
-- challenge_entries vira o lançamento (início, tempo total, foto), nasce
-- challenge_entry_activities, os lançamentos existentes são migrados (1 atividade cada,
-- mesmos pontos), policies do storage da foto do lançamento e RPC add_challenge_checkin
-- (DS-60, DS-64, DS-65, DS-67).
--
-- ATENÇÃO: aplicar junto com a migration da compatibilidade do app antigo (T27).
-- Sozinha, o feed, o ranking e os favoritos antigos ficam incoerentes com os dados migrados.
--
-- Nada aqui grava nem apaga em storage.objects. Idempotente.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. challenge_entries vira o lançamento
-- started_at/total_minutes aceitam nulo: só linha antiga ainda não migrada.
-- As colunas por atividade ficam nulas e obsoletas (saem numa migration futura).
-- ---------------------------------------------------------------------
alter table public.challenge_entries
  add column if not exists started_at timestamptz;
alter table public.challenge_entries
  add column if not exists total_minutes int
    check (total_minutes is null or total_minutes between 1 and 600);

alter table public.challenge_entries alter column activity_key drop not null;
alter table public.challenge_entries alter column occurred_at drop not null;
alter table public.challenge_entries alter column duration_min drop not null;

create index if not exists challenge_entries_inicio_idx
  on public.challenge_entries (challenge_id, started_at desc, id desc);

-- occurred_at fica nulo em tudo depois da migração: o índice antigo só custaria escrita.
drop index if exists public.challenge_entries_feed_idx;

-- ---------------------------------------------------------------------
-- 2. Atividades do lançamento
-- ---------------------------------------------------------------------
create table if not exists public.challenge_entry_activities (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.challenge_entries (id) on delete cascade,
  challenge_id uuid not null references public.challenges (id) on delete cascade, -- cópia
  position int not null check (position between 0 and 4),
  activity_key text not null references public.activity_types (key),
  activity_label text check (activity_label is null or char_length(activity_label) <= 40),
  started_at timestamptz not null,
  duration_min int not null check (duration_min between 1 and 300),
  distance_m numeric check (distance_m is null or distance_m >= 0),
  calories int check (calories is null or calories between 0 and 2000),
  source text not null default 'manual' check (source in ('manual', 'workout_session', 'cardio_activity')),
  session_id uuid references public.workout_sessions (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (challenge_id, session_id),
  unique (entry_id, position)
);

create index if not exists challenge_entry_activities_session_idx
  on public.challenge_entry_activities (session_id) where session_id is not null;

alter table public.challenge_entry_activities enable row level security;

-- Escrita só por RPC security definer.
revoke all on public.challenge_entry_activities from anon, authenticated;
grant select on public.challenge_entry_activities to authenticated;

drop policy if exists "challenge_entry_activities_select" on public.challenge_entry_activities;
create policy "challenge_entry_activities_select" on public.challenge_entry_activities
  for select to authenticated
  using (public.is_challenge_member(challenge_id));

-- ---------------------------------------------------------------------
-- 3. Pontos do lançamento (DS-64), sem teto. Mesma regra de calcularPontosCheckin no app.
--    p_acts = [{activity_key, distance_m, calories}]; o kind vem do catálogo.
--    Por lançamento 1 vez; por atividade soma; por tempo usa o total; km e kcal somam
--    antes de arredondar. Com 1 atividade dá o mesmo valor de _challenge_entry_points.
-- ---------------------------------------------------------------------
create or replace function public._challenge_checkin_points(p_challenge_id uuid, p_total_min int, p_acts jsonb)
returns int
language sql
stable
set search_path = public
as $$
  select (
    c.points_per_entry
    + a.pontos_atividades
    + case when coalesce(c.time_step_min, 0) > 0
        then (greatest(coalesce(p_total_min, 0), 0) / c.time_step_min) * c.points_per_time else 0 end
    + floor(a.metros * c.points_per_km / 1000)
    + floor(a.kcal / 100) * c.points_per_100kcal
  )::int
  from public.challenges c
  cross join (
    select
      coalesce(sum(r.points), 0) as pontos_atividades,
      coalesce(sum(floor(greatest((x.item ->> 'distance_m')::numeric, 0)))
                 filter (where t.kind = 'dist'), 0) as metros,
      coalesce(sum(greatest((x.item ->> 'calories')::numeric, 0))
                 filter (where t.kind in ('dist', 'tempo')), 0) as kcal
    from jsonb_array_elements(coalesce(p_acts, '[]'::jsonb)) as x (item)
    left join public.activity_types t on t.key = x.item ->> 'activity_key'
    left join public.challenge_activity_rules r
      on r.challenge_id = p_challenge_id and r.activity_key = x.item ->> 'activity_key'
  ) a
  where c.id = p_challenge_id;
$$;

-- ---------------------------------------------------------------------
-- 4. Gravação do lançamento (interna). Valida tudo e grava lançamento + atividades na
--    mesma transação. p_uid é sempre o auth.uid() de quem chamou a RPC pública.
-- ---------------------------------------------------------------------
create or replace function public._challenge_gravar_lancamento(p_uid uuid, p jsonb, p_exigir_foto boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cid uuid;
  v_c public.challenges;
  v_m public.challenge_members;
  v_t public.activity_types;
  v_e public.challenge_entries;
  v_id uuid;
  v_checkin uuid;
  v_path text;
  v_title text;
  v_a jsonb;
  v_acts jsonb := '[]'::jsonb;
  v_qtd int;
  v_key text;
  v_label text;
  v_dur int;
  v_dist numeric;
  v_cal int;
  v_dv jsonb;
  v_total int;
  v_ini timestamptz;
  v_ini_a timestamptz;
  v_day date;
  v_hoje date;
  v_joined date;
  v_pts int;
  v_qtd_dia int;
  v_antes int;
  v_conta int;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'desafio_nao_encontrado';
  end if;

  -- Casts protegidos: lixo não vira erro do Postgres.
  begin
    v_cid := (p ->> 'challenge_id')::uuid;
  exception when others then
    raise exception 'desafio_nao_encontrado';
  end;
  begin
    v_id := (p ->> 'entry_id')::uuid;
  exception when others then
    v_id := null;
  end;
  begin
    v_checkin := (p ->> 'checkin_id')::uuid;
  exception when others then
    v_checkin := null;
  end;

  select * into v_m from public.challenge_members m
   where m.challenge_id = v_cid and m.user_id = p_uid and m.status = 'active';
  if not found then
    raise exception 'desafio_nao_encontrado';
  end if;

  -- Serializa por usuário+desafio: o limite diário não fura com toques duplos.
  perform pg_advisory_xact_lock(hashtextextended(p_uid::text || ':' || v_cid::text, 0));

  select * into v_c from public.challenges c where c.id = v_cid;
  v_hoje := (now() at time zone v_c.timezone)::date;

  if public._challenge_estado(v_c.starts_on, v_c.ends_on, v_c.timezone) <> 'andamento' then
    raise exception 'lancamento_fora_do_periodo';
  end if;

  -- Reenvio do mesmo lançamento: devolve o que já existe, sem gravar.
  if v_id is not null then
    select * into v_e from public.challenge_entries e where e.id = v_id;
    if found then
      if v_e.user_id <> p_uid or v_e.challenge_id <> v_cid then
        raise exception 'desafio_nao_encontrado';
      end if;
      return jsonb_build_object('entry_id', v_e.id, 'points_raw', v_e.points_raw,
                                'points_counted', v_e.points_raw, 'local_day', v_e.local_day);
    end if;
  end if;

  -- Foto: o caminho é montado aqui (pasta do próprio usuário) e o objeto precisa existir.
  if p_exigir_foto then
    v_path := v_cid::text || '/' || p_uid::text || '/' || v_id::text || '.webp';
    if v_id is null or not exists (
         select 1 from storage.objects o
          where o.bucket_id = 'challenge-media' and o.name = v_path) then
      raise exception 'lancamento_sem_foto';
    end if;
  end if;
  v_id := coalesce(v_id, gen_random_uuid());

  v_title := case when jsonb_typeof(p -> 'title') = 'string'
                  then nullif(btrim(p ->> 'title', E' \t\r\n'), '') else null end;
  if v_title is null then
    raise exception 'lancamento_sem_titulo';
  end if;
  if char_length(v_title) > 60 then
    raise exception 'lancamento_titulo_longo';
  end if;

  if coalesce(jsonb_typeof(p -> 'activities'), '') <> 'array' then
    raise exception 'lancamento_atividades_quantidade';
  end if;
  v_qtd := jsonb_array_length(p -> 'activities');
  if v_qtd < 1 or v_qtd > 5 then
    raise exception 'lancamento_atividades_quantidade';
  end if;

  for v_a in select x.item from jsonb_array_elements(p -> 'activities') with ordinality as x (item, n) order by x.n
  loop
    if jsonb_typeof(v_a) <> 'object' then
      raise exception 'lancamento_atividade_invalida';
    end if;

    v_key := case when jsonb_typeof(v_a -> 'activity_key') = 'string' then v_a ->> 'activity_key' else null end;
    select * into v_t from public.activity_types t where t.key = v_key and t.active;
    if not found then
      raise exception 'lancamento_atividade_invalida';
    end if;

    v_label := null;
    if v_t.key = 'outro' then
      if not v_c.allow_other then
        raise exception 'lancamento_outro_desligado';
      end if;
      v_label := case when jsonb_typeof(v_a -> 'activity_label') = 'string'
                      then nullif(btrim(v_a ->> 'activity_label'), '') else null end;
      if v_label is null or char_length(v_label) > 40 then
        raise exception 'lancamento_outro_sem_nome';
      end if;
    end if;

    v_dur := public._desafio_jint(v_a, 'duration_min', 'lancamento_duracao_invalida');
    if v_dur is null or v_dur < 1 or v_dur > 300 then
      raise exception 'lancamento_duracao_invalida';
    end if;

    -- Distância: só para atividade de distância (nas outras é descartada).
    v_dist := null;
    if v_t.kind = 'dist' then
      v_dv := v_a -> 'distance_m';
      if v_dv is not null and jsonb_typeof(v_dv) <> 'null' then
        if jsonb_typeof(v_dv) <> 'number' then
          raise exception 'lancamento_distancia_invalida';
        end if;
        v_dist := (v_dv #>> '{}')::numeric;
        if v_dist < 0 or v_dist > 1000000 then
          raise exception 'lancamento_distancia_invalida';
        end if;
        -- Velocidade (km/h) = (m / 1000) / (min / 60) > máximo da atividade.
        if v_t.max_kmh is not null and v_dist * 60 > v_t.max_kmh * 1000 * v_dur then
          raise exception 'lancamento_velocidade_impossivel';
        end if;
      end if;
    end if;

    -- Calorias: 0–2000 e no máximo 1.200 kcal/h da atividade.
    v_cal := public._desafio_jint(v_a, 'calories', 'lancamento_calorias_invalidas');
    if v_cal is not null and (v_cal < 0 or v_cal > 2000 or v_cal * 60 > 1200 * v_dur) then
      raise exception 'lancamento_calorias_invalidas';
    end if;

    v_acts := v_acts || jsonb_build_array(jsonb_build_object(
      'activity_key', v_t.key, 'activity_label', v_label, 'started_at', v_a -> 'started_at',
      'duration_min', v_dur, 'distance_m', v_dist, 'calories', v_cal));
  end loop;

  v_total := public._desafio_jint(p, 'total_minutes', 'lancamento_total_invalido');
  if v_total is null or v_total < 1 or v_total > 600 then
    raise exception 'lancamento_total_invalido';
  end if;

  -- Início: nunca no futuro (tolerância de 5 min), dentro da janela retroativa, não antes do
  -- dia em que entrei (mesma expressão do my_joined_on) e dentro do período.
  begin
    v_ini := case when jsonb_typeof(p -> 'started_at') = 'string' then (p ->> 'started_at')::timestamptz else null end;
  exception when others then
    v_ini := null;
  end;
  if v_ini is null or v_ini > now() + interval '5 minutes' then
    raise exception 'lancamento_fora_da_janela';
  end if;
  v_day := (v_ini at time zone v_c.timezone)::date;
  if v_day < v_hoje - v_c.backlog_days then
    raise exception 'lancamento_fora_da_janela';
  end if;
  v_joined := (coalesce(v_m.decided_at, v_c.created_at) at time zone v_c.timezone)::date;
  if v_day < v_joined then
    raise exception 'lancamento_fora_da_janela';
  end if;
  if v_day < v_c.starts_on or v_day > v_c.ends_on then
    raise exception 'lancamento_fora_do_periodo';
  end if;

  -- Cada atividade no mesmo dia local do lançamento (DS-62).
  for v_a in select x.item from jsonb_array_elements(v_acts) as x (item)
  loop
    begin
      v_ini_a := case when jsonb_typeof(v_a -> 'started_at') = 'string'
                      then (v_a ->> 'started_at')::timestamptz else null end;
    exception when others then
      v_ini_a := null;
    end;
    if v_ini_a is null or v_ini_a > now() + interval '5 minutes' then
      raise exception 'lancamento_fora_da_janela';
    end if;
    if (v_ini_a at time zone v_c.timezone)::date <> v_day then
      raise exception 'lancamento_atividade_outro_dia';
    end if;
  end loop;

  -- O que já lancei neste dia (a serialização acima impede corrida).
  -- O máximo por dia conta lançamentos, não atividades.
  select count(*), coalesce(sum(e.points_raw), 0)::int into v_qtd_dia, v_antes
    from public.challenge_entries e
   where e.challenge_id = v_cid and e.user_id = p_uid and e.local_day = v_day;
  if v_qtd_dia >= v_c.max_entries_per_day then
    raise exception 'lancamento_limite_diario';
  end if;

  -- points_raw nunca vem do app.
  v_pts := public._challenge_checkin_points(v_cid, v_total, v_acts);

  insert into public.challenge_entries
    (id, challenge_id, user_id, checkin_id, title, started_at, total_minutes, local_day,
     source, points_raw, photo_path, photo_status)
  values
    (v_id, v_cid, p_uid, coalesce(v_checkin, gen_random_uuid()), v_title, v_ini, v_total, v_day,
     'manual', v_pts, v_path, case when v_path is null then 'none' else 'visible' end);

  insert into public.challenge_entry_activities
    (entry_id, challenge_id, position, activity_key, activity_label, started_at, duration_min,
     distance_m, calories, source)
  select v_id, v_cid, (x.n - 1)::int, x.item ->> 'activity_key', x.item ->> 'activity_label',
         (x.item ->> 'started_at')::timestamptz, (x.item ->> 'duration_min')::int,
         (x.item ->> 'distance_m')::numeric, (x.item ->> 'calories')::int, 'manual'
    from jsonb_array_elements(v_acts) with ordinality as x (item, n);

  -- Quanto este lançamento somou no placar do dia depois do teto diário.
  v_conta := case when v_c.daily_points_cap is null then v_pts
                  else least(v_antes + v_pts, v_c.daily_points_cap) - least(v_antes, v_c.daily_points_cap) end;

  return jsonb_build_object('entry_id', v_id, 'points_raw', v_pts, 'points_counted', v_conta, 'local_day', v_day);
end;
$$;

-- ---------------------------------------------------------------------
-- 5. RPC do app novo: foto obrigatória
-- ---------------------------------------------------------------------
create or replace function public.add_challenge_checkin(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  return public._challenge_gravar_lancamento(public._desafio_uid(), p, true);
end;
$$;

-- ---------------------------------------------------------------------
-- 6. Migração dos lançamentos que já existem: cada um vira 1 atividade.
--    points_raw, local_day, photo_*, checkin_id e created_at não mudam.
--    Rodar de novo devolve 0.
-- ---------------------------------------------------------------------
create or replace function public._desafio_migrar_lancamentos_v2()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n int;
begin
  with copiadas as (
    insert into public.challenge_entry_activities
      (entry_id, challenge_id, position, activity_key, activity_label, started_at, duration_min,
       distance_m, calories, source, session_id, created_at)
    select e.id, e.challenge_id, 0, e.activity_key, e.activity_label, e.occurred_at, e.duration_min,
           e.distance_m, e.calories, e.source, e.session_id, e.created_at
      from public.challenge_entries e
     where e.activity_key is not null
       and e.occurred_at is not null
       and e.duration_min is not null
       and not exists (select 1 from public.challenge_entry_activities a where a.entry_id = e.id)
    returning entry_id
  )
  -- No update, o lado direito ainda lê os valores antigos da linha.
  update public.challenge_entries e
     set started_at = e.occurred_at,
         total_minutes = e.duration_min,
         title = coalesce(e.title, e.activity_label, t.label),
         activity_key = null,
         activity_label = null,
         occurred_at = null,
         duration_min = null,
         distance_m = null,
         calories = null,
         session_id = null
    from copiadas k, public.activity_types t
   where e.id = k.entry_id and t.key = e.activity_key;

  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function
  public._challenge_checkin_points(uuid, int, jsonb),
  public._challenge_gravar_lancamento(uuid, jsonb, boolean),
  public._desafio_migrar_lancamentos_v2()
  from public, anon, authenticated;

revoke all on function public.add_challenge_checkin(jsonb) from public, anon;
grant execute on function public.add_challenge_checkin(jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Storage: foto do lançamento em {challenge_id}/{user_id}/{entry_id}.webp
--    Leitura: challenge_media_select (capa). Sem update: o app nunca sobrescreve.
-- ---------------------------------------------------------------------
-- Desafio do caminho, se o formato bater e a pasta for a do próprio usuário; senão null.
create or replace function public._challenge_media_desafio_do_meu_lancamento(p_name text)
returns uuid
language plpgsql
stable
set search_path = public
as $$
begin
  -- Confere o formato antes do cast: nome malformado é só "não", nunca erro.
  if p_name is null
     or p_name !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.webp$'
     or split_part(p_name, '/', 2) is distinct from auth.uid()::text then
    return null;
  end if;
  return split_part(p_name, '/', 1)::uuid;
end;
$$;

create or replace function public._challenge_media_pode_gravar_lancamento(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_cid uuid;
begin
  v_cid := public._challenge_media_desafio_do_meu_lancamento(p_name);
  if v_cid is null then
    return false;
  end if;

  return public.is_challenge_member(v_cid) and exists (
    select 1 from public.challenges c
     where c.id = v_cid
       and c.media_purged_at is null
       and public._challenge_estado(c.starts_on, c.ends_on, c.timezone) = 'andamento'
  );
end;
$$;

create or replace function public._challenge_media_pode_apagar_lancamento(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_cid uuid;
begin
  v_cid := public._challenge_media_desafio_do_meu_lancamento(p_name);
  return v_cid is not null and public.is_challenge_member(v_cid);
end;
$$;

revoke all on function public._challenge_media_desafio_do_meu_lancamento(text)
  from public, anon, authenticated;

revoke all on function
  public._challenge_media_pode_gravar_lancamento(text),
  public._challenge_media_pode_apagar_lancamento(text)
  from public, anon;
grant execute on function
  public._challenge_media_pode_gravar_lancamento(text),
  public._challenge_media_pode_apagar_lancamento(text)
  to authenticated;

drop policy if exists "challenge_media_insert_lancamento" on storage.objects;
create policy "challenge_media_insert_lancamento" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'challenge-media' and public._challenge_media_pode_gravar_lancamento(name));

drop policy if exists "challenge_media_delete_lancamento" on storage.objects;
create policy "challenge_media_delete_lancamento" on storage.objects
  for delete to authenticated
  using (bucket_id = 'challenge-media' and public._challenge_media_pode_apagar_lancamento(name));

-- ---------------------------------------------------------------------
-- 8. Migra o que já existe
-- ---------------------------------------------------------------------
select public._desafio_migrar_lancamentos_v2();
