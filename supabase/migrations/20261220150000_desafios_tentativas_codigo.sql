-- =====================================================================
-- Desafios, Fase 1 — correção do limite de tentativas de código (DS-09) (2026-12-20)
-- Spec: .specs/features/2026-12-20-desafios/spec.md · Plano: tasks.md (T04, correção da onda 1)
--
-- Problema: em challenge_preview e request_join_challenge, código inválido fazia
-- `raise exception 'desafio_codigo_invalido'`, o que desfaz a transação inteira, inclusive o
-- registro da tentativa. O limite de 10 tentativas por hora não contava justamente os códigos inválidos.
--
-- Correção: com código inválido (ou limite estourado) a função grava a tentativa e RETORNA
-- jsonb_build_object('erro', '<código>') em vez de dar raise. Os demais erros continuam com raise.
-- O app (T05) lê `erro` no retorno e o trata como o mesmo código de erro de antes.
--
-- Roda depois de 20261220140000_desafios_fase1.sql; idempotente (create or replace).
-- =====================================================================

-- true quando o usuário já fez 10 tentativas na última hora.
create or replace function public._desafio_tentativas_estouradas(p_uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (select count(*) from public.challenge_join_attempts a
           where a.user_id = p_uid and a.attempted_at > now() - interval '1 hour') >= 10;
$$;

revoke all on function public._desafio_tentativas_estouradas(uuid) from public, anon, authenticated;

-- Registra 1 tentativa por chamada; código inválido e limite estourado devolvem {erro}.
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

-- Só registra tentativa quando o código é inválido (pedido válido não gasta o limite).
-- Código inválido, recusado com o mesmo código e limite estourado devolvem {erro}.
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
      raise exception 'desafio_ja_participa';
    elsif v_m.status = 'rejected' and v_m.requested_code is not distinct from v_code then
      -- Não revela a recusa: age como código inválido (e conta como tentativa).
      perform public._desafio_registrar_tentativa(v_uid);
      return jsonb_build_object('erro', 'desafio_codigo_invalido');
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

revoke all on function public.challenge_preview(text), public.request_join_challenge(text) from public, anon;
grant execute on function public.challenge_preview(text), public.request_join_challenge(text) to authenticated;
