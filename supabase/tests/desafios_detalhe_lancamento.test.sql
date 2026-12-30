-- =====================================================================
-- Teste do banco dos Desafios, Fase 1.6 / T32 (2026-12-23)
-- Cobre: data e nome original da foto em add_challenge_checkin (opcionais),
--        challenge_entry_detail (quem vê, composição dos pontos, data da foto diferente,
--        is_mine, pode_editar) e a policy que não deixa apagar foto publicada.
--
-- Transacional + ROLLBACK: não polui o banco. Rodar contra o LOCAL, depois de aplicar as
-- migrations até 20261223120000_desafios_detalhe_lancamento.sql:
--   docker exec -i supabase_db_nutrion psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < supabase/tests/desafios_detalhe_lancamento.test.sql
-- Saída esperada ao final: NOTICE "DESAFIOS_DETALHE_LANCAMENTO: ALL PASS".
--
-- Dados de teste: ids fixos 'de5af32e-...', nomes com sufixo "onda1". Os objetos de storage são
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
  select ('de5af32e-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function public._t_c(n int) returns uuid language sql immutable as $$
  select ('de5af32e-0000-0000-000c-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function public._t_e(n int) returns uuid language sql immutable as $$
  select ('de5af32e-0000-0000-000e-' || lpad(n::text, 12, '0'))::uuid;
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
create function public._t_a(p_key text, p_min int, p_hora time default '12:00', p_extra jsonb default '{}')
returns jsonb language sql as $$
  select jsonb_build_object('activity_key', p_key, 'duration_min', p_min,
                            'started_at', public._t_hora(p_hora)) || p_extra;
$$;
-- "Sobe" a foto (superusuário) e lança como o usuário; p_over sobrescreve o payload.
create function public._t_add(p_user int, p_c int, p_e int, p_acts jsonb, p_over jsonb default '{}')
returns jsonb language plpgsql as $$
declare v jsonb;
begin
  insert into storage.objects (bucket_id, name)
  select 'challenge-media', public._t_path(p_c, p_user, p_e)
   where not exists (select 1 from storage.objects o
                      where o.bucket_id = 'challenge-media' and o.name = public._t_path(p_c, p_user, p_e));
  perform public._t_as(public._t_u(p_user));
  v := public.add_challenge_checkin(jsonb_build_object(
    'challenge_id', public._t_c(p_c), 'entry_id', public._t_e(p_e), 'checkin_id', public._t_e(p_e),
    'title', 'Treino onda1', 'started_at', public._t_hora('12:00'), 'total_minutes', 60,
    'activities', p_acts) || p_over);
  perform public._t_as(null);
  return v;
end;
$$;
create function public._t_det(p_user int, p_e int) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform public._t_as(public._t_u(p_user));
  v := public.challenge_entry_detail(public._t_e(p_e));
  perform public._t_as(null);
  return v;
end;
$$;
create function public._t_deterr(p_uid uuid, p_entry uuid) returns text language plpgsql as $$
begin
  perform public._t_as(p_uid);
  perform public.challenge_entry_detail(p_entry);
  perform public._t_as(null);
  return null;
exception when others then
  perform public._t_as(null);
  return sqlerrm;
end;
$$;
-- Desafio n do usuário 1, ativo há 10 dias.
create function public._t_mk(
  p_n int, p_ppe int, p_ppt int, p_step int, p_ppk int default 0, p_pp100 int default 0
) returns void language plpgsql as $$
begin
  insert into public.challenges
    (id, owner_id, name, invite_code, starts_on, ends_on, scoring_preset, points_per_entry, points_per_time,
     time_step_min, points_per_km, points_per_100kcal, daily_points_cap, max_entries_per_day, backlog_days, allow_other)
  values
    (public._t_c(p_n), public._t_u(1), 'Desafio ' || p_n || ' onda1', public._desafio_gerar_codigo(),
     public._t_hoje() - 8, public._t_hoje() + 20, 'personalizado', p_ppe, p_ppt,
     p_step, p_ppk, p_pp100, null, 10, 1, true);
  insert into public.challenge_members (challenge_id, user_id, role, status, decided_at)
  values (public._t_c(p_n), public._t_u(1), 'owner', 'active', now() - interval '10 days');
end;
$$;

-- ---------------------------------------------------------------------
-- Seed: 1 dono · 2 membro · 3 pendente · 4 de fora · 5 removido · 6 banido
-- ---------------------------------------------------------------------
insert into public.profiles (id, role, coach_id, user_number, full_name)
select public._t_u(n), 'comum', null, 9320 + n, 'Detalhe ' || n || ' onda1'
  from generate_series(1, 6) n;

set local session_replication_role = origin;

-- 1 presença · 3 personalizado · 4 km+kcal · 7 será encerrado
select public._t_mk(1, 10, 0, null);
select public._t_mk(3, 10, 1, 10);
select public._t_mk(4, 0, 0, null, 10, 10);
select public._t_mk(7, 10, 0, null);

insert into public.challenge_activity_rules (challenge_id, activity_key, points) values
  (public._t_c(3), 'musculacao', 15), (public._t_c(3), 'esteira', 10);

insert into public.challenge_members (challenge_id, user_id, role, status, decided_at)
select public._t_c(n), public._t_u(2), 'member', 'active', now() - interval '10 days'
  from unnest(array[1, 3, 4, 7]) n;
insert into public.challenge_members (challenge_id, user_id, role, status, decided_at) values
  (public._t_c(3), public._t_u(3), 'member', 'pending', null),
  (public._t_c(3), public._t_u(5), 'member', 'active', now() - interval '10 days'),
  (public._t_c(3), public._t_u(6), 'member', 'banned', now() - interval '10 days');

-- ---------------------------------------------------------------------
-- 1. Permissões e colunas
-- ---------------------------------------------------------------------
do $$
declare v_fn text;
begin
  assert has_function_privilege('authenticated', 'public.challenge_entry_detail(uuid)', 'execute'),
    'authenticated executa o detalhe';
  assert not has_function_privilege('anon', 'public.challenge_entry_detail(uuid)', 'execute'),
    'anon não executa o detalhe';
  assert has_function_privilege('authenticated', 'public.add_challenge_checkin(jsonb)', 'execute')
     and not has_function_privilege('anon', 'public.add_challenge_checkin(jsonb)', 'execute'), 'grants do lançar';
  assert has_function_privilege('authenticated', 'public._challenge_media_pode_apagar_lancamento(text)', 'execute'),
    'a policy roda como quem chama';
  foreach v_fn in array array[
    'public._challenge_data_foto_diferente(timestamptz, date, text)',
    'public._challenge_lancamento_editavel(timestamptz, date, date, text)',
    'public._challenge_ler_foto_meta(jsonb)',
    'public._challenge_checkin_parcelas(uuid, int, jsonb)',
    'public._challenge_checkin_points(uuid, int, jsonb)'
  ] loop
    assert not has_function_privilege('authenticated', v_fn, 'execute')
       and not has_function_privilege('anon', v_fn, 'execute'), 'interna: ' || v_fn;
  end loop;
  assert exists (select 1 from pg_indexes
                  where schemaname = 'public' and indexname = 'challenge_entries_photo_path_idx'), 'índice';
  raise notice 'OK 1: grants e índice';
end $$;

-- ---------------------------------------------------------------------
-- 2. Regra da data da foto e leitura dos metadados
-- ---------------------------------------------------------------------
do $$
declare
  c_tz constant text := 'America/Sao_Paulo';
  v jsonb;
  v_lixo jsonb;
begin
  assert not public._challenge_data_foto_diferente('2026-12-21T12:00:00-03:00', '2026-12-21', c_tz), 'mesmo dia';
  assert public._challenge_data_foto_diferente('2026-12-22T12:00:00-03:00', '2026-12-21', c_tz), 'outro dia';
  assert not public._challenge_data_foto_diferente(null, '2026-12-21', c_tz), 'sem data';
  assert not public._challenge_data_foto_diferente('2026-12-22T23:50:00-03:00', '2026-12-22', c_tz), 'fim do dia';
  assert public._challenge_data_foto_diferente('2026-12-22T23:50:00-03:00', '2026-12-22', 'UTC'), 'vale o fuso';

  v := public._challenge_ler_foto_meta(
    '{"photo_taken_at": "2026-12-22T21:58:00-03:00", "photo_original_name": "  IMG_4821.HEIC \n"}');
  assert (v ->> 'photo_taken_at')::timestamptz = '2026-12-23T00:58:00Z', 'data lida: ' || v;
  assert v ->> 'photo_original_name' = 'IMG_4821.HEIC', 'nome aparado';
  assert (public._challenge_ler_foto_meta('{"photo_taken_at": "2026-12-23T00:58:00.123Z"}') ->> 'photo_taken_at')
         is not null, 'aceita Z com milissegundos';

  foreach v_lixo in array array[
    '{"photo_taken_at": "2026:12:22 21:58:00", "photo_original_name": "   "}',
    '{"photo_taken_at": "lixo", "photo_original_name": 42}',
    '{"photo_taken_at": "now", "photo_original_name": ""}',
    '{"photo_taken_at": "infinity"}',
    '{"photo_taken_at": "2026-12-22T21:58:00"}',
    '{"photo_taken_at": "2026-13-40T21:58:00Z"}',
    '{"photo_taken_at": 1766451480, "photo_original_name": ["a"]}',
    '{"photo_taken_at": null, "photo_original_name": null}',
    '{}', '[]', '"texto"'
  ]::jsonb[] loop
    v := public._challenge_ler_foto_meta(v_lixo);
    assert v ->> 'photo_taken_at' is null and v ->> 'photo_original_name' is null,
      format('lixo vira nulo: %s → %s', v_lixo, v);
  end loop;
  assert public._challenge_ler_foto_meta(null) ->> 'photo_taken_at' is null, 'payload nulo';
  assert char_length(public._challenge_ler_foto_meta(
           jsonb_build_object('photo_original_name', repeat('á', 300))) ->> 'photo_original_name') = 255, 'corta em 255';
  raise notice 'OK 2: data e metadados';
end $$;

-- ---------------------------------------------------------------------
-- 3. add_challenge_checkin: com e sem os campos novos
-- ---------------------------------------------------------------------
do $$
declare
  v_acts jsonb := jsonb_build_array(public._t_a('musculacao', 60));
  v jsonb;
  e public.challenge_entries;
begin
  -- App sem o OTA da 1.6: mesmo retorno de sempre, metadados nulos.
  v := public._t_add(2, 1, 1, v_acts);
  assert v = jsonb_build_object('entry_id', public._t_e(1), 'points_raw', 10, 'points_counted', 10,
                                'local_day', public._t_hoje() - 1), 'retorno igual: ' || v;
  select * into e from public.challenge_entries where id = public._t_e(1);
  assert e.photo_taken_at is null and e.photo_original_name is null and e.updated_at is null, 'sem metadados';

  -- Reenvio posterior (lançamento antigo) não preenche metadados.
  update public.challenge_entries set created_at = now() - interval '1 hour' where id = public._t_e(1);
  v := public._t_add(2, 1, 1, v_acts, jsonb_build_object(
    'photo_taken_at', public._t_hora('11:00'), 'photo_original_name', 'depois.jpg'));
  assert v ->> 'entry_id' = public._t_e(1)::text, 'reenvio devolve o existente';
  select * into e from public.challenge_entries where id = public._t_e(1);
  assert e.photo_taken_at is null and e.photo_original_name is null, 'reenvio não altera';

  -- Com os campos.
  perform public._t_add(2, 1, 2, v_acts, jsonb_build_object(
    'photo_taken_at', public._t_hora('11:58'), 'photo_original_name', 'IMG_4821.HEIC'));
  select * into e from public.challenge_entries where id = public._t_e(2);
  assert e.photo_taken_at = public._t_hora('11:58') and e.photo_original_name = 'IMG_4821.HEIC', 'gravados';

  -- Reenvio com outros valores não sobrescreve.
  v := public._t_add(2, 1, 2, v_acts, jsonb_build_object('photo_original_name', 'outro.jpg'));
  assert v ->> 'entry_id' = public._t_e(2)::text, 'mesmo lançamento';
  assert (select photo_original_name from public.challenge_entries where id = public._t_e(2)) = 'IMG_4821.HEIC',
    'não sobrescreve';

  -- Data inválida não derruba o lançamento.
  perform public._t_add(2, 1, 3, v_acts, '{"photo_taken_at": "2026:12:22 21:58:00", "photo_original_name": 7}');
  select * into e from public.challenge_entries where id = public._t_e(3);
  assert e.id is not null and e.photo_taken_at is null and e.photo_original_name is null, 'inválidos viram nulo';
  raise notice 'OK 3: lançar';
end $$;

-- ---------------------------------------------------------------------
-- 4. Detalhe: exemplo do dono, km/kcal/Outro e presença
-- ---------------------------------------------------------------------
do $$
declare
  v_acts jsonb := jsonb_build_array(
    public._t_a('musculacao', 60, '22:00'), public._t_a('esteira', 30, '23:00'));
  v_over jsonb := jsonb_build_object('title', 'Treino de hoje pago', 'started_at', public._t_hora('22:00'),
    'total_minutes', 90, 'photo_taken_at', public._t_hora('21:58'), 'photo_original_name', 'IMG_4821.HEIC');
  v jsonb;
begin
  perform public._t_add(2, 3, 10, v_acts, v_over);
  v := public._t_det(2, 10);

  assert (select array_agg(k order by k) from jsonb_object_keys(v) k) = (select array_agg(k order by k) from unnest(array[
    'entry_id', 'challenge_id', 'timezone', 'user_id', 'full_name', 'avatar_url', 'title', 'local_day',
    'started_at', 'total_minutes', 'points_raw', 'photo_path', 'photo_taken_at', 'photo_original_name',
    'created_at', 'updated_at', 'data_foto_diferente', 'is_mine', 'pode_editar', 'activities', 'pontos',
    -- Moderação (20261231120000).
    'moderacao', 'pode_denunciar', 'foto_removida']) k),
    'chaves do contrato: ' || v;
  assert v ->> 'entry_id' = public._t_e(10)::text and v ->> 'challenge_id' = public._t_c(3)::text
     and v ->> 'user_id' = public._t_u(2)::text and v ->> 'timezone' = 'America/Sao_Paulo'
     and v ->> 'full_name' = 'Detalhe 2 onda1' and v ->> 'title' = 'Treino de hoje pago', 'identificação';
  assert (v ->> 'local_day')::date = public._t_hoje() - 1
     and (v ->> 'started_at')::timestamptz = public._t_hora('22:00')
     and (v ->> 'total_minutes')::int = 90 and (v ->> 'points_raw')::int = 44, 'números';
  assert v ->> 'photo_path' = public._t_path(3, 2, 10)
     and (v ->> 'photo_taken_at')::timestamptz = public._t_hora('21:58')
     and v ->> 'photo_original_name' = 'IMG_4821.HEIC'
     and v ->> 'updated_at' is null and v ->> 'created_at' is not null, 'foto';
  assert v -> 'pontos' = '{"lancamento": 10, "atividades": 25, "tempo": 9, "km": 0, "kcal": 0, "total": 44}',
    'composição: ' || (v -> 'pontos');
  assert jsonb_array_length(v -> 'activities') = 2
     and v #>> '{activities,0,activity_key}' = 'musculacao' and (v #>> '{activities,0,points}')::int = 15
     and v #>> '{activities,0,label}' = 'Musculação' and (v #>> '{activities,0,position}')::int = 0
     and (v #>> '{activities,0,duration_min}')::int = 60 and v #>> '{activities,0,kind}' is not null
     and (v #>> '{activities,0,is_outro}')::boolean = false
     and v #>> '{activities,1,activity_key}' = 'esteira' and (v #>> '{activities,1,points}')::int = 10,
    'atividades: ' || (v -> 'activities');
  assert not (v ->> 'data_foto_diferente')::boolean, 'foto do mesmo dia';
  assert (v ->> 'is_mine')::boolean and (v ->> 'pode_editar')::boolean, 'o próprio edita';

  -- Outro membro ativo vê o mesmo, sem editar.
  v := public._t_det(1, 10);
  assert not (v ->> 'is_mine')::boolean and not (v ->> 'pode_editar')::boolean, 'de outra pessoa';
  assert (v -> 'pontos' ->> 'total')::int = 44, 'outro membro vê a composição';

  -- Presença.
  perform public._t_add(2, 1, 11, v_acts, v_over);
  v := public._t_det(2, 11);
  assert v -> 'pontos' = '{"lancamento": 10, "atividades": 0, "tempo": 0, "km": 0, "kcal": 0, "total": 10}',
    'presença: ' || (v -> 'pontos');

  -- km: floor((2500 + 2600) × 10 / 1000) = 51 · kcal: floor((150 + 70 + 90) / 100) × 10 = 30 (Outro fora)
  perform public._t_add(2, 4, 12, jsonb_build_array(
    public._t_a('esteira', 30, '10:00', '{"distance_m": 2500.9, "calories": 150}'),
    public._t_a('esteira', 30, '11:00', '{"distance_m": 2600, "calories": 70}'),
    public._t_a('musculacao', 30, '12:00', '{"calories": 90}'),
    public._t_a('outro', 30, '13:00', '{"activity_label": "Capoeira onda1", "calories": 500}')));
  v := public._t_det(1, 12);
  assert v -> 'pontos' = '{"lancamento": 0, "atividades": 0, "tempo": 0, "km": 51, "kcal": 30, "total": 81}',
    'km e kcal: ' || (v -> 'pontos');
  assert v #>> '{activities,3,label}' = 'Capoeira onda1' and (v #>> '{activities,3,is_outro}')::boolean, 'Outro';
  raise notice 'OK 4: detalhe';
end $$;

-- ---------------------------------------------------------------------
-- 5. Data diferente, sem data, foto escondida e prazo de edição
-- ---------------------------------------------------------------------
do $$
declare v jsonb;
begin
  -- Foto de hoje em lançamento de ontem.
  update public.challenge_entries set photo_taken_at = now() where id = public._t_e(10);
  assert (public._t_det(2, 10) ->> 'data_foto_diferente')::boolean, 'foto de hoje, lançamento de ontem';
  update public.challenge_entries set photo_taken_at = public._t_hora('23:50') where id = public._t_e(10);
  assert not (public._t_det(2, 10) ->> 'data_foto_diferente')::boolean, '23:50 do mesmo dia';
  update public.challenge_entries set photo_taken_at = null, photo_status = 'hidden' where id = public._t_e(10);
  v := public._t_det(2, 10);
  assert not (v ->> 'data_foto_diferente')::boolean and v ->> 'photo_taken_at' is null, 'sem data';
  assert v ->> 'photo_path' is null, 'foto não visível não sai';
  update public.challenge_entries set photo_status = 'visible' where id = public._t_e(10);

  update public.challenge_entries set created_at = now() - interval '23 hours' where id = public._t_e(10);
  assert (public._t_det(2, 10) ->> 'pode_editar')::boolean, '23 h ainda edita';
  update public.challenge_entries set created_at = now() - interval '25 hours' where id = public._t_e(10);
  v := public._t_det(2, 10);
  assert (v ->> 'is_mine')::boolean and not (v ->> 'pode_editar')::boolean, '25 h: não edita';

  -- Desafio encerrado.
  perform public._t_add(2, 7, 13, jsonb_build_array(public._t_a('musculacao', 60)));
  assert (public._t_det(2, 13) ->> 'pode_editar')::boolean, 'em andamento';
  update public.challenges set ends_on = public._t_hoje() - 1 where id = public._t_c(7);
  v := public._t_det(2, 13);
  assert (v ->> 'is_mine')::boolean and not (v ->> 'pode_editar')::boolean, 'encerrado: vê, não edita';
  raise notice 'OK 5: data e prazo';
end $$;

-- ---------------------------------------------------------------------
-- 6. Quem não pode ver recebe o mesmo "não encontrado"
-- ---------------------------------------------------------------------
do $$
declare x record;
begin
  for x in select * from (values (3, 'pendente'), (4, 'de fora'), (6, 'banido')) t (u, nome) loop
    assert public._t_deterr(public._t_u(x.u), public._t_e(10)) = 'desafio_nao_encontrado', x.nome;
  end loop;
  assert public._t_deterr(public._t_u(2), public._t_e(999)) = 'desafio_nao_encontrado', 'inexistente';
  assert public._t_deterr(public._t_u(2), null) = 'desafio_nao_encontrado', 'id nulo';
  assert public._t_deterr(null, public._t_e(10)) = 'not_authenticated', 'sem sessão';

  perform public._t_add(5, 3, 14, jsonb_build_array(public._t_a('musculacao', 60)));
  assert public._t_deterr(public._t_u(5), public._t_e(10)) is null, 'membro ativo vê';
  update public.challenge_members set status = 'removed'
   where challenge_id = public._t_c(3) and user_id = public._t_u(5);
  assert public._t_deterr(public._t_u(5), public._t_e(10)) = 'desafio_nao_encontrado', 'removido';
  assert public._t_deterr(public._t_u(5), public._t_e(14)) = 'desafio_nao_encontrado', 'removido, no próprio';
  assert public._t_deterr(public._t_u(2), public._t_e(14)) = 'desafio_nao_encontrado', 'autor inativo';
  raise notice 'OK 6: recusas';
end $$;

-- ---------------------------------------------------------------------
-- 7. Policy: nenhuma foto publicada é apagada, qualquer que seja o nome do arquivo
-- ---------------------------------------------------------------------
do $$
declare
  v_trocada text := public._t_path(1, 2, 700); -- nome diferente do id do lançamento
  v_antiga text := public._t_path(1, 2, 2);
  v_solta text := public._t_path(1, 2, 701);
begin
  assert public._t_apaga(public._t_u(2), v_antiga) = 0, 'publicada com o nome do id';

  insert into storage.objects (bucket_id, name) values ('challenge-media', v_trocada), ('challenge-media', v_solta);
  update public.challenge_entries set photo_path = v_trocada where id = public._t_e(2);
  assert public._t_apaga(public._t_u(2), v_trocada) = 0, 'publicada com nome diferente do id';
  assert public._t_apaga(public._t_u(2), v_antiga) = 1, 'foto antiga liberada depois da troca';
  assert public._t_apaga(public._t_u(1), v_solta) = 0, 'não apaga na pasta de outro';
  assert public._t_apaga(public._t_u(4), v_solta) = 0, 'não membro não apaga';
  assert public._t_apaga(public._t_u(2), v_solta) = 1, 'apaga arquivo que ninguém usa';
  raise notice 'OK 7: storage';
end $$;

do $$ begin raise notice 'DESAFIOS_DETALHE_LANCAMENTO: ALL PASS'; end $$;

rollback;
