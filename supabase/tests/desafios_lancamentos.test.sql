-- =====================================================================
-- Teste do banco dos Desafios, Fase 1 / T04 (2026-12-20)
-- Cobre: os 9 casos de pontos da T02 (mesma tabela de src/lib/challengeScoring.test.ts),
--        add_challenge_entry (cada recusa do DS-14, janela retroativa e "entrei hoje"),
--        insert direto bloqueado pela RLS, apagar (24 h), feed paginado, ranking
--        (teto diário, desempate, período, saiu some), pendente/não membro sem acesso,
--        favoritos, my_rank e "free que caiu de plano continua lançando".
--
-- Transacional + ROLLBACK: não polui o banco. Rodar contra o LOCAL, depois de aplicar as migrations
-- até 20261222150000_desafios_lancamento_v2_compat.sql:
--   docker exec -i supabase_db_nutrion psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < supabase/tests/desafios_lancamentos.test.sql
-- Saída esperada ao final: NOTICE "DESAFIOS_LANCAMENTOS: ALL PASS".
--
-- Dados de teste: ids fixos 'de5af20e-...', nomes com sufixo "onda2". Nada persiste (rollback).
-- Não depende de a tabela estar vazia: toda checagem filtra pelos ids do próprio teste.
-- =====================================================================
begin;
set local session_replication_role = replica;

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create function public._t_u(n int) returns uuid language sql immutable as $$
  select ('de5af20e-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;

create function public._t_ch(n int) returns uuid language sql immutable as $$
  select ('de5af20e-0000-0000-0002-' || lpad(n::text, 12, '0'))::uuid;
$$;

create function public._t_as(p_uid text) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when p_uid is null then '' else
      format('{"sub":"%s","role":"authenticated"}', p_uid) end, true);
$$;

create function public._t_hoje() returns date language sql as $$
  select (now() at time zone 'America/Sao_Paulo')::date;
$$;

-- Mensagem do erro (ou null) de uma chamada feita como o usuário.
create function public._t_err(p_uid uuid, p_sql text) returns text language plpgsql as $$
begin
  perform public._t_as(p_uid::text);
  execute p_sql;
  perform public._t_as(null);
  return null;
exception when others then
  perform public._t_as(null);
  return sqlerrm;
end;
$$;

-- Executa como o role authenticated (RLS valendo) e devolve a contagem.
create function public._t_rls_count(p_uid uuid, p_sql text) returns bigint language plpgsql as $$
declare v bigint;
begin
  perform public._t_as(p_uid::text);
  set local role authenticated;
  execute p_sql into v;
  reset role;
  perform public._t_as(null);
  return v;
end;
$$;

-- Escrita direta sob RLS: devolve o sqlstate do erro (ou null se passou).
create function public._t_rls_err(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform public._t_as(p_uid::text);
  begin
    set local role authenticated;
    execute p_sql;
    v := null;
  exception when others then
    v := sqlstate;
  end;
  reset role;
  perform public._t_as(null);
  return v;
end;
$$;

-- Cria o desafio n (dono = usuário 1, ativo desde 10 dias atrás), direto na tabela (superusuário).
create function public._t_mk(
  p_n int, p_ppe int, p_ppt int, p_step int, p_ppk int, p_pp100 int, p_cap int,
  p_start_off int default -8, p_end_off int default 20, p_max int default 10,
  p_backlog int default 1, p_other boolean default true, p_preset text default 'personalizado'
) returns uuid language plpgsql as $$
begin
  insert into public.challenges
    (id, owner_id, name, invite_code, starts_on, ends_on, scoring_preset, points_per_entry, points_per_time,
     time_step_min, points_per_km, points_per_100kcal, daily_points_cap, max_entries_per_day, backlog_days, allow_other)
  values
    (public._t_ch(p_n), public._t_u(1), 'Desafio ' || p_n || ' onda2', public._desafio_gerar_codigo(),
     public._t_hoje() + p_start_off, public._t_hoje() + p_end_off, p_preset, p_ppe, p_ppt,
     p_step, p_ppk, p_pp100, p_cap, p_max, p_backlog, p_other);
  insert into public.challenge_members (challenge_id, user_id, role, status, decided_at)
  values (public._t_ch(p_n), public._t_u(1), 'owner', 'active', now() - interval '10 days');
  return public._t_ch(p_n);
end;
$$;

-- Entra no desafio como membro (status e há quantos dias foi aprovado).
create function public._t_join(p_n int, p_user int, p_status text default 'active', p_days_ago int default 10)
returns void language sql as $$
  insert into public.challenge_members (challenge_id, user_id, role, status, decided_at)
  values (public._t_ch(p_n), public._t_u(p_user), 'member', p_status,
          case when p_status = 'pending' then null else now() - make_interval(days => p_days_ago) end);
$$;

-- Lança como o usuário e devolve o jsonb do retorno.
create function public._t_add(p_user int, p_n int, p_key text, p_min int, p_over jsonb default '{}',
                              p_when timestamptz default now()) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform public._t_as(public._t_u(p_user)::text);
  v := public.add_challenge_entry(jsonb_build_object(
         'challenge_id', public._t_ch(p_n), 'activity_key', p_key, 'duration_min', p_min,
         'occurred_at', p_when) || p_over);
  perform public._t_as(null);
  return v;
end;
$$;

-- Mensagem de erro de um lançamento (ou null se aceito).
create function public._t_adderr(p_user int, p_n int, p_key text, p_min int, p_over jsonb default '{}',
                                 p_when timestamptz default now()) returns text language plpgsql as $$
begin
  perform public._t_add(p_user, p_n, p_key, p_min, p_over, p_when);
  return null;
exception when others then
  perform public._t_as(null);
  return sqlerrm;
end;
$$;

-- ---------------------------------------------------------------------
-- Seed (replica: sem FK para auth.users nem triggers)
-- 1 D dono · 2 M membro free · 3 P pendente · 4 N não membro · 5 S sai · 6 F "caiu de plano" (free)
-- 7 G · 8 Z (0 pontos) · 9 Y entrou hoje · 10 W favoritos
-- ---------------------------------------------------------------------
insert into public.profiles (id, role, coach_id, user_number, full_name) values
  (public._t_u(1),  'comum', null, 9601, 'D dono onda2'),
  (public._t_u(2),  'comum', null, 9602, 'M membro onda2'),
  (public._t_u(3),  'comum', null, 9603, 'P pendente onda2'),
  (public._t_u(4),  'comum', null, 9604, 'N fora onda2'),
  (public._t_u(5),  'comum', null, 9605, 'S sai onda2'),
  (public._t_u(6),  'comum', null, 9606, 'F caiu de plano onda2'),
  (public._t_u(7),  'comum', null, 9607, 'G onda2'),
  (public._t_u(8),  'comum', null, 9608, 'Z zero onda2'),
  (public._t_u(9),  'comum', null, 9609, 'Y entrou hoje onda2'),
  (public._t_u(10), 'comum', null, 9610, 'W favoritos onda2');

set local session_replication_role = origin;

-- ---------------------------------------------------------------------
-- 1. Pontos: os 9 casos da T02 (mesma tabela de challengeScoring.test.ts) batendo com points_raw
-- ---------------------------------------------------------------------
do $$
declare
  v jsonb;
  v_hoje date := public._t_hoje();
begin
  -- Casos 1, 2, 3+9, 4+5, 6+7+8: um desafio por regra, M lança.
  perform public._t_mk(1, 10, 0, null, 0, 0, 20, p_preset => 'presenca');
  perform public._t_mk(2, 0, 10, 10, 0, 0, 120, p_preset => 'minutos');
  perform public._t_mk(3, 0, 0, null, 0, 10, 100, p_preset => 'calorias');
  perform public._t_mk(4, 0, 0, null, 10, 0, null, p_preset => 'distancia');
  perform public._t_mk(5, 10, 1, 10, 0, 0, 100);
  insert into public.challenge_activity_rules (challenge_id, activity_key, points) values
    (public._t_ch(5), 'corrida', 15), (public._t_ch(5), 'outro', 5);
  for n in 1..5 loop perform public._t_join(n, 2); end loop;

  v := public._t_add(2, 1, 'corrida', 40, '{"distance_m":5000,"calories":300}');
  assert (v ->> 'points_raw')::int = 10, format('caso 1 (presença): %s', v);
  assert (v ->> 'local_day')::date = v_hoje, 'local_day = hoje no fuso do desafio';

  v := public._t_add(2, 2, 'musculacao', 45);
  assert (v ->> 'points_raw')::int = 40, format('caso 2 (minutos): %s', v);

  v := public._t_add(2, 3, 'corrida', 30, '{"calories":350}');
  assert (v ->> 'points_raw')::int = 30, format('caso 3 (calorias): %s', v);
  v := public._t_add(2, 3, 'outro', 60, '{"calories":500,"activity_label":"Capoeira onda2"}');
  assert (v ->> 'points_raw')::int = 0, format('caso 9 (calorias, Outro): %s', v);

  v := public._t_add(2, 4, 'corrida', 30, '{"distance_m":5500}');
  assert (v ->> 'points_raw')::int = 55, format('caso 4 (distância): %s', v);
  v := public._t_add(2, 4, 'musculacao', 60, '{"distance_m":3000}');
  assert (v ->> 'points_raw')::int = 0, format('caso 5 (distância, musculação): %s', v);
  assert (select distance_m is null from public.challenge_entry_activities where entry_id = (v ->> 'entry_id')::uuid),
    'distância é descartada para atividade que não é de distância';

  v := public._t_add(2, 5, 'corrida', 40);
  assert (v ->> 'points_raw')::int = 29, format('caso 6 (personalizado): %s', v);
  v := public._t_add(2, 5, 'outro', 25, '{"activity_label":"Capoeira onda2"}');
  assert (v ->> 'points_raw')::int = 17, format('caso 7 (personalizado, Outro 25 min): %s', v);
  v := public._t_add(2, 5, 'yoga', 30);
  assert (v ->> 'points_raw')::int = 13, format('caso 8 (personalizado, yoga sem regra): %s', v);

  -- Km em inteiro (sem float): 1.999 m a 10/km = 19; 4.600 m a 3/km = 13.
  assert public._challenge_entry_points(0, 0, null, 10, 0, null, 'dist', 30, 1999, null) = 19, '1999 m = 19';
  assert public._challenge_entry_points(0, 0, null, 3, 0, null, 'dist', 60, 4600, null) = 13, '4600 m a 3/km = 13';
  -- Tempo ignora km; Outro ignora km e kcal.
  assert public._challenge_entry_points(0, 0, null, 10, 10, null, 'tempo', 30, 5000, 200) = 20, 'tempo ignora km';
  assert public._challenge_entry_points(0, 0, null, 10, 10, null, 'outro', 30, 5000, 200) = 0, 'outro ignora km e kcal';

  -- points_raw nunca vem do app: o campo enviado é ignorado.
  v := public._t_add(2, 1, 'corrida', 40, '{"points_raw":9999,"source":"workout_session"}');
  assert (v ->> 'points_raw')::int = 10, 'points_raw do app ignorado';
  assert (select a.source = 'manual' and e.points_raw = 10
            from public.challenge_entries e
            join public.challenge_entry_activities a on a.entry_id = e.id
           where e.id = (v ->> 'entry_id')::uuid),
    'source sempre manual';
  raise notice 'OK 1: pontos (9 casos da T02)';
end $$;

-- ---------------------------------------------------------------------
-- 2. Recusas do DS-14
-- ---------------------------------------------------------------------
do $$
declare
  v_msg text;
  v_hoje date := public._t_hoje();
begin
  -- Desafio 10: presença comum (backlog 1, máx. 10 por dia). M membro, P pendente, N fora.
  perform public._t_mk(10, 10, 0, null, 0, 0, null, p_preset => 'presenca');
  perform public._t_join(10, 2);
  perform public._t_join(10, 3, 'pending');

  assert public._t_adderr(4, 10, 'corrida', 30) = 'desafio_nao_encontrado', 'não membro';
  assert public._t_adderr(3, 10, 'corrida', 30) = 'desafio_nao_encontrado', 'pendente';
  assert public._t_err(null, format('select public.add_challenge_entry(%L::jsonb)', '{}')) = 'not_authenticated', 'anônimo';
  assert public._t_err(public._t_u(2), $q$select public.add_challenge_entry('{"challenge_id":"lixo"}'::jsonb)$q$) = 'desafio_nao_encontrado', 'id inválido';

  -- Fora do período: encerrado (11) e futuro (12).
  perform public._t_mk(11, 10, 0, null, 0, 0, null, -20, -5, p_preset => 'presenca');
  perform public._t_join(11, 2);
  perform public._t_mk(12, 10, 0, null, 0, 0, null, 5, 20, p_preset => 'presenca');
  perform public._t_join(12, 2);
  assert public._t_adderr(2, 11, 'corrida', 30) = 'lancamento_fora_do_periodo', 'encerrado';
  assert public._t_adderr(2, 12, 'corrida', 30) = 'lancamento_fora_do_periodo', 'futuro';

  -- Dia antes de starts_on com o desafio já em andamento (começa hoje, backlog 3).
  perform public._t_mk(13, 10, 0, null, 0, 0, null, 0, 20, 10, 3, p_preset => 'presenca');
  perform public._t_join(13, 2, 'active', 30);
  assert public._t_adderr(2, 13, 'corrida', 30, '{}', now() - interval '1 day') = 'lancamento_fora_do_periodo',
    'dia antes do início';

  -- Atividade.
  assert public._t_adderr(2, 10, 'xyz', 30) = 'lancamento_atividade_invalida', 'atividade fora do catálogo';
  assert public._t_adderr(2, 10, null, 30) = 'lancamento_atividade_invalida', 'atividade nula';

  -- Outro: nome obrigatório (1–40) e desafio que aceita.
  assert public._t_adderr(2, 10, 'outro', 30) = 'lancamento_outro_sem_nome', 'Outro sem nome';
  assert public._t_adderr(2, 10, 'outro', 30, '{"activity_label":"   "}') = 'lancamento_outro_sem_nome', 'Outro com nome em branco';
  assert public._t_adderr(2, 10, 'outro', 30, jsonb_build_object('activity_label', repeat('a', 41))) = 'lancamento_outro_sem_nome',
    'Outro com nome de 41';
  assert public._t_adderr(2, 10, 'outro', 30, jsonb_build_object('activity_label', repeat('a', 40))) is null, 'Outro com nome de 40 passa';
  perform public._t_mk(14, 10, 0, null, 0, 0, null, p_other => false, p_preset => 'presenca');
  perform public._t_join(14, 2);
  assert public._t_adderr(2, 14, 'outro', 30, '{"activity_label":"Capoeira"}') = 'lancamento_outro_desligado', 'Outro desligado';

  -- Título.
  assert public._t_adderr(2, 10, 'corrida', 30, jsonb_build_object('title', repeat('t', 61))) = 'lancamento_titulo_longo', 'título de 61';
  assert public._t_adderr(2, 10, 'corrida', 30, jsonb_build_object('title', repeat('t', 60))) is null, 'título de 60 passa';

  -- Janela: futuro (> agora + 5 min), além do backlog, ISO inválido, ausente.
  assert public._t_adderr(2, 10, 'corrida', 30, '{}', now() + interval '1 hour') = 'lancamento_fora_da_janela', 'no futuro';
  assert public._t_adderr(2, 10, 'corrida', 30, '{}', now() + interval '3 minutes') is null, 'tolerância de 5 min';
  assert public._t_adderr(2, 10, 'corrida', 30, '{}', now() - interval '2 days') = 'lancamento_fora_da_janela', 'além do backlog (1 dia)';
  assert public._t_adderr(2, 10, 'corrida', 30, '{}', now() - interval '1 day') is null, 'ontem dentro do backlog';
  assert public._t_err(public._t_u(2), format(
    'select public.add_challenge_entry(%L::jsonb)',
    jsonb_build_object('challenge_id', public._t_ch(10), 'activity_key', 'corrida', 'duration_min', 30, 'occurred_at', 'ontem'))
  ) = 'lancamento_fora_da_janela', 'occurred_at inválido';
  assert public._t_err(public._t_u(2), format(
    'select public.add_challenge_entry(%L::jsonb)',
    jsonb_build_object('challenge_id', public._t_ch(10), 'activity_key', 'corrida', 'duration_min', 30))
  ) = 'lancamento_fora_da_janela', 'occurred_at ausente';

  -- Duração 1–300.
  assert public._t_err(public._t_u(2), format('select public.add_challenge_entry(%L::jsonb)', jsonb_build_object(
    'challenge_id', public._t_ch(10), 'activity_key', 'corrida', 'occurred_at', now()))) = 'lancamento_duracao_invalida', 'sem duração';
  assert public._t_adderr(2, 10, 'corrida', 0) = 'lancamento_duracao_invalida', 'duração 0';
  assert public._t_adderr(2, 10, 'corrida', 301) = 'lancamento_duracao_invalida', 'duração 301';
  assert public._t_adderr(2, 10, 'corrida', 30, '{"duration_min":2.5}') = 'lancamento_duracao_invalida', 'duração fracionária';
  assert public._t_adderr(2, 10, 'corrida', 30, '{"duration_min":"30"}') = 'lancamento_duracao_invalida', 'duração em texto';
  assert public._t_adderr(2, 10, 'corrida', 300) is null, 'duração 300 passa';
  assert public._t_adderr(2, 10, 'corrida', 1) is null, 'duração 1 passa';

  -- Distância.
  assert public._t_adderr(2, 10, 'corrida', 60, '{"distance_m":-1}') = 'lancamento_distancia_invalida', 'distância negativa';
  assert public._t_adderr(2, 10, 'corrida', 300, '{"distance_m":1000001}') = 'lancamento_distancia_invalida', 'distância > 1.000.000 m';
  assert public._t_adderr(2, 10, 'corrida', 60, '{"distance_m":"10"}') = 'lancamento_distancia_invalida', 'distância em texto';
  -- Velocidade: corrida > 25, caminhada > 9, bike > 60 km/h; natação sem máximo.
  assert public._t_adderr(2, 10, 'corrida', 30, '{"distance_m":20000}') = 'lancamento_velocidade_impossivel', 'corrida a 40 km/h';
  assert public._t_adderr(2, 10, 'corrida', 60, '{"distance_m":25000}') is null, 'corrida a 25 km/h passa';
  assert public._t_adderr(2, 10, 'caminhada', 60, '{"distance_m":10000}') = 'lancamento_velocidade_impossivel', 'caminhada a 10 km/h';
  assert public._t_adderr(2, 10, 'ciclismo', 60, '{"distance_m":61000}') = 'lancamento_velocidade_impossivel', 'bike a 61 km/h';
  assert public._t_adderr(2, 10, 'ciclismo', 30, '{"distance_m":29000}') is null, 'bike a 58 km/h passa';
  assert public._t_adderr(2, 10, 'natacao', 10, '{"distance_m":100000}') is null, 'natação sem velocidade máxima';

  -- Calorias.
  assert public._t_adderr(2, 10, 'corrida', 300, '{"calories":2001}') = 'lancamento_calorias_invalidas', 'calorias > 2000';
  assert public._t_adderr(2, 10, 'corrida', 30, '{"calories":-1}') = 'lancamento_calorias_invalidas', 'calorias negativas';
  assert public._t_adderr(2, 10, 'corrida', 30, '{"calories":601}') = 'lancamento_calorias_invalidas', '1.202 kcal/h';
  assert public._t_adderr(2, 10, 'corrida', 30, '{"calories":600}') is null, '1.200 kcal/h passa';
  raise notice 'OK 2: recusas do DS-14';
end $$;

-- ---------------------------------------------------------------------
-- 3. Limite diário e "entrei hoje"
-- ---------------------------------------------------------------------
do $$
declare
  v_hoje date := public._t_hoje();
begin
  -- Máximo 2 por dia: o 3º do mesmo dia local é recusado; outro dia (backlog) passa.
  perform public._t_mk(20, 10, 0, null, 0, 0, null, p_max => 2, p_preset => 'presenca');
  perform public._t_join(20, 2);
  assert public._t_adderr(2, 20, 'corrida', 30) is null, '1º do dia';
  assert public._t_adderr(2, 20, 'yoga', 30) is null, '2º do dia';
  assert public._t_adderr(2, 20, 'musculacao', 30) = 'lancamento_limite_diario', '3º do dia';
  assert public._t_adderr(2, 20, 'musculacao', 30, '{}', now() - interval '1 day') is null, 'ontem tem a própria contagem';
  assert public._t_adderr(1, 20, 'musculacao', 30) is null, 'o limite é por pessoa';

  -- Aprovado hoje (backlog 1): ontem recusado, hoje aceito (DS-10).
  perform public._t_mk(21, 10, 0, null, 0, 0, null, p_backlog => 1, p_preset => 'presenca');
  perform public._t_join(21, 9, 'active', 0);
  assert (select (decided_at at time zone 'America/Sao_Paulo')::date = v_hoje
            from public.challenge_members where challenge_id = public._t_ch(21) and user_id = public._t_u(9)),
    'Y foi aprovado hoje';
  assert public._t_adderr(9, 21, 'corrida', 30, '{}', now() - interval '1 day') = 'lancamento_fora_da_janela',
    'recém-aprovado não lança ontem';
  assert public._t_adderr(9, 21, 'corrida', 30) is null, 'recém-aprovado lança hoje';
  -- Quem entrou há 10 dias lança ontem normalmente.
  perform public._t_join(21, 2);
  assert public._t_adderr(2, 21, 'corrida', 30, '{}', now() - interval '1 day') is null, 'membro antigo lança ontem';
  raise notice 'OK 3: limite diário e janela de quem entrou hoje';
end $$;

-- ---------------------------------------------------------------------
-- 4. RLS: insert direto bloqueado, leitura só de membro ativo, apagar
-- ---------------------------------------------------------------------
do $$
declare
  v jsonb;
  v_e uuid;
  v_old uuid;
begin
  v := public._t_add(1, 10, 'corrida', 30); -- autor: D (o dono)
  v_e := (v ->> 'entry_id')::uuid;

  -- Membro não insere direto na tabela (sem grant/policy de insert).
  assert public._t_rls_err(public._t_u(2), format(
    $q$insert into public.challenge_entries (challenge_id, user_id, activity_key, occurred_at, local_day, duration_min, points_raw)
       values (%L, %L, 'corrida', now(), current_date, 30, 9999)$q$, public._t_ch(10), public._t_u(2))) = '42501',
    'membro não insere direto';
  assert public._t_rls_err(public._t_u(1), format(
    $q$update public.challenge_entries set points_raw = 9999 where id = %L$q$, v_e)) = '42501', 'nem o autor altera pontos direto';

  -- Leitura: membro ativo vê; pendente e não membro não veem nada.
  assert public._t_rls_count(public._t_u(2), format('select count(*) from public.challenge_entries where challenge_id = %L', public._t_ch(10))) > 0,
    'membro lê lançamentos';
  assert public._t_rls_count(public._t_u(3), format('select count(*) from public.challenge_entries where challenge_id = %L', public._t_ch(10))) = 0,
    'pendente não lê lançamentos';
  assert public._t_rls_count(public._t_u(4), format('select count(*) from public.challenge_entries where challenge_id = %L', public._t_ch(10))) = 0,
    'não membro não lê lançamentos';

  -- Feed e ranking: pendente e não membro recebem "não encontrado".
  assert public._t_err(public._t_u(3), format('select * from public.challenge_feed(%L)', public._t_ch(10))) = 'desafio_nao_encontrado', 'pendente no feed';
  assert public._t_err(public._t_u(4), format('select * from public.challenge_feed(%L)', public._t_ch(10))) = 'desafio_nao_encontrado', 'não membro no feed';
  assert public._t_err(public._t_u(3), format('select * from public.challenge_leaderboard(%L, %L)', public._t_ch(10), 'all')) = 'desafio_nao_encontrado', 'pendente no ranking';
  assert public._t_err(public._t_u(4), format('select * from public.challenge_leaderboard(%L, %L)', public._t_ch(10), 'all')) = 'desafio_nao_encontrado', 'não membro no ranking';

  -- Apagar: só o autor (outro recebe "não encontrado"), até 24 h.
  assert public._t_err(public._t_u(2), format('select public.delete_challenge_entry(%L)', v_e)) = 'desafio_nao_encontrado', 'membro não apaga lançamento alheio';
  assert public._t_err(public._t_u(4), format('select public.delete_challenge_entry(%L)', v_e)) = 'desafio_nao_encontrado', 'estranho não apaga';
  assert public._t_err(public._t_u(1), format('select public.delete_challenge_entry(%L)', gen_random_uuid())) = 'desafio_nao_encontrado', 'id inexistente';
  assert public._t_err(public._t_u(1), format('select public.delete_challenge_entry(%L)', v_e)) is null, 'autor apaga dentro de 24 h';
  assert not exists (select 1 from public.challenge_entries where id = v_e), 'lançamento apagado';

  insert into public.challenge_entries (challenge_id, user_id, activity_key, occurred_at, local_day, duration_min, points_raw, created_at)
  values (public._t_ch(10), public._t_u(1), 'corrida', now() - interval '26 hours', public._t_hoje() - 1, 30, 10, now() - interval '25 hours')
  returning id into v_old;
  assert public._t_err(public._t_u(1), format('select public.delete_challenge_entry(%L)', v_old)) = 'lancamento_prazo_apagar',
    'depois de 24 h não apaga';
  assert exists (select 1 from public.challenge_entries where id = v_old), 'continua lá';
  raise notice 'OK 4: RLS, acesso e apagar';
end $$;

-- ---------------------------------------------------------------------
-- 5. Ranking: teto diário, desempate, períodos, quem saiu, 0 ponto
--    Desafio 30: 10 por lançamento, teto 25/dia, backlog 7, máx. 10/dia.
--    D: hoje 2 (20) + ontem 2 (20)           -> dia 20 · geral 40 (2 dias)
--    M: hoje 3 (30 -> teto 25) + ontem 1 (10) -> dia 25 · geral 35 (2 dias, último = agora)
--    F: ontem 3 (30 -> teto 25) + 2d atrás 1  -> dia 0  · geral 35 (2 dias, último = ontem: ganha de M)
--    G: 3d atrás 1                            -> dia 0  · geral 10
--    Z: nada                                  -> 0
--    S: hoje 1 (10), depois sai               -> some do ranking
-- ---------------------------------------------------------------------
do $$
declare
  r record;
  v_hoje date := public._t_hoje();
  v_ids uuid[];
  u int;
begin
  perform public._t_mk(30, 10, 0, null, 0, 0, 25, -8, 20, 10, 7, p_preset => 'presenca');
  foreach u in array array[2, 5, 6, 7, 8] loop perform public._t_join(30, u); end loop;
  perform public._t_join(30, 9, 'pending');

  for i in 1..2 loop perform public._t_add(1, 30, 'musculacao', 30); end loop;
  for i in 1..2 loop perform public._t_add(1, 30, 'musculacao', 30, '{}', now() - interval '1 day'); end loop;
  for i in 1..3 loop perform public._t_add(2, 30, 'corrida', 30); end loop;
  perform public._t_add(2, 30, 'corrida', 30, '{}', now() - interval '1 day');
  for i in 1..3 loop perform public._t_add(6, 30, 'corrida', 30, '{}', now() - interval '1 day'); end loop;
  perform public._t_add(6, 30, 'corrida', 30, '{}', now() - interval '2 days');
  perform public._t_add(7, 30, 'corrida', 30, '{}', now() - interval '3 days');
  perform public._t_add(5, 30, 'corrida', 30);

  -- Antes de S sair: ele aparece (6 ativos, mais o pendente que não aparece).
  perform public._t_as(public._t_u(2)::text);
  assert (select count(*) from public.challenge_leaderboard(public._t_ch(30), 'day')) = 6, 'ranking do dia: 6 ativos';
  perform public._t_as(null);

  perform public._t_as(public._t_u(5)::text);
  perform public.leave_challenge(public._t_ch(30));
  perform public._t_as(null);

  perform public._t_as(public._t_u(2)::text);
  -- Dia (hoje): M 25 (teto), D 20; os demais com 0 empatam e saem por user_id (F, G, Z).
  select array_agg(l.user_id order by l.rank) into v_ids from public.challenge_leaderboard(public._t_ch(30), 'day') l;
  assert v_ids = array[public._t_u(2), public._t_u(1), public._t_u(6), public._t_u(7), public._t_u(8)],
    format('ordem do dia: %s', v_ids);
  select * into r from public.challenge_leaderboard(public._t_ch(30), 'day') where user_id = public._t_u(2);
  assert r.rank = 1 and r.points = 25 and r.active_days = 1, format('M no dia: %s', r);
  assert r.period_start = v_hoje and r.period_end = v_hoje, 'período do dia';
  select * into r from public.challenge_leaderboard(public._t_ch(30), 'day') where user_id = public._t_u(8);
  assert r.points = 0 and r.active_days = 0 and r.last_entry_at is null, 'Z com 0 aparece';
  assert not exists (select 1 from public.challenge_leaderboard(public._t_ch(30), 'day') where user_id = public._t_u(5)),
    'quem saiu some do ranking';
  assert not exists (select 1 from public.challenge_leaderboard(public._t_ch(30), 'day') where user_id = public._t_u(9)),
    'pendente não aparece';
  assert exists (select 1 from public.challenge_entries where challenge_id = public._t_ch(30) and user_id = public._t_u(5)),
    'o lançamento de S continua no banco, só não conta';

  -- Geral: D 40; F e M empatam em 35 pontos e 2 dias; F tem o último lançamento mais antigo e vem antes.
  select array_agg(l.user_id order by l.rank) into v_ids from public.challenge_leaderboard(public._t_ch(30), 'all') l;
  assert v_ids = array[public._t_u(1), public._t_u(6), public._t_u(2), public._t_u(7), public._t_u(8)],
    format('ordem geral: %s', v_ids);
  select * into r from public.challenge_leaderboard(public._t_ch(30), 'all') where user_id = public._t_u(1);
  assert r.points = 40 and r.active_days = 2 and r.period_start = v_hoje - 8 and r.period_end = v_hoje + 20,
    format('D no geral: %s', r);
  select * into r from public.challenge_leaderboard(public._t_ch(30), 'all') where user_id = public._t_u(2);
  assert r.points = 35 and r.active_days = 2 and r.rank = 3, format('M no geral (teto aplicado por dia): %s', r);

  -- Semana: começa na segunda-feira e dura 7 dias; mês: dia 1º ao último, recortado ao desafio.
  select * into r from public.challenge_leaderboard(public._t_ch(30), 'week') limit 1;
  assert extract(isodow from r.period_start) = 1 and r.period_end = r.period_start + 6, format('semana: %s', r);
  select * into r from public.challenge_leaderboard(public._t_ch(30), 'month') limit 1;
  assert r.period_start = greatest(date_trunc('month', v_hoje::timestamp)::date, v_hoje - 8)
         and r.period_end = least((date_trunc('month', v_hoje::timestamp) + interval '1 month' - interval '1 day')::date, v_hoje + 20),
    format('mês: %s', r);

  -- p_ref: ontem. D 20, F 25.
  select * into r from public.challenge_leaderboard(public._t_ch(30), 'day', v_hoje - 1) where user_id = public._t_u(6);
  assert r.points = 25 and r.period_start = v_hoje - 1, format('F ontem (teto): %s', r);
  -- p_ref fora do intervalo é limitado a starts_on..ends_on.
  select * into r from public.challenge_leaderboard(public._t_ch(30), 'day', v_hoje + 400) limit 1;
  assert r.period_start = v_hoje + 20, 'p_ref no futuro vai para o fim do desafio';
  select * into r from public.challenge_leaderboard(public._t_ch(30), 'day', v_hoje - 400) limit 1;
  assert r.period_start = v_hoje - 8, 'p_ref no passado vai para o início';
  perform public._t_as(null);

  assert public._t_err(public._t_u(2), format('select * from public.challenge_leaderboard(%L, %L)', public._t_ch(30), 'ano')) = 'desafio_config_invalida', 'período inválido';
  assert public._t_err(public._t_u(2), format('select * from public.challenge_leaderboard(%L, null)', public._t_ch(30))) = 'desafio_config_invalida', 'período nulo';
  -- Quem saiu (S) também não lê mais o ranking.
  assert public._t_err(public._t_u(5), format('select * from public.challenge_leaderboard(%L, %L)', public._t_ch(30), 'all')) = 'desafio_nao_encontrado', 'quem saiu não lê';
  raise notice 'OK 5: ranking (teto diário, desempate, períodos, quem saiu)';
end $$;

-- ---------------------------------------------------------------------
-- 6. Feed: ordem, paginação por cursor, rótulo do Outro, só membros ativos
-- ---------------------------------------------------------------------
do $$
declare
  v_total int;
  v_n int := 0;
  v_occ timestamptz;
  v_id uuid;
  v_ids uuid[];
  v_vistos uuid[] := '{}';
  r record;
begin
  perform public._t_as(public._t_u(2)::text);
  -- Desafio 30: D 4 + M 4 + F 4 + G 1 = 13 lançamentos (S saiu e não aparece).
  select count(*) into v_total from public.challenge_feed(public._t_ch(30), null, null, 100);
  assert v_total = 13, format('feed do desafio 30: %s', v_total);
  assert not exists (select 1 from public.challenge_feed(public._t_ch(30), null, null, 100) where user_id = public._t_u(5)),
    'feed sem quem saiu';

  -- Páginas de 5 pelo cursor (occurred_at, entry_id) do último item, sem repetir nem pular.
  loop
    select array_agg(f.entry_id order by f.occurred_at desc, f.entry_id desc) into v_ids
      from public.challenge_feed(public._t_ch(30), v_occ, v_id, 5) f;
    exit when v_ids is null;
    assert not (v_vistos && v_ids), 'página repete item';
    v_vistos := v_vistos || v_ids;
    select f.occurred_at, f.entry_id into v_occ, v_id
      from public.challenge_feed(public._t_ch(30), v_occ, v_id, 5) f
     order by f.occurred_at asc, f.entry_id asc limit 1;
    v_n := v_n + 1;
    exit when v_n > 10;
  end loop;
  assert cardinality(v_vistos) = 13, format('paginação cobre todos: %s', cardinality(v_vistos));

  -- Ordem: mais recentes primeiro.
  assert (select bool_and(occurred_at <= lag_occ) from (
            select occurred_at, lag(occurred_at) over (order by rn) as lag_occ from (
              select f.occurred_at, row_number() over () as rn from public.challenge_feed(public._t_ch(30), null, null, 100) f) a
          ) b where lag_occ is not null), 'feed em ordem decrescente';

  -- Rótulo: Outro usa o nome livre; os demais, o rótulo do catálogo. is_outro e kind.
  select * into r from public.challenge_feed(public._t_ch(5), null, null, 30) where activity_key = 'outro';
  assert r.activity_label = 'Capoeira onda2' and r.is_outro and r.kind = 'outro', format('Outro: %s', r);
  select * into r from public.challenge_feed(public._t_ch(5), null, null, 30) where activity_key = 'corrida';
  assert r.activity_label = 'Corrida' and not r.is_outro and r.kind = 'dist' and r.full_name = 'M membro onda2', format('Corrida: %s', r);
  perform public._t_as(null);
  raise notice 'OK 6: feed';
end $$;

-- ---------------------------------------------------------------------
-- 7. Favoritos (3 mais lançadas por mim, em qualquer desafio)
-- ---------------------------------------------------------------------
do $$
declare
  v_keys text[];
begin
  perform public._t_mk(40, 10, 0, null, 0, 0, null, p_preset => 'presenca');
  perform public._t_join(40, 10);
  perform public._t_mk(41, 10, 0, null, 0, 0, null, p_preset => 'presenca');
  perform public._t_join(41, 10);
  -- W: yoga 4, corrida 3, musculação 2, esteira 1 (em 2 desafios).
  for i in 1..4 loop perform public._t_add(10, 40, 'yoga', 20); end loop;
  for i in 1..2 loop perform public._t_add(10, 40, 'corrida', 20); end loop;
  perform public._t_add(10, 41, 'corrida', 20);
  for i in 1..2 loop perform public._t_add(10, 41, 'musculacao', 20); end loop;
  perform public._t_add(10, 41, 'esteira', 20);

  perform public._t_as(public._t_u(10)::text);
  select array_agg(f.activity_key) into v_keys from public.challenge_activity_favorites() f;
  perform public._t_as(null);
  assert v_keys = array['yoga', 'corrida', 'musculacao'], format('favoritos: %s', v_keys);

  -- Quem nunca lançou: lista vazia.
  perform public._t_as(public._t_u(4)::text);
  assert (select count(*) from public.challenge_activity_favorites()) = 0, 'sem lançamentos, sem favoritos';
  perform public._t_as(null);
  raise notice 'OK 7: favoritos';
end $$;

-- ---------------------------------------------------------------------
-- 8. my_challenges.my_rank e "free que caiu de plano continua lançando"
-- ---------------------------------------------------------------------
do $$
declare
  r record;
begin
  -- Andamento: posição de hoje (desafio 30: M é 1º no dia). Pendente (Y no 30): sem posição.
  perform public._t_as(public._t_u(2)::text);
  select * into r from public.my_challenges() where challenge_id = public._t_ch(30);
  assert r.estado = 'andamento' and r.my_rank = 1 and r.members_count = 5, format('M no 30: %s', r);
  -- T15: o primeiro do topo de hoje é o próprio M (rank 1). Só entra quem tem pontos (> 0): hoje só
  -- M 25 e D 20 pontuaram (F, G e Z com 0 ficam de fora), então a lista tem 2, com os pontos de cada um.
  assert jsonb_array_length(r.top_members) = 2
         and (r.top_members #>> '{0,user_id}')::uuid = public._t_u(2)
         and (r.top_members #>> '{0,points}')::int = 25
         and (r.top_members #>> '{1,user_id}')::uuid = public._t_u(1)
         and (r.top_members #>> '{1,points}')::int = 20,
    format('top_members andamento: %s', r.top_members);
  select * into r from public.my_challenges() where challenge_id = public._t_ch(12);
  assert r.estado = 'futuro' and r.my_rank is null and r.top_members = '[]'::jsonb, format('futuro sem posição: %s', r);

  -- Encerrado (desafio 11): posição final (geral). D 30, M 20 de teto livre.
  insert into public.challenge_entries (challenge_id, user_id, activity_key, occurred_at, local_day, duration_min, points_raw) values
    (public._t_ch(11), public._t_u(1), 'corrida', now() - interval '10 days', public._t_hoje() - 10, 30, 30),
    (public._t_ch(11), public._t_u(2), 'corrida', now() - interval '9 days',  public._t_hoje() - 9,  30, 20);
  -- T27: como na produção, o que está no formato antigo é migrado antes de ler o ranking.
  perform public._desafio_migrar_lancamentos_v2();
  select * into r from public.my_challenges() where challenge_id = public._t_ch(11);
  assert r.estado = 'encerrado' and r.my_rank = 2, format('encerrado: posição final de M: %s', r);
  -- T15: top_members acompanha o my_rank (geral no encerrado: D 30 vem na frente de M 20; no máximo 3).
  assert jsonb_array_length(r.top_members) between 2 and 3
         and (r.top_members #>> '{0,user_id}')::uuid = public._t_u(1)
         and (r.top_members #>> '{1,user_id}')::uuid = public._t_u(2), format('top_members encerrado: %s', r.top_members);
  perform public._t_as(public._t_u(3)::text);
  select * into r from public.my_challenges() where challenge_id = public._t_ch(10);
  assert r.my_status = 'pending' and r.my_rank is null and r.top_members = '[]'::jsonb, format('pendente sem posição: %s', r);
  perform public._t_as(null);

  -- F é free (sem assinatura: "caiu de plano") e já é membro ativo: continua lançando.
  assert not exists (select 1 from public.subscriptions where user_id = public._t_u(6) and tier in ('premium', 'elite')),
    'F está abaixo de Premium';
  assert public._t_adderr(6, 30, 'corrida', 30, '{}', now() - interval '3 days') is null, 'free que caiu de plano continua lançando';
  raise notice 'OK 8: my_rank e queda de plano';
end $$;

-- ---------------------------------------------------------------------
-- 8b. points_counted (teto diário) e top_members só com pontos > 0
-- ---------------------------------------------------------------------
do $$
declare
  v jsonb;
  r record;
begin
  -- Desafio 31: 20 pts por lançamento, teto 25/dia.
  perform public._t_mk(31, 20, 0, null, 0, 0, 25, p_preset => 'personalizado');
  perform public._t_join(31, 2);
  perform public._t_join(31, 5);
  v := public._t_add(2, 31, 'corrida', 30);
  assert (v ->> 'points_raw')::int = 20 and (v ->> 'points_counted')::int = 20, format('1º cabe no teto: %s', v);
  v := public._t_add(2, 31, 'corrida', 30);
  assert (v ->> 'points_raw')::int = 20 and (v ->> 'points_counted')::int = 5, format('2º estoura: conta só o que falta: %s', v);
  v := public._t_add(2, 31, 'corrida', 30);
  assert (v ->> 'points_raw')::int = 20 and (v ->> 'points_counted')::int = 0, format('3º após o teto conta 0: %s', v);
  -- Outro dia tem teto próprio.
  v := public._t_add(2, 31, 'corrida', 30, '{}', now() - interval '1 day');
  assert (v ->> 'points_counted')::int = 20, format('ontem: teto próprio: %s', v);
  -- Sem teto: conta tudo (desafio 20 não tem teto; 10 pts por lançamento).
  v := public._t_add(2, 20, 'corrida', 30, '{}', now() - interval '1 day');
  assert (v ->> 'points_counted')::int = 10 and (v ->> 'points_raw')::int = 10, format('sem teto conta tudo: %s', v);

  -- top_members: só quem tem pontos > 0 (L e demais membros com 0 ficam de fora) e traz `points`.
  perform public._t_as(public._t_u(2)::text);
  select * into r from public.my_challenges() where challenge_id = public._t_ch(31);
  assert jsonb_array_length(r.top_members) = 1 and (r.top_members #>> '{0,user_id}')::uuid = public._t_u(2)
         and (r.top_members #>> '{0,points}')::int = 25, format('top só com pontos > 0: %s', r.top_members);
  perform public._t_as(null);
  raise notice 'OK 8b: points_counted e top_members com pontos';
end $$;

-- ---------------------------------------------------------------------
-- 9. Grants: helpers fechados, RPCs só para authenticated
-- ---------------------------------------------------------------------
do $$
begin
  assert not has_function_privilege('anon', 'public.add_challenge_entry(jsonb)', 'execute'), 'anon não lança';
  assert has_function_privilege('authenticated', 'public.add_challenge_entry(jsonb)', 'execute'), 'authenticated lança';
  assert not has_function_privilege('anon', 'public.challenge_leaderboard(uuid, text, date)', 'execute'), 'anon não lê ranking';
  assert not has_function_privilege('authenticated', 'public._challenge_ranking(uuid, text, date)', 'execute'), 'ranking interno fechado';
  assert not has_function_privilege('authenticated', 'public._challenge_entry_points(int, int, int, int, int, int, text, int, numeric, int)', 'execute'),
    'cálculo interno fechado';
  raise notice 'OK 9: grants';
end $$;

do $$ begin raise notice 'DESAFIOS_LANCAMENTOS: ALL PASS'; end $$;

rollback;
