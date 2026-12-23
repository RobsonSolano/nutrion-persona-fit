-- =====================================================================
-- Teste do banco dos Desafios, Fase 1.5 / T24 (2026-12-22)
-- Cobre: exemplo do dono nos 3 modos, pontuação com várias atividades, recusas de
--        add_challenge_checkin, atomicidade, limite diário, reenvio, apagar, RLS das
--        atividades, migração dos lançamentos antigos e policies da foto do lançamento.
--
-- Transacional + ROLLBACK: não polui o banco. Rodar contra o LOCAL, depois de aplicar as
-- migrations até 20261222140000_desafios_lancamento_v2.sql:
--   docker exec -i supabase_db_nutrion psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < supabase/tests/desafios_lancamento_v2.test.sql
-- Saída esperada ao final: NOTICE "DESAFIOS_LANCAMENTO_V2: ALL PASS".
--
-- Dados de teste: ids fixos 'de5af24e-...', nomes com sufixo "onda1". Os objetos de storage são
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
  select ('de5af24e-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function public._t_c(n int) returns uuid language sql immutable as $$
  select ('de5af24e-0000-0000-000c-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function public._t_e(n int) returns uuid language sql immutable as $$
  select ('de5af24e-0000-0000-000e-' || lpad(n::text, 12, '0'))::uuid;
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
    'title', 'Treino onda1', 'started_at', public._t_hora('12:00'), 'total_minutes', 60,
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
-- Mensagem de erro do lançamento (ou null se aceito).
create function public._t_adderr(p_user int, p_c int, p_e int, p_acts jsonb, p_over jsonb default '{}')
returns text language plpgsql as $$
begin
  perform public._t_add(p_user, p_c, p_e, p_acts, p_over);
  return null;
exception when others then
  perform public._t_as(null);
  return sqlerrm;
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
    (public._t_c(p_n), public._t_u(1), 'Desafio ' || p_n || ' onda1', public._desafio_gerar_codigo(),
     public._t_hoje() + p_start_off, public._t_hoje() + p_end_off, 'personalizado', p_ppe, p_ppt,
     p_step, p_ppk, p_pp100, p_cap, p_max, 1, p_other);
  insert into public.challenge_members (challenge_id, user_id, role, status, decided_at)
  values (public._t_c(p_n), public._t_u(1), 'owner', 'active', now() - interval '10 days');
end;
$$;

-- ---------------------------------------------------------------------
-- Seed: 1 dono · 2 membro · 3 pendente · 4 de fora
-- ---------------------------------------------------------------------
insert into public.profiles (id, role, coach_id, user_number, full_name)
select public._t_u(n), 'comum', null, 9800 + n, 'Lançamento ' || n || ' onda1'
  from unnest(array[1, 2, 3, 4]) n;

set local session_replication_role = origin;

-- 1 presença · 2 minutos · 3 personalizado · 4 km+kcal · 5 sem Outro · 6 limite 1/dia
-- 7 encerrado · 8 começa hoje · 9 teto
select public._t_mk(1, 10, 0, null);
select public._t_mk(2, 0, 10, 10);
select public._t_mk(3, 10, 1, 10);
select public._t_mk(4, 0, 0, null, 10, 10);
select public._t_mk(5, 10, 0, null, p_other => false);
select public._t_mk(6, 10, 0, null, p_max => 1);
select public._t_mk(7, 10, 0, null, p_start_off => -30, p_end_off => -5);
select public._t_mk(8, 10, 0, null, p_start_off => 0);
select public._t_mk(9, 10, 0, null, p_cap => 15);

insert into public.challenge_activity_rules (challenge_id, activity_key, points) values
  (public._t_c(3), 'musculacao', 15), (public._t_c(3), 'esteira', 10);

insert into public.challenge_members (challenge_id, user_id, role, status, decided_at)
select public._t_c(n), public._t_u(2), 'member', 'active', now() - interval '10 days'
  from unnest(array[1, 3, 7]) n;
insert into public.challenge_members (challenge_id, user_id, role, status)
values (public._t_c(1), public._t_u(3), 'member', 'pending');
-- Entrou hoje no desafio 2.
insert into public.challenge_members (challenge_id, user_id, role, status, decided_at)
values (public._t_c(2), public._t_u(2), 'member', 'active', now());

-- ---------------------------------------------------------------------
-- 1. Permissões
-- ---------------------------------------------------------------------
do $$
begin
  assert has_function_privilege('authenticated', 'public.add_challenge_checkin(jsonb)', 'execute'),
    'authenticated executa add_challenge_checkin';
  assert not has_function_privilege('anon', 'public.add_challenge_checkin(jsonb)', 'execute'),
    'anon não executa add_challenge_checkin';
  assert not has_function_privilege('authenticated', 'public._challenge_checkin_points(uuid, int, jsonb)', 'execute'),
    'pontos é interna';
  assert not has_function_privilege('authenticated', 'public._challenge_gravar_lancamento(uuid, jsonb, boolean)', 'execute'),
    'gravar é interna';
  assert not has_function_privilege('authenticated', 'public._desafio_migrar_lancamentos_v2()', 'execute'),
    'migração é interna';
  raise notice 'OK 1: grants';
end $$;

-- ---------------------------------------------------------------------
-- 2. Exemplo do dono: Musculação 22:00 1 h + Esteira 23:00 30 min → 10, 90 e 44
-- ---------------------------------------------------------------------
do $$
declare
  v_acts jsonb := jsonb_build_array(
    public._t_a('musculacao', 60, p_hora => '22:00'), public._t_a('esteira', 30, p_hora => '23:00'));
  v_over jsonb := jsonb_build_object('title', '  Treino de hoje pago  ',
    'started_at', public._t_hora('22:00'), 'total_minutes', 90);
  v jsonb;
  e public.challenge_entries;
  x record;
begin
  for x in select * from (values (1, 10), (2, 90), (3, 44)) as t (c, pts) loop
    assert public._challenge_checkin_points(public._t_c(x.c), 90, v_acts) = x.pts,
      format('função, desafio %s: %s', x.c, public._challenge_checkin_points(public._t_c(x.c), 90, v_acts));
    v := public._t_add(1, x.c, 100 + x.c, v_acts, v_over);
    assert (v ->> 'points_raw')::int = x.pts and (v ->> 'points_counted')::int = x.pts,
      format('RPC, desafio %s: %s', x.c, v);
    assert (v ->> 'local_day')::date = public._t_hoje() - 1, 'local_day = dia do início';
  end loop;

  select * into e from public.challenge_entries where id = public._t_e(103);
  assert e.title = 'Treino de hoje pago' and e.total_minutes = 90 and e.started_at = public._t_hora('22:00'),
    'lançamento gravado';
  assert e.photo_path = public._t_path(3, 1, 103) and e.photo_status = 'visible', 'foto gravada';
  assert e.checkin_id = public._t_e(103), 'checkin_id vem do app';
  assert e.activity_key is null and e.occurred_at is null and e.duration_min is null and e.session_id is null,
    'colunas por atividade ficam nulas';
  assert (select array_agg(activity_key order by position) from public.challenge_entry_activities
           where entry_id = e.id and challenge_id = e.challenge_id and source = 'manual')
         = array['musculacao', 'esteira'], 'atividades na ordem';
  raise notice 'OK 2: exemplo do dono';
end $$;

-- ---------------------------------------------------------------------
-- 3. km e kcal somados, Outro sem km/kcal, mesma modalidade 2×, teto
-- ---------------------------------------------------------------------
do $$
declare v jsonb;
begin
  -- km: floor((2500 + 2600) × 10 / 1000) = 51 · kcal: floor((150 + 70 + 90) / 100) × 10 = 30
  v := public._t_add(1, 4, 201, jsonb_build_array(
    public._t_a('corrida', 30, '{"distance_m":2500,"calories":150}'),
    public._t_a('esteira', 30, '{"distance_m":2600,"calories":70}'),
    public._t_a('musculacao', 30, '{"distance_m":9000,"calories":90}'),
    public._t_a('outro', 30, '{"activity_label":"Capoeira onda1","distance_m":9000,"calories":500}')));
  assert (v ->> 'points_raw')::int = 81, format('km + kcal: %s', v);
  assert (select count(*) from public.challenge_entry_activities
           where entry_id = public._t_e(201) and activity_key in ('musculacao', 'outro')
             and distance_m is null) = 2, 'distância descartada fora de dist';

  v := public._t_add(1, 3, 202, jsonb_build_array(
    public._t_a('musculacao', 20), public._t_a('musculacao', 20)));
  assert (v ->> 'points_raw')::int = 10 + 30 + 6, format('mesma modalidade 2×: %s', v);

  v := public._t_add(1, 9, 203, jsonb_build_array(public._t_a('yoga', 30)));
  assert (v ->> 'points_counted')::int = 10, format('antes do teto: %s', v);
  v := public._t_add(1, 9, 204, jsonb_build_array(public._t_a('yoga', 30)));
  assert (v ->> 'points_raw')::int = 10 and (v ->> 'points_counted')::int = 5, format('teto: %s', v);
  raise notice 'OK 3: pontuação';
end $$;

-- ---------------------------------------------------------------------
-- 4. Recusas
-- ---------------------------------------------------------------------
do $$
declare
  v_ok jsonb := jsonb_build_array(public._t_a('musculacao', 30));
  v_msg text;
  x record;
begin
  -- Sem foto: objeto ausente; foto só no caminho de outro usuário; sem entry_id.
  v_msg := public._t_err(public._t_u(1), format(
    'select public.add_challenge_checkin(%L)', public._t_p(1, 300, v_ok)));
  assert v_msg = 'lancamento_sem_foto', format('sem foto: %s', v_msg);
  insert into storage.objects (bucket_id, name) values ('challenge-media', public._t_path(1, 2, 301));
  v_msg := public._t_err(public._t_u(1), format(
    'select public.add_challenge_checkin(%L)', public._t_p(1, 301, v_ok)));
  assert v_msg = 'lancamento_sem_foto', format('foto de outro: %s', v_msg);
  v_msg := public._t_err(public._t_u(1), format(
    'select public.add_challenge_checkin(%L)', public._t_p(1, 301, v_ok) - 'entry_id'));
  assert v_msg = 'lancamento_sem_foto', format('sem entry_id: %s', v_msg);

  for x in
    select * from (values
      ('sem título',          1, v_ok, '{"title":null}'::jsonb,            'lancamento_sem_titulo'),
      ('título só espaços',   1, v_ok, '{"title":"    "}',                 'lancamento_sem_titulo'),
      ('título longo',        1, v_ok, jsonb_build_object('title', repeat('a', 61)), 'lancamento_titulo_longo'),
      ('sem atividades',      1, '[]'::jsonb, '{}',                        'lancamento_atividades_quantidade'),
      ('activities não é lista', 1, v_ok, '{"activities":{}}',             'lancamento_atividades_quantidade'),
      ('6 atividades',        1, (select jsonb_agg(public._t_a('yoga', 10)) from generate_series(1, 6)), '{}',
                                                                           'lancamento_atividades_quantidade'),
      ('atividade inválida',  1, jsonb_build_array(public._t_a('nada', 30)), '{}', 'lancamento_atividade_invalida'),
      ('Outro desligado',     5, jsonb_build_array(public._t_a('outro', 30, '{"activity_label":"X onda1"}')), '{}',
                                                                           'lancamento_outro_desligado'),
      ('Outro sem nome',      1, jsonb_build_array(public._t_a('outro', 30)), '{}', 'lancamento_outro_sem_nome'),
      ('duração 0',           1, jsonb_build_array(public._t_a('yoga', 0)), '{}',   'lancamento_duracao_invalida'),
      ('duração 301',         1, jsonb_build_array(public._t_a('yoga', 301)), '{}', 'lancamento_duracao_invalida'),
      ('distância negativa',  1, jsonb_build_array(public._t_a('corrida', 30, '{"distance_m":-1}')), '{}',
                                                                           'lancamento_distancia_invalida'),
      ('velocidade',          1, jsonb_build_array(public._t_a('esteira', 30, '{"distance_m":20000}')), '{}',
                                                                           'lancamento_velocidade_impossivel'),
      ('kcal acima de 2000',  1, jsonb_build_array(public._t_a('yoga', 300, '{"calories":2001}')), '{}',
                                                                           'lancamento_calorias_invalidas'),
      ('kcal/h',              1, jsonb_build_array(public._t_a('yoga', 30, '{"calories":700}')), '{}',
                                                                           'lancamento_calorias_invalidas'),
      ('total 0',             1, v_ok, '{"total_minutes":0}',              'lancamento_total_invalido'),
      ('total 601',           1, v_ok, '{"total_minutes":601}',            'lancamento_total_invalido'),
      ('atividade em outro dia', 1, jsonb_build_array(public._t_a('yoga', 30,
          jsonb_build_object('started_at', public._t_hora('12:00', 2)))), '{}', 'lancamento_atividade_outro_dia'),
      ('atividade no futuro', 1, jsonb_build_array(public._t_a('yoga', 30,
          jsonb_build_object('started_at', now() + interval '1 hour'))), '{}',  'lancamento_fora_da_janela'),
      ('início no futuro',    1, v_ok, jsonb_build_object('started_at', now() + interval '1 hour'),
                                                                           'lancamento_fora_da_janela'),
      ('fora da janela',      1, v_ok, jsonb_build_object('started_at', public._t_hora('12:00', 3)),
                                                                           'lancamento_fora_da_janela'),
      ('encerrado',           7, v_ok, '{}',                               'lancamento_fora_do_periodo'),
      ('antes do período',    8, v_ok, '{}',                               'lancamento_fora_do_periodo')
    ) as t (caso, c, acts, ovr, esperado)
  loop
    v_msg := public._t_adderr(1, x.c, 302, x.acts, x.ovr);
    assert v_msg = x.esperado, format('%s: %s', x.caso, v_msg);
  end loop;

  v_msg := public._t_adderr(2, 2, 303, v_ok);
  assert v_msg = 'lancamento_fora_da_janela', format('antes de entrar: %s', v_msg);
  v_msg := public._t_adderr(3, 1, 304, v_ok);
  assert v_msg = 'desafio_nao_encontrado', format('pendente: %s', v_msg);
  v_msg := public._t_adderr(4, 1, 305, v_ok);
  assert v_msg = 'desafio_nao_encontrado', format('de fora: %s', v_msg);
  assert not exists (select 1 from public.challenge_entries
                      where id in (public._t_e(300), public._t_e(301), public._t_e(302),
                                   public._t_e(303), public._t_e(304), public._t_e(305))),
    'recusa não grava nada';
  raise notice 'OK 4: recusas';
end $$;

-- ---------------------------------------------------------------------
-- 5. Atomicidade, limite diário, reenvio
-- ---------------------------------------------------------------------
do $$
declare
  v jsonb;
  v2 jsonb;
  v_msg text;
  v_ok jsonb := jsonb_build_array(public._t_a('musculacao', 30));
begin
  v_msg := public._t_adderr(1, 6, 400, jsonb_build_array(public._t_a('yoga', 30), public._t_a('yoga', 0)));
  assert v_msg = 'lancamento_duracao_invalida', format('2ª inválida: %s', v_msg);
  assert not exists (select 1 from public.challenge_entries where challenge_id = public._t_c(6))
     and not exists (select 1 from public.challenge_entry_activities where challenge_id = public._t_c(6)),
    'nada gravado';

  v := public._t_add(1, 6, 401, jsonb_build_array(
    public._t_a('yoga', 10), public._t_a('yoga', 10), public._t_a('yoga', 10)));
  v_msg := public._t_adderr(1, 6, 402, v_ok);
  assert v_msg = 'lancamento_limite_diario', format('limite conta lançamentos: %s', v_msg);

  -- Reenvio do mesmo entry_id: mesma resposta, sem duplicar (mesmo com o limite cheio).
  v2 := public._t_add(1, 6, 401, v_ok);
  assert v2 ->> 'entry_id' = v ->> 'entry_id' and v2 ->> 'points_raw' = v ->> 'points_raw'
     and v2 ->> 'points_counted' = v ->> 'points_raw' and v2 ->> 'local_day' = v ->> 'local_day',
    format('reenvio: %s', v2);
  assert (select count(*) from public.challenge_entries where challenge_id = public._t_c(6)) = 1
     and (select count(*) from public.challenge_entry_activities where challenge_id = public._t_c(6)) = 3,
    'reenvio não duplica';

  -- entry_id de outra pessoa não devolve nada dela.
  v_msg := public._t_adderr(2, 1, 101, v_ok);
  assert v_msg = 'desafio_nao_encontrado', format('entry_id alheio: %s', v_msg);
  raise notice 'OK 5: atomicidade, limite e reenvio';
end $$;

-- ---------------------------------------------------------------------
-- 6. RLS das atividades e apagar
-- ---------------------------------------------------------------------
do $$
declare
  v_sel text := format('select 1 from public.challenge_entry_activities where entry_id = %L', public._t_e(101));
begin
  assert public._t_rls(public._t_u(2), v_sel) = 2, 'membro ativo lê';
  assert public._t_rls(public._t_u(3), v_sel) = 0, 'pendente não lê';
  assert public._t_rls(public._t_u(4), v_sel) = 0, 'não membro não lê';
  assert public._t_rls(public._t_u(1), format(
    $q$insert into public.challenge_entry_activities
         (entry_id, challenge_id, position, activity_key, started_at, duration_min)
       values (%L, %L, 4, 'yoga', now(), 30)$q$, public._t_e(103), public._t_c(3))) = -1,
    'insert direto bloqueado';
  assert public._t_rls(public._t_u(1), format(
    'update public.challenge_entry_activities set duration_min = 1 where entry_id = %L', public._t_e(103))) = -1,
    'update direto bloqueado';
  assert public._t_rls(public._t_u(1), format(
    'delete from public.challenge_entry_activities where entry_id = %L', public._t_e(103))) = -1,
    'delete direto bloqueado';

  assert public._t_err(public._t_u(1), format('select public.delete_challenge_entry(%L)', public._t_e(103))) is null,
    'autor apaga';
  assert not exists (select 1 from public.challenge_entry_activities where entry_id = public._t_e(103)),
    'atividades apagadas junto';
  raise notice 'OK 6: RLS e apagar';
end $$;

-- ---------------------------------------------------------------------
-- 7. Migração dos lançamentos no formato antigo
-- ---------------------------------------------------------------------
insert into public.challenge_entries
  (id, challenge_id, user_id, activity_key, activity_label, title, occurred_at, local_day,
   duration_min, distance_m, calories, points_raw)
select public._t_e(x.e), public._t_c(x.c), public._t_u(1), x.k, x.label, x.title,
       public._t_hora('08:00'), public._t_hoje() - 1, x.dur, x.dist, x.cal,
       public._challenge_entry_points(c.points_per_entry, c.points_per_time, c.time_step_min, c.points_per_km,
         c.points_per_100kcal, r.points, t.kind, x.dur, x.dist, x.cal)
  from (values
    (501, 4, 'corrida',    null,             null,              30, 5550::numeric, 320),
    (502, 3, 'musculacao', null,             'Perna onda1',     47, null,          null),
    (503, 3, 'outro',      'Capoeira onda1', null,              25, null,          200)
  ) as x (e, c, k, label, title, dur, dist, cal)
  join public.challenges c on c.id = public._t_c(x.c)
  join public.activity_types t on t.key = x.k
  left join public.challenge_activity_rules r on r.challenge_id = c.id and r.activity_key = x.k;

create temp table _t_antes on commit drop as
  select id, points_raw, local_day, checkin_id, created_at
    from public.challenge_entries where id in (public._t_e(501), public._t_e(502), public._t_e(503));

do $$
declare
  v_n int;
  v_total int;
begin
  select count(*) into v_total from public.challenge_entries;
  v_n := public._desafio_migrar_lancamentos_v2();
  assert v_n >= 3, format('migrou: %s', v_n);
  assert (select count(*) from public.challenge_entries) = v_total, 'mesma contagem';

  assert (select count(*) from _t_antes a
            join public.challenge_entries e on e.id = a.id
           where e.points_raw = a.points_raw and e.local_day = a.local_day
             and e.checkin_id = a.checkin_id and e.created_at = a.created_at
             and e.started_at = public._t_hora('08:00')
             and e.photo_path is null and e.photo_status = 'none'
             and e.activity_key is null and e.activity_label is null and e.occurred_at is null
             and e.duration_min is null and e.distance_m is null and e.calories is null
             and e.session_id is null and e.source = 'manual') = 3, 'lançamentos migrados';

  assert (select count(*) from public.challenge_entries e
            join public.challenge_entry_activities a on a.entry_id = e.id
           where e.id in (select id from _t_antes)
             and a.position = 0 and a.challenge_id = e.challenge_id and a.started_at = e.started_at
             and a.duration_min = e.total_minutes) = 3, '1 atividade cada';
  assert (select count(*) from public.challenge_entry_activities
           where entry_id in (select id from _t_antes)) = 3, 'só 1 por lançamento';

  assert not exists (
    select 1 from public.challenge_entries e
      join public.challenge_entry_activities a on a.entry_id = e.id
     where e.id in (select id from _t_antes)
       and e.points_raw <> public._challenge_checkin_points(e.challenge_id, e.total_minutes,
             jsonb_build_array(jsonb_build_object(
               'activity_key', a.activity_key, 'distance_m', a.distance_m, 'calories', a.calories)))),
    'mesmos pontos na fórmula nova';

  assert (select array_agg(title order by id) from public.challenge_entries where id in (select id from _t_antes))
         = array['Corrida', 'Perna onda1', 'Capoeira onda1'], 'título preenchido';

  assert public._desafio_migrar_lancamentos_v2() = 0, 'segunda chamada não migra nada';
  raise notice 'OK 7: migração';
end $$;

-- ---------------------------------------------------------------------
-- 8. Policies da foto do lançamento
-- ---------------------------------------------------------------------
do $$
begin
  assert public._t_grava(public._t_u(2), public._t_path(1, 2, 600)) = 1, 'autor grava no próprio caminho';
  assert public._t_grava(public._t_u(2), public._t_path(1, 1, 601)) = -1, 'não grava no caminho de outro';
  assert public._t_grava(public._t_u(2), public._t_path(7, 2, 602)) = -1, 'encerrado não recebe foto';
  assert public._t_grava(public._t_u(3), public._t_path(1, 3, 603)) = -1, 'pendente não grava';
  assert public._t_grava(public._t_u(4), public._t_path(1, 4, 604)) = -1, 'não membro não grava';
  assert public._t_grava(public._t_u(2), public._t_c(1)::text || '/' || public._t_u(2)::text || '/foto.webp') = -1,
    'nome do arquivo precisa ser uuid';
  assert public._t_grava(public._t_u(2), 'lixo-onda1/' || public._t_u(2)::text || '/x.webp') = -1,
    'nome malformado: recusa, sem erro';
  assert public._t_grava(public._t_u(2), 'onda1-sem-barra') = -1, 'sem pasta';

  assert public._t_apaga(public._t_u(2), public._t_path(1, 1, 101)) = 0, 'não apaga a foto de outro';
  assert public._t_apaga(public._t_u(4), public._t_path(1, 2, 600)) = 0, 'não membro não apaga';
  assert public._t_apaga(public._t_u(2), public._t_path(1, 2, 600)) = 1, 'apaga a própria';
  raise notice 'OK 8: storage';
end $$;

do $$ begin raise notice 'DESAFIOS_LANCAMENTO_V2: ALL PASS'; end $$;

rollback;
