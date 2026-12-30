-- =====================================================================
-- Persona Fit — Desafios, Fase 2: moderação (T40, 2026-12-31)
--
-- Denúncia de lançamento e de capa, ocultação automática na 2ª pessoa diferente, bloqueio de
-- usuário no app, leituras que respeitam os dois e travas enquanto o conteúdo está em moderação.
--
-- Nenhuma RPC existente muda de assinatura nem de colunas (o app publicado depende delas).
-- Funções que mudam de corpo foram copiadas inteiras da última migration que as definiu.
--
-- ATENÇÃO: `alter type ... add value` não pode ser USADO na mesma transação em que foi criado;
-- nenhum SQL daqui usa o valor novo.
--
-- Idempotente.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Push: tipo novo e motivo 'duplicate' (T42)
-- ---------------------------------------------------------------------
alter type public.push_type add value if not exists 'challenge_content_reported';

-- Lista inteira da 20260524000000_push_v3_new_types.sql, mais 'duplicate'.
alter table public.push_history
  drop constraint if exists push_history_skip_reason_check;
alter table public.push_history
  add constraint push_history_skip_reason_check
  check (
    skip_reason is null
    or skip_reason in (
      'no_token',
      'opted_out',
      'cooldown',
      'rate_limit',
      'quiet_hours',
      'ai_failed',
      'expo_failed',
      'no_goal',
      'goal_met',
      'rest_day',
      'not_enough_history',
      'already_trained',
      'streak_too_short',
      'active_today',
      'duplicate'
    )
  );

-- ---------------------------------------------------------------------
-- 2. Tabelas e coluna
--    challenges.cover_hidden_at já existe (Fase 1) e passa a valer aqui.
-- ---------------------------------------------------------------------
alter table public.challenge_entries
  add column if not exists hidden_at timestamptz;

comment on column public.challenge_entries.hidden_at is
  'Ocultado pela moderação (2 denúncias) até a revisão. Nula = visível. Os pontos continuam.';

create index if not exists challenge_entries_hidden_idx
  on public.challenge_entries (challenge_id) where hidden_at is not null;

create table if not exists public.challenge_reports (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  target text not null check (target in ('entry', 'cover')),
  entry_id uuid references public.challenge_entries(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (reason in ('nudez', 'violencia', 'odio_assedio', 'spam', 'nao_e_atividade', 'outro')),
  details text check (details is null or char_length(details) between 1 and 200),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles(id) on delete set null,
  resolution text check (resolution is null or resolution in
    ('manter', 'remover_foto', 'remover_participante', 'banir', 'restaurar', 'bloquear')),
  check ((target = 'entry') = (entry_id is not null))
);

create unique index if not exists challenge_reports_entry_reporter_idx
  on public.challenge_reports (entry_id, reporter_id) where target = 'entry';
create unique index if not exists challenge_reports_cover_reporter_idx
  on public.challenge_reports (challenge_id, reporter_id) where target = 'cover';
create index if not exists challenge_reports_abertas_idx
  on public.challenge_reports (challenge_id) where resolved_at is null;

-- RLS ligada e nenhuma policy: só as RPCs security definer leem e gravam.
alter table public.challenge_reports enable row level security;
revoke all on public.challenge_reports from anon, authenticated;

create table if not exists public.user_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create index if not exists user_blocks_blocked_idx on public.user_blocks (blocked_id);

alter table public.user_blocks enable row level security;
revoke all on public.user_blocks from anon, authenticated;
grant select, insert, delete on public.user_blocks to authenticated;

drop policy if exists "user_blocks_select_own" on public.user_blocks;
create policy "user_blocks_select_own" on public.user_blocks
  for select to authenticated using (blocker_id = auth.uid());
drop policy if exists "user_blocks_insert_own" on public.user_blocks;
create policy "user_blocks_insert_own" on public.user_blocks
  for insert to authenticated with check (blocker_id = auth.uid());
drop policy if exists "user_blocks_delete_own" on public.user_blocks;
create policy "user_blocks_delete_own" on public.user_blocks
  for delete to authenticated using (blocker_id = auth.uid());

-- ---------------------------------------------------------------------
-- 3. Leitura e apagamento diretos das tabelas
--    O app usa as RPCs, mas o select direto é liberado aos membros: o que está oculto só sai
--    para o autor. O delete direto do próprio lançamento segue a mesma trava da RPC.
-- ---------------------------------------------------------------------
drop policy if exists "challenge_entries_select" on public.challenge_entries;
create policy "challenge_entries_select" on public.challenge_entries
  for select to authenticated
  using (public.is_challenge_member(challenge_id) and (hidden_at is null or user_id = auth.uid()));

-- A subconsulta passa pela policy de challenge_entries: atividade de lançamento oculto não sai.
drop policy if exists "challenge_entry_activities_select" on public.challenge_entry_activities;
create policy "challenge_entry_activities_select" on public.challenge_entry_activities
  for select to authenticated
  using (
    public.is_challenge_member(challenge_id)
    and exists (select 1 from public.challenge_entries e where e.id = challenge_entry_activities.entry_id)
  );

drop policy if exists "challenge_entries_delete_own" on public.challenge_entries;
create policy "challenge_entries_delete_own" on public.challenge_entries
  for delete to authenticated
  using (
    user_id = auth.uid()
    and created_at > now() - interval '24 hours'
    and hidden_at is null
    and photo_status <> 'removed'
    and public.is_challenge_member(challenge_id)
  );

-- ---------------------------------------------------------------------
-- 4. Regras internas
-- ---------------------------------------------------------------------
-- "Quem vê o quê": fonte única para o feed e o detalhe.
create or replace function public._challenge_moderacao(
  p_hidden_at timestamptz, p_author uuid, p_viewer uuid, p_denunciei boolean
)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when p_author = p_viewer then case when p_hidden_at is not null then 'em_revisao' end
    when p_denunciei then 'denunciado'
    when p_hidden_at is not null then 'oculto'
  end;
$$;

-- Foto e textos livres escondidos de quem vê.
create or replace function public._challenge_mascarado(p_moderacao text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select coalesce(p_moderacao in ('denunciado', 'oculto'), false);
$$;

-- "Eu denunciei": conta também a denúncia já resolvida. Um ramo por alvo, para usar o índice único.
create or replace function public._challenge_denunciei(p_target text, p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case when p_target = 'entry' then
    exists (select 1 from public.challenge_reports r
             where r.target = 'entry' and r.entry_id = p_id and r.reporter_id = auth.uid())
  else
    exists (select 1 from public.challenge_reports r
             where r.target = 'cover' and r.challenge_id = p_id and r.reporter_id = auth.uid())
  end;
$$;

-- Trava de editar e apagar o lançamento. A policy de delete (seção 3) repete a expressão.
create or replace function public._challenge_lancamento_em_moderacao(p_hidden_at timestamptz, p_photo_status text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select p_hidden_at is not null or p_photo_status = 'removed';
$$;

create or replace function public._challenge_bloqueei(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.user_blocks b where b.blocker_id = auth.uid() and b.blocked_id = p_user);
$$;

create or replace function public._challenge_denunciantes_abertos(p_target text, p_id uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select count(distinct r.reporter_id)::int
    from public.challenge_reports r
   where r.resolved_at is null
     and r.target = p_target
     and case when p_target = 'entry' then r.entry_id = p_id else r.challenge_id = p_id end;
$$;

create or replace function public._challenge_capa_em_moderacao(p_challenge_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.challenges c where c.id = p_challenge_id and c.cover_hidden_at is not null)
      or exists (select 1 from public.challenge_reports r
                  where r.challenge_id = p_challenge_id and r.target = 'cover' and r.resolved_at is null);
$$;

revoke all on function
  public._challenge_moderacao(timestamptz, uuid, uuid, boolean),
  public._challenge_mascarado(text),
  public._challenge_denunciei(text, uuid),
  public._challenge_lancamento_em_moderacao(timestamptz, text),
  public._challenge_bloqueei(uuid),
  public._challenge_denunciantes_abertos(text, uuid),
  public._challenge_capa_em_moderacao(uuid)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. Denunciar (DS-23, DS-24)
-- ---------------------------------------------------------------------
create or replace function public.report_content(p_target text, p_id uuid, p_reason text, p_details text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := public._desafio_uid();
  v_detalhe text := nullif(btrim(p_details, E' \t\r\n'), '');
  v_e public.challenge_entries;
  v_c public.challenges;
  v_cid uuid;
  v_oculto boolean;
  v_ocultou boolean := false;
begin
  if p_target is null or p_target not in ('entry', 'cover') then
    raise exception 'denuncia_invalida';
  end if;
  if p_reason is null
     or p_reason not in ('nudez', 'violencia', 'odio_assedio', 'spam', 'nao_e_atividade', 'outro') then
    raise exception 'denuncia_motivo_invalido';
  end if;
  if char_length(v_detalhe) > 200 or (p_reason = 'outro' and v_detalhe is null) then
    raise exception 'denuncia_detalhe_invalido';
  end if;

  -- A linha do item fica travada: duas denúncias simultâneas não deixam de ocultar.
  if p_target = 'entry' then
    select * into v_e from public.challenge_entries e where e.id = p_id for update;
    if not found or not exists (
         select 1 from public.challenge_members m
          where m.challenge_id = v_e.challenge_id and m.user_id = v_e.user_id and m.status = 'active') then
      raise exception 'desafio_nao_encontrado';
    end if;
    v_cid := v_e.challenge_id;
    perform public._desafio_exigir_membro(v_cid);
    select * into v_c from public.challenges c where c.id = v_cid;
    if v_e.user_id = v_uid then
      raise exception 'denuncia_invalida';
    end if;
    v_oculto := v_e.hidden_at is not null;
  else
    -- Confere a participação antes de travar: quem é de fora não segura a linha.
    perform public._desafio_exigir_membro(p_id);
    select * into v_c from public.challenges c where c.id = p_id for update;
    v_cid := v_c.id;
    if v_c.cover_path is null or v_c.owner_id = v_uid then
      raise exception 'denuncia_invalida';
    end if;
    v_oculto := v_c.cover_hidden_at is not null;
  end if;

  if public._challenge_denunciei(p_target, p_id) then
    raise exception 'denuncia_duplicada';
  end if;

  insert into public.challenge_reports (challenge_id, target, entry_id, reporter_id, reason, details)
  values (v_cid, p_target, case when p_target = 'entry' then p_id end, v_uid, p_reason, v_detalhe);

  if not v_oculto and public._challenge_denunciantes_abertos(p_target, p_id) >= 2 then
    if p_target = 'entry' then
      update public.challenge_entries set hidden_at = now() where id = p_id;
    else
      update public.challenges set cover_hidden_at = now() where id = p_id;
    end if;
    v_ocultou := true;
  end if;

  -- Capa e conteúdo do próprio organizador vão só para o painel.
  return jsonb_build_object(
    'ocultou', v_ocultou,
    'avisar_organizador', v_ocultou and p_target = 'entry' and v_e.user_id is distinct from v_c.owner_id);
end;
$$;

-- ---------------------------------------------------------------------
-- 6. Bloqueio no app (DS-26)
-- ---------------------------------------------------------------------
create or replace function public.block_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := public._desafio_uid();
begin
  if p_user_id is null or p_user_id = v_uid
     or not exists (select 1 from public.profiles p where p.id = p_user_id) then
    raise exception 'bloqueio_invalido';
  end if;
  insert into public.user_blocks (blocker_id, blocked_id) values (v_uid, p_user_id)
  on conflict (blocker_id, blocked_id) do nothing;
end;
$$;

create or replace function public.unblock_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := public._desafio_uid();
begin
  delete from public.user_blocks b where b.blocker_id = v_uid and b.blocked_id = p_user_id;
end;
$$;

create or replace function public.list_blocked_users()
returns table (user_id uuid, full_name text, avatar_url text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_uid uuid := public._desafio_uid();
begin
  return query
  select b.blocked_id, p.full_name, p.avatar_url, b.created_at
    from public.user_blocks b
    join public.profiles p on p.id = b.blocked_id
   where b.blocker_id = v_uid
   order by b.created_at desc, b.blocked_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Feeds do app publicado: mesmas assinatura e colunas, sem bloqueados, denunciados e ocultos.
--    Corpos copiados da 20261222150000; só acrescentam os filtros.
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
     and not public._challenge_bloqueei(e.user_id)
     -- O app publicado não sabe mostrar a máscara: denunciado e oculto não vêm.
     and not public._challenge_mascarado(public._challenge_moderacao(
           e.hidden_at, e.user_id, auth.uid(), public._challenge_denunciei('entry', e.id)))
     and (p_before is null
          or e.started_at < p_before
          or (e.started_at = p_before and p_before_id is not null and e.id < p_before_id))
   order by e.started_at desc, e.id desc
   limit least(greatest(coalesce(p_limit, 30), 1), 100);
end;
$$;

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
     and not public._challenge_bloqueei(e.user_id)
     -- O app publicado não sabe mostrar a máscara: denunciado e oculto não vêm.
     and not public._challenge_mascarado(public._challenge_moderacao(
           e.hidden_at, e.user_id, auth.uid(), public._challenge_denunciei('entry', e.id)))
     and (p_before is null
          or e.started_at < p_before
          or (e.started_at = p_before and p_before_id is not null and e.id < p_before_id))
   order by e.started_at desc, e.id desc
   limit least(greatest(coalesce(p_limit, 30), 1), 100);
end;
$$;

-- ---------------------------------------------------------------------
-- 8. challenge_feed_v3: o v2 (20261222150000) com a moderação e o conteúdo mascarado.
-- ---------------------------------------------------------------------

create or replace function public.challenge_feed_v3(
  p_challenge_id uuid, p_before timestamptz default null, p_before_id uuid default null, p_limit int default 30
)
returns table (
  entry_id uuid, user_id uuid, full_name text, avatar_url text, title text, started_at timestamptz,
  local_day date, total_minutes int, points_raw int, photo_path text, created_at timestamptz,
  activities jsonb, moderacao text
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
  select e.id, e.user_id, p.full_name, p.avatar_url,
         case when k.mascarado then '' else e.title end,
         e.started_at, e.local_day, e.total_minutes, e.points_raw,
         case when e.photo_status = 'visible' and not k.mascarado then e.photo_path else null end,
         e.created_at, s.lista, mo.moderacao
    from public.challenge_entries e
    join public.challenge_members m
      on m.challenge_id = e.challenge_id and m.user_id = e.user_id and m.status = 'active'
    join public.profiles p on p.id = e.user_id
    cross join lateral (
      select public._challenge_moderacao(
               e.hidden_at, e.user_id, auth.uid(), public._challenge_denunciei('entry', e.id)) as moderacao
      offset 0 -- não achatar: a moderação é calculada uma vez por linha
    ) mo
    cross join lateral (
      select public._challenge_mascarado(mo.moderacao) as mascarado
    ) k
    cross join lateral (
      select jsonb_agg(jsonb_build_object(
               'position', x.position,
               'activity_key', x.activity_key,
               'label', case when x.activity_key = 'outro' and not k.mascarado
                             then coalesce(x.activity_label, t.label) else t.label end,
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
     and not public._challenge_bloqueei(e.user_id)
     and (p_before is null
          or e.started_at < p_before
          or (e.started_at = p_before and p_before_id is not null and e.id < p_before_id))
   order by e.started_at desc, e.id desc
   limit least(greatest(coalesce(p_limit, 30), 1), 100);
end;
$$;

-- ---------------------------------------------------------------------
-- 9. Detalhe do lançamento. Corpo copiado da 20261223120000; só acrescenta bloqueio, máscara,
--    as chaves moderacao, pode_denunciar e foto_removida, e a moderação no pode_editar.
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
  v_denunciei boolean;
  v_moderacao text;
  v_mascarado boolean;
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
  if public._challenge_bloqueei(v_e.user_id) then
    raise exception 'desafio_nao_encontrado';
  end if;

  v_denunciei := public._challenge_denunciei('entry', v_e.id);
  v_moderacao := public._challenge_moderacao(v_e.hidden_at, v_e.user_id, v_uid, v_denunciei);
  v_mascarado := public._challenge_mascarado(v_moderacao);

  select * into v_c from public.challenges c where c.id = v_e.challenge_id;
  select p.full_name, p.avatar_url into v_nome, v_avatar from public.profiles p where p.id = v_e.user_id;

  select
    coalesce(jsonb_agg(jsonb_build_object(
      'position', x.position,
      'activity_key', x.activity_key,
      'label', case when x.activity_key = 'outro' and not v_mascarado
                    then coalesce(x.activity_label, t.label) else t.label end,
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
    'title', case when v_mascarado then '' else v_e.title end,
    'local_day', v_e.local_day,
    'started_at', v_e.started_at,
    'total_minutes', v_e.total_minutes,
    'points_raw', v_e.points_raw,
    'photo_path', case when v_e.photo_status = 'visible' and not v_mascarado then v_e.photo_path else null end,
    'photo_taken_at', v_e.photo_taken_at,
    'photo_original_name', case when v_mascarado then null else v_e.photo_original_name end,
    'created_at', v_e.created_at,
    'updated_at', v_e.updated_at,
    'data_foto_diferente',
      public._challenge_data_foto_diferente(v_e.photo_taken_at, v_e.local_day, v_c.timezone),
    'is_mine', v_e.user_id = v_uid,
    'pode_editar',
      v_e.user_id = v_uid
      and not public._challenge_lancamento_em_moderacao(v_e.hidden_at, v_e.photo_status)
      and public._challenge_lancamento_editavel(v_e.created_at, v_c.starts_on, v_c.ends_on, v_c.timezone),
    'moderacao', v_moderacao,
    'pode_denunciar', v_e.user_id <> v_uid and not v_denunciei,
    'foto_removida', v_e.photo_status = 'removed',
    'activities', v_lista_atividades,
    -- As regras ficam travadas depois que o desafio começa, então as parcelas somam o
    -- points_raw gravado.
    'pontos', public._challenge_checkin_parcelas(v_e.challenge_id, v_e.total_minutes, v_lista_atividades)
      || jsonb_build_object('total', v_e.points_raw)
  );
end;
$$;

-- ---------------------------------------------------------------------
-- 10. Editar e apagar: recusados em moderação. update_challenge_checkin copiado da
--     20261223130000 e delete_challenge_entry da 20261220140000; só acrescentam a recusa.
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
  if public._challenge_lancamento_em_moderacao(v_e.hidden_at, v_e.photo_status) then
    raise exception 'lancamento_em_moderacao';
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
  -- Travado: uma denúncia simultânea não oculta um lançamento que está sendo apagado.
  select * into v_e from public.challenge_entries e where e.id = p_entry_id and e.user_id = v_uid for update;
  if not found then
    raise exception 'desafio_nao_encontrado';
  end if;
  if v_e.created_at < now() - interval '24 hours' then
    raise exception 'lancamento_prazo_apagar';
  end if;
  if public._challenge_lancamento_em_moderacao(v_e.hidden_at, v_e.photo_status) then
    raise exception 'lancamento_em_moderacao';
  end if;
  delete from public.challenge_entries e where e.id = p_entry_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 11. Ranking: quem eu bloqueei aparece sem foto. Corpo copiado da 20261220140000.
-- ---------------------------------------------------------------------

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
#variable_conflict use_column
begin
  perform public._desafio_exigir_membro(p_challenge_id);
  return query
  select r.rank, r.user_id, r.full_name,
         case when public._challenge_bloqueei(r.user_id) then null else r.avatar_url end,
         r.points, r.active_days, r.last_entry_at, r.period_start, r.period_end
    from public._challenge_ranking(p_challenge_id, p_period, p_ref) r
   order by r.rank, r.full_name;
end;
$$;

-- ---------------------------------------------------------------------
-- 12. Storage e capa. Corpos copiados da 20261222120000; só acrescentam a moderação.
--     As policies não mudam.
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

  if coalesce(public.is_admin(auth.uid()), false) then
    return true;
  end if;

  -- Capa oculta pela moderação: só o dono do desafio.
  if p_name = v_id::text || '/cover.webp' and exists (
       select 1 from public.challenges c
        where c.id = v_id and c.cover_hidden_at is not null and c.owner_id is distinct from auth.uid()) then
    return false;
  end if;

  -- Foto de lançamento oculto ou removida: só o autor e o dono do desafio.
  if exists (
       select 1 from public.challenge_entries e
         join public.challenges c on c.id = e.challenge_id
        where e.photo_path = p_name
          and (e.hidden_at is not null or e.photo_status = 'removed')
          and e.user_id is distinct from auth.uid()
          and c.owner_id is distinct from auth.uid()) then
    return false;
  end if;

  -- Membro ativo lê a pasta toda; quem está pendente, só a capa.
  return public.is_challenge_member(v_id)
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
       -- Com denúncia aberta ou capa oculta, o arquivo é a prova que o painel revisa.
       and not public._challenge_capa_em_moderacao(c.id)
       and public._challenge_estado(c.starts_on, c.ends_on, c.timezone) <> 'encerrado'
  );
end;
$$;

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
  if public._challenge_capa_em_moderacao(p_challenge_id) then
    raise exception 'capa_em_moderacao';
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

-- ---------------------------------------------------------------------
-- 13. challenge_detail e my_challenges: capa mascarada e foto de bloqueado fora.
--     Corpos copiados da 20261222120000.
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
  v_denunciei_capa boolean;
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

  v_denunciei_capa := public._challenge_denunciei('cover', p_challenge_id);

  v_estado := public._challenge_estado(v_c.starts_on, v_c.ends_on, v_c.timezone);
  v_joined := (coalesce(v_m.decided_at, v_c.created_at) at time zone v_c.timezone)::date;

  return jsonb_build_object(
    'id', v_c.id, 'name', v_c.name, 'description', v_c.description, 'cover_preset', v_c.cover_preset,
    'cover_path', case when v_c.cover_hidden_at is null and not v_denunciei_capa then v_c.cover_path end,
    'capa_em_revisao', v_c.cover_hidden_at is not null,
    'capa_denunciada_por_mim', v_denunciei_capa,
    'pode_denunciar_capa', v_c.cover_path is not null and v_c.cover_hidden_at is null
      and v_c.owner_id is distinct from auth.uid() and not v_denunciei_capa,
    'capa_em_moderacao', v_m.role = 'owner' and public._challenge_capa_em_moderacao(p_challenge_id),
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

create or replace function public.my_challenges()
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
                                                 'avatar_url',
                                                 case when public._challenge_bloqueei(t.user_id) then null
                                                      else t.avatar_url end,
                                                 'points', t.points) order by t.rank)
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
      select c.id as challenge_id, c.name, c.cover_preset,
             case when c.cover_hidden_at is null and not public._challenge_denunciei('cover', c.id)
                  then c.cover_path end as cover_path,
             c.starts_on, c.ends_on,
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

-- ---------------------------------------------------------------------
-- 14. Grants das RPCs públicas (as redefinidas acima mantêm os que já tinham; repetidos
--     para não depender disso)
-- ---------------------------------------------------------------------
revoke all on function
  public.report_content(text, uuid, text, text),
  public.block_user(uuid),
  public.unblock_user(uuid),
  public.list_blocked_users(),
  public.challenge_feed_v3(uuid, timestamptz, uuid, int),
  public.challenge_feed_v2(uuid, timestamptz, uuid, int),
  public.challenge_feed(uuid, timestamptz, uuid, int),
  public.challenge_entry_detail(uuid),
  public.update_challenge_checkin(uuid, jsonb),
  public.delete_challenge_entry(uuid),
  public.challenge_leaderboard(uuid, text, date),
  public.set_challenge_cover(uuid, boolean),
  public.challenge_detail(uuid),
  public.my_challenges()
  from public, anon;

grant execute on function
  public.report_content(text, uuid, text, text),
  public.block_user(uuid),
  public.unblock_user(uuid),
  public.list_blocked_users(),
  public.challenge_feed_v3(uuid, timestamptz, uuid, int),
  public.challenge_feed_v2(uuid, timestamptz, uuid, int),
  public.challenge_feed(uuid, timestamptz, uuid, int),
  public.challenge_entry_detail(uuid),
  public.update_challenge_checkin(uuid, jsonb),
  public.delete_challenge_entry(uuid),
  public.challenge_leaderboard(uuid, text, date),
  public.set_challenge_cover(uuid, boolean),
  public.challenge_detail(uuid),
  public.my_challenges()
  to authenticated;
