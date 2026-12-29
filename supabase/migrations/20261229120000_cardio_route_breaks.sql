-- Cárdio: quebras da rota (route_breaks). A rota GPS é salva numa polyline só;
-- sem saber onde cada trecho começa, as telas que leem a rota salva ligavam em
-- reta o fim de um trecho ao começo do outro (pausa ou buraco de GPS quando a
-- economia de bateria do Android corta as leituras: a linha "entrava no mar").
--
-- 1. Coluna nova cardio_activities.route_breaks int[] (nula): índices, nos
--    pontos da polyline, onde começa cada trecho a partir do 2º. Nula em
--    cárdio antigo ou sem quebra (o app desenha a rota inteira como antes).
-- 2. Substitui a função de 20261220130000_cardio_gps_sem_teto.sql. Única
--    mudança: lê p->'route_breaks' com tolerância (lista de inteiros
--    estritamente crescentes, cada um entre 1 e 100000, até 500 itens, e só
--    com polyline); fora disso vira null, sem recusar. Nenhuma outra regra
--    nem código de erro muda (traduzidos em src/lib/friendlyError.ts).
--
-- Só add column if not exists e create or replace: nada é apagado, pode rodar
-- de novo.

alter table public.cardio_activities
  add column if not exists route_breaks int[];

comment on column public.cardio_activities.route_breaks is
  'Índices (nos pontos de route_polyline) onde começa cada trecho a partir do 2º (pausa ou buraco de GPS). Null = rota de um trecho só.';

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
  v_moving numeric;
  v_moving_s int;
  v_gps_max numeric;
  v_gps_max_speed numeric;
  v_elev numeric;
  v_elevation_m int;
  v_polyline text;
  v_bbox jsonb;
  v_start_lat numeric;
  v_start_lng numeric;
  v_splits jsonb;
  v_quality jsonb;
  v_item jsonb;
  v_k text;
  v_steps_raw numeric;
  v_steps int;
  v_cad_raw numeric;
  v_cadence int;
  v_breaks int[];
  v_break_num numeric;
  v_break_prev numeric;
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

  if v_source = 'gps' and v_type not in ('corrida','caminhada','bike') then
    raise exception 'cardio_origem_invalida' using errcode = '22023';
  end if;

  -- Tempo em movimento (opcional): > 0 e <= elapsed_s. Ausente = elapsed_s.
  if p ? 'moving_s' and jsonb_typeof(p->'moving_s') <> 'null' then
    begin
      v_moving := (p->>'moving_s')::numeric;
    exception when others then
      v_moving := null;
    end;
    if v_moving is null or jsonb_typeof(p->'moving_s') <> 'number'
       or v_moving <= 0 or round(v_moving)::int > v_elapsed_s then
      raise exception 'cardio_tempo_movimento_invalido' using errcode = '22023';
    end if;
    v_moving_s := greatest(1, round(v_moving)::int);
  else
    v_moving_s := v_elapsed_s;
  end if;

  -- Rota: só com source = 'gps'.
  if (coalesce(jsonb_typeof(p->'route_polyline'), 'null') <> 'null'
      or coalesce(jsonb_typeof(p->'route_bbox'), 'null') <> 'null'
      or coalesce(jsonb_typeof(p->'start_lat'), 'null') <> 'null'
      or coalesce(jsonb_typeof(p->'start_lng'), 'null') <> 'null')
     and v_source <> 'gps' then
    raise exception 'cardio_rota_invalida' using errcode = '22023';
  end if;

  if coalesce(jsonb_typeof(p->'route_polyline'), 'null') <> 'null' then
    if jsonb_typeof(p->'route_polyline') <> 'string'
       or char_length(p->>'route_polyline') > 200000 then
      raise exception 'cardio_rota_invalida' using errcode = '22023';
    end if;
    v_polyline := nullif(p->>'route_polyline', '');
  end if;

  if coalesce(jsonb_typeof(p->'route_bbox'), 'null') <> 'null' then
    v_bbox := p->'route_bbox';
    if jsonb_typeof(v_bbox) <> 'object' then
      raise exception 'cardio_rota_invalida' using errcode = '22023';
    end if;
    foreach v_k in array array['minLat','maxLat'] loop
      if coalesce(jsonb_typeof(v_bbox->v_k), 'null') <> 'number'
         or (v_bbox->>v_k)::numeric not between -90 and 90 then
        raise exception 'cardio_rota_invalida' using errcode = '22023';
      end if;
    end loop;
    foreach v_k in array array['minLng','maxLng'] loop
      if coalesce(jsonb_typeof(v_bbox->v_k), 'null') <> 'number'
         or (v_bbox->>v_k)::numeric not between -180 and 180 then
        raise exception 'cardio_rota_invalida' using errcode = '22023';
      end if;
    end loop;
    -- Só as 4 chaves conhecidas vão ao banco.
    v_bbox := jsonb_build_object(
      'minLat', v_bbox->'minLat', 'minLng', v_bbox->'minLng',
      'maxLat', v_bbox->'maxLat', 'maxLng', v_bbox->'maxLng'
    );
  end if;

  if coalesce(jsonb_typeof(p->'start_lat'), 'null') <> 'null' then
    if jsonb_typeof(p->'start_lat') <> 'number' then
      raise exception 'cardio_rota_invalida' using errcode = '22023';
    end if;
    v_start_lat := (p->>'start_lat')::numeric;
    if v_start_lat not between -90 and 90 then
      raise exception 'cardio_rota_invalida' using errcode = '22023';
    end if;
  end if;
  if coalesce(jsonb_typeof(p->'start_lng'), 'null') <> 'null' then
    if jsonb_typeof(p->'start_lng') <> 'number' then
      raise exception 'cardio_rota_invalida' using errcode = '22023';
    end if;
    v_start_lng := (p->>'start_lng')::numeric;
    if v_start_lng not between -180 and 180 then
      raise exception 'cardio_rota_invalida' using errcode = '22023';
    end if;
  end if;

  -- Quebras da rota: inteiros estritamente crescentes entre 1 e 100000, até
  -- 500 itens, e só com polyline. Qualquer coisa fora disso vira null (sem
  -- recusar): a rota é salva e desenhada num trecho só, como antes.
  if v_polyline is not null
     and jsonb_typeof(p->'route_breaks') = 'array'
     and jsonb_array_length(p->'route_breaks') between 1 and 500 then
    v_breaks := array[]::int[];
    v_break_prev := 0;
    for v_item in select value from jsonb_array_elements(p->'route_breaks') loop
      if jsonb_typeof(v_item) <> 'number' then
        v_breaks := null;
        exit;
      end if;
      v_break_num := (v_item #>> '{}')::numeric;
      if v_break_num <> trunc(v_break_num)
         or v_break_num < 1 or v_break_num > 100000
         or v_break_num <= v_break_prev then
        v_breaks := null;
        exit;
      end if;
      v_breaks := v_breaks || v_break_num::int;
      v_break_prev := v_break_num;
    end loop;
  end if;

  -- Parciais por km: até 1.000 itens, cada um com km e duration_s > 0.
  if coalesce(jsonb_typeof(p->'splits'), 'null') <> 'null' then
    v_splits := p->'splits';
    if jsonb_typeof(v_splits) <> 'array' or jsonb_array_length(v_splits) > 1000 then
      raise exception 'cardio_parciais_invalidas' using errcode = '22023';
    end if;
    for v_item in select value from jsonb_array_elements(v_splits) loop
      if jsonb_typeof(v_item) <> 'object'
         or coalesce(jsonb_typeof(v_item->'km'), 'null') <> 'number'
         or coalesce(jsonb_typeof(v_item->'duration_s'), 'null') <> 'number'
         or (v_item->>'km')::numeric <= 0
         or (v_item->>'duration_s')::numeric <= 0 then
        raise exception 'cardio_parciais_invalidas' using errcode = '22023';
      end if;
    end loop;
  end if;

  -- Qualidade do GPS: objeto é gravado; outro tipo vira null (sem recusar).
  if jsonb_typeof(p->'gps_quality') = 'object' then
    v_quality := p->'gps_quality';
  end if;

  -- Velocidade máxima e ganho de elevação: fora da faixa vira null.
  if jsonb_typeof(p->'max_speed_mps') = 'number' then
    v_gps_max := (p->>'max_speed_mps')::numeric;
    if v_gps_max between 0 and 100 then
      v_gps_max_speed := round(v_gps_max, 3);
    end if;
  end if;
  if jsonb_typeof(p->'elevation_gain_m') = 'number' then
    v_elev := (p->>'elevation_gain_m')::numeric;
    if v_elev between 0 and 20000 and v_elev = trunc(v_elev) then
      v_elevation_m := v_elev::int;
    end if;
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
      -- GPS: pontos já filtrados no aparelho, só um limite de sanidade igual
      -- para todas as modalidades (50 m/s, ver MAX_VELOCIDADE_GPS_MPS no app).
      -- Manual: teto da modalidade.
      v_max_speed := case when v_source = 'gps' then 50 else case v_type
        when 'corrida' then 8
        when 'caminhada' then 4
        when 'bike' then 25
        when 'esteira' then 8
        when 'bike_ergometrica' then 25
        when 'eliptico' then 8
        when 'remo' then 7
        else null
      end end;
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
    v_avg_speed := round(v_distance_m::numeric / v_moving_s, 3);
    v_pace := round(v_moving_s / (v_distance_m / 1000.0))::int;
  end if;

  -- (limites espelham MAX_PASSOS e MAX_CADENCIA_SPM em src/lib/cardioCadencia.ts)
  -- Passos (0..200000) e cadência média (1..300 passos/min): só em corrida e
  -- caminhada; fora da faixa, de outro tipo ou ausente vira null (sem recusar).
  if v_type in ('corrida', 'caminhada') then
    if jsonb_typeof(p->'steps') = 'number' then
      v_steps_raw := (p->>'steps')::numeric;
      if v_steps_raw between 0 and 200000 and v_steps_raw = trunc(v_steps_raw) then
        v_steps := v_steps_raw::int;
      end if;
    end if;
    if jsonb_typeof(p->'avg_cadence_spm') = 'number' then
      v_cad_raw := (p->>'avg_cadence_spm')::numeric;
      if v_cad_raw between 1 and 300 then
        v_cadence := round(v_cad_raw)::int;
      end if;
    end if;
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
    avg_rpm, device_platform, app_version, notes,
    max_speed_mps, elevation_gain_m, route_polyline, route_bbox,
    start_lat, start_lng, splits, gps_quality,
    steps, avg_cadence_spm, route_breaks
  ) values (
    v_client_id, v_uid, v_session_id, v_type, v_source,
    v_started_at, v_started_at + make_interval(secs => v_elapsed_s), v_day,
    v_elapsed_s, v_moving_s, v_distance_m,
    v_avg_speed, v_pace, v_calories_kcal, v_calories_source,
    v_avg_rpm, nullif(trim(p->>'device_platform'), ''),
    nullif(trim(p->>'app_version'), ''), v_notes,
    v_gps_max_speed, v_elevation_m, v_polyline, v_bbox,
    v_start_lat, v_start_lng, v_splits, v_quality,
    v_steps, v_cadence, v_breaks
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
  'Grava um cárdio (workout_sessions + cardio_activities) na mesma transação, idempotente por client_id, validando duração, tempo em movimento, distância, velocidade, RPM, calorias, data, rota, parciais e qualidade do GPS no servidor, e gravando passos e cadência média (corrida e caminhada) e as quebras da rota (route_breaks). Dono = auth.uid().';

revoke all on function public.log_cardio_activity(jsonb) from public, anon;
grant execute on function public.log_cardio_activity(jsonb) to authenticated;
