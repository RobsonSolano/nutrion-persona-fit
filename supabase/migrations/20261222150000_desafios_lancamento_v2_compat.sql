-- =====================================================================
-- Persona Fit — Desafios, Fase 1.5: compatibilidade do app antigo (T27, 2026-12-22)
--
-- Põe os leitores e o contrato antigo em cima do modelo novo (DS-68, DS-62, DS-66):
-- add_challenge_entry grava 1 atividade sem foto, challenge_feed mantém as colunas, nasce o
-- challenge_feed_v2, o ranking desempata pelo início do lançamento, os favoritos contam
-- atividades e a foto de um lançamento publicado não pode mais ser apagada pelo autor.
--
-- ATENÇÃO: aplicar junto com a 20261222140000_desafios_lancamento_v2.sql.
--
-- Os feeds ordenam por (challenge_id, started_at desc, id desc): o índice
-- challenge_entries_inicio_idx já foi criado na 20261222140000.
-- Nada aqui grava nem apaga em storage.objects. Idempotente.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. add_challenge_entry (app 1.6.0): mesmo payload e retorno, gravando no modelo novo.
--    Só os campos do contrato antigo passam adiante (entry_id, checkin_id e points_raw
--    enviados pelo app são ignorados).
-- ---------------------------------------------------------------------
create or replace function public.add_challenge_entry(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := public._desafio_uid();
  v_key text;
  v_title text;
  v_nome text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'desafio_nao_encontrado';
  end if;

  v_key := case when jsonb_typeof(p -> 'activity_key') = 'string' then p ->> 'activity_key' else null end;
  v_title := case when jsonb_typeof(p -> 'title') = 'string'
                  then nullif(btrim(p ->> 'title', E' \t\r\n'), '') else null end;

  -- O app antigo não exige título: nome do Outro, rótulo do catálogo ou 'Lançamento'.
  -- Nome do Outro inválido não vira título, para a recusa continuar sendo a do Outro.
  if v_title is null then
    if v_key = 'outro' and jsonb_typeof(p -> 'activity_label') = 'string' then
      v_nome := btrim(p ->> 'activity_label', E' \t\r\n');
      if char_length(v_nome) between 1 and 40 then
        v_title := v_nome;
      end if;
    end if;
    v_title := coalesce(v_title, (select t.label from public.activity_types t where t.key = v_key), 'Lançamento');
  end if;

  -- Todas as validações e o cálculo dos pontos são os da função interna.
  return public._challenge_gravar_lancamento(v_uid, jsonb_build_object(
    'challenge_id', p -> 'challenge_id',
    'title', v_title,
    'started_at', p -> 'occurred_at',
    'total_minutes', p -> 'duration_min',
    'activities', jsonb_build_array(jsonb_build_object(
      'activity_key', p -> 'activity_key',
      'activity_label', p -> 'activity_label',
      'started_at', p -> 'occurred_at',
      'duration_min', p -> 'duration_min',
      'distance_m', p -> 'distance_m',
      'calories', p -> 'calories'))
  ), false);
end;
$$;

-- ---------------------------------------------------------------------
-- 2. challenge_feed (app antigo): mesmas colunas. Atividade = a primeira; duração = total do
--    lançamento; km e kcal somados.
-- ---------------------------------------------------------------------
create or replace function public.challenge_feed(
  p_challenge_id uuid, p_before timestamptz default null, p_before_id uuid default null, p_limit int default 30
)
returns table (
  entry_id uuid, user_id uuid, full_name text, avatar_url text, activity_key text, activity_label text,
  kind text, title text, occurred_at timestamptz, local_day date, duration_min int, distance_m numeric,
  calories int, points_raw int, is_outro boolean, created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  perform public._desafio_exigir_membro(p_challenge_id);

  return query
  select e.id, e.user_id, p.full_name, p.avatar_url, a.activity_key,
         case when a.activity_key = 'outro' then coalesce(a.activity_label, t.label) else t.label end,
         t.kind, e.title, e.started_at, e.local_day, e.total_minutes, s.metros, s.kcal,
         e.points_raw, a.activity_key = 'outro', e.created_at
    from public.challenge_entries e
    join public.challenge_members m
      on m.challenge_id = e.challenge_id and m.user_id = e.user_id and m.status = 'active'
    join public.challenge_entry_activities a on a.entry_id = e.id and a.position = 0
    join public.activity_types t on t.key = a.activity_key
    join public.profiles p on p.id = e.user_id
    cross join lateral (
      select sum(x.distance_m) as metros, sum(x.calories)::int as kcal
        from public.challenge_entry_activities x
       where x.entry_id = e.id
    ) s
   where e.challenge_id = p_challenge_id
     and (p_before is null
          or e.started_at < p_before
          or (e.started_at = p_before and p_before_id is not null and e.id < p_before_id))
   order by e.started_at desc, e.id desc
   limit least(greatest(coalesce(p_limit, 30), 1), 100);
end;
$$;

-- ---------------------------------------------------------------------
-- 3. challenge_feed_v2 (app novo): o lançamento com foto, título, total e atividades.
-- ---------------------------------------------------------------------
create or replace function public.challenge_feed_v2(
  p_challenge_id uuid, p_before timestamptz default null, p_before_id uuid default null, p_limit int default 30
)
returns table (
  entry_id uuid, user_id uuid, full_name text, avatar_url text, title text, started_at timestamptz,
  local_day date, total_minutes int, points_raw int, photo_path text, created_at timestamptz,
  activities jsonb
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  perform public._desafio_exigir_membro(p_challenge_id);

  return query
  select e.id, e.user_id, p.full_name, p.avatar_url, e.title, e.started_at, e.local_day,
         e.total_minutes, e.points_raw,
         case when e.photo_status = 'visible' then e.photo_path else null end,
         e.created_at, s.lista
    from public.challenge_entries e
    join public.challenge_members m
      on m.challenge_id = e.challenge_id and m.user_id = e.user_id and m.status = 'active'
    join public.profiles p on p.id = e.user_id
    cross join lateral (
      select jsonb_agg(jsonb_build_object(
               'position', x.position,
               'activity_key', x.activity_key,
               'label', case when x.activity_key = 'outro' then coalesce(x.activity_label, t.label) else t.label end,
               'kind', t.kind,
               'is_outro', x.activity_key = 'outro',
               'started_at', x.started_at,
               'duration_min', x.duration_min,
               'distance_m', x.distance_m,
               'calories', x.calories
             ) order by x.position) as lista
        from public.challenge_entry_activities x
        join public.activity_types t on t.key = x.activity_key
       where x.entry_id = e.id
    ) s
   where e.challenge_id = p_challenge_id
     and s.lista is not null
     and (p_before is null
          or e.started_at < p_before
          or (e.started_at = p_before and p_before_id is not null and e.id < p_before_id))
   order by e.started_at desc, e.id desc
   limit least(greatest(coalesce(p_limit, 30), 1), 100);
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Favoritos contam atividades (DS-62), não lançamentos.
-- ---------------------------------------------------------------------
create or replace function public.challenge_activity_favorites()
returns table (activity_key text)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  perform public._desafio_uid();
  return query
  select a.activity_key
    from public.challenge_entries e
    join public.challenge_entry_activities a on a.entry_id = e.id
    join public.activity_types t on t.key = a.activity_key and t.active
   where e.user_id = auth.uid()
   group by a.activity_key
   order by count(*) desc, max(a.started_at) desc, a.activity_key
   limit 3;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Ranking: igual ao anterior; o desempate passa a usar o início do lançamento.
-- ---------------------------------------------------------------------
create or replace function public._challenge_ranking(p_challenge_id uuid, p_period text, p_ref date)
returns table (
  rank int, user_id uuid, full_name text, avatar_url text, points int, active_days int,
  last_entry_at timestamptz, period_start date, period_end date
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_c public.challenges;
  v_ref date;
  v_ini date;
  v_fim date;
begin
  select * into v_c from public.challenges c where c.id = p_challenge_id;
  if not found then
    raise exception 'desafio_nao_encontrado';
  end if;

  -- Referência padrão: hoje do desafio, limitado ao intervalo (encerrado → fim, futuro → início).
  v_ref := least(greatest(coalesce(p_ref, (now() at time zone v_c.timezone)::date), v_c.starts_on), v_c.ends_on);

  if p_period = 'day' then
    v_ini := v_ref; v_fim := v_ref;
  elsif p_period = 'week' then
    v_ini := date_trunc('week', v_ref::timestamp)::date; v_fim := v_ini + 6;
  elsif p_period = 'month' then
    v_ini := date_trunc('month', v_ref::timestamp)::date;
    v_fim := (date_trunc('month', v_ref::timestamp) + interval '1 month' - interval '1 day')::date;
  elsif p_period = 'all' then
    v_ini := v_c.starts_on; v_fim := v_c.ends_on;
  else
    raise exception 'desafio_config_invalida';
  end if;
  v_ini := greatest(v_ini, v_c.starts_on);
  v_fim := least(v_fim, v_c.ends_on);

  return query
  with dias as (
    select e.user_id, e.local_day, sum(e.points_raw)::int as soma, max(coalesce(e.started_at, e.occurred_at)) as ult
      from public.challenge_entries e
      join public.challenge_members m
        on m.challenge_id = e.challenge_id and m.user_id = e.user_id and m.status = 'active'
     where e.challenge_id = p_challenge_id and e.local_day between v_ini and v_fim
     group by e.user_id, e.local_day
  ), tot as (
    select d.user_id,
           sum(case when v_c.daily_points_cap is null then d.soma else least(d.soma, v_c.daily_points_cap) end)::int as pts,
           count(*)::int as dias,
           max(d.ult) as ult
      from dias d
     group by d.user_id
  )
  select (row_number() over (
            order by coalesce(t.pts, 0) desc, coalesce(t.dias, 0) desc, t.ult asc nulls last, m.user_id
          ))::int,
         m.user_id, p.full_name, p.avatar_url, coalesce(t.pts, 0), coalesce(t.dias, 0), t.ult, v_ini, v_fim
    from public.challenge_members m
    join public.profiles p on p.id = m.user_id
    left join tot t on t.user_id = m.user_id
   where m.challenge_id = p_challenge_id and m.status = 'active'
   order by 1;
end;
$$;

-- ---------------------------------------------------------------------
-- 6. Storage: depois de publicado, o autor não apaga a foto (apagar e reenviar no mesmo
--    caminho trocaria a imagem sem passar pelo filtro). Só libera quando nenhum lançamento
--    aponta para o arquivo: envio abandonado ou lançamento já apagado por
--    delete_challenge_entry. A limpeza e a exclusão de conta usam service_role.
-- ---------------------------------------------------------------------
create or replace function public._challenge_media_pode_apagar_lancamento(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_cid uuid;
  v_entry uuid;
begin
  -- Só devolve desafio se o formato bater e a pasta for a de quem chama.
  v_cid := public._challenge_media_desafio_do_meu_lancamento(p_name);
  if v_cid is null or not public.is_challenge_member(v_cid) then
    return false;
  end if;
  -- O formato já foi conferido: o nome do arquivo é um uuid.
  v_entry := split_part(split_part(p_name, '/', 3), '.', 1)::uuid;

  return not exists (
    select 1 from public.challenge_entries e
     where e.id = v_entry and e.photo_path = p_name
  );
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Grants
-- ---------------------------------------------------------------------
revoke all on function public._challenge_ranking(uuid, text, date) from public, anon, authenticated;

revoke all on function
  public.add_challenge_entry(jsonb),
  public.challenge_feed(uuid, timestamptz, uuid, int),
  public.challenge_feed_v2(uuid, timestamptz, uuid, int),
  public.challenge_activity_favorites(),
  public._challenge_media_pode_apagar_lancamento(text)
  from public, anon;

grant execute on function
  public.add_challenge_entry(jsonb),
  public.challenge_feed(uuid, timestamptz, uuid, int),
  public.challenge_feed_v2(uuid, timestamptz, uuid, int),
  public.challenge_activity_favorites(),
  public._challenge_media_pode_apagar_lancamento(text)
  to authenticated;

-- ---------------------------------------------------------------------
-- 8. Lançamento feito pelo app antigo entre a 20261222140000 e esta migration ainda estaria
--    no formato antigo (invisível no feed). Migra o que sobrou; sem nada, não faz nada.
-- ---------------------------------------------------------------------
select public._desafio_migrar_lancamentos_v2();
