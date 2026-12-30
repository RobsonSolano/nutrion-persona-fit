-- =====================================================================
-- Persona Fit — Desafios, Fase 1.6: editar o próprio lançamento (T35, 2026-12-23)
--
-- Nova RPC update_challenge_checkin (DS-72): só o autor, até 24 h depois de cadastrado e com o
-- desafio em andamento. As validações de conteúdo saem de _challenge_gravar_lancamento para
-- _challenge_validar_checkin, usada pelo lançamento novo e pela edição (mesma ordem, mesmos
-- códigos). _challenge_gravar_lancamento mantém assinatura e comportamento.
--
-- Nada aqui grava nem apaga em storage.objects. Idempotente.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Validação do conteúdo (interna). Quem chama já conferiu a participação e travou
--    usuário+desafio. Devolve o que deve ser gravado; points_raw nunca vem do app.
-- ---------------------------------------------------------------------
create or replace function public._challenge_validar_checkin(
  p_c public.challenges, p_m public.challenge_members, p jsonb
)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_t public.activity_types;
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
  v_hoje date := (now() at time zone p_c.timezone)::date;
  v_joined date;
begin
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
      if not p_c.allow_other then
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
  v_day := (v_ini at time zone p_c.timezone)::date;
  if v_day < v_hoje - p_c.backlog_days then
    raise exception 'lancamento_fora_da_janela';
  end if;
  v_joined := (coalesce(p_m.decided_at, p_c.created_at) at time zone p_c.timezone)::date;
  if v_day < v_joined then
    raise exception 'lancamento_fora_da_janela';
  end if;
  if v_day < p_c.starts_on or v_day > p_c.ends_on then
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
    if (v_ini_a at time zone p_c.timezone)::date <> v_day then
      raise exception 'lancamento_atividade_outro_dia';
    end if;
  end loop;

  return jsonb_build_object('title', v_title, 'started_at', v_ini, 'total_minutes', v_total,
                            'local_day', v_day, 'acts', v_acts);
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Comuns ao lançamento novo e à edição (internas).
-- ---------------------------------------------------------------------
-- Grava as atividades devolvidas pela validação (v_acts), na ordem em que vieram.
create or replace function public._challenge_gravar_atividades(
  p_entry_id uuid, p_challenge_id uuid, p_acts jsonb
)
returns void
language sql
set search_path = public
as $$
  insert into public.challenge_entry_activities
    (entry_id, challenge_id, position, activity_key, activity_label, started_at, duration_min,
     distance_m, calories, source)
  select p_entry_id, p_challenge_id, (x.n - 1)::int, x.item ->> 'activity_key', x.item ->> 'activity_label',
         (x.item ->> 'started_at')::timestamptz, (x.item ->> 'duration_min')::int,
         (x.item ->> 'distance_m')::numeric, (x.item ->> 'calories')::int, 'manual'
    from jsonb_array_elements(p_acts) with ordinality as x (item, n);
$$;

-- Quanto o lançamento soma no placar do dia depois do teto diário;
-- p_outros = pontos dos outros lançamentos do mesmo dia.
create or replace function public._challenge_pontos_contados(p_pts int, p_outros int, p_cap int)
returns int
language sql
immutable
set search_path = public
as $$
  select case when p_cap is null then p_pts
              else least(p_outros + p_pts, p_cap) - least(p_outros, p_cap) end;
$$;

-- ---------------------------------------------------------------------
-- 3. Lançamento novo (interna): igual a antes, com a validação acima.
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
  v_e public.challenge_entries;
  v_id uuid;
  v_checkin uuid;
  v_path text;
  v_r jsonb;
  v_acts jsonb;
  v_day date;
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

  v_r := public._challenge_validar_checkin(v_c, v_m, p);
  v_acts := v_r -> 'acts';
  v_day := (v_r ->> 'local_day')::date;

  -- O que já lancei neste dia (a serialização acima impede corrida).
  -- O máximo por dia conta lançamentos, não atividades.
  select count(*), coalesce(sum(e.points_raw), 0)::int into v_qtd_dia, v_antes
    from public.challenge_entries e
   where e.challenge_id = v_cid and e.user_id = p_uid and e.local_day = v_day;
  if v_qtd_dia >= v_c.max_entries_per_day then
    raise exception 'lancamento_limite_diario';
  end if;

  -- points_raw nunca vem do app.
  v_pts := public._challenge_checkin_points(v_cid, (v_r ->> 'total_minutes')::int, v_acts);

  insert into public.challenge_entries
    (id, challenge_id, user_id, checkin_id, title, started_at, total_minutes, local_day,
     source, points_raw, photo_path, photo_status)
  values
    (v_id, v_cid, p_uid, coalesce(v_checkin, gen_random_uuid()), v_r ->> 'title',
     (v_r ->> 'started_at')::timestamptz, (v_r ->> 'total_minutes')::int, v_day,
     'manual', v_pts, v_path, case when v_path is null then 'none' else 'visible' end);

  perform public._challenge_gravar_atividades(v_id, v_cid, v_acts);

  -- Quanto este lançamento somou no placar do dia depois do teto diário.
  v_conta := public._challenge_pontos_contados(v_pts, v_antes, v_c.daily_points_cap);

  return jsonb_build_object('entry_id', v_id, 'points_raw', v_pts, 'points_counted', v_conta, 'local_day', v_day);
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Editar o próprio lançamento (DS-72). Payload como o do add_challenge_checkin;
--    challenge_id, entry_id e checkin_id do payload são ignorados.
-- ---------------------------------------------------------------------
create or replace function public.update_challenge_checkin(p_entry_id uuid, p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := public._desafio_uid();
  v_c public.challenges;
  v_m public.challenge_members;
  v_e public.challenge_entries;
  v_r jsonb;
  v_meta jsonb;
  v_acts jsonb;
  v_day date;
  v_file uuid;
  v_path text;
  v_troca boolean := false;
  v_pts int;
  v_qtd_dia int;
  v_outros int;
  v_conta int;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'desafio_nao_encontrado';
  end if;

  -- Lançamento inexistente, de outra pessoa ou de quem não participa: mesma resposta.
  select e.* into v_e from public.challenge_entries e
   where e.id = p_entry_id and e.user_id = v_uid;
  if not found then
    raise exception 'desafio_nao_encontrado';
  end if;
  select * into v_m from public.challenge_members m
   where m.challenge_id = v_e.challenge_id and m.user_id = v_uid and m.status = 'active';
  if not found then
    raise exception 'desafio_nao_encontrado';
  end if;

  -- Mesma trava do lançamento novo: o limite diário não fura entre lançar e editar.
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || v_e.challenge_id::text, 0));

  -- Relê já travado: outra edição ou a remoção podem ter passado na frente.
  select e.* into v_e from public.challenge_entries e
   where e.id = p_entry_id and e.user_id = v_uid
     for update;
  if not found then
    raise exception 'desafio_nao_encontrado';
  end if;

  select * into v_c from public.challenges c where c.id = v_e.challenge_id;
  if not public._challenge_lancamento_editavel(v_e.created_at, v_c.starts_on, v_c.ends_on, v_c.timezone) then
    raise exception 'lancamento_prazo_editar';
  end if;

  v_r := public._challenge_validar_checkin(v_c, v_m, p);
  v_acts := v_r -> 'acts';
  v_day := (v_r ->> 'local_day')::date;

  select count(*), coalesce(sum(e.points_raw), 0)::int into v_qtd_dia, v_outros
    from public.challenge_entries e
   where e.challenge_id = v_e.challenge_id and e.user_id = v_uid and e.local_day = v_day
     and e.id <> v_e.id;
  if v_qtd_dia >= v_c.max_entries_per_day then
    raise exception 'lancamento_limite_diario';
  end if;

  -- Foto: opcional na edição. O caminho é montado aqui, na pasta de quem chama.
  if coalesce(jsonb_typeof(p -> 'photo_file_id'), 'null') <> 'null' then
    begin
      v_file := (p ->> 'photo_file_id')::uuid;
    exception when others then
      v_file := null;
    end;
    if v_file is null then
      raise exception 'lancamento_sem_foto';
    end if;
    v_path := v_e.challenge_id::text || '/' || v_uid::text || '/' || v_file::text || '.webp';
    -- Repetir o arquivo atual (reenvio) não é troca: não reescreve os metadados da foto.
    v_troca := v_path is distinct from v_e.photo_path;
  end if;
  if v_troca then
    if not exists (select 1 from storage.objects o
                    where o.bucket_id = 'challenge-media' and o.name = v_path)
       or exists (select 1 from public.challenge_entries e where e.photo_path = v_path) then
      raise exception 'lancamento_sem_foto';
    end if;
    v_meta := public._challenge_ler_foto_meta(p);
  elsif v_e.photo_path is null then
    raise exception 'lancamento_sem_foto';
  end if;

  v_pts := public._challenge_checkin_points(v_e.challenge_id, (v_r ->> 'total_minutes')::int, v_acts);

  update public.challenge_entries e
     set title = v_r ->> 'title',
         started_at = (v_r ->> 'started_at')::timestamptz,
         total_minutes = (v_r ->> 'total_minutes')::int,
         local_day = v_day,
         points_raw = v_pts,
         updated_at = now(),
         photo_path = case when v_troca then v_path else e.photo_path end,
         photo_status = case when v_troca then 'visible' else e.photo_status end,
         photo_taken_at = case when v_troca then (v_meta ->> 'photo_taken_at')::timestamptz
                               else e.photo_taken_at end,
         photo_original_name = case when v_troca then v_meta ->> 'photo_original_name'
                                    else e.photo_original_name end
   where e.id = v_e.id;

  delete from public.challenge_entry_activities a where a.entry_id = v_e.id;
  perform public._challenge_gravar_atividades(v_e.id, v_e.challenge_id, v_acts);

  -- Quanto este lançamento soma no placar do (novo) dia depois do teto diário.
  v_conta := public._challenge_pontos_contados(v_pts, v_outros, v_c.daily_points_cap);

  return jsonb_build_object('entry_id', v_e.id, 'points_raw', v_pts, 'points_counted', v_conta,
                            'local_day', v_day);
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Grants
-- ---------------------------------------------------------------------
revoke all on function
  public._challenge_validar_checkin(public.challenges, public.challenge_members, jsonb),
  public._challenge_gravar_atividades(uuid, uuid, jsonb),
  public._challenge_pontos_contados(int, int, int),
  public._challenge_gravar_lancamento(uuid, jsonb, boolean)
  from public, anon, authenticated;

revoke all on function public.update_challenge_checkin(uuid, jsonb) from public, anon;
grant execute on function public.update_challenge_checkin(uuid, jsonb) to authenticated;
