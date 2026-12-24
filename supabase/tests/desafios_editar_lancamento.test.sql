-- =====================================================================
-- Teste do banco dos Desafios, Fase 1.6 / T35 (2026-12-23): update_challenge_checkin
-- Cobre: permissões, só o autor, prazo de 24 h e desafio em andamento, recálculo dos pontos,
--        mudança de dia com teto, limite diário sem contar o próprio, mesmas recusas do
--        lançamento novo (sem alterar nada) e troca de foto.
--
-- Transacional + ROLLBACK: não polui o banco. Rodar contra o LOCAL, depois de aplicar as
-- migrations até 20261223130000_desafios_editar_lancamento.sql:
--   docker exec -i supabase_db_nutrion psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < supabase/tests/desafios_editar_lancamento.test.sql
-- Saída esperada ao final: NOTICE "DESAFIOS_EDITAR_LANCAMENTO: ALL PASS".
--
-- Dados de teste: ids fixos 'de5af35e-...', nomes com sufixo "onda2". Os objetos de storage são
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
  select ('de5af35e-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function public._t_c(n int) returns uuid language sql immutable as $$
  select ('de5af35e-0000-0000-000c-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function public._t_e(n int) returns uuid language sql immutable as $$
  select ('de5af35e-0000-0000-000e-' || lpad(n::text, 12, '0'))::uuid;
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
-- Hora local de p_dias atrás. Ontem é o dia dos lançamentos: nunca é futuro nem vira a meia-noite.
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
-- Executa como o role authenticated (RLS valendo) e devolve as linhas lidas/afetadas,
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

-- Atividade do payload (ontem, na hora dada).
create function public._t_a(p_key text, p_min int, p_extra jsonb default '{}', p_hora time default '12:00')
returns jsonb language sql as $$
  select jsonb_build_object('activity_key', p_key, 'duration_min', p_min,
                            'started_at', public._t_hora(p_hora)) || p_extra;
$$;
-- Payload do lançamento p_e no desafio p_c; p_over sobrescreve qualquer campo.
create function public._t_p(p_c int, p_e int, p_acts jsonb, p_over jsonb default '{}')
returns jsonb language sql as $$
  select jsonb_build_object(
    'challenge_id', public._t_c(p_c), 'entry_id', public._t_e(p_e), 'checkin_id', public._t_e(p_e),
    'title', 'Treino onda2', 'started_at', public._t_hora('12:00'), 'total_minutes', 60,
    'activities', p_acts) || p_over;
$$;
-- "Sobe" a foto (superusuário) e lança como o usuário.
create function public._t_add(p_user int, p_c int, p_e int, p_acts jsonb, p_over jsonb default '{}')
returns jsonb language plpgsql as $$
declare v jsonb;
begin
  insert into storage.objects (bucket_id, name)
  select 'challenge-media', public._t_path(p_c, p_user, p_e)
   where not exists (select 1 from storage.objects o
                      where o.bucket_id = 'challenge-media' and o.name = public._t_path(p_c, p_user, p_e));
  perform public._t_as(public._t_u(p_user));
  v := public.add_challenge_checkin(public._t_p(p_c, p_e, p_acts, p_over));
  perform public._t_as(null);
  return v;
end;
$$;

-- Desafio n do usuário 1, ativo há 10 dias.
create function public._t_mk(
  p_n int, p_ppe int, p_ppt int, p_step int, p_ppk int default 0, p_pp100 int default 0,
  p_cap int default null, p_start_off int default -8, p_end_off int default 20,
  p_max int default 10, p_other boolean default true
) returns void language plpgsql as $$
begin
  insert into public.challenges
    (id, owner_id, name, invite_code, starts_on, ends_on, scoring_preset, points_per_entry, points_per_time,
     time_step_min, points_per_km, points_per_100kcal, daily_points_cap, max_entries_per_day, backlog_days, allow_other)
  values
    (public._t_c(p_n), public._t_u(1), 'Desafio ' || p_n || ' onda2', public._desafio_gerar_codigo(),
     public._t_hoje() + p_start_off, public._t_hoje() + p_end_off, 'personalizado', p_ppe, p_ppt,
     p_step, p_ppk, p_pp100, p_cap, p_max, 1, p_other);
  insert into public.challenge_members (challenge_id, user_id, role, status, decided_at)
  values (public._t_c(p_n), public._t_u(1), 'owner', 'active', now() - interval '10 days');
end;
$$;

-- Agora há pouco, mas sempre no dia de hoje (mesmo logo depois da meia-noite).
create function public._t_agora() returns timestamptz language sql as $$
  select greatest(now() - interval '1 minute', public._t_hora('00:00', 0));
$$;
-- Payload da edição (sem challenge_id/entry_id/checkin_id); p_over sobrescreve qualquer campo.
create function public._t_ed(p_acts jsonb, p_over jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('title', 'Treino editado onda2', 'started_at', public._t_hora('12:00'),
                            'total_minutes', 60, 'activities', p_acts) || p_over;
$$;
-- Payload da edição que leva o lançamento para hoje.
create function public._t_ed_hoje(p_over jsonb default '{}') returns jsonb language sql as $$
  select public._t_ed(
    jsonb_build_array(public._t_a('yoga', 30, jsonb_build_object('started_at', public._t_agora()))),
    jsonb_build_object('started_at', public._t_agora()) || p_over);
$$;
create function public._t_upd(p_user int, p_e int, p jsonb) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform public._t_as(public._t_u(p_user));
  v := public.update_challenge_checkin(public._t_e(p_e), p);
  perform public._t_as(null);
  return v;
end;
$$;
-- Mensagem de erro da edição (ou null se aceita).
create function public._t_upderr(p_user int, p_e int, p jsonb) returns text language plpgsql as $$
begin
  perform public._t_upd(p_user, p_e, p);
  return null;
exception when others then
  perform public._t_as(null);
  return sqlerrm;
end;
$$;
-- Pontos da pessoa no ranking do dia (hoje menos p_dias).
create function public._t_dia(p_c int, p_user int, p_dias int) returns int language plpgsql as $$
declare v int;
begin
  perform public._t_as(public._t_u(1));
  select l.points into v
    from public.challenge_leaderboard(public._t_c(p_c), 'day', public._t_hoje() - p_dias) l
   where l.user_id = public._t_u(p_user);
  perform public._t_as(null);
  return v;
end;
$$;
-- Retrato do lançamento com as atividades: serve para provar que nada mudou.
create function public._t_retrato(p_e int) returns jsonb language sql as $$
  select to_jsonb(e) || jsonb_build_object('atividades', (
           select jsonb_agg(to_jsonb(a) order by a.position)
             from public.challenge_entry_activities a where a.entry_id = e.id))
    from public.challenge_entries e where e.id = public._t_e(p_e);
$$;

-- ---------------------------------------------------------------------
-- Seed: 1 dono · 2 membro · 3 pendente · 4 de fora
-- ---------------------------------------------------------------------
insert into public.profiles (id, role, coach_id, user_number, full_name)
select public._t_u(n), 'comum', null, 9350 + n, 'Edição ' || n || ' onda2'
  from unnest(array[1, 2, 3, 4]) n;

set local session_replication_role = origin;

-- 1 presença · 2 minutos · 3 personalizado · 6 limite 1/dia · 7 vai encerrar · 9 teto 20
select public._t_mk(1, 10, 0, null);
select public._t_mk(2, 0, 10, 10);
select public._t_mk(3, 10, 1, 10);
select public._t_mk(6, 10, 0, null, p_max => 1);
select public._t_mk(7, 10, 0, null);
select public._t_mk(9, 10, 0, null, p_cap => 20);

insert into public.challenge_activity_rules (challenge_id, activity_key, points) values
  (public._t_c(3), 'musculacao', 15), (public._t_c(3), 'esteira', 10);

insert into public.challenge_members (challenge_id, user_id, role, status, decided_at)
values (public._t_c(1), public._t_u(2), 'member', 'active', now() - interval '10 days');
insert into public.challenge_members (challenge_id, user_id, role, status)
values (public._t_c(1), public._t_u(3), 'member', 'pending');

-- ---------------------------------------------------------------------
-- 1. Permissões
-- ---------------------------------------------------------------------
do $$
begin
  assert has_function_privilege('authenticated', 'public.update_challenge_checkin(uuid, jsonb)', 'execute'),
    'authenticated executa update_challenge_checkin';
  assert not has_function_privilege('anon', 'public.update_challenge_checkin(uuid, jsonb)', 'execute'),
    'anon não executa update_challenge_checkin';
  assert not has_function_privilege('authenticated',
    'public._challenge_validar_checkin(public.challenges, public.challenge_members, jsonb)', 'execute'),
    'validação é interna';
  assert not has_function_privilege('authenticated',
    'public._challenge_gravar_lancamento(uuid, jsonb, boolean)', 'execute'), 'gravar é interna';
  assert not has_function_privilege('authenticated',
    'public._challenge_gravar_atividades(uuid, uuid, jsonb)', 'execute'), 'gravar atividades é interna';
  assert not has_function_privilege('authenticated',
    'public._challenge_pontos_contados(int, int, int)', 'execute'), 'pontos contados é interna';
  raise notice 'OK 1: grants';
end $$;

-- ---------------------------------------------------------------------
-- 2. Só o autor, e membro ativo
-- ---------------------------------------------------------------------
do $$
declare
  v_ok jsonb := jsonb_build_array(public._t_a('musculacao', 30));
  v_antes jsonb;
  v_msg text;
  x int;
begin
  perform public._t_add(1, 1, 101, v_ok);
  v_antes := public._t_retrato(101);
  foreach x in array array[2, 3, 4] loop
    v_msg := public._t_upderr(x, 101, public._t_ed(v_ok));
    assert v_msg = 'desafio_nao_encontrado', format('usuário %s: %s', x, v_msg);
  end loop;
  v_msg := public._t_upderr(1, 999, public._t_ed(v_ok));
  assert v_msg = 'desafio_nao_encontrado', format('inexistente: %s', v_msg);
  assert public._t_retrato(101) = v_antes, 'nada mudou';

  -- Autor que saiu do desafio não edita mais.
  perform public._t_add(2, 1, 102, v_ok);
  update public.challenge_members set status = 'pending'
   where challenge_id = public._t_c(1) and user_id = public._t_u(2);
  v_msg := public._t_upderr(2, 102, public._t_ed(v_ok));
  assert v_msg = 'desafio_nao_encontrado', format('inativo: %s', v_msg);
  raise notice 'OK 2: só o autor';
end $$;

-- ---------------------------------------------------------------------
-- 3. Prazo: 24 h e desafio em andamento (antes de validar o conteúdo)
-- ---------------------------------------------------------------------
do $$
declare
  v_ok jsonb := jsonb_build_array(public._t_a('musculacao', 30));
  v_antes jsonb;
  v_msg text;
begin
  perform public._t_add(1, 1, 201, v_ok);
  update public.challenge_entries set created_at = now() - interval '25 hours' where id = public._t_e(201);
  v_antes := public._t_retrato(201);
  v_msg := public._t_upderr(1, 201, public._t_ed(v_ok, '{"title":null}'));
  assert v_msg = 'lancamento_prazo_editar', format('25 h: %s', v_msg);
  assert public._t_retrato(201) = v_antes, 'nada mudou';

  update public.challenge_entries set created_at = now() - interval '23 hours' where id = public._t_e(201);
  assert public._t_upderr(1, 201, public._t_ed(v_ok)) is null, '23 h ainda edita';

  perform public._t_add(1, 7, 202, v_ok);
  set local session_replication_role = replica;
  update public.challenges set starts_on = public._t_hoje() - 30, ends_on = public._t_hoje() - 1
   where id = public._t_c(7);
  set local session_replication_role = origin;
  v_msg := public._t_upderr(1, 202, public._t_ed(v_ok));
  assert v_msg = 'lancamento_prazo_editar', format('encerrado: %s', v_msg);
  raise notice 'OK 3: prazo';
end $$;

-- ---------------------------------------------------------------------
-- 4. Minutos 60 → 90: pontos, ranking, atividades trocadas e o que não muda
-- ---------------------------------------------------------------------
do $$
declare
  v jsonb;
  a public.challenge_entries;
  e public.challenge_entries;
begin
  v := public._t_add(1, 2, 301, jsonb_build_array(public._t_a('musculacao', 60)));
  assert (v ->> 'points_raw')::int = 60 and public._t_dia(2, 1, 1) = 60, format('antes: %s', v);
  update public.challenge_entries set created_at = now() - interval '1 hour' where id = public._t_e(301);
  select * into a from public.challenge_entries where id = public._t_e(301);

  -- Ids do payload e points_raw são ignorados.
  v := public._t_upd(1, 301, public._t_ed(
    jsonb_build_array(public._t_a('esteira', 50, '{"distance_m":5000}'), public._t_a('yoga', 40)),
    jsonb_build_object('title', '  Editado onda2  ', 'total_minutes', 90, 'points_raw', 9999,
      'challenge_id', public._t_c(1), 'entry_id', public._t_e(101), 'checkin_id', public._t_e(101))));
  assert v = jsonb_build_object('entry_id', public._t_e(301), 'points_raw', 90, 'points_counted', 90,
                                'local_day', public._t_hoje() - 1), format('retorno: %s', v);
  assert public._t_dia(2, 1, 1) = 90, 'ranking do dia';

  select * into e from public.challenge_entries where id = public._t_e(301);
  assert e.title = 'Editado onda2' and e.total_minutes = 90 and e.points_raw = 90, 'campos gravados';
  assert e.updated_at = now(), 'updated_at';
  assert e.created_at = a.created_at and e.checkin_id = a.checkin_id and e.challenge_id = a.challenge_id,
    'created_at, checkin_id e desafio não mudam';
  assert e.photo_path = a.photo_path and e.photo_status = a.photo_status, 'foto mantida';
  assert (select array_agg(x.position::int || ':' || x.activity_key || ':' || x.source order by x.position)
            from public.challenge_entry_activities x where x.entry_id = e.id)
         = array['0:esteira:manual', '1:yoga:manual'], 'atividades substituídas';
  raise notice 'OK 4: recálculo';
end $$;

-- ---------------------------------------------------------------------
-- 5. Mudança de dia com teto 20
-- ---------------------------------------------------------------------
do $$
declare
  v jsonb;
  v_hoje jsonb := jsonb_build_object('started_at', public._t_agora());
  v_acts jsonb := jsonb_build_array(public._t_a('yoga', 30, jsonb_build_object('started_at', public._t_agora())));
  v_ontem jsonb := jsonb_build_array(public._t_a('yoga', 30));
begin
  perform public._t_add(1, 9, 401, v_acts, v_hoje);
  perform public._t_add(1, 9, 402, v_acts, v_hoje);
  perform public._t_add(1, 9, 403, v_ontem);
  assert public._t_dia(9, 1, 0) = 20 and public._t_dia(9, 1, 1) = 10, 'antes';

  v := public._t_upd(1, 401, public._t_ed(v_ontem));
  assert (v ->> 'points_counted')::int = 10 and (v ->> 'local_day')::date = public._t_hoje() - 1,
    format('1ª mudança: %s', v);
  assert public._t_dia(9, 1, 0) = 10 and public._t_dia(9, 1, 1) = 20, 'hoje perde, ontem ganha';

  v := public._t_upd(1, 402, public._t_ed(v_ontem));
  assert (v ->> 'points_raw')::int = 10 and (v ->> 'points_counted')::int = 0, format('teto: %s', v);
  assert public._t_dia(9, 1, 0) = 0 and public._t_dia(9, 1, 1) = 20, 'ontem limitado ao teto';

  -- Editar sem mudar de dia não conta o próprio duas vezes.
  v := public._t_upd(1, 403, public._t_ed(v_ontem));
  assert (v ->> 'points_counted')::int = 0, format('acima do teto: %s', v);
  raise notice 'OK 5: mudança de dia';
end $$;

-- ---------------------------------------------------------------------
-- 6. Máximo de lançamentos do novo dia, sem contar o próprio
-- ---------------------------------------------------------------------
do $$
declare
  v_ok jsonb := jsonb_build_array(public._t_a('musculacao', 30));
  v_antes jsonb;
  v_msg text;
begin
  perform public._t_add(1, 6, 501, v_ok);
  assert public._t_upderr(1, 501, public._t_ed(v_ok)) is null, 'único do dia passa';
  perform public._t_add(1, 6, 502,
    jsonb_build_array(public._t_a('yoga', 30, jsonb_build_object('started_at', public._t_agora()))),
    jsonb_build_object('started_at', public._t_agora()));
  v_antes := public._t_retrato(501);
  v_msg := public._t_upderr(1, 501, public._t_ed_hoje());
  assert v_msg = 'lancamento_limite_diario', format('dia cheio: %s', v_msg);
  assert public._t_retrato(501) = v_antes, 'nada mudou';
  raise notice 'OK 6: limite diário';
end $$;

-- ---------------------------------------------------------------------
-- 7. Mesmas recusas do lançamento novo, sem alterar nada
-- ---------------------------------------------------------------------
do $$
declare
  v_ok jsonb := jsonb_build_array(public._t_a('musculacao', 30));
  v_antes jsonb;
  v_msg text;
  x record;
begin
  perform public._t_add(1, 3, 601, v_ok);
  v_antes := public._t_retrato(601);
  for x in
    select * from (values
      ('sem título',        v_ok, '{"title":"  "}'::jsonb,                    'lancamento_sem_titulo'),
      ('título longo',      v_ok, jsonb_build_object('title', repeat('a', 61)), 'lancamento_titulo_longo'),
      ('sem atividades',    '[]'::jsonb, '{}',                                'lancamento_atividades_quantidade'),
      ('6 atividades',      (select jsonb_agg(public._t_a('yoga', 10)) from generate_series(1, 6)), '{}',
                                                                              'lancamento_atividades_quantidade'),
      ('atividade inválida', jsonb_build_array(public._t_a('nada', 30)), '{}', 'lancamento_atividade_invalida'),
      ('Outro sem nome',    jsonb_build_array(public._t_a('outro', 30)), '{}', 'lancamento_outro_sem_nome'),
      ('duração 301',       jsonb_build_array(public._t_a('yoga', 301)), '{}', 'lancamento_duracao_invalida'),
      ('velocidade',        jsonb_build_array(public._t_a('esteira', 30, '{"distance_m":20000}')), '{}',
                                                                              'lancamento_velocidade_impossivel'),
      ('kcal/h',            jsonb_build_array(public._t_a('yoga', 30, '{"calories":700}')), '{}',
                                                                              'lancamento_calorias_invalidas'),
      ('total 0',           v_ok, '{"total_minutes":0}',                      'lancamento_total_invalido'),
      ('fora da janela',    v_ok, jsonb_build_object('started_at', public._t_hora('12:00', 3)),
                                                                              'lancamento_fora_da_janela'),
      ('início no futuro',  v_ok, jsonb_build_object('started_at', now() + interval '1 hour'),
                                                                              'lancamento_fora_da_janela'),
      ('atividade em outro dia', jsonb_build_array(public._t_a('yoga', 30,
          jsonb_build_object('started_at', public._t_hora('12:00', 2)))), '{}', 'lancamento_atividade_outro_dia'),
      -- A foto é checada depois do conteúdo.
      ('foto depois do título', v_ok, jsonb_build_object('title', '', 'photo_file_id', public._t_e(699)),
                                                                              'lancamento_sem_titulo')
    ) as t (caso, acts, ovr, esperado)
  loop
    v_msg := public._t_upderr(1, 601, public._t_ed(x.acts, x.ovr));
    assert v_msg = x.esperado, format('%s: %s', x.caso, v_msg);
  end loop;
  v_msg := public._t_upderr(1, 601, null);
  assert v_msg = 'desafio_nao_encontrado', format('payload nulo: %s', v_msg);
  assert public._t_retrato(601) = v_antes, 'recusa não altera nada';
  raise notice 'OK 7: recusas';
end $$;

-- ---------------------------------------------------------------------
-- 8. Troca de foto
-- ---------------------------------------------------------------------
do $$
declare
  v_ok jsonb := jsonb_build_array(public._t_a('musculacao', 30));
  v_meta jsonb := jsonb_build_object('photo_taken_at', '2026-01-02T10:00:00-03:00',
                                     'photo_original_name', 'IMG_1 onda2.HEIC');
  v_antiga text := public._t_path(1, 1, 701);
  v_nova text := public._t_path(1, 1, 702);
  v_antes jsonb;
  v_msg text;
  e public.challenge_entries;
  x jsonb;
begin
  perform public._t_add(1, 1, 701, v_ok, v_meta);
  perform public._t_add(1, 1, 703, v_ok);
  v_antes := public._t_retrato(701);

  -- Objeto ausente, id inválido, só na pasta de outro, foto de outro lançamento.
  insert into storage.objects (bucket_id, name) values ('challenge-media', public._t_path(1, 2, 704));
  foreach x in array array[to_jsonb(public._t_e(702)), '"lixo-onda2"'::jsonb, '12'::jsonb,
                           to_jsonb(public._t_e(704)), to_jsonb(public._t_e(703))] loop
    v_msg := public._t_upderr(1, 701, public._t_ed(v_ok, jsonb_build_object('photo_file_id', x)));
    assert v_msg = 'lancamento_sem_foto', format('foto %s: %s', x, v_msg);
  end loop;
  assert public._t_retrato(701) = v_antes, 'nada mudou';

  -- Sem photo_file_id, ou repetindo o arquivo atual: foto e metadados ficam (não apaga o selo).
  foreach x in array array['{"photo_taken_at":null,"photo_original_name":"outro onda2"}'::jsonb,
                           jsonb_build_object('photo_file_id', public._t_e(701))] loop
    assert public._t_upderr(1, 701, public._t_ed(v_ok, x)) is null, format('mantém: %s', x);
    select * into e from public.challenge_entries where id = public._t_e(701);
    assert e.photo_path = v_antiga and e.photo_original_name = 'IMG_1 onda2.HEIC'
       and e.photo_taken_at = '2026-01-02T13:00:00Z', format('foto mantida: %s', x);
  end loop;

  assert public._t_apaga(public._t_u(1), v_antiga) = 0, 'foto em uso não é apagada';
  assert public._t_grava(public._t_u(1), v_nova) = 1, 'autor sobe a foto nova';
  assert public._t_upderr(1, 701, public._t_ed(v_ok, jsonb_build_object(
    'photo_file_id', public._t_e(702), 'photo_taken_at', '2026-01-03T10:00:00-03:00',
    'photo_original_name', 'IMG_2 onda2.HEIC'))) is null, 'troca aceita';
  select * into e from public.challenge_entries where id = public._t_e(701);
  assert e.photo_path = v_nova and e.photo_status = 'visible'
     and e.photo_taken_at = '2026-01-03T13:00:00Z' and e.photo_original_name = 'IMG_2 onda2.HEIC',
    'foto e metadados novos';
  assert public._t_apaga(public._t_u(1), v_nova) = 0, 'não apaga a nova';
  assert public._t_apaga(public._t_u(1), v_antiga) = 1, 'apaga a antiga';

  -- Troca sem metadados: ficam nulos.
  assert public._t_grava(public._t_u(1), public._t_path(1, 1, 705)) = 1;
  assert public._t_upderr(1, 701, public._t_ed(v_ok, jsonb_build_object('photo_file_id', public._t_e(705)))) is null;
  select * into e from public.challenge_entries where id = public._t_e(701);
  assert e.photo_taken_at is null and e.photo_original_name is null, 'metadados nulos';

  -- Lançamento sem foto (formato antigo) só salva com uma foto.
  update public.challenge_entries set photo_path = null, photo_status = 'none' where id = public._t_e(703);
  v_msg := public._t_upderr(1, 703, public._t_ed(v_ok));
  assert v_msg = 'lancamento_sem_foto', format('sem foto: %s', v_msg);
  raise notice 'OK 8: foto';
end $$;

do $$ begin raise notice 'DESAFIOS_EDITAR_LANCAMENTO: ALL PASS'; end $$;

rollback;
