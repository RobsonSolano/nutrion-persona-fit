-- =====================================================================
-- Persona Fit — Funções do admin para os pedidos de inclusão no catálogo
-- Spec: .specs/features/2026-12-29-importar-treino-pdf (CA-04 a CA-07)
--
-- Listar, contar, aprovar (mesmo id), recusar e juntar com um exercício
-- global. Vale para os pedidos pendentes e, em aprovar/juntar, também para
-- os públicos de professor antigos. Esta migration não altera nenhuma linha.
--
-- Idempotente — pode rodar múltiplas vezes.
-- =====================================================================

create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- ---------------------------------------------------------------------
-- 1. Tabelas que apontam para exercises(id)
-- Juntar reponta todas elas. FK nova para exercises(id) precisa entrar aqui
-- (o teste exercicio_pedido_admin compara com o catálogo do Postgres).
-- ---------------------------------------------------------------------
create or replace function public._exercise_ref_tables()
returns text[]
language sql
immutable
set search_path = public
as $$
  select array['workout_routine_exercises', 'workout_template_exercises', 'workout_logs']::text[];
$$;

-- O Supabase concede execute por padrão a anon e authenticated.
revoke all on function public._exercise_ref_tables() from public, anon, authenticated;

-- A contagem de uso e o juntar filtram por exercise_id (workout_logs já
-- tem índice).
create index if not exists workout_routine_exercises_exercise_id_idx
  on public.workout_routine_exercises (exercise_id);
create index if not exists workout_template_exercises_exercise_id_idx
  on public.workout_template_exercises (exercise_id);

-- ---------------------------------------------------------------------
-- 2. Listar e contar
-- p_kind 'pendentes' = pedidos aguardando; 'legado' = públicos de professor
-- publicados antes desta regra.
-- ---------------------------------------------------------------------
create or replace function public.admin_list_exercise_requests(
  p_kind text default 'pendentes',
  p_limit int default 50,
  p_offset int default 0)
returns table (
  id uuid,
  name text,
  group_slug text,
  group_name text,
  modality text,
  equipment text,
  image_urls text[],
  requires_lower_limbs boolean,
  owner_id uuid,
  owner_name text,
  created_by uuid,
  public_request_status text,
  public_requested_at timestamptz,
  created_at timestamptz,
  usage_routines int,
  usage_templates int,
  similar jsonb,
  total_count int)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  perform public._admin_assert();

  if p_kind is null or p_kind not in ('pendentes', 'legado') then
    raise exception 'invalid_kind' using errcode = '22023';
  end if;

  return query
  with f as (
    select e.*, g.slug as g_slug, g.name as g_name,
           -- pendentes pela data do pedido; legado não tem pedido.
           case when p_kind = 'pendentes' then e.public_requested_at
                else e.created_at end as ord_at
      from public.exercises e
      join public.exercise_groups g on g.id = e.group_id
     where case when p_kind = 'pendentes' then e.public_request_status = 'pendente'
                else e.visibility = 'publico' and e.owner_id is not null end
  ),
  tot as (select count(*)::int as n from f),
  page as (
    select f.* from f
     order by f.ord_at, f.id
     limit least(greatest(coalesce(p_limit, 50), 1), 200)
    offset greatest(coalesce(p_offset, 0), 0)
  )
  select p.id, p.name, p.g_slug, p.g_name, p.modality, p.equipment, p.image_urls,
         p.requires_lower_limbs, p.owner_id,
         (select coalesce(nullif(o.full_name, ''), o.email) from public.profiles o
           where o.id = p.owner_id),
         p.created_by, p.public_request_status, p.public_requested_at, p.created_at,
         (select count(*)::int from public.workout_routine_exercises r
           where r.exercise_id = p.id),
         (select count(*)::int from public.workout_template_exercises t
           where t.exercise_id = p.id),
         coalesce((
           select jsonb_agg(
                    jsonb_build_object('id', s.id, 'name', s.name, 'group_slug', s.slug,
                                       'similarity', round(s.sim::numeric, 2))
                    order by s.sim desc, s.name, s.id)
             from (
               select c.id, c.name, cg.slug,
                      extensions.similarity(
                        extensions.unaccent(lower(c.name)),
                        extensions.unaccent(lower(p.name))) as sim
                 from public.exercises c
                 join public.exercise_groups cg on cg.id = c.group_id
                where c.owner_id is null
                  and c.archived_at is null
                order by sim desc, c.name, c.id
                limit 3
             ) s
            -- 0.3 é o corte padrão do pg_trgm: abaixo disso não é parecido.
            where s.sim >= 0.3
         ), '[]'::jsonb),
         tot.n
    from page p cross join tot
   order by p.ord_at, p.id;
end;
$$;

create or replace function public.admin_count_exercise_requests()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._admin_assert();

  return (
    select jsonb_build_object(
             'pendentes', count(*) filter (where public_request_status = 'pendente'),
             'legado', count(*) filter (where visibility = 'publico' and owner_id is not null))
      from public.exercises);
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Aprovar: a própria linha vira catálogo global, com o mesmo id
-- ---------------------------------------------------------------------
create or replace function public.admin_approve_exercise_request(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_row public.exercises%rowtype;
begin
  perform public._admin_assert();

  select * into v_row from public.exercises where id = p_id for update;
  if not found then
    raise exception 'exercise_not_found' using errcode = 'P0002';
  end if;
  if v_row.owner_id is null
     or (v_row.public_request_status is distinct from 'pendente'
         and v_row.visibility <> 'publico') then
    raise exception 'not_a_request' using errcode = '22023';
  end if;
  if v_row.requires_lower_limbs is null then
    raise exception 'classifique ''exige membros inferiores'' antes de aprovar'
      using errcode = '22023';
  end if;
  begin
    update public.exercises set
      owner_id = null,
      visibility = 'publico',
      created_by = coalesce(created_by, owner_id),
      public_request_status = 'aprovado',
      public_reviewed_at = now(),
      public_review_note = null
     where id = p_id;
  exception when unique_violation then
    -- Já há global com esse nome no grupo (exercises_seed_group_name_uk).
    raise exception 'Já existe no catálogo — use Juntar' using errcode = '23505';
  end;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Recusar: segue particular do professor
-- ---------------------------------------------------------------------
create or replace function public.admin_reject_exercise_request(p_id uuid, p_note text)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_status text;
  v_note text := btrim(coalesce(p_note, ''), E' \t\r\n');
begin
  perform public._admin_assert();

  select public_request_status into v_status
    from public.exercises where id = p_id for update;
  if not found then
    raise exception 'exercise_not_found' using errcode = 'P0002';
  end if;
  if v_status is distinct from 'pendente' then
    raise exception 'not_a_request' using errcode = '22023';
  end if;
  if char_length(v_note) not between 1 and 200 then
    raise exception 'Informe o motivo da recusa (até 200 caracteres)' using errcode = '22023';
  end if;

  update public.exercises set
    public_request_status = 'recusado',
    public_reviewed_at = now(),
    public_review_note = v_note
   where id = p_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Juntar: troca as referências pelo global e apaga o pedido
-- exercise_name (o que o aluno vê) não muda; as fotos ficam no storage.
-- ---------------------------------------------------------------------
create or replace function public.admin_merge_exercise_request(p_id uuid, p_target_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_owner uuid;
  v_table text;
begin
  perform public._admin_assert();

  select owner_id into v_owner from public.exercises where id = p_id for update;
  if not found then
    raise exception 'exercise_not_found' using errcode = 'P0002';
  end if;
  if v_owner is null then
    raise exception 'not_a_request' using errcode = '22023';
  end if;

  -- Trava o destino para não ser ocultado nem apagado no meio da troca.
  perform 1 from public.exercises
   where id = p_target_id and owner_id is null and archived_at is null
     for share;
  if not found then
    raise exception 'O destino precisa ser do catálogo global e não pode estar oculto'
      using errcode = '22023';
  end if;

  foreach v_table in array public._exercise_ref_tables() loop
    execute format('update public.%I set exercise_id = $1 where exercise_id = $2', v_table)
      using p_target_id, p_id;
  end loop;

  delete from public.exercises where id = p_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 6. Permissões
-- ---------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'admin_list_exercise_requests(text, int, int)',
    'admin_count_exercise_requests()',
    'admin_approve_exercise_request(uuid)',
    'admin_reject_exercise_request(uuid, text)',
    'admin_merge_exercise_request(uuid, uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
