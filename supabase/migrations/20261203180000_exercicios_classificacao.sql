-- =====================================================================
-- Persona Fit — Gestão de exercícios no painel + classificação por coluna
-- Spec: .specs/features/2026-12-03-gestao-exercicios/spec.md
--
-- 1. Colunas de classificação em `exercises` (foco de perna, padrão de
--    movimento, precisa de academia, finalização, prioridade de básico) +
--    `classified_manually` e `archived_at`.
-- 2. `classify_exercise(...)`: as regras que hoje vivem em regex no gerador
--    (supabase/functions/_shared/planSkeleton.ts e planValidation.ts),
--    portadas para SQL. Mesma saída do TS para o catálogo atual.
-- 3. Trigger: exercício novo (inclusive de professor) ou com nome/equipamento/
--    grupo/modalidade alterado é classificado sozinho, a não ser que alguém
--    tenha classificado à mão no painel.
-- 4. Backfill de todas as linhas.
-- 5. Funções admin_* do painel (mesmo check de admin das existentes).
-- 6. Storage: admin pode subir/trocar/apagar imagem no bucket exercise-photos.
--
-- Idempotente — pode rodar múltiplas vezes.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Colunas
-- ---------------------------------------------------------------------
alter table public.exercises
  add column if not exists muscle_focus text[] not null default '{}',
  add column if not exists movement_pattern text,
  add column if not exists needs_gym boolean,
  add column if not exists finisher_ok boolean not null default false,
  add column if not exists priority smallint,
  add column if not exists classified_manually boolean not null default false,
  add column if not exists archived_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'exercises_muscle_focus_check'
  ) then
    alter table public.exercises
      add constraint exercises_muscle_focus_check
      check (muscle_focus <@ array['gluteo','quadriceps','posterior']::text[]);
  end if;
end $$;

comment on column public.exercises.muscle_focus is
  'Foco dentro de perna (gluteo, quadriceps, posterior). Vazio fora do grupo legs.';
comment on column public.exercises.movement_pattern is
  'Padrão de movimento (ex.: agachamento, cadeira extensora). O gerador põe no máximo 2 variações do mesmo no dia.';
comment on column public.exercises.needs_gym is
  'Precisa de aparelho de academia. null = não classificado (o gerador cai no regex do nome).';
comment on column public.exercises.finisher_ok is
  'Cárdio simples da musculação que serve de finalização do treino.';
comment on column public.exercises.priority is
  '1..N = básico (menor = mais básico); 900 = incomum/evitar; null = neutro.';
comment on column public.exercises.classified_manually is
  'true = classificado à mão no painel; o trigger não recalcula mais. false = automático (classify_exercise).';
comment on column public.exercises.archived_at is
  'Oculto do catálogo (não apaga: treinos existentes seguem com imagem e vídeo).';

create index if not exists exercises_archived_at_idx
  on public.exercises (archived_at) where archived_at is not null;

-- ---------------------------------------------------------------------
-- 2. classify_exercise — porta das regras do TS
--
-- Fonte (manter em sincronia enquanto o regex existir como fallback):
--   planSkeleton.ts  : GLUTEO_RE, QUADRICEPS_RE, POSTERIOR_RE (FOCUS),
--                      EQUIPAMENTO_SEM_ACADEMIA, APARELHO_RE, AR_LIVRE_RE
--                      (isNoGymExercise)
--   planValidation.ts: CARDIO_INTENSO_RE, BASICOS, INCOMUM_RE, familia()
--
-- Case-insensitive igual ao /i do JS: `~*` e, nas letras acentuadas, as duas
-- caixas escritas na classe ([êeÊ]) — assim não depende do locale do banco
-- (com LC_CTYPE=C o `~*` só dobra ASCII).
-- ---------------------------------------------------------------------
create or replace function public.classify_exercise(
  p_name text,
  p_equipment text,
  p_group_slug text,
  p_modality text,
  out muscle_focus text[],
  out movement_pattern text,
  out needs_gym boolean,
  out finisher_ok boolean,
  out priority smallint)
language plpgsql
immutable
set search_path = public
as $$
declare
  v_name text := coalesce(p_name, '');
  -- Exercícios básicos na ordem de preferência (BASICOS em planValidation.ts).
  v_basicos text[] := array[
    'Agachamento livre (barra)',
    'Leg press 45°',
    'Cadeira extensora',
    'Elevação de quadril (ponte)',
    'Agachamento búlgaro (halteres)',
    'Stiff (halteres)',
    'Mesa flexora',
    'Cadeira abdutora',
    'Afundo (halteres)',
    'Agachamento (halteres)',
    'Cadeira flexora',
    'Agachamento sumô (halter)',
    'Panturrilha em pé (máquina)',
    'Supino reto (halteres)',
    'Supino inclinado (halteres)',
    'Flexão de braço',
    'Supino reto (barra)',
    'Crucifixo reto (halteres)',
    'Puxada frontal (pulley)',
    'Remada baixa (pulley)',
    'Remada curvada (halteres)',
    'Remada unilateral (halter)',
    'Desenvolvimento (halteres)',
    'Elevação lateral (halteres)',
    'Face pull (cabo)',
    'Rosca direta (halteres)',
    'Rosca alternada (halteres)',
    'Rosca martelo (halteres)',
    'Tríceps corda (pulley)',
    'Tríceps testa (halter)',
    'Tríceps francês (halter)',
    'Tríceps coice (halter)',
    'Prancha (frontal)',
    'Abdominal supra',
    'Prancha lateral',
    'Esteira (caminhada)',
    'Bicicleta ergométrica',
    'Elíptico',
    'Caminhada (ao ar livre)',
    'Pular corda'
  ];
  v_rank int;
  v_palavras text[];
  v_sem_academia boolean;
begin
  -- Foco: só vale para o grupo legs (ehFoco em planValidation.ts).
  muscle_focus := '{}';
  if p_group_slug = 'legs' then
    if v_name ~* ('gl[úuÚ]te|ponte|eleva[çcÇ][ãaÃ]o de quadril|abdu|coice|sum[ôoÔ]|stiff'
                  '|b[úuÚ]lgaro|terra|pull through|monster walk|hip thrust') then
      muscle_focus := muscle_focus || 'gluteo'::text;
    end if;
    if v_name ~* ('agachamento|squat|leg press|extensora|extens[ãaÃ]o|afundo|avan[çcÇ]o|hack'
                  '|step-up|passada|pistol')
       and v_name !~* 'sum[ôoÔ]|panturrilha' then
      muscle_focus := muscle_focus || 'quadriceps'::text;
    end if;
    if v_name ~* ('stiff|flexora|flex[ãaÃ]o (mesa|cadeira)|terra|pull through|good morning'
                  '|n[óoÓ]rdic|leg curl') then
      muscle_focus := muscle_focus || 'posterior'::text;
    end if;
  end if;

  -- Padrão de movimento (familia): primeira palavra antes do "(", ou as duas
  -- primeiras quando a primeira é genérica demais ("Cadeira extensora").
  v_palavras := regexp_split_to_array(
    lower(regexp_replace(split_part(v_name, '(', 1), '^\s+|\s+$', '', 'g')), '\s+');
  movement_pattern := nullif(
    case when v_palavras[1] in ('cadeira', 'elevação', 'elevacao', 'mesa')
         then array_to_string(v_palavras[1:2], ' ')
         else v_palavras[1] end,
    '');

  -- Sem academia (isNoGymExercise): ao ar livre / pular corda pelo nome; senão
  -- equipamento de casa E nome sem aparelho.
  v_sem_academia :=
    regexp_replace(v_name, '^\s+|\s+$', '', 'g') ~* '\(ao ar livre\)|^pular corda$'
    or (
      lower(p_equipment) in ('peso corporal', 'halteres', 'halter', 'elástico', 'corda')
      and v_name !~* ('p[êeÊ]ndulo|smith|m[áaÁ]quina|hack|leg press|cadeira|polia|pulley|cabo'
                      '|esteira|ergom|el[íiÍ]ptico|crosstrainer|stair|versaclimber|remo |spinning'
                      '|prowler|barra fixa|paralela|banco')
    );
  needs_gym := not coalesce(v_sem_academia, false);

  -- Finalização: cárdio simples da musculação (CARDIO_INTENSO_RE fora).
  finisher_ok := coalesce(p_group_slug = 'cardio', false)
    and coalesce(p_modality = 'musculacao', false)
    and v_name !~* ('prowler|tabata|hiit|sprint|alta intensidade|versaclimber|patina|trekking'
                    '|nata[çcÇ]|spinning|aero jump');

  -- Prioridade: básico (1..N, na ordem) > incomum (900, nome ou equipamento).
  v_rank := array_position(
    array(select lower(b) from unnest(v_basicos) b), lower(v_name));
  if v_rank is not null then
    priority := v_rank::smallint;
  elsif v_name ~* 'p[êeÊ]ndulo|smith|kettlebell|tren[óÓ]|bola su[íÍ][çÇ]a'
        or coalesce(p_equipment, '') ~* 'p[êeÊ]ndulo|smith|kettlebell|tren[óÓ]|bola su[íÍ][çÇ]a' then
    priority := 900;
  else
    priority := null;
  end if;
end;
$$;

comment on function public.classify_exercise(text, text, text, text) is
  'Classificação automática do exercício pelo nome/equipamento/grupo/modalidade. Porta das regras de planSkeleton.ts e planValidation.ts.';

-- ---------------------------------------------------------------------
-- 3. Trigger
--
-- Também dispara quando `classified_manually` volta a false (o painel
-- "devolve ao automático"): sem isso a linha ficaria com a classificação
-- manual antiga até alguém mexer no nome.
-- ---------------------------------------------------------------------
create or replace function public._exercises_classify_trg()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_slug text;
  c record;
begin
  if new.classified_manually then
    return new;
  end if;

  select g.slug into v_slug from public.exercise_groups g where g.id = new.group_id;
  select * into c from public.classify_exercise(new.name, new.equipment, v_slug, new.modality);

  new.muscle_focus := c.muscle_focus;
  new.movement_pattern := c.movement_pattern;
  new.needs_gym := c.needs_gym;
  new.finisher_ok := c.finisher_ok;
  new.priority := c.priority;
  return new;
end;
$$;

revoke all on function public._exercises_classify_trg() from public;

drop trigger if exists exercises_classify on public.exercises;
create trigger exercises_classify
  before insert or update of name, equipment, group_id, modality, classified_manually
  on public.exercises
  for each row execute function public._exercises_classify_trg();

-- ---------------------------------------------------------------------
-- 4. Backfill (não dispara o trigger: só toca as colunas de classificação)
-- ---------------------------------------------------------------------
update public.exercises e
   set (muscle_focus, movement_pattern, needs_gym, finisher_ok, priority) =
       (select c.muscle_focus, c.movement_pattern, c.needs_gym, c.finisher_ok, c.priority
          from public.classify_exercise(e.name, e.equipment, g.slug, e.modality) c)
  from public.exercise_groups g
 where g.id = e.group_id
   and not e.classified_manually;

-- ---------------------------------------------------------------------
-- 5. Funções admin_* do painel
-- Todas chamam _admin_assert() (is_admin(auth.uid())) antes de tudo.
-- ---------------------------------------------------------------------

-- Lista paginada. p_owner_id = uuid zero → só o catálogo global (owner_id null).
create or replace function public.admin_list_exercises(
  p_search text default null,
  p_group_slug text default null,
  p_modality text default null,
  p_owner_id uuid default null,
  p_only_unclassified boolean default false,
  p_include_archived boolean default false,
  p_limit int default 50,
  p_offset int default 0)
returns table (
  id uuid,
  name text,
  group_slug text,
  group_name text,
  modality text,
  equipment text,
  description text,
  video_url text,
  image_urls text[],
  is_compound boolean,
  requires_lower_limbs boolean,
  visibility text,
  owner_id uuid,
  owner_name text,
  muscle_focus text[],
  movement_pattern text,
  needs_gym boolean,
  finisher_ok boolean,
  priority smallint,
  classified_manually boolean,
  archived_at timestamptz,
  usage_count int,
  total_count int)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  perform public._admin_assert();

  return query
  with f as (
    select e.*, g.slug as g_slug, g.name as g_name
      from public.exercises e
      join public.exercise_groups g on g.id = e.group_id
     where (p_search is null or p_search = '' or e.name ilike '%' || p_search || '%')
       and (p_group_slug is null or p_group_slug = '' or g.slug = p_group_slug)
       and (p_modality is null or p_modality = '' or e.modality = p_modality)
       and (p_owner_id is null
            or (p_owner_id = '00000000-0000-0000-0000-000000000000'::uuid and e.owner_id is null)
            or e.owner_id = p_owner_id)
       and (not coalesce(p_only_unclassified, false) or e.needs_gym is null)
       and (coalesce(p_include_archived, false) or e.archived_at is null)
  ),
  tot as (select count(*)::int as n from f),
  page as (
    select f.* from f
     order by lower(f.name), f.id
     limit least(greatest(coalesce(p_limit, 50), 1), 200)
    offset greatest(coalesce(p_offset, 0), 0)
  )
  select p.id, p.name, p.g_slug, p.g_name, p.modality, p.equipment, p.description,
         p.video_url, p.image_urls, p.is_compound, p.requires_lower_limbs, p.visibility,
         p.owner_id,
         (select coalesce(nullif(o.full_name, ''), o.email) from public.profiles o
           where o.id = p.owner_id),
         p.muscle_focus, p.movement_pattern, p.needs_gym, p.finisher_ok, p.priority,
         p.classified_manually, p.archived_at,
         ((select count(distinct r.routine_id) from public.workout_routine_exercises r
            where r.exercise_id = p.id)
          + (select count(distinct t.template_id) from public.workout_template_exercises t
              where t.exercise_id = p.id))::int,
         tot.n
    from page p cross join tot
   order by lower(p.name), p.id;
end;
$$;

-- Professores com exercício próprio (filtro "professor" do painel).
create or replace function public.admin_list_exercise_owners()
returns table (owner_id uuid, owner_name text, total int)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  perform public._admin_assert();

  return query
  select e.owner_id,
         coalesce(nullif(o.full_name, ''), o.email),
         count(*)::int
    from public.exercises e
    left join public.profiles o on o.id = e.owner_id
   where e.owner_id is not null
   group by e.owner_id, o.full_name, o.email
   order by lower(coalesce(nullif(o.full_name, ''), o.email, '')), e.owner_id;
end;
$$;

-- Cria (p_id null) ou edita. Na edição só mexe nas chaves presentes em p_data.
-- Qualquer campo de classificação presente → classified_manually = true.
-- `classified_manually: false` explícito (sem campo de classificação) devolve
-- ao automático: o trigger recalcula na mesma escrita.
create or replace function public.admin_upsert_exercise(p_id uuid, p_data jsonb)
returns uuid
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  d jsonb := coalesce(p_data, '{}'::jsonb);
  v_row public.exercises%rowtype;
  v_group_id uuid;
  v_class boolean := d ?| array['muscle_focus','movement_pattern','needs_gym','finisher_ok','priority'];
begin
  perform public._admin_assert();

  if p_id is null then
    v_row.id := gen_random_uuid();
    v_row.owner_id := null;
    v_row.visibility := 'publico';
    v_row.modality := 'musculacao';
    v_row.is_compound := false;
    v_row.image_urls := '{}';
    v_row.muscle_focus := '{}';
    v_row.finisher_ok := false;
    v_row.classified_manually := false;
  else
    select * into v_row from public.exercises where id = p_id for update;
    if not found then
      raise exception 'exercise_not_found' using errcode = 'P0002';
    end if;
  end if;

  if d ? 'name' then
    v_row.name := nullif(btrim(d ->> 'name'), '');
  end if;
  if v_row.name is null then
    raise exception 'invalid_name' using errcode = '22023';
  end if;

  if d ? 'group_slug' then
    select g.id into v_group_id from public.exercise_groups g where g.slug = d ->> 'group_slug';
    if v_group_id is null then
      raise exception 'invalid_group' using errcode = '22023';
    end if;
    v_row.group_id := v_group_id;
  end if;
  if v_row.group_id is null then
    raise exception 'invalid_group' using errcode = '22023';
  end if;

  if d ? 'modality' then
    v_row.modality := coalesce(nullif(d ->> 'modality', ''), 'musculacao');
  end if;
  if d ? 'equipment' then
    v_row.equipment := nullif(btrim(d ->> 'equipment'), '');
  end if;
  if d ? 'description' then
    v_row.description := nullif(btrim(d ->> 'description'), '');
  end if;
  if d ? 'video_url' then
    v_row.video_url := nullif(btrim(d ->> 'video_url'), '');
  end if;
  if d ? 'image_urls' then
    v_row.image_urls := coalesce(
      array(select jsonb_array_elements_text(
              case when jsonb_typeof(d -> 'image_urls') = 'array' then d -> 'image_urls'
                   else '[]'::jsonb end)),
      '{}');
  end if;
  if d ? 'is_compound' then
    v_row.is_compound := (d ->> 'is_compound')::boolean;
  end if;
  if d ? 'requires_lower_limbs' then
    v_row.requires_lower_limbs := (d ->> 'requires_lower_limbs')::boolean;
  end if;
  -- Exercício criado pelo admin nasce global e público.
  if p_id is not null and d ? 'visibility' then
    v_row.visibility := d ->> 'visibility';
  end if;
  -- Catálogo global "exclusivo" não aparece para ninguém.
  if v_row.owner_id is null and v_row.visibility <> 'publico' then
    raise exception 'invalid_visibility' using errcode = '22023';
  end if;

  if d ? 'muscle_focus' then
    v_row.muscle_focus := coalesce(
      array(select distinct jsonb_array_elements_text(
              case when jsonb_typeof(d -> 'muscle_focus') = 'array' then d -> 'muscle_focus'
                   else '[]'::jsonb end)),
      '{}');
  end if;
  if d ? 'movement_pattern' then
    v_row.movement_pattern := nullif(lower(btrim(d ->> 'movement_pattern')), '');
  end if;
  if d ? 'needs_gym' then
    v_row.needs_gym := (d ->> 'needs_gym')::boolean;
  end if;
  if d ? 'finisher_ok' then
    v_row.finisher_ok := coalesce((d ->> 'finisher_ok')::boolean, false);
  end if;
  if d ? 'priority' then
    v_row.priority := (d ->> 'priority')::smallint;
  end if;

  if v_class then
    v_row.classified_manually := true;
  elsif d ? 'classified_manually' then
    v_row.classified_manually := coalesce((d ->> 'classified_manually')::boolean, false);
  end if;

  if p_id is null then
    insert into public.exercises (
      id, group_id, name, equipment, is_compound, image_urls, modality, video_url,
      requires_lower_limbs, owner_id, visibility, description,
      muscle_focus, movement_pattern, needs_gym, finisher_ok, priority, classified_manually)
    values (
      v_row.id, v_row.group_id, v_row.name, v_row.equipment, v_row.is_compound,
      v_row.image_urls, v_row.modality, v_row.video_url, v_row.requires_lower_limbs,
      v_row.owner_id, v_row.visibility, v_row.description,
      v_row.muscle_focus, v_row.movement_pattern, v_row.needs_gym, v_row.finisher_ok,
      v_row.priority, v_row.classified_manually);
  else
    update public.exercises e set
      name = v_row.name,
      group_id = v_row.group_id,
      modality = v_row.modality,
      equipment = v_row.equipment,
      description = v_row.description,
      video_url = v_row.video_url,
      image_urls = v_row.image_urls,
      is_compound = v_row.is_compound,
      requires_lower_limbs = v_row.requires_lower_limbs,
      visibility = v_row.visibility,
      muscle_focus = v_row.muscle_focus,
      movement_pattern = v_row.movement_pattern,
      needs_gym = v_row.needs_gym,
      finisher_ok = v_row.finisher_ok,
      priority = v_row.priority,
      classified_manually = v_row.classified_manually
     where e.id = p_id;
  end if;

  return v_row.id;
end;
$$;

create or replace function public.admin_set_exercise_archived(p_id uuid, p_archived boolean)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  perform public._admin_assert();

  update public.exercises
     set archived_at = case when coalesce(p_archived, false)
                            then coalesce(archived_at, now()) else null end
   where id = p_id;
  if not found then
    raise exception 'exercise_not_found' using errcode = 'P0002';
  end if;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'admin_list_exercises(text, text, text, uuid, boolean, boolean, int, int)',
    'admin_list_exercise_owners()',
    'admin_upsert_exercise(uuid, jsonb)',
    'admin_set_exercise_archived(uuid, boolean)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- 6. Storage: admin sobe imagem de exercício no mesmo bucket do app
--
-- Bucket `exercise-photos` (20260826050000), path `<auth.uid()>/<timestamp>-<n>.jpg`.
-- O admin já pode gravar na própria pasta pela policy *_own; estas liberam
-- qualquer pasta do bucket para ele trocar/apagar a foto do exercício de um
-- professor. Leitura já é pública.
-- ---------------------------------------------------------------------
drop policy if exists "exercise_photos_admin_insert" on storage.objects;
create policy "exercise_photos_admin_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'exercise-photos' and public.is_admin((select auth.uid())));

drop policy if exists "exercise_photos_admin_update" on storage.objects;
create policy "exercise_photos_admin_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'exercise-photos' and public.is_admin((select auth.uid())))
  with check (bucket_id = 'exercise-photos' and public.is_admin((select auth.uid())));

drop policy if exists "exercise_photos_admin_delete" on storage.objects;
create policy "exercise_photos_admin_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'exercise-photos' and public.is_admin((select auth.uid())));
