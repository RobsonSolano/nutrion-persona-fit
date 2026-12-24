-- =====================================================================
-- Teste do banco dos Desafios, Fase 1.6 / T39 (2026-12-23)
-- Regressão com as duas migrations da 1.6 aplicadas: repete o que o app sem o OTA da 1.6 faz
-- (OTA da 1.5 e 1.6.0 antigo): lançar pelos dois contratos, os dois feeds, ranking, apagar e
-- apagar a foto. Nada pode dar erro nem mudar de colunas (DS-68, DS-74).
--
-- Transacional + ROLLBACK: não polui o banco. Rodar contra o LOCAL, depois de aplicar as
-- migrations até 20261223130000_desafios_editar_lancamento.sql:
--   docker exec -i supabase_db_nutrion psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < supabase/tests/desafios_detalhe_compat.test.sql
-- Saída esperada ao final: NOTICE "DESAFIOS_DETALHE_COMPAT: ALL PASS".
--
-- Dados de teste: ids fixos 'de5af39e-...', nomes com sufixo "onda3". Os objetos de storage são
-- gravados por SQL só para simular o arquivo (o rollback desfaz).
-- =====================================================================
begin;
set local session_replication_role = replica;
-- O Storage recusa delete direto; aqui o delete é o teste da policy.
set local storage.allow_delete_query = 'true';

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create function public._t_u(n int) returns uuid language sql immutable as $$
  select ('de5af39e-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function public._t_c(n int) returns uuid language sql immutable as $$
  select ('de5af39e-0000-0000-000c-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function public._t_e(n int) returns uuid language sql immutable as $$
  select ('de5af39e-0000-0000-000e-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function public._t_path(p_c int, p_u int, p_e int) returns text language sql immutable as $$
  select public._t_c(p_c)::text || '/' || public._t_u(p_u)::text || '/' || public._t_e(p_e)::text || '.webp';
$$;
create function public._t_as(p_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when p_uid is null then '' else
      format('{"sub":"%s","role":"authenticated"}', p_uid) end, true);
$$;
create function public._t_hoje() returns date language sql as $$
  select (now() at time zone 'America/Sao_Paulo')::date;
$$;
-- Hora local de ontem. Ontem nunca é futuro nem vira a meia-noite.
create function public._t_hora(p_hora time) returns timestamptz language sql as $$
  select ((public._t_hoje() - 1) + p_hora) at time zone 'America/Sao_Paulo';
$$;
-- Como o app manda a hora (Date.toISOString()).
create function public._t_iso(p_hora time) returns text language sql as $$
  select to_char(public._t_hora(p_hora) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
$$;
create function public._t_err(p_uid uuid, p_sql text) returns text language plpgsql as $$
begin
  perform public._t_as(p_uid);
  execute p_sql;
  perform public._t_as(null);
  return null;
exception when others then
  perform public._t_as(null);
  return sqlerrm;
end;
$$;
-- Executa como o role authenticated (RLS valendo) e devolve as linhas afetadas,
-- ou -1 se a permissão ou a policy recusou (42501).
create function public._t_rls(p_uid uuid, p_sql text) returns bigint language plpgsql as $$
declare v bigint;
begin
  perform public._t_as(p_uid);
  begin
    set local role authenticated;
    execute p_sql;
    get diagnostics v = row_count;
  exception when insufficient_privilege then
    v := -1;
  end;
  reset role;
  perform public._t_as(null);
  return v;
end;
$$;
create function public._t_grava(p_uid uuid, p_name text) returns bigint language sql as $$
  select public._t_rls(p_uid, format(
    'insert into storage.objects (bucket_id, name) values (''challenge-media'', %L)', p_name));
$$;
create function public._t_apaga(p_uid uuid, p_name text) returns bigint language sql as $$
  select public._t_rls(p_uid, format(
    'delete from storage.objects where bucket_id = ''challenge-media'' and name = %L', p_name));
$$;
create function public._t_existe(p_name text) returns boolean language sql as $$
  select exists (select 1 from storage.objects where bucket_id = 'challenge-media' and name = p_name);
$$;

-- App antigo (antes da 1.5): add_challenge_entry, sem título nem foto.
create function public._t_old(p_user int, p_c int, p_key text, p_min int, p_hora time)
returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform public._t_as(public._t_u(p_user));
  v := public.add_challenge_entry(jsonb_build_object(
         'challenge_id', public._t_c(p_c), 'activity_key', p_key, 'duration_min', p_min,
         'occurred_at', public._t_iso(p_hora)));
  perform public._t_as(null);
  return v;
end;
$$;

-- Payload exato do OTA da 1.5 (montarPayloadCheckin sem os campos da foto):
-- Musculação 1 h + Esteira 30 min.
create function public._t_p15(p_c int, p_e int) returns jsonb language sql as $$
  select jsonb_build_object(
    'challenge_id', public._t_c(p_c), 'entry_id', public._t_e(p_e), 'checkin_id', public._t_e(p_e),
    'title', 'Treino de hoje pago', 'started_at', public._t_iso('12:00'), 'total_minutes', 90,
    'activities', jsonb_build_array(
      jsonb_build_object('activity_key', 'musculacao', 'started_at', public._t_iso('12:00'), 'duration_min', 60),
      jsonb_build_object('activity_key', 'esteira', 'started_at', public._t_iso('13:00'), 'duration_min', 30,
                         'distance_m', 3000)));
$$;
-- Como o app: sobe a foto pela policy e lança.
create function public._t_add15(p_user int, p_c int, p_e int) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  if not public._t_existe(public._t_path(p_c, p_user, p_e)) then
    assert public._t_grava(public._t_u(p_user), public._t_path(p_c, p_user, p_e)) = 1, 'envio da foto';
  end if;
  perform public._t_as(public._t_u(p_user));
  v := public.add_challenge_checkin(public._t_p15(p_c, p_e));
  perform public._t_as(null);
  return v;
end;
$$;

-- ---------------------------------------------------------------------
-- Seed: 1 dono · 2 membro · 3 pendente · 4 de fora
-- Desafio 1: 10 por lançamento + Musculação 15 + Esteira 10 + 1 a cada 10 min
-- ---------------------------------------------------------------------
insert into public.profiles (id, role, coach_id, user_number, full_name)
select public._t_u(n), 'comum', null, 9390 + n, 'Compat ' || n || ' onda3'
  from unnest(array[1, 2, 3, 4]) n;

insert into public.challenges
  (id, owner_id, name, invite_code, starts_on, ends_on, scoring_preset, points_per_entry, points_per_time,
   time_step_min, max_entries_per_day, backlog_days, allow_other)
values
  (public._t_c(1), public._t_u(1), 'Compat 1 onda3', public._desafio_gerar_codigo(),
   public._t_hoje() - 8, public._t_hoje() + 20, 'personalizado', 10, 1, 10, 10, 3, true);

insert into public.challenge_activity_rules (challenge_id, activity_key, points) values
  (public._t_c(1), 'musculacao', 15), (public._t_c(1), 'esteira', 10);

insert into public.challenge_members (challenge_id, user_id, role, status, decided_at)
select public._t_c(1), public._t_u(x.u), x.papel, x.st, now() - interval '10 days'
  from (values (1, 'owner', 'active'), (2, 'member', 'active'), (3, 'member', 'pending')) as x (u, papel, st);

set local session_replication_role = origin;

-- ---------------------------------------------------------------------
-- 1. Assinaturas, colunas e grants do que o app publicado chama
-- ---------------------------------------------------------------------
do $$
declare
  v_fn text;
  r record;
begin
  for r in
    select * from (values
      ('add_challenge_entry', 'p jsonb', 'jsonb'),
      ('add_challenge_checkin', 'p jsonb', 'jsonb'),
      ('delete_challenge_entry', 'p_entry_id uuid', 'void'),
      ('challenge_feed',
       'p_challenge_id uuid, p_before timestamp with time zone, p_before_id uuid, p_limit integer',
       'TABLE(entry_id uuid, user_id uuid, full_name text, avatar_url text, activity_key text, '
       || 'activity_label text, kind text, title text, occurred_at timestamp with time zone, local_day date, '
       || 'duration_min integer, distance_m numeric, calories integer, points_raw integer, is_outro boolean, '
       || 'created_at timestamp with time zone)'),
      ('challenge_feed_v2',
       'p_challenge_id uuid, p_before timestamp with time zone, p_before_id uuid, p_limit integer',
       'TABLE(entry_id uuid, user_id uuid, full_name text, avatar_url text, title text, '
       || 'started_at timestamp with time zone, local_day date, total_minutes integer, points_raw integer, '
       || 'photo_path text, created_at timestamp with time zone, activities jsonb)'),
      ('challenge_leaderboard', 'p_challenge_id uuid, p_period text, p_ref date',
       'TABLE(rank integer, user_id uuid, full_name text, avatar_url text, points integer, '
       || 'active_days integer, last_entry_at timestamp with time zone, period_start date, period_end date)')
    ) as x (nome, args, retorno)
  loop
    -- Uma versão só: sobrecarga deixaria a chamada do PostgREST ambígua.
    assert (select count(*) from pg_proc p
             where p.pronamespace = 'public'::regnamespace and p.proname = r.nome) = 1,
      'sem sobrecarga: ' || r.nome;
    assert (select pg_get_function_identity_arguments(p.oid) = r.args
                   and pg_get_function_result(p.oid) = r.retorno
              from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.nome),
      (select format('assinatura de %s: (%s) %s', r.nome, pg_get_function_identity_arguments(p.oid),
                     pg_get_function_result(p.oid))
         from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.nome);
  end loop;

  foreach v_fn in array array[
    'public.add_challenge_entry(jsonb)', 'public.add_challenge_checkin(jsonb)',
    'public.delete_challenge_entry(uuid)', 'public.challenge_feed(uuid, timestamptz, uuid, int)',
    'public.challenge_feed_v2(uuid, timestamptz, uuid, int)', 'public.challenge_leaderboard(uuid, text, date)'
  ] loop
    assert has_function_privilege('authenticated', v_fn, 'execute'), 'authenticated executa ' || v_fn;
    assert not has_function_privilege('anon', v_fn, 'execute'), 'anon não executa ' || v_fn;
  end loop;

  foreach v_fn in array array[
    'public._challenge_gravar_lancamento(uuid, jsonb, boolean)',
    'public._challenge_checkin_points(uuid, int, jsonb)',
    'public._challenge_checkin_parcelas(uuid, int, jsonb)',
    'public._challenge_validar_checkin(public.challenges, public.challenge_members, jsonb)',
    'public._challenge_gravar_atividades(uuid, uuid, jsonb)',
    'public._challenge_pontos_contados(int, int, int)'
  ] loop
    assert not has_function_privilege('authenticated', v_fn, 'execute'), 'interna fechada: ' || v_fn;
    assert not has_function_privilege('anon', v_fn, 'execute'), 'interna fechada para anon: ' || v_fn;
  end loop;
  raise notice 'OK 1: assinaturas, colunas e grants';
end $$;

-- ---------------------------------------------------------------------
-- 2. add_challenge_entry com o payload antigo
-- ---------------------------------------------------------------------
do $$
declare
  v jsonb;
  e public.challenge_entries;
  r record;
begin
  v := public._t_old(2, 1, 'musculacao', 40, '08:00');
  assert (select count(*) from jsonb_object_keys(v)) = 4
     and v ?& array['entry_id', 'points_raw', 'points_counted', 'local_day'], format('retorno: %s', v);
  -- 10 por lançamento + 15 da musculação + 4 passos de 10 min.
  assert (v ->> 'points_raw')::int = 29 and (v ->> 'points_counted')::int = 29
     and (v ->> 'local_day')::date = public._t_hoje() - 1, format('pontos: %s', v);

  select * into e from public.challenge_entries where id = (v ->> 'entry_id')::uuid;
  assert e.title = 'Musculação' and e.photo_path is null and e.photo_status = 'none', 'sem foto';
  assert e.photo_taken_at is null and e.photo_original_name is null and e.updated_at is null,
    'colunas novas nulas';

  perform public._t_as(public._t_u(1));
  select * into r from public.challenge_feed(public._t_c(1)) f where f.entry_id = e.id;
  assert r.activity_key = 'musculacao' and r.duration_min = 40 and r.points_raw = 29
     and r.occurred_at = public._t_hora('08:00'), format('feed antigo: %s', r);
  select * into r from public.challenge_feed_v2(public._t_c(1)) f where f.entry_id = e.id;
  assert r.total_minutes = 40 and r.photo_path is null and jsonb_array_length(r.activities) = 1,
    format('feed v2: %s', r);
  perform public._t_as(null);
  raise notice 'OK 2: add_challenge_entry';
end $$;

-- ---------------------------------------------------------------------
-- 3. add_challenge_checkin com o payload do OTA da 1.5 (sem os campos da foto)
-- ---------------------------------------------------------------------
do $$
declare
  v jsonb;
  v2 jsonb;
  e public.challenge_entries;
  r record;
begin
  v := public._t_add15(1, 1, 100);
  assert (select count(*) from jsonb_object_keys(v)) = 4
     and v ?& array['entry_id', 'points_raw', 'points_counted', 'local_day'], format('retorno: %s', v);
  -- Exemplo do dono: 10 + 15 + 10 + 9.
  assert (v ->> 'entry_id')::uuid = public._t_e(100) and (v ->> 'points_raw')::int = 44
     and (v ->> 'points_counted')::int = 44, format('pontos: %s', v);

  select * into e from public.challenge_entries where id = public._t_e(100);
  assert e.photo_path = public._t_path(1, 1, 100) and e.photo_status = 'visible'
     and e.total_minutes = 90 and e.started_at = public._t_hora('12:00'), 'lançamento gravado';
  assert e.photo_taken_at is null and e.photo_original_name is null and e.updated_at is null,
    'sem data nem nome da foto';
  assert (select count(*) from public.challenge_entry_activities where entry_id = e.id) = 2, '2 atividades';

  -- Reenvio (o app repete quando a resposta se perde): devolve o mesmo, sem duplicar.
  v2 := public._t_add15(1, 1, 100);
  assert v2 = v, format('reenvio: %s', v2);
  assert (select count(*) from public.challenge_entries
           where challenge_id = public._t_c(1) and user_id = public._t_u(1)) = 1, 'sem duplicar';

  perform public._t_as(public._t_u(2));
  select * into r from public.challenge_feed(public._t_c(1)) f where f.entry_id = e.id;
  assert r.activity_key = 'musculacao' and r.duration_min = 90 and r.distance_m = 3000 and r.points_raw = 44,
    format('feed antigo: %s', r);
  select * into r from public.challenge_feed_v2(public._t_c(1)) f where f.entry_id = e.id;
  assert r.photo_path = public._t_path(1, 1, 100) and r.total_minutes = 90
     and jsonb_array_length(r.activities) = 2 and r.full_name = 'Compat 1 onda3', format('feed v2: %s', r);
  assert (select count(*) from public.challenge_feed(public._t_c(1))) = 2
     and (select count(*) from public.challenge_feed_v2(public._t_c(1))) = 2, 'os dois feeds';
  perform public._t_as(null);

  assert public._t_err(public._t_u(3), format('select * from public.challenge_feed_v2(%L)', public._t_c(1)))
    = 'desafio_nao_encontrado', 'pendente não vê o feed';
  assert public._t_err(public._t_u(4), format('select * from public.challenge_feed(%L)', public._t_c(1)))
    = 'desafio_nao_encontrado', 'de fora não vê o feed antigo';
  raise notice 'OK 3: add_challenge_checkin da 1.5 e feeds';
end $$;

-- ---------------------------------------------------------------------
-- 4. Detalhe dos lançamentos feitos pelo app sem o OTA: "Foto sem data", sem selo
-- ---------------------------------------------------------------------
do $$
declare
  v jsonb;
  v_id uuid;
begin
  perform public._t_as(public._t_u(2));
  for v_id in
    select id from public.challenge_entries where challenge_id = public._t_c(1)
  loop
    v := public.challenge_entry_detail(v_id);
    assert jsonb_typeof(v -> 'photo_taken_at') = 'null'
       and jsonb_typeof(v -> 'photo_original_name') = 'null'
       and jsonb_typeof(v -> 'updated_at') = 'null'
       and not (v ->> 'data_foto_diferente')::boolean, format('detalhe: %s', v);
    assert (v #>> '{pontos,total}')::int = (v ->> 'points_raw')::int
       and (v #>> '{pontos,lancamento}')::int + (v #>> '{pontos,atividades}')::int + (v #>> '{pontos,tempo}')::int
           + (v #>> '{pontos,km}')::int + (v #>> '{pontos,kcal}')::int = (v ->> 'points_raw')::int,
      format('composição: %s', v);
  end loop;
  perform public._t_as(null);
  raise notice 'OK 4: detalhe';
end $$;

-- ---------------------------------------------------------------------
-- 5. Ranking soma os dois caminhos
-- ---------------------------------------------------------------------
do $$
begin
  -- Membro lança pelos dois contratos: 29 (antigo) + 44 (1.5) = 73. Dono: 44.
  perform public._t_add15(2, 1, 200);
  perform public._t_as(public._t_u(1));
  assert (select array_agg(format('%s:%s:%s', l.rank, l.user_id, l.points) order by l.rank)
            from public.challenge_leaderboard(public._t_c(1), 'all') l)
    = array[format('1:%s:73', public._t_u(2)), format('2:%s:44', public._t_u(1))], 'ranking geral';
  assert (select l.points from public.challenge_leaderboard(public._t_c(1), 'day', public._t_hoje() - 1) l
           where l.user_id = public._t_u(2)) = 73, 'ranking do dia';
  perform public._t_as(null);
  raise notice 'OK 5: ranking';
end $$;

-- ---------------------------------------------------------------------
-- 6. Storage para quem não edita (o que a policy já fazia)
-- ---------------------------------------------------------------------
do $$
begin
  -- Envio abandonado: nenhum lançamento aponta.
  assert public._t_grava(public._t_u(2), public._t_path(1, 2, 600)) = 1, 'grava no próprio caminho';
  assert public._t_apaga(public._t_u(1), public._t_path(1, 2, 600)) = 0, 'outro não apaga o abandonado';
  assert public._t_apaga(public._t_u(2), public._t_path(1, 2, 600)) = 1, 'autor apaga o abandonado';

  -- Publicada: nem apaga nem sobrescreve.
  assert public._t_apaga(public._t_u(1), public._t_path(1, 1, 100)) = 0, 'publicada: o autor não apaga';
  assert public._t_rls(public._t_u(1), format(
    'update storage.objects set metadata = ''{}'' where bucket_id = ''challenge-media'' and name = %L',
    public._t_path(1, 1, 100))) = 0, 'nem sobrescreve';
  assert public._t_existe(public._t_path(1, 1, 100)), 'arquivo continua';

  -- Pasta de outro usuário.
  assert public._t_grava(public._t_u(2), public._t_path(1, 1, 601)) = -1, 'não grava na pasta de outro';
  assert public._t_grava(public._t_u(3), public._t_path(1, 3, 602)) = -1, 'pendente não grava';
  assert public._t_grava(public._t_u(4), public._t_path(1, 4, 603)) = -1, 'de fora não grava';
  assert public._t_apaga(public._t_u(2), public._t_path(1, 1, 100)) = 0, 'não apaga na pasta de outro';
  raise notice 'OK 6: storage';
end $$;

-- ---------------------------------------------------------------------
-- 7. delete_challenge_entry como antes; a foto é liberada depois
-- ---------------------------------------------------------------------
do $$
declare v_apaga text := 'select public.delete_challenge_entry(%L)';
begin
  assert public._t_err(public._t_u(2), format(v_apaga, public._t_e(100))) = 'desafio_nao_encontrado',
    'outro membro não apaga o lançamento';

  update public.challenge_entries set created_at = now() - interval '25 hours' where id = public._t_e(200);
  assert public._t_err(public._t_u(2), format(v_apaga, public._t_e(200))) = 'lancamento_prazo_apagar',
    'depois de 24 h';
  assert exists (select 1 from public.challenge_entries where id = public._t_e(200)), 'continua';
  assert public._t_apaga(public._t_u(2), public._t_path(1, 2, 200)) = 0, 'a foto continua protegida';

  assert public._t_err(public._t_u(1), format(v_apaga, public._t_e(100))) is null, 'dentro de 24 h';
  assert not exists (select 1 from public.challenge_entries where id = public._t_e(100))
     and not exists (select 1 from public.challenge_entry_activities where entry_id = public._t_e(100)),
    'lançamento e atividades apagados';
  assert public._t_apaga(public._t_u(2), public._t_path(1, 1, 100)) = 0, 'outro membro não apaga a foto';
  assert public._t_apaga(public._t_u(1), public._t_path(1, 1, 100)) = 1, 'autor apaga a foto';

  perform public._t_as(public._t_u(2));
  assert (select l.points from public.challenge_leaderboard(public._t_c(1), 'all') l
           where l.user_id = public._t_u(1)) = 0, 'ranking sem o apagado';
  assert (select count(*) from public.challenge_feed(public._t_c(1))) = 2
     and (select count(*) from public.challenge_feed_v2(public._t_c(1))) = 2, 'feeds sem o apagado';
  perform public._t_as(null);
  raise notice 'OK 7: apagar';
end $$;

do $$ begin raise notice 'DESAFIOS_DETALHE_COMPAT: ALL PASS'; end $$;

rollback;
