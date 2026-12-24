-- =====================================================================
-- Persona Fit — Desafios, Fase 1.6: detalhe do lançamento e data da foto (T32, 2026-12-23)
--
-- Guarda a data e o nome original da foto (opcionais no add_challenge_checkin), cria a RPC
-- challenge_entry_detail e passa a impedir apagar qualquer foto que um lançamento use
-- (DS-71, DS-72, DS-73, DS-74).
--
-- Nada aqui grava nem apaga em storage.objects. Idempotente.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Colunas novas do lançamento
-- ---------------------------------------------------------------------
alter table public.challenge_entries
  add column if not exists photo_taken_at timestamptz;
alter table public.challenge_entries
  add column if not exists photo_original_name text
    check (photo_original_name is null or char_length(photo_original_name) between 1 and 255);
alter table public.challenge_entries
  add column if not exists updated_at timestamptz;

-- A policy de apagar a foto procura o lançamento pelo caminho do arquivo.
create index if not exists challenge_entries_photo_path_idx
  on public.challenge_entries (photo_path) where photo_path is not null;

-- ---------------------------------------------------------------------
-- 2. Regras internas
-- ---------------------------------------------------------------------
-- Mesma regra de dataFotoDiferente no app.
create or replace function public._challenge_data_foto_diferente(p_taken timestamptz, p_local_day date, p_tz text)
returns boolean
language sql
stable
set search_path = public
as $$
  select p_taken is not null and (p_taken at time zone p_tz)::date <> p_local_day;
$$;

-- Editar e remover: até 24 h depois de cadastrado e com o desafio em andamento.
create or replace function public._challenge_lancamento_editavel(
  p_created_at timestamptz, p_starts date, p_ends date, p_tz text
)
returns boolean
language sql
stable
set search_path = public
as $$
  select p_created_at >= now() - interval '24 hours'
     and public._challenge_estado(p_starts, p_ends, p_tz) = 'andamento';
$$;

-- Parcelas dos pontos de um lançamento (DS-64), sem teto: fonte única da fórmula, usada pelo
-- cálculo do total e pelo detalhe. p_acts = [{activity_key, distance_m, calories}].
create or replace function public._challenge_checkin_parcelas(p_challenge_id uuid, p_total_min int, p_acts jsonb)
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object(
    'lancamento', c.points_per_entry,
    'atividades', a.pontos_atividades::int,
    'tempo', case when coalesce(c.time_step_min, 0) > 0
               then (greatest(coalesce(p_total_min, 0), 0) / c.time_step_min) * c.points_per_time
               else 0 end,
    'km', floor(a.metros * c.points_per_km / 1000)::int,
    'kcal', (floor(a.kcal / 100) * c.points_per_100kcal)::int
  )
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

-- Mesma assinatura e mesmo resultado de antes: agora é a soma das parcelas.
create or replace function public._challenge_checkin_points(p_challenge_id uuid, p_total_min int, p_acts jsonb)
returns int
language sql
stable
set search_path = public
as $$
  select (x.p ->> 'lancamento')::int + (x.p ->> 'atividades')::int + (x.p ->> 'tempo')::int
       + (x.p ->> 'km')::int + (x.p ->> 'kcal')::int
  from (select public._challenge_checkin_parcelas(p_challenge_id, p_total_min, p_acts) as p) x;
$$;

-- Metadados da foto vindos do app. Nunca lança: o que não presta vira nulo.
create or replace function public._challenge_ler_foto_meta(p jsonb)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_txt text;
  v_taken timestamptz;
  v_nome text;
begin
  if jsonb_typeof(p -> 'photo_taken_at') = 'string' then
    v_txt := p ->> 'photo_taken_at';
    -- Só ISO com fuso: o cast sozinho aceitaria 'now', 'infinity' e hora sem fuso.
    if v_txt ~ '^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}(:?\d{2})?)$' then
      begin
        v_taken := v_txt::timestamptz;
      exception when others then
        v_taken := null;
      end;
    end if;
  end if;

  if jsonb_typeof(p -> 'photo_original_name') = 'string' then
    v_nome := left(nullif(btrim(p ->> 'photo_original_name', E' \t\r\n'), ''), 255);
  end if;

  return jsonb_build_object('photo_taken_at', v_taken, 'photo_original_name', v_nome);
end;
$$;

-- ---------------------------------------------------------------------
-- 3. add_challenge_checkin: mesmo retorno e validações; grava os metadados da foto.
-- ---------------------------------------------------------------------
create or replace function public.add_challenge_checkin(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := public._desafio_uid();
  v_r jsonb;
  v_meta jsonb;
begin
  v_r := public._challenge_gravar_lancamento(v_uid, p, true);
  v_meta := public._challenge_ler_foto_meta(p);

  -- Sem data nem nome não há o que gravar.
  if v_meta ->> 'photo_taken_at' is null and v_meta ->> 'photo_original_name' is null then
    return v_r;
  end if;

  -- created_at = now(): só o lançamento gravado nesta transação. Reenvio de um lançamento
  -- que já existia não mexe nos metadados (seria editar fora do prazo).
  update public.challenge_entries e
     set photo_taken_at = (v_meta ->> 'photo_taken_at')::timestamptz,
         photo_original_name = v_meta ->> 'photo_original_name'
   where e.id = (v_r ->> 'entry_id')::uuid
     and e.user_id = v_uid
     and e.created_at = now()
     and e.photo_taken_at is null
     and e.photo_original_name is null;

  return v_r;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Detalhe do lançamento, só para membro ativo. Lançamento inexistente, de outro desafio
--    ou de autor inativo respondem igual: desafio_nao_encontrado.
-- ---------------------------------------------------------------------
create or replace function public.challenge_entry_detail(p_entry_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := public._desafio_uid();
  v_e public.challenge_entries;
  v_c public.challenges;
  v_nome text;
  v_avatar text;
  v_lista_atividades jsonb;
begin
  select e.* into v_e
    from public.challenge_entries e
    join public.challenge_members m
      on m.challenge_id = e.challenge_id and m.user_id = e.user_id and m.status = 'active'
   where e.id = p_entry_id;
  if not found then
    raise exception 'desafio_nao_encontrado';
  end if;
  perform public._desafio_exigir_membro(v_e.challenge_id);

  select * into v_c from public.challenges c where c.id = v_e.challenge_id;
  select p.full_name, p.avatar_url into v_nome, v_avatar from public.profiles p where p.id = v_e.user_id;

  select
    coalesce(jsonb_agg(jsonb_build_object(
      'position', x.position,
      'activity_key', x.activity_key,
      'label', case when x.activity_key = 'outro' then coalesce(x.activity_label, t.label) else t.label end,
      'kind', t.kind,
      'is_outro', x.activity_key = 'outro',
      'started_at', x.started_at,
      'duration_min', x.duration_min,
      'distance_m', x.distance_m,
      'calories', x.calories,
      'points', coalesce(r.points, 0)
    ) order by x.position), '[]'::jsonb)
    into v_lista_atividades
    from public.challenge_entry_activities x
    join public.activity_types t on t.key = x.activity_key
    left join public.challenge_activity_rules r
      on r.challenge_id = v_e.challenge_id and r.activity_key = x.activity_key
   where x.entry_id = v_e.id;

  return jsonb_build_object(
    'entry_id', v_e.id,
    'challenge_id', v_e.challenge_id,
    'timezone', v_c.timezone,
    'user_id', v_e.user_id,
    'full_name', v_nome,
    'avatar_url', v_avatar,
    'title', v_e.title,
    'local_day', v_e.local_day,
    'started_at', v_e.started_at,
    'total_minutes', v_e.total_minutes,
    'points_raw', v_e.points_raw,
    'photo_path', case when v_e.photo_status = 'visible' then v_e.photo_path else null end,
    'photo_taken_at', v_e.photo_taken_at,
    'photo_original_name', v_e.photo_original_name,
    'created_at', v_e.created_at,
    'updated_at', v_e.updated_at,
    'data_foto_diferente',
      public._challenge_data_foto_diferente(v_e.photo_taken_at, v_e.local_day, v_c.timezone),
    'is_mine', v_e.user_id = v_uid,
    'pode_editar',
      v_e.user_id = v_uid
      and public._challenge_lancamento_editavel(v_e.created_at, v_c.starts_on, v_c.ends_on, v_c.timezone),
    'activities', v_lista_atividades,
    -- As regras ficam travadas depois que o desafio começa, então as parcelas somam o
    -- points_raw gravado.
    'pontos', public._challenge_checkin_parcelas(v_e.challenge_id, v_e.total_minutes, v_lista_atividades)
      || jsonb_build_object('total', v_e.points_raw)
  );
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Storage: nenhuma foto que um lançamento usa é apagada, qualquer que seja o nome do
--    arquivo (com troca de foto o nome deixa de ser o id do lançamento). A policy
--    challenge_media_delete_lancamento não muda.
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
begin
  -- Só devolve desafio se o formato bater e a pasta for a de quem chama.
  v_cid := public._challenge_media_desafio_do_meu_lancamento(p_name);
  if v_cid is null or not public.is_challenge_member(v_cid) then
    return false;
  end if;

  return not exists (select 1 from public.challenge_entries e where e.photo_path = p_name);
end;
$$;

-- ---------------------------------------------------------------------
-- 6. Grants
-- ---------------------------------------------------------------------
revoke all on function
  public._challenge_data_foto_diferente(timestamptz, date, text),
  public._challenge_lancamento_editavel(timestamptz, date, date, text),
  public._challenge_ler_foto_meta(jsonb),
  public._challenge_checkin_parcelas(uuid, int, jsonb),
  public._challenge_checkin_points(uuid, int, jsonb)
  from public, anon, authenticated;

revoke all on function
  public.add_challenge_checkin(jsonb),
  public.challenge_entry_detail(uuid),
  public._challenge_media_pode_apagar_lancamento(text)
  from public, anon;

grant execute on function
  public.add_challenge_checkin(jsonb),
  public.challenge_entry_detail(uuid),
  public._challenge_media_pode_apagar_lancamento(text)
  to authenticated;
