-- =====================================================================
-- Persona Fit — Desafios, Fase 2: moderação no painel (T47, 2026-12-31)
--
-- Funções do painel (todas exigem admin; quem não é recebe 'forbidden', 42501):
--
--   admin_moderation_queue()
--     Um item por lançamento ou capa com denúncia aberta, os mais antigos primeiro:
--     target ('entry' | 'cover'), item_id, challenge_id, challenge_name, owner_id, author_id,
--     author_name, author_avatar_url, photo_path (assinar URL no bucket challenge-media), title,
--     oculto, denunciantes, motivos [{reason, count}], detalhes [texto], primeira_denuncia_at,
--     ultima_denuncia_at, autor_status, autor_bloqueado.
--     Lançamento de autor removido ou banido do desafio não aparece (já não é exibido a ninguém);
--     volta à fila se a pessoa voltar ao desafio.
--
--   admin_resolve_report(p_target, p_id, p_action, p_motivo default null)
--     p_action: 'restaurar' | 'remover_foto' | 'banir' (só lançamento) | 'bloquear'.
--     Devolve {acao, foto_para_apagar, desafios_banidos}. Se foto_para_apagar vier preenchido,
--     o painel apaga o arquivo pelo storage com a sessão do admin. Banir e bloquear um lançamento
--     o deixam "Removido pela moderação" de vez (foto apagada, título oculto para todos).
--     Erros: denuncia_acao_invalida, denuncia_nao_encontrada.
--
--   admin_block_user(p_user_id, p_motivo default null)   -> {desafios_banidos}
--     Erro: bloqueio_invalido.
--   admin_unblock_user(p_user_id)                        -> void (os banimentos ficam)
--   admin_list_desafios_bloqueados()
--     -> user_id, full_name, motivo, blocked_by, blocked_by_name, created_at (recentes primeiro)
--
-- O bloqueio vale só para Desafios (não usa access_blocks): create_challenge e
-- request_join_challenge recusam com 'desafios_bloqueado'.
--
-- Depende da 20261231130000_desafios_moderacao_organizador.sql. Idempotente.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Bloqueados dos Desafios
-- ---------------------------------------------------------------------
create table if not exists public.desafios_bloqueados (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  motivo text check (motivo is null or char_length(motivo) <= 200),
  blocked_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- RLS ligada e nenhuma policy: só as RPCs security definer leem e gravam.
alter table public.desafios_bloqueados enable row level security;
revoke all on public.desafios_bloqueados from anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Gate: quem está bloqueado não cria nem pede entrada
-- ---------------------------------------------------------------------
-- Trava por usuário (até o fim da transação), comum ao gate e ao admin_block_user: um pedido feito
-- ao mesmo tempo que o bloqueio não sobra como participação viva.
create or replace function public._desafio_travar_bloqueio(p_uid uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('desafios_bloqueados:' || p_uid::text, 0));
end;
$$;

create or replace function public._desafio_recusar_bloqueado(p_uid uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._desafio_travar_bloqueio(p_uid);
  if exists (select 1 from public.desafios_bloqueados b where b.user_id = p_uid) then
    raise exception 'desafios_bloqueado';
  end if;
end;
$$;

-- Corpo copiado da 20261220140000; só entra o bloqueio, depois do professor.
create or replace function public._desafio_gate_entrada(p_uid uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._desafio_recusar_professor(p_uid);
  perform public._desafio_recusar_bloqueado(p_uid);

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

-- Corpo copiado da 20261221120000; só entra o bloqueio, depois do professor.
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
  perform public._desafio_recusar_professor(v_uid);
  perform public._desafio_recusar_bloqueado(v_uid);
  if not public.desafios_liberado() then
    raise exception 'desafios_indisponivel';
  end if;
  if not exists (select 1 from public.challenge_terms_acceptances t where t.user_id = v_uid) then
    raise exception 'desafios_termos_pendentes';
  end if;

  if public._desafio_tentativas_estouradas(v_uid) then
    return jsonb_build_object('erro', 'desafio_muitas_tentativas');
  end if;

  v_code := public._desafio_normalizar_codigo(p_code);
  if v_code !~ '^[A-HJ-NP-Z2-9]{8}$' then
    perform public._desafio_registrar_tentativa(v_uid);
    return jsonb_build_object('erro', 'desafio_codigo_invalido');
  end if;

  select * into v_c from public.challenges c where c.invite_code = v_code for update;
  if not found then
    perform public._desafio_registrar_tentativa(v_uid);
    return jsonb_build_object('erro', 'desafio_codigo_invalido');
  end if;

  select * into v_m from public.challenge_members m where m.challenge_id = v_c.id and m.user_id = v_uid;
  if found then
    if v_m.status = 'banned' then
      raise exception 'desafio_pedido_recusado'; -- qualquer código, sempre
    elsif v_m.status in ('active', 'pending') then
      raise exception 'desafio_ja_participa'; -- antes do plano: não é paywall
    elsif v_m.status = 'rejected' and v_m.requested_code is not distinct from v_code then
      -- Não revela a recusa: age como código inválido (e conta como tentativa).
      perform public._desafio_registrar_tentativa(v_uid);
      return jsonb_build_object('erro', 'desafio_codigo_invalido');
    end if;
  end if;

  -- Plano: só para quem de fato entraria num desafio novo.
  perform public._desafio_gate_plano(v_uid);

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

-- ---------------------------------------------------------------------
-- 3. Bloquear, desbloquear e listar (DS-27)
-- ---------------------------------------------------------------------
create or replace function public.admin_block_user(p_user_id uuid, p_motivo text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_motivo text := nullif(btrim(left(btrim(p_motivo, E' \t\r\n'), 200), E' \t\r\n'), '');
  v_n int;
begin
  perform public._admin_assert();
  if p_user_id is null or not exists (select 1 from public.profiles p where p.id = p_user_id) then
    raise exception 'bloqueio_invalido';
  end if;
  perform public._desafio_travar_bloqueio(p_user_id);

  insert into public.desafios_bloqueados (user_id, motivo, blocked_by)
  values (p_user_id, v_motivo, auth.uid())
  on conflict (user_id) do update set
    motivo = excluded.motivo, blocked_by = excluded.blocked_by, created_at = now();

  -- O desafio que a pessoa organiza continua com ela: só participações como membro.
  update public.challenge_members
     set status = 'banned', decided_at = now(), decided_by = auth.uid()
   where user_id = p_user_id and role = 'member' and status in ('active', 'pending');
  get diagnostics v_n = row_count;

  return jsonb_build_object('desafios_banidos', v_n);
end;
$$;

create or replace function public.admin_unblock_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._admin_assert();
  delete from public.desafios_bloqueados where user_id = p_user_id;
end;
$$;

create or replace function public.admin_list_desafios_bloqueados()
returns table (
  user_id uuid, full_name text, motivo text, blocked_by uuid, blocked_by_name text, created_at timestamptz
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
    select b.user_id, p.full_name, b.motivo, b.blocked_by, coalesce(a.full_name, q.full_name), b.created_at
      from public.desafios_bloqueados b
      join public.profiles p on p.id = b.user_id
      left join public.admin_users a on a.id = b.blocked_by
      left join public.profiles q on q.id = b.blocked_by
     order by b.created_at desc, b.user_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Fila de moderação e ações (DS-27)
-- ---------------------------------------------------------------------
create or replace function public.admin_moderation_queue()
returns table (
  target text, item_id uuid, challenge_id uuid, challenge_name text, owner_id uuid,
  author_id uuid, author_name text, author_avatar_url text, photo_path text, title text,
  oculto boolean, denunciantes int, motivos jsonb, detalhes jsonb,
  primeira_denuncia_at timestamptz, ultima_denuncia_at timestamptz,
  autor_status text, autor_bloqueado boolean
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
  with itens as (
    select r.target, coalesce(r.entry_id, r.challenge_id) as item_id, r.challenge_id, r.entry_id,
           count(distinct r.reporter_id)::int as denunciantes,
           min(r.created_at) as primeira, max(r.created_at) as ultima
      from public.challenge_reports r
     where r.resolved_at is null
     group by r.target, r.challenge_id, r.entry_id
  )
  select i.target, i.item_id, c.id, c.name, c.owner_id,
         p.id, p.full_name, p.avatar_url,
         case when i.target = 'cover' then c.cover_path
              when e.photo_status = 'visible' then e.photo_path end,
         e.title,
         case when i.target = 'cover' then c.cover_hidden_at is not null else e.hidden_at is not null end,
         i.denunciantes, mo.lista, dt.lista, i.primeira, i.ultima,
         m.status,
         exists (select 1 from public.desafios_bloqueados b where b.user_id = p.id)
    from itens i
    join public.challenges c on c.id = i.challenge_id
    left join public.challenge_entries e on e.id = i.entry_id
    join public.profiles p on p.id = case when i.target = 'cover' then c.owner_id else e.user_id end
    left join public.challenge_members m on m.challenge_id = c.id and m.user_id = p.id
    cross join lateral (
      select jsonb_agg(jsonb_build_object('reason', g.reason, 'count', g.n) order by g.n desc, g.reason) as lista
        from (
          select r.reason, count(*)::int as n
            from public.challenge_reports r
           where r.resolved_at is null and r.challenge_id = i.challenge_id and r.target = i.target
             and r.entry_id is not distinct from i.entry_id
           group by r.reason
        ) g
    ) mo
    cross join lateral (
      select coalesce(jsonb_agg(t.details order by t.created_at desc), '[]'::jsonb) as lista
        from (
          select r.details, r.created_at
            from public.challenge_reports r
           where r.resolved_at is null and r.challenge_id = i.challenge_id and r.target = i.target
             and r.entry_id is not distinct from i.entry_id and r.details is not null
           order by r.created_at desc
           limit 10
        ) t
    ) dt
   -- Removido ou banido: o conteúdo não aparece mais (o organizador já agiu sobre a pessoa).
   -- Quem saiu por conta própria continua na fila.
   where i.target = 'cover' or coalesce(m.status, '') not in ('removed', 'banned')
   order by i.primeira, i.item_id;
end;
$$;

create or replace function public.admin_resolve_report(
  p_target text, p_id uuid, p_action text, p_motivo text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c public.challenges;
  v_e public.challenge_entries;
  v_autor uuid;
  v_foto text;
  v_banidos int := 0;
begin
  perform public._admin_assert();
  if p_target is null or p_target not in ('entry', 'cover')
     or p_action is null or p_action not in ('restaurar', 'remover_foto', 'banir', 'bloquear') then
    raise exception 'denuncia_acao_invalida';
  end if;

  -- Mesma linha travada pelo report_content: denúncia nova não entra no meio da revisão.
  if p_target = 'entry' then
    select * into v_e from public.challenge_entries e where e.id = p_id for update;
    select * into v_c from public.challenges c where c.id = v_e.challenge_id;
    v_autor := v_e.user_id;
  else
    select * into v_c from public.challenges c where c.id = p_id for update;
    v_autor := v_c.owner_id;
  end if;

  if v_c.id is null or public._challenge_denunciantes_abertos(p_target, p_id) = 0 then
    raise exception 'denuncia_nao_encontrada';
  end if;

  if p_action = 'restaurar' then
    if p_target = 'entry' then
      update public.challenge_entries set hidden_at = null where id = p_id;
    else
      update public.challenges set cover_hidden_at = null where id = p_id;
    end if;

  elsif p_action = 'remover_foto' then
    if p_target = 'entry' then
      if v_e.photo_status <> 'visible' or v_e.photo_path is null then
        raise exception 'denuncia_acao_invalida';
      end if;
      update public.challenge_entries set photo_status = 'removed', hidden_at = null where id = p_id;
      v_foto := v_e.photo_path;
    else
      if v_c.cover_path is null then
        raise exception 'denuncia_acao_invalida';
      end if;
      update public.challenges set cover_path = null, cover_hidden_at = null where id = p_id;
      v_foto := v_c.cover_path;
    end if;

  elsif p_action = 'banir' then
    -- Capa é do organizador, e o organizador não é banido do próprio desafio.
    if p_target = 'cover' or v_autor = v_c.owner_id then
      raise exception 'denuncia_acao_invalida';
    end if;
    update public.challenge_members
       set status = 'banned', decided_at = now(), decided_by = auth.uid()
     where challenge_id = v_c.id and user_id = v_autor and role = 'member' and status <> 'banned';
    get diagnostics v_banidos = row_count;

  else
    v_banidos := (public.admin_block_user(v_autor, p_motivo) ->> 'desafios_banidos')::int;
  end if;

  -- Banir e bloquear tiram o lançamento de vez, como no organizador (20261231130000).
  if p_target = 'entry' and p_action in ('banir', 'bloquear') then
    v_foto := public._challenge_remover_lancamento(p_id);
  end if;

  perform public._challenge_resolver_denuncias(p_target, p_id, p_action);

  return jsonb_build_object('acao', p_action, 'foto_para_apagar', v_foto, 'desafios_banidos', v_banidos);
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Grants
-- ---------------------------------------------------------------------
revoke all on function
  public._desafio_travar_bloqueio(uuid),
  public._desafio_recusar_bloqueado(uuid),
  public._desafio_gate_entrada(uuid)
  from public, anon, authenticated;

revoke all on function
  public.request_join_challenge(text),
  public.admin_moderation_queue(),
  public.admin_resolve_report(text, uuid, text, text),
  public.admin_block_user(uuid, text),
  public.admin_unblock_user(uuid),
  public.admin_list_desafios_bloqueados()
  from public, anon;

grant execute on function
  public.request_join_challenge(text),
  public.admin_moderation_queue(),
  public.admin_resolve_report(text, uuid, text, text),
  public.admin_block_user(uuid, text),
  public.admin_unblock_user(uuid),
  public.admin_list_desafios_bloqueados()
  to authenticated;
