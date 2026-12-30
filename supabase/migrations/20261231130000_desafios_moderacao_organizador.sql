-- =====================================================================
-- Persona Fit — Desafios, Fase 2: revisão pelo organizador (T44, 2026-12-31)
--
-- Lista de denúncias do desafio e revisão (manter, remover foto, remover participante, banir),
-- selo, detalhe e "Meus desafios" contando os itens a revisar, e a policy de storage que deixa o
-- organizador apagar a foto que ele removeu (e o admin, qualquer arquivo do bucket, para o painel).
--
-- my_challenges ganha a coluna reports_open no fim (drop + create, como na 20261221120000): o app
-- publicado ignora a coluna nova.
--
-- O SQL não apaga de storage.objects: o app apaga o arquivo depois da RPC; o que sobrar sai na
-- limpeza do fim do desafio.
--
-- Depende da 20261231120000_desafios_moderacao.sql. Idempotente.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Regras internas
-- ---------------------------------------------------------------------
-- Fecha as denúncias abertas do item e grava quem resolveu e quando. Usada também pelo painel.
create or replace function public._challenge_resolver_denuncias(p_target text, p_id uuid, p_resolution text)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n int;
begin
  update public.challenge_reports r
     set resolved_at = now(), resolved_by = auth.uid(), resolution = p_resolution
   where r.resolved_at is null
     and r.target = p_target
     and case when p_target = 'entry' then r.entry_id = p_id else r.challenge_id = p_id end;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- "Para revisar" do organizador (selo, reports_open do detalhe e de my_challenges): conta ITENS
-- (lançamentos distintos com denúncia aberta), não denúncias: 1 lançamento com 2 denúncias = 1.
-- Fora: capa, lançamento do próprio dono e de autor que não está mais ativo.
create or replace function public._challenge_denuncias_a_revisar(p_challenge_id uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select count(distinct r.entry_id)::int
    from public.challenge_reports r
    join public.challenge_entries e on e.id = r.entry_id
    join public.challenges c on c.id = e.challenge_id
    join public.challenge_members m
      on m.challenge_id = e.challenge_id and m.user_id = e.user_id and m.status = 'active'
   where r.challenge_id = p_challenge_id
     and r.target = 'entry'
     and r.resolved_at is null
     and e.user_id is distinct from c.owner_id;
$$;

-- Remover participante e banir: o lançamento sai de vez ("Removido pela moderação"), para todos e
-- também para o autor se ele voltar. hidden_at fica preenchido: as leituras, a policy e as travas
-- do oculto continuam valendo. A foto visível vira 'removed' e o caminho volta para o app apagar.
create or replace function public._challenge_remover_lancamento(p_entry_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_foto text;
begin
  select case when e.photo_status = 'visible' then e.photo_path end into v_foto
    from public.challenge_entries e where e.id = p_entry_id;
  update public.challenge_entries
     set removed_at = coalesce(removed_at, now()),
         hidden_at = coalesce(hidden_at, now()),
         photo_status = case when photo_status = 'visible' then 'removed' else photo_status end
   where id = p_entry_id;
  return v_foto;
end;
$$;

revoke all on function
  public._challenge_resolver_denuncias(text, uuid, text),
  public._challenge_denuncias_a_revisar(uuid),
  public._challenge_remover_lancamento(uuid)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Lista do organizador (DS-25): conteúdo sem máscara, um item por lançamento
-- ---------------------------------------------------------------------
create or replace function public.list_challenge_reports(p_challenge_id uuid)
returns table (
  entry_id uuid, user_id uuid, full_name text, avatar_url text, title text, started_at timestamptz,
  local_day date, total_minutes int, points_raw int, photo_path text, oculto boolean,
  denunciantes int, motivos jsonb, detalhes jsonb, primeira_denuncia_at timestamptz,
  activities jsonb
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_c public.challenges;
begin
  v_c := public._desafio_dono(p_challenge_id);

  return query
  select e.id, e.user_id, p.full_name, p.avatar_url, e.title, e.started_at, e.local_day,
         e.total_minutes, e.points_raw,
         case when e.photo_status = 'visible' then e.photo_path else null end,
         e.hidden_at is not null,
         d.denunciantes, mo.lista, dt.lista, d.primeira, coalesce(a.lista, '[]'::jsonb)
    from public.challenge_entries e
    join public.challenge_members m
      on m.challenge_id = e.challenge_id and m.user_id = e.user_id and m.status = 'active'
    join public.profiles p on p.id = e.user_id
    cross join lateral (
      select count(distinct r.reporter_id)::int as denunciantes, min(r.created_at) as primeira
        from public.challenge_reports r
       where r.target = 'entry' and r.entry_id = e.id and r.resolved_at is null
    ) d
    cross join lateral (
      select jsonb_agg(jsonb_build_object('reason', g.reason, 'count', g.n) order by g.n desc, g.reason) as lista
        from (
          select r.reason, count(*)::int as n
            from public.challenge_reports r
           where r.target = 'entry' and r.entry_id = e.id and r.resolved_at is null
           group by r.reason
        ) g
    ) mo
    cross join lateral (
      select coalesce(jsonb_agg(t.details order by t.created_at desc), '[]'::jsonb) as lista
        from (
          select r.details, r.created_at
            from public.challenge_reports r
           where r.target = 'entry' and r.entry_id = e.id and r.resolved_at is null and r.details is not null
           order by r.created_at desc
           limit 10
        ) t
    ) dt
    cross join lateral (
      -- Mesmo formato do challenge_feed_v2 (20261222150000).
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
    ) a
   where e.challenge_id = p_challenge_id
     and e.user_id is distinct from v_c.owner_id
     and d.denunciantes > 0
   order by d.primeira, e.id;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Revisão (DS-25, DS-11)
-- ---------------------------------------------------------------------
create or replace function public.resolve_report(p_entry_id uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cid uuid;
  v_c public.challenges;
  v_e public.challenge_entries;
  v_foto text;
begin
  if p_action is null or p_action not in ('manter', 'remover_foto', 'remover_participante', 'banir') then
    raise exception 'denuncia_acao_invalida';
  end if;

  -- Confere o dono antes de travar: quem é de fora não segura a linha.
  select e.challenge_id into v_cid from public.challenge_entries e where e.id = p_entry_id;
  if v_cid is null then
    raise exception 'desafio_nao_encontrado';
  end if;
  v_c := public._desafio_dono(v_cid);

  -- Mesma linha travada pelo report_content: denúncia nova não entra no meio da revisão.
  select * into v_e from public.challenge_entries e where e.id = p_entry_id for update;
  if not found then
    raise exception 'desafio_nao_encontrado';
  end if;

  if v_e.user_id = v_c.owner_id
     or public._challenge_denunciantes_abertos('entry', p_entry_id) = 0
     or not exists (
       select 1 from public.challenge_members m
        where m.challenge_id = v_cid and m.user_id = v_e.user_id and m.status = 'active') then
    raise exception 'denuncia_nao_encontrada';
  end if;

  if p_action = 'manter' then
    update public.challenge_entries set hidden_at = null where id = p_entry_id;
  elsif p_action = 'remover_foto' then
    if v_e.photo_status <> 'visible' or v_e.photo_path is null then
      raise exception 'denuncia_acao_invalida';
    end if;
    -- O photo_path fica: é o que libera o app a apagar o arquivo (seção 6).
    update public.challenge_entries set photo_status = 'removed', hidden_at = null where id = p_entry_id;
    v_foto := v_e.photo_path;
  else
    v_foto := public._challenge_remover_lancamento(p_entry_id);
    if p_action = 'remover_participante' then
      perform public.remove_member(v_cid, v_e.user_id);
    else
      perform public.ban_member(v_cid, v_e.user_id);
    end if;
  end if;

  perform public._challenge_resolver_denuncias('entry', p_entry_id, p_action);

  return jsonb_build_object('acao', p_action, 'foto_para_apagar', v_foto);
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Selo da aba (DS-03, DS-28): pedidos pendentes + itens a revisar
--    Mesma assinatura da 20261220140000.
-- ---------------------------------------------------------------------
create or replace function public.challenge_pending_badge()
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(
           (select count(*) from public.challenge_members q
             where q.challenge_id = c.id and q.status = 'pending')
           + public._challenge_denuncias_a_revisar(c.id)
         ), 0)::int
    from public.challenge_members o
    join public.challenges c on c.id = o.challenge_id
   where o.user_id = auth.uid() and o.role = 'owner' and o.status = 'active'
     and public._challenge_estado(c.starts_on, c.ends_on, c.timezone) <> 'encerrado';
$$;

-- ---------------------------------------------------------------------
-- 5. challenge_detail: corpo copiado da 20261231120000; só acrescenta reports_open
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
  v_denuncias int := 0;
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
    v_denuncias := public._challenge_denuncias_a_revisar(p_challenge_id);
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
    'pending_requests', v_pend, 'activity_rules', v_regras,
    'reports_open', v_denuncias
  );
end;
$$;

-- ---------------------------------------------------------------------
-- 5b. my_challenges: corpo copiado da 20261222120000; só acrescenta a capa mascarada (em revisão
--     ou denunciada por mim), tira do topo quem eu bloqueei e acrescenta reports_open (itens a
--     revisar, só para o dono).
-- ---------------------------------------------------------------------
drop function if exists public.my_challenges();

create function public.my_challenges()
returns table (
  challenge_id uuid, name text, cover_preset text, starts_on date, ends_on date, estado text,
  my_status text, my_role text, members_count int, my_rank int, pending_requests int,
  top_members jsonb, cover_path text, reports_open int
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
                                                 'avatar_url', t.avatar_url, 'points', t.points)
                              order by t.rank)
               from (
                 select r.rank, r.user_id, r.full_name, r.avatar_url, r.points
                   from public._challenge_ranking(x.challenge_id,
                          case when x.estado = 'encerrado' then 'all' else 'day' end, null) r
                  -- Quem eu bloqueei não aparece no topo do card.
                  where r.rank <= 3 and r.points > 0 and not public._challenge_bloqueei(r.user_id)
               ) t
           ), '[]'::jsonb)
         end as top_members,
         x.cover_path,
         x.reports_open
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
             else 0 end as pending_requests,
             case when m.role = 'owner' and m.status = 'active' then
               public._challenge_denuncias_a_revisar(c.id)
             else 0 end as reports_open
        from public.challenge_members m
        join public.challenges c on c.id = m.challenge_id
       where m.user_id = auth.uid() and m.status in ('active', 'pending')
    ) x
   order by case x.estado when 'andamento' then 0 when 'futuro' then 1 else 2 end, x.starts_on desc, x.name;
end;
$$;

-- ---------------------------------------------------------------------
-- 6. Storage: apagar o que a moderação removeu
--    Soma-se às policies de delete do autor e da capa, que não mudam.
-- ---------------------------------------------------------------------
create or replace function public._challenge_media_pode_apagar_moderacao(p_name text)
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
     or p_name !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/(cover|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})\.webp$' then
    return false;
  end if;
  v_id := split_part(p_name, '/', 1)::uuid;

  -- Painel: o admin apaga qualquer arquivo do bucket.
  if coalesce(public.is_admin(auth.uid()), false) then
    return true;
  end if;

  -- Organizador: só a foto de lançamento que a moderação removeu no desafio dele.
  return exists (
    select 1 from public.challenge_entries e
      join public.challenges c on c.id = e.challenge_id
     where c.id = v_id
       and c.owner_id = auth.uid()
       and e.photo_path = p_name
       and e.photo_status = 'removed'
  );
end;
$$;

drop policy if exists "challenge_media_delete_moderacao" on storage.objects;
create policy "challenge_media_delete_moderacao" on storage.objects
  for delete to authenticated
  using (bucket_id = 'challenge-media' and public._challenge_media_pode_apagar_moderacao(name));

-- ---------------------------------------------------------------------
-- 7. Grants
-- ---------------------------------------------------------------------
revoke all on function
  public.list_challenge_reports(uuid),
  public.resolve_report(uuid, text),
  public.challenge_pending_badge(),
  public.challenge_detail(uuid),
  public.my_challenges(),
  public._challenge_media_pode_apagar_moderacao(text)
  from public, anon;

grant execute on function
  public.list_challenge_reports(uuid),
  public.resolve_report(uuid, text),
  public.challenge_pending_badge(),
  public.challenge_detail(uuid),
  public.my_challenges(),
  public._challenge_media_pode_apagar_moderacao(text)
  to authenticated;
