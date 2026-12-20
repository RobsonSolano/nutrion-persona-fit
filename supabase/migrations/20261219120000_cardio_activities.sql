-- =====================================================================
-- Cárdio: tabela cardio_activities, RLS e RPC log_cardio_activity
-- =====================================================================
-- Cada cárdio (lançado manualmente ou gravado por GPS) é 1:1 com uma
-- workout_sessions. A sessão continua sendo "o treino do dia" para
-- sequência, atividade semanal, histórico e crons; o cárdio guarda os
-- números (distância, ritmo, calorias, rota).
--
-- As colunas de GPS (rota, splits, qualidade) já existem, mas ficam nulas
-- na fase 1 (só lançamento manual), para a fase 2 não precisar de migration.
--
-- A gravação passa pela RPC log_cardio_activity: valida os números no
-- servidor, é idempotente por client_id e grava sessão + cárdio na mesma
-- transação. Migration idempotente: pode rodar mais de uma vez.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tabela
-- ---------------------------------------------------------------------
create table if not exists public.cardio_activities (
  id               uuid primary key default gen_random_uuid(),
  client_id        uuid not null unique, -- idempotência do envio offline
  user_id          uuid not null references public.profiles(id) on delete cascade,
  session_id       uuid not null unique
                   references public.workout_sessions(id) on delete cascade,
  activity_type    text not null check (activity_type in (
                     'corrida','caminhada','bike','esteira','bike_ergometrica',
                     'eliptico','remo','outro')),
  source           text not null check (source in ('manual','gps')),
  started_at       timestamptz not null,
  ended_at         timestamptz,
  day              date not null, -- mesmo "dia" da workout_session
  elapsed_s        int not null check (elapsed_s >= 0),
  moving_s         int check (moving_s >= 0),
  distance_m       int check (distance_m between 0 and 1000000),
  avg_speed_mps    numeric(6,3),
  max_speed_mps    numeric(6,3),
  avg_pace_s_km    int, -- derivado, guardado para consulta/ranking
  elevation_gain_m int,
  calories_kcal    int check (calories_kcal >= 0),
  calories_source  text check (calories_source in ('estimated','user')),
  steps            int,
  avg_cadence_spm  int,
  avg_rpm          int check (avg_rpm between 0 and 300), -- só bike ergométrica
  route_polyline   text, -- encoded polyline simplificada (nula no manual)
  route_bbox       jsonb, -- {minLat,minLng,maxLat,maxLng}
  start_lat        double precision,
  start_lng        double precision,
  splits           jsonb, -- [{km,duration_s,elev_m}]
  gps_quality      jsonb, -- {points, discarded, avg_accuracy_m}
  device_platform  text,
  app_version      text,
  notes            text,
  created_at       timestamptz not null default now()
);

create index if not exists cardio_activities_user_started_idx
  on public.cardio_activities (user_id, started_at desc);

comment on table public.cardio_activities is
  'Atividade de cárdio (manual ou GPS), 1:1 com workout_sessions. Gravada pela RPC log_cardio_activity; apagar a sessão apaga o cárdio (cascata).';

-- ---------------------------------------------------------------------
-- 2. RLS
-- ---------------------------------------------------------------------
alter table public.cardio_activities enable row level security;

drop policy if exists "cardio_select_own" on public.cardio_activities;
create policy "cardio_select_own" on public.cardio_activities
  for select using (auth.uid() = user_id);

drop policy if exists "cardio_insert_own" on public.cardio_activities;
create policy "cardio_insert_own" on public.cardio_activities
  for insert with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.workout_sessions s
      where s.id = session_id and s.user_id = auth.uid()
    )
  );

drop policy if exists "cardio_update_own" on public.cardio_activities;
create policy "cardio_update_own" on public.cardio_activities
  for update
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.workout_sessions s
      where s.id = session_id and s.user_id = auth.uid()
    )
  );

drop policy if exists "cardio_delete_own" on public.cardio_activities;
create policy "cardio_delete_own" on public.cardio_activities
  for delete using (auth.uid() = user_id);

-- Professor: só leitura do cárdio dos seus alunos (mesmo modelo de sessions_select_coach).
drop policy if exists "cardio_select_coach" on public.cardio_activities;
create policy "cardio_select_coach" on public.cardio_activities
  for select using (
    user_id in (
      select id from public.profiles where coach_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------
-- 3. RPC log_cardio_activity
-- ---------------------------------------------------------------------
-- Grava workout_sessions + cardio_activities na mesma transação.
-- security invoker: a RLS vale; o dono é sempre auth.uid() (user_id do
-- payload é ignorado). Idempotente por client_id.
-- Os códigos de erro são traduzidos no app (src/lib/friendlyError.ts):
-- não mudar a grafia.
create or replace function public.log_cardio_activity(p jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_client_id uuid;
  v_type text;
  v_source text;
  v_started_at timestamptz;
  v_day date;
  v_elapsed numeric;
  v_elapsed_s int;
  v_distance numeric;
  v_distance_m int;
  v_calories numeric;
  v_calories_kcal int;
  v_calories_source text;
  v_rpm numeric;
  v_avg_rpm int;
  v_notes text;
  v_routine_name text;
  v_max_speed numeric;
  v_avg_speed numeric;
  v_pace int;
  v_session_id uuid;
  v_cardio_id uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'cardio_dados_invalidos' using errcode = '22023';
  end if;

  -- client_id
  begin
    v_client_id := (p->>'client_id')::uuid;
  exception when others then
    v_client_id := null;
  end;
  if v_client_id is null then
    raise exception 'cardio_dados_invalidos' using errcode = '22023';
  end if;

  -- Serializa envios concorrentes do mesmo client_id.
  perform pg_advisory_xact_lock(hashtextextended(v_client_id::text, 0));

  -- Idempotência: já existe cárdio deste usuário com este client_id.
  select id, session_id into v_cardio_id, v_session_id
    from public.cardio_activities
   where client_id = v_client_id and user_id = v_uid;
  if found then
    return jsonb_build_object(
      'cardio_id', v_cardio_id,
      'session_id', v_session_id,
      'created', false
    );
  end if;

  -- Leitura tolerante dos campos (falha de cast vira erro do próprio campo).
  v_type := p->>'activity_type';
  v_source := p->>'source';

  if v_type is null or v_type not in (
    'corrida','caminhada','bike','esteira','bike_ergometrica','eliptico','remo','outro'
  ) then
    raise exception 'cardio_tipo_invalido' using errcode = '22023';
  end if;

  if v_source is null or v_source not in ('manual','gps') then
    raise exception 'cardio_origem_invalida' using errcode = '22023';
  end if;

  begin
    v_elapsed := (p->>'elapsed_s')::numeric;
  exception when others then
    v_elapsed := null;
  end;
  if v_elapsed is null or v_elapsed <= 0 or v_elapsed > 86400 then
    raise exception 'cardio_duracao_invalida' using errcode = '22023';
  end if;
  v_elapsed_s := round(v_elapsed)::int;
  if v_elapsed_s <= 0 then
    raise exception 'cardio_duracao_invalida' using errcode = '22023';
  end if;

  begin
    v_distance := (p->>'distance_m')::numeric;
  exception when others then
    raise exception 'cardio_distancia_invalida' using errcode = '22023';
  end;
  if v_distance is not null then
    if v_distance < 0 or v_distance > 1000000 then
      raise exception 'cardio_distancia_invalida' using errcode = '22023';
    end if;
    if v_type = 'outro' and v_distance > 0 then
      raise exception 'cardio_distancia_invalida' using errcode = '22023';
    end if;
    v_distance_m := round(v_distance)::int;

    if v_distance_m > 0 then
      v_max_speed := case v_type
        when 'corrida' then 8
        when 'caminhada' then 4
        when 'bike' then 25
        when 'esteira' then 8
        when 'bike_ergometrica' then 25
        when 'eliptico' then 8
        when 'remo' then 7
        else null
      end;
      if v_max_speed is not null
         and (v_distance_m::numeric / v_elapsed_s) > v_max_speed then
        raise exception 'cardio_velocidade_impossivel' using errcode = '22023';
      end if;
    end if;
  end if;

  begin
    v_rpm := (p->>'avg_rpm')::numeric;
  exception when others then
    raise exception 'cardio_rpm_invalido' using errcode = '22023';
  end;
  if v_rpm is not null then
    if v_rpm < 0 or v_rpm > 300 or v_type <> 'bike_ergometrica' then
      raise exception 'cardio_rpm_invalido' using errcode = '22023';
    end if;
    v_avg_rpm := round(v_rpm)::int;
  end if;

  begin
    v_calories := (p->>'calories_kcal')::numeric;
  exception when others then
    raise exception 'cardio_calorias_invalidas' using errcode = '22023';
  end;
  if v_calories is not null then
    if v_calories < 0 or v_calories > 20000 then
      raise exception 'cardio_calorias_invalidas' using errcode = '22023';
    end if;
    v_calories_kcal := round(v_calories)::int;
  end if;

  v_calories_source := nullif(p->>'calories_source', '');
  if v_calories_source is not null and v_calories_source not in ('estimated','user') then
    raise exception 'cardio_dados_invalidos' using errcode = '22023';
  end if;

  begin
    v_started_at := (p->>'started_at')::timestamptz;
  exception when others then
    v_started_at := null;
  end;
  if v_started_at is null then
    raise exception 'cardio_dados_invalidos' using errcode = '22023';
  end if;
  if v_started_at > now() + interval '5 minutes' then
    raise exception 'cardio_data_futura' using errcode = '22023';
  end if;

  begin
    v_day := (p->>'day')::date;
  exception when others then
    v_day := null;
  end;
  if v_day is null then
    raise exception 'cardio_dados_invalidos' using errcode = '22023';
  end if;

  v_notes := nullif(trim(coalesce(p->>'notes', '')), '');
  v_routine_name := coalesce(nullif(trim(p->>'routine_name'), ''), 'Cárdio');

  -- Derivados calculados no servidor.
  if v_distance_m is not null and v_distance_m > 0 then
    v_avg_speed := round(v_distance_m::numeric / v_elapsed_s, 3);
    v_pace := round(v_elapsed_s / (v_distance_m / 1000.0))::int;
  end if;

  -- Sessão de treino (entra na sequência, atividade semanal e histórico).
  insert into public.workout_sessions
    (user_id, routine_id, routine_name, day, duration_min, notes)
  values
    (v_uid, null, v_routine_name, v_day,
     greatest(1, round(v_elapsed_s / 60.0))::int, v_notes)
  returning id into v_session_id;

  insert into public.cardio_activities (
    client_id, user_id, session_id, activity_type, source,
    started_at, ended_at, day, elapsed_s, moving_s, distance_m,
    avg_speed_mps, avg_pace_s_km, calories_kcal, calories_source,
    avg_rpm, device_platform, app_version, notes
  ) values (
    v_client_id, v_uid, v_session_id, v_type, v_source,
    v_started_at, v_started_at + make_interval(secs => v_elapsed_s), v_day,
    v_elapsed_s, v_elapsed_s, v_distance_m,
    v_avg_speed, v_pace, v_calories_kcal, v_calories_source,
    v_avg_rpm, nullif(trim(p->>'device_platform'), ''),
    nullif(trim(p->>'app_version'), ''), v_notes
  )
  returning id into v_cardio_id;

  return jsonb_build_object(
    'cardio_id', v_cardio_id,
    'session_id', v_session_id,
    'created', true
  );
end;
$$;

comment on function public.log_cardio_activity(jsonb) is
  'Grava um cárdio (workout_sessions + cardio_activities) na mesma transação, idempotente por client_id, validando duração, distância, velocidade, RPM, calorias e data no servidor. Dono = auth.uid().';

revoke all on function public.log_cardio_activity(jsonb) from public, anon;
grant execute on function public.log_cardio_activity(jsonb) to authenticated;
