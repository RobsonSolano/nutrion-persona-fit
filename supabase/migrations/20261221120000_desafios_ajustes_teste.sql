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
-- (3) my_challenges devolve `top_members` (até 3 do topo do ranking com pontos > 0: user_id, full_name, avatar_url, points)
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
                                                 'avatar_url', t.avatar_url, 'points', t.points) order by t.rank)
               from (
                 select r.rank, r.user_id, r.full_name, r.avatar_url, r.points
                   from public._challenge_ranking(x.challenge_id,
                          case when x.estado = 'encerrado' then 'all' else 'day' end, null) r
                  where r.rank <= 3 and r.points > 0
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

-- ---------------------------------------------------------------------
-- (4) add_challenge_entry devolve também `points_counted`: quanto este lançamento somou no
--     placar do dia depois do teto diário (limitado(total depois) - limitado(total antes)).
--     `points_raw` continua igual. Corpo copiado da 20261220140000; só acrescenta o campo.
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
  v_antes int;
  v_conta int;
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

  -- Total cru já lançado por mim neste dia (a serialização acima impede corrida).
  select coalesce(sum(e.points_raw), 0)::int into v_antes from public.challenge_entries e
   where e.challenge_id = v_cid and e.user_id = v_uid and e.local_day = v_day;

  insert into public.challenge_entries
    (challenge_id, user_id, checkin_id, activity_key, activity_label, title, occurred_at, local_day,
     duration_min, distance_m, calories, source, points_raw)
  values
    (v_cid, v_uid, gen_random_uuid(), v_t.key, v_label, v_title, v_occ, v_day,
     v_dur, v_dist, v_cal, 'manual', v_pts)
  returning id into v_id;

  -- Quanto este lançamento somou no placar do dia depois do teto diário.
  v_conta := case when v_c.daily_points_cap is null then v_pts
                  else least(v_antes + v_pts, v_c.daily_points_cap) - least(v_antes, v_c.daily_points_cap) end;

  return jsonb_build_object('entry_id', v_id, 'points_raw', v_pts, 'points_counted', v_conta, 'local_day', v_day);
end;
$$;
