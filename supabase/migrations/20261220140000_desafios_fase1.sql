-- =====================================================================
-- Desafios, Fase 1 — banco: liberação gradual, catálogo, tabelas, RLS e RPCs (2026-12-20)
-- Spec: .specs/features/2026-12-20-desafios/spec.md · Plano: tasks.md (T01; T04 completa no fim)
--
-- Uma migration por fase, idempotente (pode rodar 2x). Tudo com RLS ligada; escrita só por
-- RPC security definer com search_path fixo; quem não é membro ativo só lê o que as RPCs devolvem.
-- Tudo apaga em cascata a partir de profiles (exclusão de conta já limpa o banco).
--
-- ATENÇÃO: `alter type ... add value` não pode ser USADO na mesma transação em que foi criado.
-- Esta migration só acrescenta os valores de push_type; nenhum SQL daqui os usa.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Liberação gradual (DS-01) — mesmo padrão de cardio_liberado()
--    liberado = app_config.desafios_liberado OU usuário em desafios_liberados.
-- ---------------------------------------------------------------------
alter table public.app_config
  add column if not exists desafios_liberado boolean not null default false;

-- Lista em tabela própria (app_config é legível por qualquer um, a lista não pode vazar).
-- RLS ligada e nenhuma policy: só service role e a RPC security definer leem.
create table if not exists public.desafios_liberados (
  user_id uuid primary key references auth.users (id) on delete cascade,
  observacao text,
  created_at timestamptz not null default now()
);

comment on table public.desafios_liberados is
  'Usuários com os Desafios liberados enquanto app_config.desafios_liberado = false. Sem policies: nunca exposta ao app.';

alter table public.desafios_liberados enable row level security;
revoke all on public.desafios_liberados from anon, authenticated;

-- Valores iniciais: dev, revisão da Apple e revisão da Google (mesmos ids de cardio_liberados).
-- O join com auth.users evita falha de FK em bancos onde esses usuários não existem.
insert into public.desafios_liberados (user_id, observacao)
select v.id, v.obs
  from (values
    ('4c2c6c6f-6871-4f13-a587-bf469d19975f'::uuid, 'dev (robsonsolano06@gmail.com)'),
    ('39078131-fcf8-4b97-b246-d02238950ada'::uuid, 'revisão Apple (rsolanoodev+revisaoapple@gmail.com)'),
    ('a6aa147d-bc3a-4ab6-890c-0e2d16f83434'::uuid, 'revisão Google (rsolanoodev+review@gmail.com)')
  ) as v(id, obs)
  join auth.users u on u.id = v.id
on conflict (user_id) do nothing;

create or replace function public.desafios_liberado()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select c.desafios_liberado from public.app_config c where c.id = true), false)
      or (
        auth.uid() is not null
        and exists (select 1 from public.desafios_liberados l where l.user_id = auth.uid())
      );
$$;

revoke all on function public.desafios_liberado() from public, anon;
grant execute on function public.desafios_liberado() to authenticated;

-- ---------------------------------------------------------------------
-- 2. Tipos de push (DS-16)
-- ---------------------------------------------------------------------
alter type public.push_type add value if not exists 'challenge_join_request';
alter type public.push_type add value if not exists 'challenge_join_approved';

-- ---------------------------------------------------------------------
-- 3. Catálogo de atividades (leitura para autenticados; escrita só migration)
-- ---------------------------------------------------------------------
create table if not exists public.activity_types (
  key text primary key,
  label text not null,
  category text not null,
  kind text not null check (kind in ('dist', 'tempo', 'habito', 'outro')),
  max_kmh numeric check (max_kmh is null or max_kmh > 0),
  sort int not null,
  active boolean not null default true
);

comment on table public.activity_types is
  'Catálogo de atividades dos Desafios. max_kmh = velocidade máxima aceita (DS-14). Escrita só por migration.';

alter table public.activity_types enable row level security;
revoke all on public.activity_types from anon, authenticated;
grant select on public.activity_types to authenticated;

drop policy if exists "activity_types_select" on public.activity_types;
create policy "activity_types_select" on public.activity_types
  for select to authenticated using (true);

insert into public.activity_types (key, label, category, kind, max_kmh, sort) values
  ('musculacao',       'Musculação',        'Musculação',         'tempo', null, 10),
  ('corrida',          'Corrida',           'Corrida e caminhada','dist',  25,   20),
  ('caminhada',        'Caminhada',         'Corrida e caminhada','dist',  9,    30),
  ('trilha',           'Trilha',            'Corrida e caminhada','dist',  9,    40),
  ('ciclismo',         'Ciclismo',          'Ciclismo',           'dist',  60,   50),
  ('mountain_bike',    'Mountain bike',     'Ciclismo',           'dist',  60,   60),
  ('funcional',        'Funcional',         'Funcional',          'tempo', null, 70),
  ('crossfit',         'Crossfit',          'Funcional',          'tempo', null, 80),
  ('hiit',             'HIIT',              'Funcional',          'tempo', null, 90),
  ('esteira',          'Esteira',           'Máquinas de cárdio', 'dist',  25,   100),
  ('bike_ergometrica', 'Bike ergométrica',  'Máquinas de cárdio', 'dist',  60,   110),
  ('eliptico',         'Elíptico',          'Máquinas de cárdio', 'tempo', null, 120),
  ('remo',             'Remo',              'Máquinas de cárdio', 'tempo', null, 130),
  ('escada',           'Escada',            'Máquinas de cárdio', 'tempo', null, 140),
  ('yoga',             'Yoga',              'Mente e corpo',      'tempo', null, 150),
  ('pilates',          'Pilates',           'Mente e corpo',      'tempo', null, 160),
  ('alongamento',      'Alongamento',       'Mente e corpo',      'tempo', null, 170),
  ('boxe',             'Boxe',              'Lutas',              'tempo', null, 180),
  ('muay_thai',        'Muay thai',         'Lutas',              'tempo', null, 190),
  ('jiu_jitsu',        'Jiu-jítsu',         'Lutas',              'tempo', null, 200),
  ('judo',             'Judô',              'Lutas',              'tempo', null, 210),
  ('futebol',          'Futebol',           'Esportes',           'tempo', null, 220),
  ('volei',            'Vôlei',             'Esportes',           'tempo', null, 230),
  ('basquete',         'Basquete',          'Esportes',           'tempo', null, 240),
  ('tenis',            'Tênis',             'Esportes',           'tempo', null, 250),
  ('beach_tennis',     'Beach tennis',      'Esportes',           'tempo', null, 260),
  ('danca',            'Dança',             'Esportes',           'tempo', null, 270),
  ('natacao',          'Natação',           'Esportes',           'dist',  null, 280),
  ('outro',            'Outro',             'Outro',              'outro', null, 999)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- 4. Tabelas
-- ---------------------------------------------------------------------
create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 3 and 40),
  description text check (description is null or char_length(description) <= 280),
  invite_code text not null unique check (invite_code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  starts_on date not null,
  ends_on date not null,
  timezone text not null default 'America/Sao_Paulo',
  main_period text not null default 'day' check (main_period in ('day', 'week', 'month', 'all')),
  cover_preset text not null default 'neon' check (cover_preset in ('neon', 'violeta', 'pista')),
  cover_path text,          -- F2
  cover_hidden_at timestamptz, -- F2
  scoring_preset text not null check (scoring_preset in ('presenca', 'minutos', 'calorias', 'distancia', 'personalizado')),
  points_per_entry int not null default 0 check (points_per_entry between 0 and 1000),
  points_per_time int not null default 0 check (points_per_time between 0 and 1000),
  time_step_min int,
  points_per_km int not null default 0 check (points_per_km between 0 and 1000),
  points_per_100kcal int not null default 0 check (points_per_100kcal between 0 and 1000),
  daily_points_cap int check (daily_points_cap is null or daily_points_cap between 1 and 10000),
  max_entries_per_day int not null default 3 check (max_entries_per_day between 1 and 10),
  backlog_days int not null default 1 check (backlog_days between 0 and 7),
  allow_other boolean not null default true,
  max_members int not null default 40 check (max_members between 1 and 40),
  created_at timestamptz not null default now(),
  constraint challenges_datas_ok check (ends_on >= starts_on and ends_on <= starts_on + 365),
  constraint challenges_tempo_ok check (
    (points_per_time = 0 and time_step_min is null)
    or (points_per_time > 0 and time_step_min in (5, 10, 15, 30, 60))
  )
);

create index if not exists challenges_owner_idx on public.challenges (owner_id);

create table if not exists public.challenge_activity_rules (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  activity_key text not null references public.activity_types (key),
  points int not null check (points between 0 and 1000),
  primary key (challenge_id, activity_key)
);

create table if not exists public.challenge_members (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  status text not null check (status in ('pending', 'active', 'rejected', 'removed', 'left', 'banned')),
  auto_post boolean not null default false, -- F3
  requested_code text,
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references public.profiles (id) on delete set null,
  primary key (challenge_id, user_id)
);

create index if not exists challenge_members_user_idx on public.challenge_members (user_id, status);

-- Só a tabela e a RLS aqui; as RPCs de lançamento são da T04.
create table if not exists public.challenge_entries (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  checkin_id uuid not null default gen_random_uuid(),
  activity_key text not null references public.activity_types (key),
  activity_label text check (activity_label is null or char_length(activity_label) <= 40),
  title text check (title is null or char_length(title) <= 60),
  occurred_at timestamptz not null,
  local_day date not null,
  duration_min int not null check (duration_min between 1 and 300),
  distance_m numeric check (distance_m is null or distance_m >= 0),
  calories int check (calories is null or calories between 0 and 2000),
  source text not null default 'manual' check (source in ('manual', 'workout_session', 'cardio_activity')),
  session_id uuid references public.workout_sessions (id) on delete cascade,
  points_raw int not null default 0,
  photo_path text,  -- F2
  photo_status text not null default 'none' check (photo_status in ('none', 'visible', 'hidden', 'removed')), -- F2
  created_at timestamptz not null default now(),
  unique (challenge_id, session_id)
);

create index if not exists challenge_entries_feed_idx
  on public.challenge_entries (challenge_id, occurred_at desc, id desc);
create index if not exists challenge_entries_session_idx
  on public.challenge_entries (session_id) where session_id is not null;
create index if not exists challenge_entries_user_idx
  on public.challenge_entries (user_id, challenge_id);

-- Aceite dos termos de convivência (DS-04) e tentativas de código (DS-09):
-- RLS ligada e nenhuma policy (só as RPCs security definer tocam).
create table if not exists public.challenge_terms_acceptances (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  version text not null,
  accepted_at timestamptz not null default now()
);

create table if not exists public.challenge_join_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  attempted_at timestamptz not null default now()
);

create index if not exists challenge_join_attempts_user_idx
  on public.challenge_join_attempts (user_id, attempted_at desc);

-- ---------------------------------------------------------------------
-- 5. RLS
-- ---------------------------------------------------------------------
alter table public.challenges enable row level security;
alter table public.challenge_activity_rules enable row level security;
alter table public.challenge_members enable row level security;
alter table public.challenge_entries enable row level security;
alter table public.challenge_terms_acceptances enable row level security;
alter table public.challenge_join_attempts enable row level security;

-- Escrita só por RPC security definer: o app autenticado só ganha select (e delete do próprio lançamento).
revoke all on public.challenges, public.challenge_activity_rules, public.challenge_members,
  public.challenge_entries, public.challenge_terms_acceptances, public.challenge_join_attempts
  from anon, authenticated;
grant select on public.challenges, public.challenge_activity_rules, public.challenge_members,
  public.challenge_entries to authenticated;
grant delete on public.challenge_entries to authenticated;

-- Evita recursão de RLS: consulta challenge_members como dono da função.
create or replace function public.is_challenge_member(p_challenge_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.challenge_members m
     where m.challenge_id = p_challenge_id
       and m.user_id = auth.uid()
       and m.status = 'active'
  );
$$;

revoke all on function public.is_challenge_member(uuid) from public, anon;
grant execute on function public.is_challenge_member(uuid) to authenticated;

drop policy if exists "challenges_select" on public.challenges;
create policy "challenges_select" on public.challenges
  for select to authenticated
  using (owner_id = auth.uid() or public.is_challenge_member(id));

drop policy if exists "challenge_rules_select" on public.challenge_activity_rules;
create policy "challenge_rules_select" on public.challenge_activity_rules
  for select to authenticated
  using (public.is_challenge_member(challenge_id));

-- A própria linha (inclusive pendente) ou os ativos do mesmo desafio, para quem é ativo.
drop policy if exists "challenge_members_select" on public.challenge_members;
create policy "challenge_members_select" on public.challenge_members
  for select to authenticated
  using (
    user_id = auth.uid()
    or (status = 'active' and public.is_challenge_member(challenge_id))
  );

drop policy if exists "challenge_entries_select" on public.challenge_entries;
create policy "challenge_entries_select" on public.challenge_entries
  for select to authenticated
  using (public.is_challenge_member(challenge_id));

drop policy if exists "challenge_entries_delete_own" on public.challenge_entries;
create policy "challenge_entries_delete_own" on public.challenge_entries
  for delete to authenticated
  using (
    user_id = auth.uid()
    and created_at > now() - interval '24 hours'
    and public.is_challenge_member(challenge_id)
  );

-- ---------------------------------------------------------------------
-- 6. Helpers internos (nunca expostos ao app)
-- ---------------------------------------------------------------------
create or replace function public._challenge_estado(p_starts date, p_ends date, p_tz text)
returns text
language sql
stable
set search_path = public
as $$
  select case
    when (now() at time zone p_tz)::date < p_starts then 'futuro'
    when (now() at time zone p_tz)::date > p_ends then 'encerrado'
    else 'andamento'
  end;
$$;

create or replace function public._desafio_uid()
returns uuid
language plpgsql
stable
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  return v_uid;
end;
$$;

-- Professor nunca usa Desafios; o servidor também recusa.
create or replace function public._desafio_recusar_professor(p_uid uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  select role into v_role from public.profiles where id = p_uid;
  if v_role is null or v_role = 'professor' then
    raise exception 'desafios_indisponivel';
  end if;
end;
$$;

-- Ordem: logado (feito antes) → professor → flag → termos → plano (DS-01, DS-04, DS-07).
create or replace function public._desafio_gate_entrada(p_uid uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._desafio_recusar_professor(p_uid);

  if not public.desafios_liberado() then
    raise exception 'desafios_indisponivel';
  end if;

  if not exists (select 1 from public.challenge_terms_acceptances t where t.user_id = p_uid) then
    raise exception 'desafios_termos_pendentes';
  end if;

  -- Abaixo de Premium: 1 desafio por vez (active/pending em desafio não encerrado, inclusive o que organiza).
  -- Premium/Elite (próprio ou herdado do professor) é ilimitado. Trial de servidor é Pro: não passa.
  if public._tier_rank(public._resolve_entitlement(p_uid) ->> 'tier') < public._tier_rank('premium')
     and exists (
       select 1
         from public.challenge_members m
         join public.challenges c on c.id = m.challenge_id
        where m.user_id = p_uid
          and m.status in ('active', 'pending')
          and public._challenge_estado(c.starts_on, c.ends_on, c.timezone) <> 'encerrado'
     ) then
    raise exception 'needs_upgrade:challenge_multi' using errcode = 'PT402';
  end if;
end;
$$;

-- Dono do desafio: não-membro ativo recebe desafio_nao_encontrado; membro que não é dono, desafio_sem_permissao.
create or replace function public._desafio_dono(p_challenge_id uuid)
returns public.challenges
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_c public.challenges;
begin
  select m.role into v_role
    from public.challenge_members m
   where m.challenge_id = p_challenge_id and m.user_id = auth.uid() and m.status = 'active';

  if v_role is null then
    raise exception 'desafio_nao_encontrado';
  end if;
  if v_role <> 'owner' then
    raise exception 'desafio_sem_permissao';
  end if;

  select * into v_c from public.challenges where id = p_challenge_id;
  return v_c;
end;
$$;

-- Membro ativo (inclui o dono). Senão, não revela se o desafio existe.
create or replace function public._desafio_exigir_membro(p_challenge_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.challenge_members m
     where m.challenge_id = p_challenge_id and m.user_id = auth.uid() and m.status = 'active'
  ) then
    raise exception 'desafio_nao_encontrado';
  end if;
end;
$$;

create or replace function public._desafio_normalizar_codigo(p_code text)
returns text
language sql
immutable
as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

-- 8 caracteres de ABCDEFGHJKLMNPQRSTUVWXYZ23456789 (32 símbolos: byte % 32 é uniforme).
-- gen_random_uuid() é aleatório criptográfico; os bytes 0-5 e 10-11 não têm bits fixos de versão.
create or replace function public._desafio_gerar_codigo()
returns text
language plpgsql
set search_path = public
as $$
declare
  c_alfabeto constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_codigo text;
  v_idx int[] := array[0, 1, 2, 3, 4, 5, 10, 11];
  v_i int;
begin
  loop
    v_bytes := uuid_send(gen_random_uuid());
    v_codigo := '';
    for v_i in 1..8 loop
      v_codigo := v_codigo || substr(c_alfabeto, (get_byte(v_bytes, v_idx[v_i]) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.challenges c where c.invite_code = v_codigo);
  end loop;
  return v_codigo;
end;
$$;

-- 10 tentativas por hora por usuário (DS-09).
create or replace function public._desafio_checar_tentativas(p_uid uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.challenge_join_attempts a
       where a.user_id = p_uid and a.attempted_at > now() - interval '1 hour') >= 10 then
    raise exception 'desafio_muitas_tentativas';
  end if;
end;
$$;

create or replace function public._desafio_registrar_tentativa(p_uid uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.challenge_join_attempts
   where user_id = p_uid and attempted_at < now() - interval '1 day';
  insert into public.challenge_join_attempts (user_id) values (p_uid);
end;
$$;

-- Lê um inteiro de um jsonb: ausente/null → null; não numérico ou fracionário → erro p_err.
create or replace function public._desafio_jint(p jsonb, p_key text, p_err text)
returns int
language plpgsql
immutable
as $$
declare
  v jsonb := p -> p_key;
  n numeric;
begin
  if v is null or jsonb_typeof(v) = 'null' then
    return null;
  end if;
  if jsonb_typeof(v) <> 'number' then
    raise exception '%', p_err;
  end if;
  n := (v #>> '{}')::numeric;
  if n <> trunc(n) or n < -1000000 or n > 1000000 then
    raise exception '%', p_err;
  end if;
  return n::int;
end;
$$;

-- Data 'AAAA-MM-DD' → date; qualquer outra coisa → desafio_datas_invalidas.
create or replace function public._desafio_jdate(p jsonb, p_key text)
returns date
language plpgsql
immutable
as $$
declare
  v jsonb := p -> p_key;
begin
  if v is null or jsonb_typeof(v) <> 'string' or (v #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'desafio_datas_invalidas';
  end if;
  begin
    return (v #>> '{}')::date;
  exception when others then
    raise exception 'desafio_datas_invalidas';
  end;
end;
$$;

-- Pontuação: modos prontos preenchem as colunas; Personalizado é validado (DS-19).
-- Devolve {scoring_preset, points_per_entry, points_per_time, time_step_min, points_per_km,
-- points_per_100kcal, daily_points_cap, rules:[{activity_key, points}]} (rules só com points > 0).
create or replace function public._desafio_pontuacao(p jsonb)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  c_err constant text := 'desafio_pontuacao_invalida';
  v_preset text;
  v_ppe int;
  v_ppt int;
  v_step int;
  v_cap int;
  v_regras jsonb := '[]'::jsonb;
  v_arr jsonb;
  v_el jsonb;
  v_key text;
  v_pts int;
  v_vistas text[] := '{}';
  v_algum_positivo boolean := false;
begin
  if jsonb_typeof(p -> 'scoring_preset') is distinct from 'string' then
    raise exception '%', c_err;
  end if;
  v_preset := p ->> 'scoring_preset';

  if v_preset = 'presenca' then
    return jsonb_build_object('scoring_preset', v_preset, 'points_per_entry', 10, 'points_per_time', 0,
      'time_step_min', null, 'points_per_km', 0, 'points_per_100kcal', 0, 'daily_points_cap', 20, 'rules', '[]'::jsonb);
  elsif v_preset = 'minutos' then
    return jsonb_build_object('scoring_preset', v_preset, 'points_per_entry', 0, 'points_per_time', 10,
      'time_step_min', 10, 'points_per_km', 0, 'points_per_100kcal', 0, 'daily_points_cap', 120, 'rules', '[]'::jsonb);
  elsif v_preset = 'calorias' then
    return jsonb_build_object('scoring_preset', v_preset, 'points_per_entry', 0, 'points_per_time', 0,
      'time_step_min', null, 'points_per_km', 0, 'points_per_100kcal', 10, 'daily_points_cap', 100, 'rules', '[]'::jsonb);
  elsif v_preset = 'distancia' then
    return jsonb_build_object('scoring_preset', v_preset, 'points_per_entry', 0, 'points_per_time', 0,
      'time_step_min', null, 'points_per_km', 10, 'points_per_100kcal', 0, 'daily_points_cap', null, 'rules', '[]'::jsonb);
  elsif v_preset <> 'personalizado' then
    raise exception '%', c_err;
  end if;

  -- Personalizado: (a) por lançamento, (b) por atividade, (c) por tempo; teto por dia obrigatório.
  v_ppe := coalesce(public._desafio_jint(p, 'points_per_entry', c_err), 0);
  v_ppt := coalesce(public._desafio_jint(p, 'points_per_time', c_err), 0);
  v_step := public._desafio_jint(p, 'time_step_min', c_err);
  v_cap := public._desafio_jint(p, 'daily_points_cap', c_err);

  if v_ppe not between 0 and 1000 or v_ppt not between 0 and 1000 then
    raise exception '%', c_err;
  end if;

  if v_ppt > 0 then
    if v_step is null or v_step not in (5, 10, 15, 30, 60) then
      raise exception '%', c_err;
    end if;
  else
    v_step := null;
  end if;

  v_arr := p -> 'activity_rules';
  if v_arr is not null and jsonb_typeof(v_arr) <> 'null' then
    if jsonb_typeof(v_arr) <> 'array' then
      raise exception '%', c_err;
    end if;
    for v_el in select * from jsonb_array_elements(v_arr) loop
      if jsonb_typeof(v_el) <> 'object' or jsonb_typeof(v_el -> 'activity_key') is distinct from 'string' then
        raise exception '%', c_err;
      end if;
      v_key := v_el ->> 'activity_key';
      v_pts := public._desafio_jint(v_el, 'points', c_err);
      if v_pts is null or v_pts not between 0 and 1000
         or v_key = any (v_vistas)
         or not exists (select 1 from public.activity_types t where t.key = v_key and t.active) then
        raise exception '%', c_err;
      end if;
      v_vistas := v_vistas || v_key;
      if v_pts > 0 then
        v_algum_positivo := true;
        v_regras := v_regras || jsonb_build_object('activity_key', v_key, 'points', v_pts);
      end if;
    end loop;
    -- Forma "por atividade" ligada (lista não vazia) precisa de pelo menos uma modalidade > 0.
    if jsonb_array_length(v_arr) > 0 and not v_algum_positivo then
      raise exception '%', c_err;
    end if;
  end if;

  if v_ppe = 0 and v_ppt = 0 and jsonb_array_length(v_regras) = 0 then
    raise exception '%', c_err; -- nenhuma forma ligada
  end if;
  if v_cap is null or v_cap not between 1 and 10000 then
    raise exception '%', c_err; -- máximo por dia obrigatório
  end if;

  return jsonb_build_object('scoring_preset', v_preset, 'points_per_entry', v_ppe, 'points_per_time', v_ppt,
    'time_step_min', v_step, 'points_per_km', 0, 'points_per_100kcal', 0, 'daily_points_cap', v_cap, 'rules', v_regras);
end;
$$;

-- Valida o payload COMPLETO de um desafio e devolve as colunas normalizadas (+ rules).
-- p_checar_inicio: exige início entre hoje e hoje + 60 dias (só na criação ou ao mudar o início).
create or replace function public._desafio_normalizar(p jsonb, p_checar_inicio boolean)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_name text;
  v_desc text;
  v_cover text;
  v_inicio date;
  v_fim date;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_main text;
  v_allow boolean;
  v_backlog int;
  v_maxent int;
  v_pont jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'desafio_config_invalida';
  end if;

  if jsonb_typeof(p -> 'name') is distinct from 'string' then
    raise exception 'desafio_nome_invalido';
  end if;
  v_name := btrim(p ->> 'name');
  if char_length(v_name) not between 3 and 40 then
    raise exception 'desafio_nome_invalido';
  end if;

  if p -> 'description' is not null and jsonb_typeof(p -> 'description') <> 'null' then
    if jsonb_typeof(p -> 'description') <> 'string' then
      raise exception 'desafio_descricao_invalida';
    end if;
    v_desc := nullif(btrim(p ->> 'description'), '');
    if char_length(coalesce(v_desc, '')) > 280 then
      raise exception 'desafio_descricao_invalida';
    end if;
  end if;

  if jsonb_typeof(p -> 'cover_preset') is distinct from 'string'
     or (p ->> 'cover_preset') not in ('neon', 'violeta', 'pista') then
    raise exception 'desafio_config_invalida';
  end if;
  v_cover := p ->> 'cover_preset';

  v_inicio := public._desafio_jdate(p, 'starts_on');
  v_fim := public._desafio_jdate(p, 'ends_on');
  if v_fim < v_inicio or v_fim > v_inicio + 365 then
    raise exception 'desafio_datas_invalidas';
  end if;
  if p_checar_inicio and (v_inicio < v_hoje or v_inicio > v_hoje + 60) then
    raise exception 'desafio_datas_invalidas';
  end if;

  -- Configuração (padrões do contrato).
  v_main := coalesce(p ->> 'main_period', 'day');
  if v_main not in ('day', 'week', 'month', 'all') then
    raise exception 'desafio_config_invalida';
  end if;

  if p ? 'allow_other' and jsonb_typeof(p -> 'allow_other') <> 'null' then
    if jsonb_typeof(p -> 'allow_other') <> 'boolean' then
      raise exception 'desafio_config_invalida';
    end if;
    v_allow := (p ->> 'allow_other')::boolean;
  end if;
  v_allow := coalesce(v_allow, true);

  v_backlog := coalesce(public._desafio_jint(p, 'backlog_days', 'desafio_config_invalida'), 1);
  v_maxent := coalesce(public._desafio_jint(p, 'max_entries_per_day', 'desafio_config_invalida'), 3);
  if v_backlog not between 0 and 7 or v_maxent not between 1 and 10 then
    raise exception 'desafio_config_invalida';
  end if;

  v_pont := public._desafio_pontuacao(p);

  return jsonb_build_object(
    'name', v_name, 'description', v_desc, 'cover_preset', v_cover,
    'starts_on', v_inicio, 'ends_on', v_fim, 'main_period', v_main,
    'allow_other', v_allow, 'backlog_days', v_backlog, 'max_entries_per_day', v_maxent
  ) || v_pont;
end;
$$;

revoke all on function
  public._challenge_estado(date, date, text),
  public._desafio_uid(),
  public._desafio_recusar_professor(uuid),
  public._desafio_gate_entrada(uuid),
  public._desafio_dono(uuid),
  public._desafio_exigir_membro(uuid),
  public._desafio_normalizar_codigo(text),
  public._desafio_gerar_codigo(),
  public._desafio_checar_tentativas(uuid),
  public._desafio_registrar_tentativa(uuid),
  public._desafio_jint(jsonb, text, text),
  public._desafio_jdate(jsonb, text),
  public._desafio_pontuacao(jsonb),
  public._desafio_normalizar(jsonb, boolean)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 7. Termos de convivência (DS-04)
-- ---------------------------------------------------------------------
create or replace function public.challenge_terms_accepted()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
     and exists (select 1 from public.challenge_terms_acceptances t where t.user_id = auth.uid());
$$;

create or replace function public.accept_challenge_terms()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := public._desafio_uid();
begin
  perform public._desafio_recusar_professor(v_uid);
  insert into public.challenge_terms_acceptances (user_id, version)
  values (v_uid, 'v1')
  on conflict (user_id) do nothing;
end;
$$;

-- ---------------------------------------------------------------------
-- 8. Ciclo de vida do desafio
-- ---------------------------------------------------------------------
create or replace function public.create_challenge(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := public._desafio_uid();
  v jsonb;
  v_id uuid;
  v_code text;
  v_tentativa int := 0;
begin
  perform public._desafio_gate_entrada(v_uid);
  v := public._desafio_normalizar(p, true);

  loop
    v_tentativa := v_tentativa + 1;
    v_code := public._desafio_gerar_codigo();
    begin
      insert into public.challenges (
        owner_id, name, description, invite_code, starts_on, ends_on, main_period, cover_preset,
        scoring_preset, points_per_entry, points_per_time, time_step_min, points_per_km,
        points_per_100kcal, daily_points_cap, max_entries_per_day, backlog_days, allow_other
      ) values (
        v_uid, v ->> 'name', v ->> 'description', v_code, (v ->> 'starts_on')::date, (v ->> 'ends_on')::date,
        v ->> 'main_period', v ->> 'cover_preset', v ->> 'scoring_preset',
        (v ->> 'points_per_entry')::int, (v ->> 'points_per_time')::int, (v ->> 'time_step_min')::int,
        (v ->> 'points_per_km')::int, (v ->> 'points_per_100kcal')::int, (v ->> 'daily_points_cap')::int,
        (v ->> 'max_entries_per_day')::int, (v ->> 'backlog_days')::int, (v ->> 'allow_other')::boolean
      ) returning id into v_id;
      exit;
    exception when unique_violation then
      if v_tentativa >= 5 then
        raise;
      end if;
    end;
  end loop;

  insert into public.challenge_activity_rules (challenge_id, activity_key, points)
  select v_id, r ->> 'activity_key', (r ->> 'points')::int
    from jsonb_array_elements(v -> 'rules') r;

  insert into public.challenge_members (challenge_id, user_id, role, status, requested_at, decided_at, decided_by)
  values (v_id, v_uid, 'owner', 'active', now(), now(), v_uid);

  return jsonb_build_object('id', v_id, 'invite_code', v_code);
end;
$$;

create or replace function public.update_challenge(p_challenge_id uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  c_travadas constant text[] := array[
    'starts_on', 'scoring_preset', 'points_per_entry', 'points_per_time', 'time_step_min', 'points_per_km',
    'points_per_100kcal', 'daily_points_cap', 'activity_rules', 'main_period', 'allow_other',
    'backlog_days', 'max_entries_per_day'
  ];
  c_livres constant text[] := array['name', 'description', 'cover_preset', 'ends_on'];
  v_c public.challenges;
  v_estado text;
  v_eff jsonb;
  v_n jsonb;
  v_chave text;
  v_regras jsonb;
begin
  v_c := public._desafio_dono(p_challenge_id);
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'desafio_config_invalida';
  end if;

  perform 1 from public.challenges c where c.id = p_challenge_id for update;
  v_estado := public._challenge_estado(v_c.starts_on, v_c.ends_on, v_c.timezone);
  if v_estado = 'encerrado' then
    raise exception 'desafio_encerrado';
  end if;
  if v_estado <> 'futuro' and exists (
       select 1 from jsonb_object_keys(p) k
        where k = any (c_travadas) and jsonb_typeof(p -> k) <> 'null') then
    raise exception 'desafio_regras_travadas';
  end if;

  -- Estado efetivo = o que já existe + só as chaves permitidas do payload.
  select coalesce(jsonb_agg(jsonb_build_object('activity_key', r.activity_key, 'points', r.points)), '[]'::jsonb)
    into v_regras
    from public.challenge_activity_rules r where r.challenge_id = p_challenge_id;

  v_eff := to_jsonb(v_c) || jsonb_build_object('activity_rules', v_regras);
  for v_chave in select k from jsonb_object_keys(p) k loop
    -- Chave com null é ignorada (mantém o valor atual); só a descrição aceita null para limpar.
    if (v_chave = any (c_livres) or v_chave = any (c_travadas))
       and (jsonb_typeof(p -> v_chave) <> 'null' or v_chave = 'description') then
      v_eff := v_eff || jsonb_build_object(v_chave, p -> v_chave);
    end if;
  end loop;

  v_n := public._desafio_normalizar(
    v_eff,
    v_estado = 'futuro'
      and jsonb_typeof(p -> 'starts_on') = 'string'
      and (p ->> 'starts_on') <> v_c.starts_on::text
  );

  -- Depois de começar, o fim só pode ser estendido.
  if v_estado <> 'futuro' and (v_n ->> 'ends_on')::date < v_c.ends_on then
    raise exception 'desafio_datas_invalidas';
  end if;

  if v_estado = 'futuro' then
    update public.challenges set
      name = v_n ->> 'name',
      description = v_n ->> 'description',
      cover_preset = v_n ->> 'cover_preset',
      starts_on = (v_n ->> 'starts_on')::date,
      ends_on = (v_n ->> 'ends_on')::date,
      main_period = v_n ->> 'main_period',
      allow_other = (v_n ->> 'allow_other')::boolean,
      backlog_days = (v_n ->> 'backlog_days')::int,
      max_entries_per_day = (v_n ->> 'max_entries_per_day')::int,
      scoring_preset = v_n ->> 'scoring_preset',
      points_per_entry = (v_n ->> 'points_per_entry')::int,
      points_per_time = (v_n ->> 'points_per_time')::int,
      time_step_min = (v_n ->> 'time_step_min')::int,
      points_per_km = (v_n ->> 'points_per_km')::int,
      points_per_100kcal = (v_n ->> 'points_per_100kcal')::int,
      daily_points_cap = (v_n ->> 'daily_points_cap')::int
    where id = p_challenge_id;

    delete from public.challenge_activity_rules where challenge_id = p_challenge_id;
    insert into public.challenge_activity_rules (challenge_id, activity_key, points)
    select p_challenge_id, r ->> 'activity_key', (r ->> 'points')::int
      from jsonb_array_elements(v_n -> 'rules') r;
  else
    -- Em andamento: só nome, descrição, capa e estender o fim.
    update public.challenges set
      name = v_n ->> 'name',
      description = v_n ->> 'description',
      cover_preset = v_n ->> 'cover_preset',
      ends_on = (v_n ->> 'ends_on')::date
    where id = p_challenge_id;
  end if;
end;
$$;

create or replace function public.delete_challenge(p_challenge_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._desafio_dono(p_challenge_id);
  delete from public.challenges where id = p_challenge_id; -- cascata: regras, membros, lançamentos
end;
$$;

create or replace function public.rotate_invite_code(p_challenge_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
begin
  perform public._desafio_dono(p_challenge_id);
  v_code := public._desafio_gerar_codigo();
  update public.challenges set invite_code = v_code where id = p_challenge_id;
  return v_code;
end;
$$;

-- ---------------------------------------------------------------------
-- 9. Convite e entrada
-- ---------------------------------------------------------------------
-- ATENÇÃO: um `raise exception` desfaz a transação inteira, inclusive o registro da tentativa.
-- Por isso challenge_preview e request_join_challenge foram REDEFINIDAS na migration
-- 20261220150000_desafios_tentativas_codigo.sql (código inválido e limite estourado devolvem
-- jsonb {erro} em vez de raise). As versões abaixo são as originais da T01, sobrescritas por ela.
create or replace function public.challenge_preview(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := public._desafio_uid();
  v_code text;
  v_c public.challenges;
  v_owner_name text;
  v_owner_avatar text;
  v_ativos int;
  v_status text;
begin
  perform public._desafio_recusar_professor(v_uid);
  perform public._desafio_checar_tentativas(v_uid);
  perform public._desafio_registrar_tentativa(v_uid);

  v_code := public._desafio_normalizar_codigo(p_code);
  if v_code !~ '^[A-HJ-NP-Z2-9]{8}$' then
    raise exception 'desafio_codigo_invalido';
  end if;

  select * into v_c from public.challenges c where c.invite_code = v_code;
  if not found then
    raise exception 'desafio_codigo_invalido';
  end if;

  select p.full_name, p.avatar_url into v_owner_name, v_owner_avatar
    from public.profiles p where p.id = v_c.owner_id;
  select count(*)::int into v_ativos
    from public.challenge_members m where m.challenge_id = v_c.id and m.status = 'active';
  select m.status into v_status
    from public.challenge_members m where m.challenge_id = v_c.id and m.user_id = v_uid;
  -- Recusa e banimento não aparecem para o próprio.
  if v_status in ('rejected', 'banned') then
    v_status := null;
  end if;

  return jsonb_build_object(
    'challenge_id', v_c.id, 'name', v_c.name, 'description', v_c.description,
    'cover_preset', v_c.cover_preset, 'owner_name', v_owner_name, 'owner_avatar_url', v_owner_avatar,
    'starts_on', v_c.starts_on, 'ends_on', v_c.ends_on, 'members_count', v_ativos,
    'max_members', v_c.max_members,
    'estado', public._challenge_estado(v_c.starts_on, v_c.ends_on, v_c.timezone),
    'lotado', v_ativos >= v_c.max_members, 'my_status', v_status
  );
end;
$$;

create or replace function public.request_join_challenge(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := public._desafio_uid();
  v_code text;
  v_c public.challenges;
  v_m public.challenge_members;
begin
  perform public._desafio_gate_entrada(v_uid);
  perform public._desafio_checar_tentativas(v_uid);

  v_code := public._desafio_normalizar_codigo(p_code);
  if v_code !~ '^[A-HJ-NP-Z2-9]{8}$' then
    perform public._desafio_registrar_tentativa(v_uid);
    raise exception 'desafio_codigo_invalido';
  end if;

  select * into v_c from public.challenges c where c.invite_code = v_code for update;
  if not found then
    perform public._desafio_registrar_tentativa(v_uid);
    raise exception 'desafio_codigo_invalido';
  end if;

  select * into v_m from public.challenge_members m where m.challenge_id = v_c.id and m.user_id = v_uid;
  if found then
    if v_m.status = 'banned' then
      raise exception 'desafio_pedido_recusado'; -- qualquer código, sempre
    elsif v_m.status in ('active', 'pending') then
      raise exception 'desafio_ja_participa';
    elsif v_m.status = 'rejected' and v_m.requested_code is not distinct from v_code then
      raise exception 'desafio_codigo_invalido'; -- não revela a recusa
    end if;
  end if;

  if public._challenge_estado(v_c.starts_on, v_c.ends_on, v_c.timezone) = 'encerrado' then
    raise exception 'desafio_encerrado';
  end if;
  if (select count(*) from public.challenge_members m
       where m.challenge_id = v_c.id and m.status = 'active') >= v_c.max_members then
    raise exception 'desafio_lotado';
  end if;

  insert into public.challenge_members (challenge_id, user_id, role, status, requested_code, requested_at)
  values (v_c.id, v_uid, 'member', 'pending', v_code, now())
  on conflict (challenge_id, user_id) do update set
    role = 'member', status = 'pending', requested_code = excluded.requested_code,
    requested_at = now(), decided_at = null, decided_by = null;

  return jsonb_build_object('challenge_id', v_c.id, 'status', 'pending');
end;
$$;

create or replace function public.list_join_requests(p_challenge_id uuid)
returns table (user_id uuid, full_name text, avatar_url text, requested_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  perform public._desafio_dono(p_challenge_id);
  return query
    select m.user_id, p.full_name, p.avatar_url, m.requested_at
      from public.challenge_members m
      join public.profiles p on p.id = m.user_id
     where m.challenge_id = p_challenge_id and m.status = 'pending'
     order by m.requested_at;
end;
$$;

create or replace function public.decide_join_request(p_challenge_id uuid, p_user_id uuid, p_approve boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c public.challenges;
  v_novo text;
begin
  v_c := public._desafio_dono(p_challenge_id);
  if p_approve is null then
    raise exception 'desafio_config_invalida';
  end if;

  perform 1 from public.challenges c where c.id = p_challenge_id for update; -- serializa o limite de 40
  if not exists (
    select 1 from public.challenge_members m
     where m.challenge_id = p_challenge_id and m.user_id = p_user_id and m.status = 'pending'
  ) then
    raise exception 'desafio_pedido_inexistente';
  end if;
  if public._challenge_estado(v_c.starts_on, v_c.ends_on, v_c.timezone) = 'encerrado' then
    raise exception 'desafio_encerrado';
  end if;

  if p_approve then
    if (select count(*) from public.challenge_members m
         where m.challenge_id = p_challenge_id and m.status = 'active') >= v_c.max_members then
      raise exception 'desafio_lotado';
    end if;
    v_novo := 'active';
  else
    v_novo := 'rejected';
  end if;

  update public.challenge_members
     set status = v_novo, decided_at = now(), decided_by = auth.uid()
   where challenge_id = p_challenge_id and user_id = p_user_id;

  return jsonb_build_object('status', v_novo);
end;
$$;

-- ---------------------------------------------------------------------
-- 10. Membros
-- ---------------------------------------------------------------------
create or replace function public.leave_challenge(p_challenge_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := public._desafio_uid();
  v_m public.challenge_members;
begin
  select * into v_m from public.challenge_members m
   where m.challenge_id = p_challenge_id and m.user_id = v_uid;
  if not found or v_m.status not in ('active', 'pending') then
    raise exception 'desafio_nao_encontrado';
  end if;
  if v_m.role = 'owner' then
    raise exception 'desafio_dono_nao_sai';
  end if;
  update public.challenge_members set status = 'left'
   where challenge_id = p_challenge_id and user_id = v_uid;
end;
$$;

create or replace function public.remove_member(p_challenge_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._desafio_dono(p_challenge_id);
  update public.challenge_members set status = 'removed', decided_at = now(), decided_by = auth.uid()
   where challenge_id = p_challenge_id and user_id = p_user_id
     and role = 'member' and status = 'active';
  if not found then
    raise exception 'desafio_nao_encontrado';
  end if;
end;
$$;

create or replace function public.ban_member(p_challenge_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._desafio_dono(p_challenge_id);
  update public.challenge_members set status = 'banned', decided_at = now(), decided_by = auth.uid()
   where challenge_id = p_challenge_id and user_id = p_user_id
     and role = 'member' and status <> 'banned';
  if not found then
    raise exception 'desafio_nao_encontrado';
  end if;
end;
$$;

-- Só o organizador desfaz o banimento; a pessoa volta a "removed" (pode pedir de novo).
create or replace function public.unban_member(p_challenge_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._desafio_dono(p_challenge_id);
  update public.challenge_members set status = 'removed', decided_at = now(), decided_by = auth.uid()
   where challenge_id = p_challenge_id and user_id = p_user_id and status = 'banned';
  if not found then
    raise exception 'desafio_nao_encontrado';
  end if;
end;
$$;

create or replace function public.list_challenge_members(p_challenge_id uuid)
returns table (user_id uuid, full_name text, avatar_url text, role text, joined_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  perform public._desafio_exigir_membro(p_challenge_id);
  return query
    select m.user_id, p.full_name, p.avatar_url, m.role, coalesce(m.decided_at, m.requested_at)
      from public.challenge_members m
      join public.profiles p on p.id = m.user_id
     where m.challenge_id = p_challenge_id and m.status = 'active'
     order by (m.role = 'owner') desc, coalesce(m.decided_at, m.requested_at), p.full_name;
end;
$$;

create or replace function public.list_banned_members(p_challenge_id uuid)
returns table (user_id uuid, full_name text, avatar_url text, decided_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  perform public._desafio_dono(p_challenge_id);
  return query
    select m.user_id, p.full_name, p.avatar_url, m.decided_at
      from public.challenge_members m
      join public.profiles p on p.id = m.user_id
     where m.challenge_id = p_challenge_id and m.status = 'banned'
     order by m.decided_at desc nulls last;
end;
$$;

-- ---------------------------------------------------------------------
-- 11. Leitura: meus desafios, detalhe, selo
-- ---------------------------------------------------------------------
-- my_rank (T04): posição no período 'day' de hoje se andamento; posição final ('all') se encerrado;
-- null se futuro ou pendente. plpgsql (e não sql) porque chama _challenge_ranking, definida mais
-- abaixo neste arquivo (função sql valida as referências na criação; plpgsql só na execução).
create or replace function public.my_challenges()
returns table (
  challenge_id uuid, name text, cover_preset text, starts_on date, ends_on date, estado text,
  my_status text, my_role text, members_count int, my_rank int, pending_requests int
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
         x.pending_requests
    from (
      select c.id as challenge_id, c.name, c.cover_preset, c.starts_on, c.ends_on,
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

-- Pedidos pendentes somados nos desafios não encerrados que eu organizo.
create or replace function public.challenge_pending_badge()
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(count(*), 0)::int
    from public.challenge_members o
    join public.challenges c on c.id = o.challenge_id
    join public.challenge_members q on q.challenge_id = c.id and q.status = 'pending'
   where o.user_id = auth.uid() and o.role = 'owner' and o.status = 'active'
     and public._challenge_estado(c.starts_on, c.ends_on, c.timezone) <> 'encerrado';
$$;

-- ---------------------------------------------------------------------
-- 12. Painel admin (DS-17)
-- ---------------------------------------------------------------------
create or replace function public.admin_list_challenges()
returns table (
  challenge_id uuid, name text, owner_id uuid, owner_name text, starts_on date, ends_on date,
  estado text, active_members int, pending_requests int, entries_last_7d int, created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  perform public._admin_assert();
  return query
    select c.id, c.name, c.owner_id, p.full_name, c.starts_on, c.ends_on,
           public._challenge_estado(c.starts_on, c.ends_on, c.timezone),
           (select count(*)::int from public.challenge_members m where m.challenge_id = c.id and m.status = 'active'),
           (select count(*)::int from public.challenge_members m where m.challenge_id = c.id and m.status = 'pending'),
           (select count(*)::int from public.challenge_entries e
             where e.challenge_id = c.id and e.created_at >= now() - interval '7 days'),
           c.created_at
      from public.challenges c
      left join public.profiles p on p.id = c.owner_id
     order by c.created_at desc;
end;
$$;

-- ---------------------------------------------------------------------
-- 13. Grants das RPCs públicas
-- ---------------------------------------------------------------------
revoke all on function
  public.challenge_terms_accepted(),
  public.accept_challenge_terms(),
  public.create_challenge(jsonb),
  public.update_challenge(uuid, jsonb),
  public.delete_challenge(uuid),
  public.rotate_invite_code(uuid),
  public.challenge_preview(text),
  public.request_join_challenge(text),
  public.list_join_requests(uuid),
  public.decide_join_request(uuid, uuid, boolean),
  public.leave_challenge(uuid),
  public.remove_member(uuid, uuid),
  public.ban_member(uuid, uuid),
  public.unban_member(uuid, uuid),
  public.list_challenge_members(uuid),
  public.list_banned_members(uuid),
  public.my_challenges(),
  public.challenge_detail(uuid),
  public.challenge_pending_badge(),
  public.admin_list_challenges()
  from public, anon;

grant execute on function
  public.challenge_terms_accepted(),
  public.accept_challenge_terms(),
  public.create_challenge(jsonb),
  public.update_challenge(uuid, jsonb),
  public.delete_challenge(uuid),
  public.rotate_invite_code(uuid),
  public.challenge_preview(text),
  public.request_join_challenge(text),
  public.list_join_requests(uuid),
  public.decide_join_request(uuid, uuid, boolean),
  public.leave_challenge(uuid),
  public.remove_member(uuid, uuid),
  public.ban_member(uuid, uuid),
  public.unban_member(uuid, uuid),
  public.list_challenge_members(uuid),
  public.list_banned_members(uuid),
  public.my_challenges(),
  public.challenge_detail(uuid),
  public.challenge_pending_badge(),
  public.admin_list_challenges()
  to authenticated;

-- ===== Lançamentos e ranking (T04) =====

-- Lançamentos manuais, feed, ranking e favoritos (DS-12, DS-13, DS-14). Espelha
-- src/lib/challengeScoring.ts (pontos) e src/lib/challengeRanking.ts (teto diário e desempate).

-- ---------------------------------------------------------------------
-- 14. Pontos de um lançamento (mesma fórmula da T02; sem teto: o teto é só no ranking)
--   por lançamento + pontos da atividade + (min / N) × pts por tempo
--   + floor(floor(distance_m) × pts por km / 1000)   (só kind 'dist'; inteiro, sem float)
--   + (kcal / 100) × pts por 100 kcal                 (só kind 'dist' ou 'tempo')
--   `outro` só pontua por lançamento, atividade e tempo.
-- ---------------------------------------------------------------------
create or replace function public._challenge_entry_points(
  p_ppe int, p_ppt int, p_step int, p_ppk int, p_pp100 int, p_act int,
  p_kind text, p_min int, p_dist numeric, p_cal int
)
returns int
language sql
immutable
set search_path = public
as $$
  select (
    coalesce(p_ppe, 0) + coalesce(p_act, 0)
    + case when coalesce(p_step, 0) > 0
        then (greatest(coalesce(p_min, 0), 0) / p_step) * coalesce(p_ppt, 0) else 0 end
    + case when p_kind = 'dist'
        then floor(floor(greatest(coalesce(p_dist, 0), 0)) * coalesce(p_ppk, 0) / 1000)::int else 0 end
    + case when p_kind in ('dist', 'tempo')
        then (greatest(coalesce(p_cal, 0), 0) / 100) * coalesce(p_pp100, 0) else 0 end
  )::int;
$$;

-- ---------------------------------------------------------------------
-- 15. add_challenge_entry / delete_challenge_entry
-- ---------------------------------------------------------------------
create or replace function public.add_challenge_entry(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := public._desafio_uid();
  v_cid uuid;
  v_c public.challenges;
  v_m public.challenge_members;
  v_t public.activity_types;
  v_key text;
  v_label text;
  v_title text;
  v_occ timestamptz;
  v_day date;
  v_hoje date;
  v_joined date;
  v_dur int;
  v_dist numeric;
  v_cal int;
  v_dv jsonb;
  v_act int;
  v_pts int;
  v_id uuid;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'desafio_nao_encontrado';
  end if;

  -- challenge_id com cast protegido: lixo vira "não encontrado".
  begin
    v_cid := (p ->> 'challenge_id')::uuid;
  exception when others then
    raise exception 'desafio_nao_encontrado';
  end;

  select * into v_m from public.challenge_members m
   where m.challenge_id = v_cid and m.user_id = v_uid and m.status = 'active';
  if not found then
    raise exception 'desafio_nao_encontrado';
  end if;

  -- Serializa por usuário+desafio: o limite diário não fura com toques duplos.
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || v_cid::text, 0));

  select * into v_c from public.challenges c where c.id = v_cid;
  v_hoje := (now() at time zone v_c.timezone)::date;

  if public._challenge_estado(v_c.starts_on, v_c.ends_on, v_c.timezone) <> 'andamento' then
    raise exception 'lancamento_fora_do_periodo';
  end if;

  -- Atividade do catálogo (ativa).
  v_key := case when jsonb_typeof(p -> 'activity_key') = 'string' then p ->> 'activity_key' else null end;
  select * into v_t from public.activity_types t where t.key = v_key and t.active;
  if not found then
    raise exception 'lancamento_atividade_invalida';
  end if;

  -- Outro: só se o desafio aceita, com nome de 1 a 40 caracteres.
  if v_t.key = 'outro' then
    if not v_c.allow_other then
      raise exception 'lancamento_outro_desligado';
    end if;
    v_label := case when jsonb_typeof(p -> 'activity_label') = 'string'
                    then nullif(btrim(p ->> 'activity_label'), '') else null end;
    if v_label is null or char_length(v_label) > 40 then
      raise exception 'lancamento_outro_sem_nome';
    end if;
  else
    v_label := null;
  end if;

  v_title := case when jsonb_typeof(p -> 'title') = 'string' then nullif(btrim(p ->> 'title'), '') else null end;
  if v_title is not null and char_length(v_title) > 60 then
    raise exception 'lancamento_titulo_longo';
  end if;

  -- Quando: ISO com fuso; nunca no futuro (tolerância de 5 min), dentro da janela retroativa
  -- e não antes do dia em que entrei (mesma expressão do my_joined_on de challenge_detail).
  begin
    v_occ := case when jsonb_typeof(p -> 'occurred_at') = 'string' then (p ->> 'occurred_at')::timestamptz else null end;
  exception when others then
    v_occ := null;
  end;
  if v_occ is null or v_occ > now() + interval '5 minutes' then
    raise exception 'lancamento_fora_da_janela';
  end if;
  v_day := (v_occ at time zone v_c.timezone)::date;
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

  -- Duração (1–300 min, obrigatória).
  v_dur := public._desafio_jint(p, 'duration_min', 'lancamento_duracao_invalida');
  if v_dur is null or v_dur < 1 or v_dur > 300 then
    raise exception 'lancamento_duracao_invalida';
  end if;

  -- Distância: só para atividade de distância (nos outros é descartada).
  v_dist := null;
  if v_t.kind = 'dist' then
    v_dv := p -> 'distance_m';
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

  -- Calorias: 0–2000 e no máximo 1.200 kcal/h.
  v_cal := public._desafio_jint(p, 'calories', 'lancamento_calorias_invalidas');
  if v_cal is not null and (v_cal < 0 or v_cal > 2000 or v_cal * 60 > 1200 * v_dur) then
    raise exception 'lancamento_calorias_invalidas';
  end if;

  -- Limite de lançamentos por dia local.
  if (select count(*) from public.challenge_entries e
       where e.challenge_id = v_cid and e.user_id = v_uid and e.local_day = v_day) >= v_c.max_entries_per_day then
    raise exception 'lancamento_limite_diario';
  end if;

  -- points_raw nunca vem do app: calculado aqui com as regras do desafio.
  select r.points into v_act from public.challenge_activity_rules r
   where r.challenge_id = v_cid and r.activity_key = v_t.key;
  v_pts := public._challenge_entry_points(
    v_c.points_per_entry, v_c.points_per_time, v_c.time_step_min, v_c.points_per_km, v_c.points_per_100kcal,
    v_act, v_t.kind, v_dur, v_dist, v_cal);

  insert into public.challenge_entries
    (challenge_id, user_id, checkin_id, activity_key, activity_label, title, occurred_at, local_day,
     duration_min, distance_m, calories, source, points_raw)
  values
    (v_cid, v_uid, gen_random_uuid(), v_t.key, v_label, v_title, v_occ, v_day,
     v_dur, v_dist, v_cal, 'manual', v_pts)
  returning id into v_id;

  return jsonb_build_object('entry_id', v_id, 'points_raw', v_pts, 'local_day', v_day);
end;
$$;

-- Só o autor, e só até 24 h depois de criado. Quem não é o autor recebe "não encontrado".
create or replace function public.delete_challenge_entry(p_entry_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := public._desafio_uid();
  v_e public.challenge_entries;
begin
  select * into v_e from public.challenge_entries e where e.id = p_entry_id and e.user_id = v_uid;
  if not found then
    raise exception 'desafio_nao_encontrado';
  end if;
  if v_e.created_at < now() - interval '24 hours' then
    raise exception 'lancamento_prazo_apagar';
  end if;
  delete from public.challenge_entries e where e.id = p_entry_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 16. Feed e favoritos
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
  select e.id, e.user_id, p.full_name, p.avatar_url, e.activity_key,
         case when e.activity_key = 'outro' then coalesce(e.activity_label, t.label) else t.label end,
         t.kind, e.title, e.occurred_at, e.local_day, e.duration_min, e.distance_m, e.calories,
         e.points_raw, e.activity_key = 'outro', e.created_at
    from public.challenge_entries e
    join public.challenge_members m
      on m.challenge_id = e.challenge_id and m.user_id = e.user_id and m.status = 'active'
    join public.activity_types t on t.key = e.activity_key
    join public.profiles p on p.id = e.user_id
   where e.challenge_id = p_challenge_id
     and (p_before is null
          or e.occurred_at < p_before
          or (e.occurred_at = p_before and p_before_id is not null and e.id < p_before_id))
   order by e.occurred_at desc, e.id desc
   limit least(greatest(coalesce(p_limit, 30), 1), 100);
end;
$$;

-- As 3 atividades mais lançadas por mim, em qualquer desafio (mais lançada primeiro).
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
  select e.activity_key
    from public.challenge_entries e
    join public.activity_types t on t.key = e.activity_key and t.active
   where e.user_id = auth.uid()
   group by e.activity_key
   order by count(*) desc, max(e.occurred_at) desc, e.activity_key
   limit 3;
end;
$$;

-- ---------------------------------------------------------------------
-- 17. Ranking sob demanda (sem tabela de totais)
--   Só membros active (inclusive com 0). Teto diário por pessoa e dia local.
--   Desempate: pontos ↓, dias ativos ↓, último lançamento mais antigo ↑, user_id.
--   Semana = segunda a domingo; mês = dia 1º ao último; tudo recortado a starts_on..ends_on.
-- ---------------------------------------------------------------------
-- Interna (sem checagem de membro): usada por challenge_leaderboard e my_challenges.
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
    select e.user_id, e.local_day, sum(e.points_raw)::int as soma, max(e.occurred_at) as ult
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

create or replace function public.challenge_leaderboard(p_challenge_id uuid, p_period text, p_ref date default null)
returns table (
  rank int, user_id uuid, full_name text, avatar_url text, points int, active_days int,
  last_entry_at timestamptz, period_start date, period_end date
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._desafio_exigir_membro(p_challenge_id);
  return query select * from public._challenge_ranking(p_challenge_id, p_period, p_ref);
end;
$$;

-- ---------------------------------------------------------------------
-- 18. Grants (T04)
-- ---------------------------------------------------------------------
revoke all on function
  public._challenge_entry_points(int, int, int, int, int, int, text, int, numeric, int),
  public._challenge_ranking(uuid, text, date)
  from public, anon, authenticated;

revoke all on function
  public.add_challenge_entry(jsonb),
  public.delete_challenge_entry(uuid),
  public.challenge_feed(uuid, timestamptz, uuid, int),
  public.challenge_leaderboard(uuid, text, date),
  public.challenge_activity_favorites()
  from public, anon;

grant execute on function
  public.add_challenge_entry(jsonb),
  public.delete_challenge_entry(uuid),
  public.challenge_feed(uuid, timestamptz, uuid, int),
  public.challenge_leaderboard(uuid, text, date),
  public.challenge_activity_favorites()
  to authenticated;
