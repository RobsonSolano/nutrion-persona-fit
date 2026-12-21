-- =====================================================================
-- Desafios, Fase 1 — ajustes do teste de tela (2026-12-21)
-- Spec: .specs/features/2026-12-20-desafios/spec.md · Plano: tasks.md (T15, onda 5)
--
-- (1) request_join_challenge: quem já é membro/tem pedido pendente/está banido recebe
--     desafio_ja_participa (ou desafio_pedido_recusado) ANTES do gate do plano. Antes, um free com 1
--     desafio pendente que repetia o pedido via paywall `needs_upgrade:challenge_multi`.
--     A ordem agora é: professor → flag → termos → código/membro → plano (só para quem de fato entraria).
-- (2) challenge_preview devolve também `scoring` (preset, formas ligadas com valores, teto diário e,
--     no Personalizado, as regras por atividade) para a prévia "Pontua por" da tela Entrar com código.
-- (3) my_challenges devolve `top_members` (até 3 do topo do ranking: user_id, full_name, avatar_url)
--     para os avatares do card da lista. Mudou o retorno: a função é recriada (drop + create).
--
-- Roda depois de 20261220150000_desafios_tentativas_codigo.sql; idempotente.
-- Não altera as migrations anteriores.
-- =====================================================================

-- Gate do plano isolado (o mesmo texto de _desafio_gate_entrada, sem professor/flag/termos).
create or replace function public._desafio_gate_plano(p_uid uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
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

revoke all on function public._desafio_gate_plano(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- (1) request_join_challenge: membro/pendente/banido antes do gate do plano
-- ---------------------------------------------------------------------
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
-- (2) challenge_preview com o resumo da pontuação ("Pontua por")
-- ---------------------------------------------------------------------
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
  v_regras jsonb;
begin
  perform public._desafio_recusar_professor(v_uid);

  if public._desafio_tentativas_estouradas(v_uid) then
    return jsonb_build_object('erro', 'desafio_muitas_tentativas');
  end if;
  perform public._desafio_registrar_tentativa(v_uid);

  v_code := public._desafio_normalizar_codigo(p_code);
  if v_code !~ '^[A-HJ-NP-Z2-9]{8}$' then
    return jsonb_build_object('erro', 'desafio_codigo_invalido');
  end if;

  select * into v_c from public.challenges c where c.invite_code = v_code;
  if not found then
    return jsonb_build_object('erro', 'desafio_codigo_invalido');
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

  select coalesce(jsonb_agg(jsonb_build_object('activity_key', r.activity_key, 'label', t.label, 'points', r.points)
                            order by t.sort), '[]'::jsonb)
    into v_regras
    from public.challenge_activity_rules r
    join public.activity_types t on t.key = r.activity_key
   where r.challenge_id = v_c.id;

  return jsonb_build_object(
    'challenge_id', v_c.id, 'name', v_c.name, 'description', v_c.description,
    'cover_preset', v_c.cover_preset, 'owner_name', v_owner_name, 'owner_avatar_url', v_owner_avatar,
    'starts_on', v_c.starts_on, 'ends_on', v_c.ends_on, 'members_count', v_ativos,
    'max_members', v_c.max_members,
    'estado', public._challenge_estado(v_c.starts_on, v_c.ends_on, v_c.timezone),
    'lotado', v_ativos >= v_c.max_members, 'my_status', v_status,
    'scoring', jsonb_build_object(
      'scoring_preset', v_c.scoring_preset, 'points_per_entry', v_c.points_per_entry,
      'points_per_time', v_c.points_per_time, 'time_step_min', v_c.time_step_min,
      'points_per_km', v_c.points_per_km, 'points_per_100kcal', v_c.points_per_100kcal,
      'daily_points_cap', v_c.daily_points_cap, 'activity_rules', v_regras)
  );
end;
$$;

-- ---------------------------------------------------------------------
-- (3) my_challenges com top_members (até 3 do topo do ranking)
--     Mesmo período do my_rank: hoje (andamento) ou geral (encerrado). Futuro e pendente: [].
-- ---------------------------------------------------------------------
drop function if exists public.my_challenges();

create function public.my_challenges()
returns table (
  challenge_id uuid, name text, cover_preset text, starts_on date, ends_on date, estado text,
  my_status text, my_role text, members_count int, my_rank int, pending_requests int,
  top_members jsonb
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
                                                 'avatar_url', t.avatar_url) order by t.rank)
               from (
                 select r.rank, r.user_id, r.full_name, r.avatar_url
                   from public._challenge_ranking(x.challenge_id,
                          case when x.estado = 'encerrado' then 'all' else 'day' end, null) r
                  where r.rank <= 3
               ) t
           ), '[]'::jsonb)
         end as top_members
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

revoke all on function public.challenge_preview(text), public.request_join_challenge(text), public.my_challenges() from public, anon;
grant execute on function public.challenge_preview(text), public.request_join_challenge(text), public.my_challenges() to authenticated;
