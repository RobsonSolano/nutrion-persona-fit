-- =====================================================================
-- Teste do banco dos Desafios, Fase 1.5 / T27 (2026-12-22)
-- Cobre: add_challenge_entry (app antigo) sobre o modelo novo, challenge_feed com as colunas
--        antigas, challenge_feed_v2, ranking igual depois da migração, favoritos por atividade
--        e a foto publicada que o autor não apaga.
--
-- Transacional + ROLLBACK: não polui o banco. Rodar contra o LOCAL, depois de aplicar as
-- migrations até 20261222150000_desafios_lancamento_v2_compat.sql:
--   docker exec -i supabase_db_nutrion psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < supabase/tests/desafios_lancamento_v2_compat.test.sql
-- Saída esperada ao final: NOTICE "DESAFIOS_LANCAMENTO_V2_COMPAT: ALL PASS".
--
-- Dados de teste: ids fixos 'de5af27e-...', nomes com sufixo "onda2". Os objetos de storage são
-- inseridos por SQL só para simular o arquivo (o rollback desfaz).
-- =====================================================================
begin;
set local session_replication_role = replica;
-- O Storage recusa delete direto; aqui o delete é o teste da policy.
set local storage.allow_delete_query = 'true';

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create function public._t_u(n int) returns uuid language sql immutable as $$
  select ('de5af27e-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function public._t_c(n int) returns uuid language sql immutable as $$
  select ('de5af27e-0000-0000-000c-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function public._t_e(n int) returns uuid language sql immutable as $$
  select ('de5af27e-0000-0000-000e-' || lpad(n::text, 12, '0'))::uuid;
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
-- Hora local de p_dias atrás. Ontem nunca é futuro nem vira a meia-noite.
create function public._t_hora(p_hora time, p_dias int default 1) returns timestamptz language sql as $$
  select ((public._t_hoje() - p_dias) + p_hora) at time zone 'America/Sao_Paulo';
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
create function public._t_apaga(p_uid uuid, p_name text) returns bigint language sql as $$
  select public._t_rls(p_uid, format(
    'delete from storage.objects where bucket_id = ''challenge-media'' and name = %L', p_name));
$$;

-- Lança pelo contrato antigo (ontem, na hora dada).
create function public._t_old(p_user int, p_c int, p_key text, p_min int, p_over jsonb default '{}',
                              p_hora time default '12:00') returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform public._t_as(public._t_u(p_user));
  v := public.add_challenge_entry(jsonb_build_object(
         'challenge_id', public._t_c(p_c), 'activity_key', p_key, 'duration_min', p_min,
         'occurred_at', public._t_hora(p_hora)) || p_over);
  perform public._t_as(null);
  return v;
end;
$$;
create function public._t_olderr(p_user int, p_c int, p_key text, p_min int, p_over jsonb default '{}')
returns text language plpgsql as $$
begin
  perform public._t_old(p_user, p_c, p_key, p_min, p_over);
  return null;
exception when others then
  perform public._t_as(null);
  return sqlerrm;
end;
$$;
-- "Sobe" a foto e lança pelo contrato novo (ontem).
create function public._t_new(p_user int, p_c int, p_e int, p_acts jsonb, p_total int, p_hora time)
returns jsonb language plpgsql as $$
declare v jsonb;
begin
  insert into storage.objects (bucket_id, name) values ('challenge-media', public._t_path(p_c, p_user, p_e));
  perform public._t_as(public._t_u(p_user));
  v := public.add_challenge_checkin(jsonb_build_object(
         'challenge_id', public._t_c(p_c), 'entry_id', public._t_e(p_e), 'checkin_id', public._t_e(p_e),
         'title', 'Treino novo onda2', 'started_at', public._t_hora(p_hora), 'total_minutes', p_total,
         'activities', p_acts));
  perform public._t_as(null);
  return v;
end;
$$;
create function public._t_a(p_key text, p_min int, p_extra jsonb default '{}', p_hora time default '12:00')
returns jsonb language sql as $$
  select jsonb_build_object('activity_key', p_key, 'duration_min', p_min,
                            'started_at', public._t_hora(p_hora)) || p_extra;
$$;

-- ---------------------------------------------------------------------
-- Seed: 1 dono · 2 membro · 3 pendente · 4 de fora · 5 favoritos · 6 vai sair
-- Desafios: 1 (10 por lançamento + 1 a cada 10 min) · 2 (ranking) · 3 (favoritos)
-- ---------------------------------------------------------------------
insert into public.profiles (id, role, coach_id, user_number, full_name)
select public._t_u(n), 'comum', null, 9270 + n, 'Compat ' || n || ' onda2'
  from unnest(array[1, 2, 3, 4, 5, 6]) n;

insert into public.challenges
  (id, owner_id, name, invite_code, starts_on, ends_on, scoring_preset, points_per_entry, points_per_time,
   time_step_min, max_entries_per_day, backlog_days, allow_other)
select public._t_c(x.n), public._t_u(1), 'Compat ' || x.n || ' onda2', x.codigo,
       public._t_hoje() - 8, public._t_hoje() + 20, 'personalizado', 10, 1, 10, 10, 3, true
  from (values (1, 'TQZCMPT2'), (2, 'TQZCMPT3'), (3, 'TQZCMPT4')) as x (n, codigo);

insert into public.challenge_members (challenge_id, user_id, role, status, decided_at)
select public._t_c(x.c), public._t_u(x.u), x.papel, x.st, now() - interval '10 days'
  from (values
    (1, 1, 'owner', 'active'), (1, 2, 'member', 'active'), (1, 3, 'member', 'pending'), (1, 6, 'member', 'active'),
    (2, 1, 'owner', 'active'), (2, 2, 'member', 'active'), (2, 6, 'member', 'active'),
    (3, 1, 'owner', 'active'), (3, 5, 'member', 'active')
  ) as x (c, u, papel, st);

set local session_replication_role = origin;

-- ---------------------------------------------------------------------
-- 1. Permissões e índice do feed
-- ---------------------------------------------------------------------
do $$
declare v_fn text;
begin
  foreach v_fn in array array[
    'public.add_challenge_entry(jsonb)', 'public.challenge_feed(uuid, timestamptz, uuid, int)',
    'public.challenge_feed_v2(uuid, timestamptz, uuid, int)', 'public.challenge_activity_favorites()'
  ] loop
    assert has_function_privilege('authenticated', v_fn, 'execute'), 'authenticated executa ' || v_fn;
    assert not has_function_privilege('anon', v_fn, 'execute'), 'anon não executa ' || v_fn;
  end loop;
  assert not has_function_privilege('authenticated', 'public._challenge_ranking(uuid, text, date)', 'execute'),
    'ranking interno fechado';
  assert to_regclass('public.challenge_entries_inicio_idx') is not null, 'índice do feed';
  raise notice 'OK 1: grants e índice';
end $$;

-- ---------------------------------------------------------------------
-- 2. add_challenge_entry (contrato antigo) no modelo novo
-- ---------------------------------------------------------------------
do $$
declare
  v jsonb;
  e public.challenge_entries;
  a public.challenge_entry_activities;
begin
  v := public._t_old(2, 1, 'corrida', 40, jsonb_build_object(
         'distance_m', 5000, 'calories', 300, 'points_raw', 9999, 'entry_id', public._t_e(999)), '08:00');
  assert (select count(*) from jsonb_object_keys(v)) = 4
     and v ?& array['entry_id', 'points_raw', 'points_counted', 'local_day'], format('retorno: %s', v);
  assert (v ->> 'entry_id')::uuid <> public._t_e(999), 'entry_id do app antigo é ignorado';
  assert (v ->> 'points_raw')::int = public._challenge_entry_points(10, 1, 10, 0, 0, null, 'dist', 40, 5000, 300),
    format('mesmos pontos de antes: %s', v);
  assert (v ->> 'points_counted')::int = 14 and (v ->> 'local_day')::date = public._t_hoje() - 1, format('retorno: %s', v);

  select * into e from public.challenge_entries where id = (v ->> 'entry_id')::uuid;
  assert e.title = 'Corrida' and e.total_minutes = 40 and e.started_at = public._t_hora('08:00')
     and e.photo_path is null and e.photo_status = 'none'
     and e.activity_key is null and e.occurred_at is null, 'lançamento no modelo novo';
  assert (select count(*) from public.challenge_entry_activities where entry_id = e.id) = 1, '1 atividade';
  select * into a from public.challenge_entry_activities where entry_id = e.id;
  assert a.position = 0 and a.activity_key = 'corrida' and a.duration_min = 40 and a.distance_m = 5000
     and a.calories = 300 and a.started_at = e.started_at and a.source = 'manual', 'atividade';

  v := public._t_old(2, 1, 'outro', 25, '{"activity_label":"Capoeira onda2"}', '09:00');
  assert (select title from public.challenge_entries where id = (v ->> 'entry_id')::uuid) = 'Capoeira onda2',
    'título = nome do Outro';
  v := public._t_old(2, 1, 'yoga', 20, '{"title":"  Manhã onda2  "}', '10:00');
  assert (select title from public.challenge_entries where id = (v ->> 'entry_id')::uuid) = 'Manhã onda2',
    'título enviado, aparado';

  assert public._t_olderr(2, 1, 'outro', 30) = 'lancamento_outro_sem_nome', 'Outro sem nome';
  assert public._t_olderr(2, 1, 'outro', 30, jsonb_build_object('activity_label', repeat('a', 61)))
    = 'lancamento_outro_sem_nome', 'nome do Outro longo não vira erro de título';
  assert public._t_olderr(2, 1, 'nada', 30) = 'lancamento_atividade_invalida', 'atividade inválida';
  assert public._t_olderr(2, 1, 'yoga', 301) = 'lancamento_duracao_invalida', 'duração';
  assert public._t_olderr(2, 1, 'yoga', 30, jsonb_build_object('title', repeat('t', 61)))
    = 'lancamento_titulo_longo', 'título longo';
  assert public._t_olderr(2, 1, 'yoga', 30, '{"occurred_at":"ontem"}') = 'lancamento_fora_da_janela', 'data inválida';
  assert public._t_olderr(3, 1, 'yoga', 30) = 'desafio_nao_encontrado', 'pendente';
  assert public._t_olderr(4, 1, 'yoga', 30) = 'desafio_nao_encontrado', 'de fora';
  assert public._t_err(null, 'select public.add_challenge_entry(''{}''::jsonb)') = 'not_authenticated', 'anônimo';
  raise notice 'OK 2: add_challenge_entry antigo';
end $$;

-- ---------------------------------------------------------------------
-- 3. Feed antigo e feed v2
--    Desafio 1: antigos do membro às 08, 09 e 10 h; novo do dono às 12 h; 1 de quem saiu.
-- ---------------------------------------------------------------------
do $$
declare
  r record;
  r2 record;
  v jsonb;
begin
  perform public._t_new(1, 1, 100, jsonb_build_array(
    public._t_a('musculacao', 60, '{"calories":200}'),
    public._t_a('esteira', 30, '{"distance_m":4000,"calories":300}', '13:00'),
    public._t_a('outro', 10, '{"activity_label":"Stand up onda2"}', '14:00')), 100, '12:00');
  perform public._t_old(6, 1, 'yoga', 20, '{}', '11:00');
  update public.challenge_members set status = 'left' where challenge_id = public._t_c(1) and user_id = public._t_u(6);

  perform public._t_as(public._t_u(2));
  select * into r from public.challenge_feed(public._t_c(1)) where entry_id = public._t_e(100);
  assert r.activity_key = 'musculacao' and r.activity_label = 'Musculação' and r.kind = 'tempo' and not r.is_outro,
    format('primeira atividade: %s', r);
  assert r.duration_min = 100 and r.distance_m = 4000 and r.calories = 500
     and r.occurred_at = public._t_hora('12:00') and r.title = 'Treino novo onda2', format('totais: %s', r);
  assert (select count(*) from public.challenge_feed(public._t_c(1))) = 4, 'feed antigo sem quem saiu';

  select * into r from public.challenge_feed_v2(public._t_c(1), null, null, 1);
  assert r.entry_id = public._t_e(100) and r.title = 'Treino novo onda2' and r.total_minutes = 100
     and r.photo_path = public._t_path(1, 1, 100) and r.full_name = 'Compat 1 onda2', format('v2 novo: %s', r);
  v := r.activities;
  assert jsonb_array_length(v) = 3
     and v #>> '{0,activity_key}' = 'musculacao' and v #>> '{1,activity_key}' = 'esteira'
     and v #>> '{2,label}' = 'Stand up onda2' and (v #>> '{2,is_outro}')::boolean
     and (v #>> '{1,distance_m}')::numeric = 4000 and (v #>> '{0,distance_m}') is null
     and (v #>> '{1,position}')::int = 1 and v #>> '{1,kind}' = 'dist', format('atividades: %s', v);

  -- Cursor: a página seguinte começa no lançamento antigo das 10 h.
  select * into r2 from public.challenge_feed_v2(public._t_c(1), r.started_at, r.entry_id, 1);
  assert r2.title = 'Manhã onda2' and r2.photo_path is null and jsonb_array_length(r2.activities) = 1,
    format('2ª página: %s', r2);
  assert (select count(*) from public.challenge_feed_v2(public._t_c(1))) = 4, 'v2 sem quem saiu';
  perform public._t_as(null);

  update public.challenge_entries set photo_status = 'hidden' where id = public._t_e(100);
  perform public._t_as(public._t_u(2));
  assert (select photo_path is null from public.challenge_feed_v2(public._t_c(1)) where entry_id = public._t_e(100)),
    'foto oculta não sai no feed';
  perform public._t_as(null);
  update public.challenge_entries set photo_status = 'visible' where id = public._t_e(100);

  assert public._t_err(public._t_u(3), format('select * from public.challenge_feed_v2(%L)', public._t_c(1)))
    = 'desafio_nao_encontrado', 'pendente';
  assert public._t_err(public._t_u(4), format('select * from public.challenge_feed_v2(%L)', public._t_c(1)))
    = 'desafio_nao_encontrado', 'de fora';
  assert public._t_err(public._t_u(6), format('select * from public.challenge_feed_v2(%L)', public._t_c(1)))
    = 'desafio_nao_encontrado', 'quem saiu';
  raise notice 'OK 3: feeds';
end $$;

-- ---------------------------------------------------------------------
-- 4. Ranking igual antes e depois da migração (inclusive o desempate pelo mais antigo)
-- ---------------------------------------------------------------------
insert into public.challenge_entries
  (id, challenge_id, user_id, activity_key, occurred_at, local_day, duration_min, points_raw)
select public._t_e(x.e), public._t_c(2), public._t_u(x.u), 'musculacao',
       public._t_hora(x.hora, x.dias), public._t_hoje() - x.dias, 30, x.pts
  from (values
    (201, 1, '18:00'::time, 1, 20),
    (202, 2, '07:00'::time, 1, 20),
    (203, 6, '06:00'::time, 2, 10),
    (204, 6, '06:00'::time, 1, 30)
  ) as x (e, u, hora, dias, pts);

create temp table _t_rank on commit drop as
  select rank, user_id, points, active_days, last_entry_at
    from public._challenge_ranking(public._t_c(2), 'all', null);

do $$
declare v_ids uuid[];
begin
  select array_agg(user_id order by rank) into v_ids from _t_rank;
  assert v_ids = array[public._t_u(6), public._t_u(2), public._t_u(1)], format('ordem antes: %s', v_ids);
  assert public._desafio_migrar_lancamentos_v2() >= 4, 'migrou';
  assert not exists (
    (select * from _t_rank
     except select rank, user_id, points, active_days, last_entry_at
              from public._challenge_ranking(public._t_c(2), 'all', null))
  ) and (select count(*) from public._challenge_ranking(public._t_c(2), 'all', null)) = 3, 'ranking igual';

  -- O lançamento antigo migrado aparece no feed novo.
  perform public._t_as(public._t_u(2));
  assert (select count(*) from public.challenge_feed_v2(public._t_c(2))
           where photo_path is null and jsonb_array_length(activities) = 1 and title = 'Musculação') = 4,
    'migrados no feed v2';
  perform public._t_as(null);
  raise notice 'OK 4: ranking';
end $$;

-- ---------------------------------------------------------------------
-- 5. Favoritos contam atividades: 3 musculações num lançamento pesam 3
-- ---------------------------------------------------------------------
do $$
declare v_keys text[];
begin
  perform public._t_new(5, 3, 500, jsonb_build_array(
    public._t_a('musculacao', 10), public._t_a('musculacao', 10), public._t_a('musculacao', 10)), 30, '08:00');
  perform public._t_old(5, 3, 'yoga', 20, '{}', '09:00');
  perform public._t_old(5, 3, 'yoga', 20, '{}', '10:00');

  perform public._t_as(public._t_u(5));
  select array_agg(f.activity_key) into v_keys from public.challenge_activity_favorites() f;
  perform public._t_as(null);
  assert v_keys = array['musculacao', 'yoga'], format('favoritos: %s', v_keys);
  raise notice 'OK 5: favoritos';
end $$;

-- ---------------------------------------------------------------------
-- 6. Storage: foto publicada não é apagada pelo autor
-- ---------------------------------------------------------------------
do $$
begin
  assert public._t_apaga(public._t_u(1), public._t_path(1, 1, 100)) = 0, 'publicada: o autor não apaga';
  assert exists (select 1 from storage.objects
                  where bucket_id = 'challenge-media' and name = public._t_path(1, 1, 100)), 'arquivo continua';
  assert public._t_rls(public._t_u(1), format(
    'update storage.objects set metadata = ''{}'' where bucket_id = ''challenge-media'' and name = %L',
    public._t_path(1, 1, 100))) = 0, 'nem sobrescreve';

  -- Envio que não virou lançamento pode ser apagado pelo autor.
  insert into storage.objects (bucket_id, name) values ('challenge-media', public._t_path(1, 1, 600));
  assert public._t_apaga(public._t_u(1), public._t_path(1, 1, 600)) = 1, 'não publicada: apaga';

  -- Depois de delete_challenge_entry o arquivo é liberado.
  assert public._t_err(public._t_u(1), format('select public.delete_challenge_entry(%L)', public._t_e(100))) is null,
    'autor apaga o lançamento';
  assert public._t_apaga(public._t_u(2), public._t_path(1, 1, 100)) = 0, 'outro membro não apaga';
  assert public._t_apaga(public._t_u(1), public._t_path(1, 1, 100)) = 1, 'autor apaga a foto';
  raise notice 'OK 6: storage';
end $$;

do $$ begin raise notice 'DESAFIOS_LANCAMENTO_V2_COMPAT: ALL PASS'; end $$;

rollback;
