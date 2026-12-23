-- =====================================================================
-- Teste do banco dos Desafios, Fase 1 / T01 (2026-12-20)
-- Cobre: flag, termos, criação e validações (inclusive Personalizado), RLS, gate do plano
--        (PT402), pedido/aprovação/recusa, código antigo após rotate, banido, lotado (40),
--        10 tentativas/hora, remover/sair, edição por estado, exclusão, cascata de conta
--        e admin_list_challenges.
--
-- Transacional + ROLLBACK: não polui o banco. Rodar contra o LOCAL, depois de aplicar a migration
-- 20261220140000_desafios_fase1.sql (e as seguintes: 20261220150000 e 20261221120000, esta cobre a seção 15):
--   supabase start
--   docker exec -i supabase_db_nutrion psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < supabase/tests/desafios_fase1.test.sql
-- Saída esperada ao final: NOTICE "DESAFIOS_FASE1: ALL PASS".
--
-- Dados de teste: ids fixos 'de5af10e-0000-...', nomes com sufixo "onda1". Nada persiste (rollback).
-- Não depende de a tabela estar vazia: toda checagem filtra pelos ids do próprio teste.
-- =====================================================================
begin;
set local session_replication_role = replica;

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create table public._t_ctx (k text primary key, v text);

create function public._t_set(p_k text, p_v text) returns void language sql as $$
  insert into public._t_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v;
$$;
create function public._t_get(p_k text) returns text language sql as $$
  select v from public._t_ctx where k = p_k;
$$;

-- uuid fixo do usuário n
create function public._t_u(n int) returns uuid language sql immutable as $$
  select ('de5af10e-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;

create function public._t_as(p_uid text) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when p_uid is null then '' else
      format('{"sub":"%s","role":"authenticated"}', p_uid) end, true);
$$;

create function public._t_hoje() returns date language sql as $$
  select (now() at time zone 'America/Sao_Paulo')::date;
$$;

-- Roda p_sql como o usuário (RPCs são security definer) e devolve a mensagem de erro (ou null).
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

-- Para RPCs que devolvem jsonb: devolve o campo `erro` do retorno (sem raise), ou
-- 'RAISE:<mensagem>' se a chamada deu raise. Usado pelo preview e pelo pedido de entrada (DS-09).
create function public._t_erro(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare v jsonb;
begin
  perform public._t_as(p_uid::text);
  execute p_sql into v;
  perform public._t_as(null);
  return v ->> 'erro';
exception when others then
  perform public._t_as(null);
  return 'RAISE:' || sqlerrm;
end;
$$;

create function public._t_state(p_uid uuid, p_sql text) returns text language plpgsql as $$
begin
  perform public._t_as(p_uid::text);
  execute p_sql;
  perform public._t_as(null);
  return null;
exception when others then
  perform public._t_as(null);
  return sqlstate;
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

-- Payload base válido (presença, começa hoje + p_off, dura 30 dias) com sobrescritas.
create function public._t_p(p_over jsonb default '{}', p_off int default 0, p_preset text default 'presenca')
returns jsonb language sql as $$
  select jsonb_build_object(
    'name', 'Desafio onda1', 'cover_preset', 'neon',
    'starts_on', public._t_hoje() + p_off, 'ends_on', public._t_hoje() + p_off + 30,
    'scoring_preset', p_preset
  ) || p_over;
$$;

-- ---------------------------------------------------------------------
-- Seed (replica: sem FK para auth.users nem triggers)
-- 1 D dono free · 2 M free · 3 N sem flag · 4 B free · 5 P professor premium · 6 A aluno de P
-- 7 T trial Pro · 9 ADM · 10 R · 11 W · 12 V · 13 F (premium que cai) · 14 E · 15 K · 16 Q · 101..139 fakes
-- ---------------------------------------------------------------------
insert into public.profiles (id, role, coach_id, user_number, full_name) values
  (public._t_u(1),  'comum',     null,            9701, 'D dono onda1'),
  (public._t_u(2),  'comum',     null,            9702, 'M membro onda1'),
  (public._t_u(3),  'comum',     null,            9703, 'N sem flag onda1'),
  (public._t_u(4),  'comum',     null,            9704, 'B banido onda1'),
  (public._t_u(5),  'professor', null,            9705, 'P professor onda1'),
  (public._t_u(6),  'aluno',     public._t_u(5),  9706, 'A aluno onda1'),
  (public._t_u(7),  'comum',     null,            9707, 'T trial onda1'),
  (public._t_u(9),  'comum',     null,            9709, 'ADM onda1'),
  (public._t_u(10), 'comum',     null,            9710, 'R recusado onda1'),
  (public._t_u(11), 'comum',     null,            9711, 'W tentativas onda1'),
  (public._t_u(12), 'comum',     null,            9712, 'V lotado onda1'),
  (public._t_u(13), 'comum',     null,            9713, 'F cai de plano onda1'),
  (public._t_u(14), 'comum',     null,            9714, 'E encerrado onda1'),
  (public._t_u(15), 'comum',     null,            9715, 'K exclui conta onda1'),
  (public._t_u(16), 'comum',     null,            9716, 'Q extra onda1'),
  (public._t_u(17), 'comum',     null,            9717, 'X limite de tentativas onda1');

insert into public.profiles (id, role, coach_id, user_number, full_name)
select public._t_u(100 + i), 'comum', null, 9800 + i, 'Fake ' || i || ' onda1'
  from generate_series(1, 39) i;

insert into public.admin_users (id, full_name) values (public._t_u(9), 'ADM onda1');

insert into public.subscriptions (user_id, tier, source, status, period_end) values
  (public._t_u(5),  'premium', 'store_play', 'active', now() + interval '30 days'),
  (public._t_u(13), 'premium', 'store_play', 'active', now() + interval '30 days')
on conflict (user_id) do update set tier = excluded.tier, source = excluded.source,
  status = excluded.status, period_end = excluded.period_end;

insert into public.subscriptions (user_id, tier, source, status, trial_end) values
  (public._t_u(7), 'pro', 'server_trial', 'in_trial', now() + interval '5 days')
on conflict (user_id) do update set tier = excluded.tier, source = excluded.source,
  status = excluded.status, trial_end = excluded.trial_end;

-- Liberados (todos, menos N e o professor P; X/17 só é usado na seção 11).
insert into public.desafios_liberados (user_id, observacao)
select public._t_u(n), 'teste onda1' from unnest(array[1, 2, 4, 6, 7, 9, 10, 11, 12, 13, 14, 15, 16, 17]) n
on conflict (user_id) do nothing;

set local session_replication_role = origin;

-- ---------------------------------------------------------------------
-- 1. Flag (DS-01)
-- ---------------------------------------------------------------------
do $$
declare v_msg text;
begin
  update public.app_config set desafios_liberado = false where id = true;

  perform public._t_as(public._t_u(1)::text);
  assert public.desafios_liberado(), 'usuário da lista deveria estar liberado';
  perform public._t_as(public._t_u(3)::text);
  assert not public.desafios_liberado(), 'usuário fora da lista e flag geral desligada: bloqueado';
  perform public._t_as(null);
  assert not public.desafios_liberado(), 'anônimo: bloqueado';

  v_msg := public._t_err(public._t_u(3), format('select public.create_challenge(%L::jsonb)', public._t_p()));
  assert v_msg = 'desafios_indisponivel', format('N fora da lista: %s', v_msg);
  v_msg := public._t_err(public._t_u(3), $q$select public.request_join_challenge('ABCDEFGH')$q$);
  assert v_msg = 'desafios_indisponivel', format('N pedir entrada: %s', v_msg);
end $$;

-- Liberado + professor: recusado mesmo na lista. (replica só no insert: P não existe em auth.users)
set local session_replication_role = replica;
insert into public.desafios_liberados (user_id, observacao) values (public._t_u(5), 'teste onda1')
  on conflict (user_id) do nothing;
set local session_replication_role = origin;

do $$
declare v_msg text;
begin
  v_msg := public._t_err(public._t_u(5), format('select public.create_challenge(%L::jsonb)', public._t_p()));
  assert v_msg = 'desafios_indisponivel', format('professor: %s', v_msg);
  v_msg := public._t_err(public._t_u(5), $q$select public.accept_challenge_terms()$q$);
  assert v_msg = 'desafios_indisponivel', format('professor aceitar termos: %s', v_msg);
  delete from public.desafios_liberados where user_id = public._t_u(5);

  -- Chave geral liberando todos: N passa da flag e cai nos termos.
  update public.app_config set desafios_liberado = true where id = true;
  perform public._t_as(public._t_u(3)::text);
  assert public.desafios_liberado(), 'chave geral deveria liberar N';
  v_msg := public._t_err(public._t_u(3), format('select public.create_challenge(%L::jsonb)', public._t_p()));
  assert v_msg = 'desafios_termos_pendentes', format('N com chave geral sem termos: %s', v_msg);
  update public.app_config set desafios_liberado = false where id = true;
  perform public._t_as(null);

  -- A lista nunca vaza: sem grant para o app.
  assert not has_table_privilege('authenticated', 'public.desafios_liberados', 'select'),
    'authenticated não pode ler desafios_liberados';
  assert not has_function_privilege('anon', 'public.create_challenge(jsonb)', 'execute'), 'anon não executa create_challenge';
  assert has_function_privilege('authenticated', 'public.create_challenge(jsonb)', 'execute'), 'authenticated executa create_challenge';
  assert not has_function_privilege('authenticated', 'public._desafio_gate_entrada(uuid)', 'execute'), 'helper interno fechado';
  raise notice 'OK 1: flag, professor e listas';
end $$;

-- ---------------------------------------------------------------------
-- 2. Termos (DS-04) + push_type + catálogo
-- ---------------------------------------------------------------------
do $$
declare v_msg text;
begin
  perform public._t_as(public._t_u(1)::text);
  assert not public.challenge_terms_accepted(), 'termos ainda não aceitos';
  v_msg := public._t_err(public._t_u(1), format('select public.create_challenge(%L::jsonb)', public._t_p()));
  assert v_msg = 'desafios_termos_pendentes', format('sem termos: %s', v_msg);
  v_msg := public._t_err(public._t_u(1), $q$select public.request_join_challenge('ABCDEFGH')$q$);
  assert v_msg = 'desafios_termos_pendentes', format('sem termos (pedido): %s', v_msg);

  perform public._t_as(public._t_u(1)::text); -- _t_err limpa o usuário ao sair
  perform public.accept_challenge_terms();
  perform public.accept_challenge_terms(); -- idempotente
  assert public.challenge_terms_accepted(), 'termos aceitos';
  perform public._t_as(null);
  assert (select count(*) from public.challenge_terms_acceptances where user_id = public._t_u(1)) = 1,
    'aceite registrado uma vez';

  -- Os demais usuários liberados aceitam os termos.
  perform public._t_err(public._t_u(n), 'select public.accept_challenge_terms()')
    from unnest(array[2, 4, 6, 7, 10, 11, 12, 13, 14, 15, 16]) n;
  assert (select count(*) from public.challenge_terms_acceptances
           where user_id = any (array[public._t_u(2), public._t_u(4), public._t_u(6), public._t_u(7),
             public._t_u(10), public._t_u(11), public._t_u(12), public._t_u(13), public._t_u(14),
             public._t_u(15), public._t_u(16)])) = 11, 'termos dos demais';

  -- Sem policy: o app não lê nem escreve a tabela de aceite.
  assert public._t_rls_err(public._t_u(1), 'select count(*) from public.challenge_terms_acceptances') = '42501',
    'terms sem acesso direto';

  -- Tipos novos de push existem (a migration já foi aplicada em outra transação).
  assert exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
                  where t.typname = 'push_type' and e.enumlabel = 'challenge_join_request'), 'push challenge_join_request';
  assert exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
                  where t.typname = 'push_type' and e.enumlabel = 'challenge_join_approved'), 'push challenge_join_approved';

  -- Catálogo: leitura sim, escrita não.
  assert public._t_rls_count(public._t_u(1), 'select count(*) from public.activity_types where key = ''corrida''') = 1,
    'catálogo legível';
  assert public._t_rls_err(public._t_u(1), $q$insert into public.activity_types (key, label, category, kind, sort) values ('x_onda1','x','x','tempo',1)$q$) = '42501',
    'catálogo sem escrita pelo app';
  assert (select max_kmh from public.activity_types where key = 'corrida') = 25, 'corrida 25 km/h';
  assert (select kind from public.activity_types where key = 'natacao') = 'dist', 'natação dist';
  raise notice 'OK 2: termos, push_type, catálogo';
end $$;

-- ---------------------------------------------------------------------
-- 3. Validações do create_challenge (D ainda não tem desafio, então o gate do plano não atrapalha)
-- ---------------------------------------------------------------------
do $$
declare
  v_u uuid := public._t_u(1);
  v_msg text;
  v_pers jsonb := '{"points_per_entry":5,"points_per_time":3,"time_step_min":15,"daily_points_cap":80}';
begin
  -- Nome
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)', public._t_p('{"name":"ab"}')));
  assert v_msg = 'desafio_nome_invalido', format('nome curto: %s', v_msg);
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)', public._t_p(jsonb_build_object('name', repeat('x', 41)))));
  assert v_msg = 'desafio_nome_invalido', format('nome longo: %s', v_msg);
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)', public._t_p('{"name":"   a   "}')));
  assert v_msg = 'desafio_nome_invalido', format('nome com espaços (trim): %s', v_msg);
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)', public._t_p('{"name":123}')));
  assert v_msg = 'desafio_nome_invalido', format('nome não texto: %s', v_msg);
  -- Descrição
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)', public._t_p(jsonb_build_object('description', repeat('x', 281)))));
  assert v_msg = 'desafio_descricao_invalida', format('descrição longa: %s', v_msg);
  -- Datas
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)', public._t_p('{}', -1)));
  assert v_msg = 'desafio_datas_invalidas', format('início no passado: %s', v_msg);
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)', public._t_p('{}', 61)));
  assert v_msg = 'desafio_datas_invalidas', format('início além de 60 dias: %s', v_msg);
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)',
    public._t_p(jsonb_build_object('ends_on', public._t_hoje() - 1))));
  assert v_msg = 'desafio_datas_invalidas', format('fim antes do início: %s', v_msg);
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)',
    public._t_p(jsonb_build_object('ends_on', public._t_hoje() + 366))));
  assert v_msg = 'desafio_datas_invalidas', format('fim além de 365 dias: %s', v_msg);
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)', public._t_p('{"starts_on":"2026-02-31"}')));
  assert v_msg = 'desafio_datas_invalidas', format('data impossível: %s', v_msg);
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)', public._t_p('{"starts_on":null}')));
  assert v_msg = 'desafio_datas_invalidas', format('data ausente: %s', v_msg);
  -- Configuração
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)', public._t_p('{"cover_preset":"x"}')));
  assert v_msg = 'desafio_config_invalida', format('capa inválida: %s', v_msg);
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)', public._t_p('{"main_period":"year"}')));
  assert v_msg = 'desafio_config_invalida', format('período inválido: %s', v_msg);
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)', public._t_p('{"backlog_days":8}')));
  assert v_msg = 'desafio_config_invalida', format('backlog 8: %s', v_msg);
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)', public._t_p('{"max_entries_per_day":0}')));
  assert v_msg = 'desafio_config_invalida', format('máx. lançamentos 0: %s', v_msg);
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)', public._t_p('{"max_entries_per_day":11}')));
  assert v_msg = 'desafio_config_invalida', format('máx. lançamentos 11: %s', v_msg);
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)', public._t_p('{"allow_other":"sim"}')));
  assert v_msg = 'desafio_config_invalida', format('allow_other texto: %s', v_msg);
  v_msg := public._t_err(v_u, $q$select public.create_challenge('[]'::jsonb)$q$);
  assert v_msg = 'desafio_config_invalida', format('payload não objeto: %s', v_msg);
  -- Pontuação
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)', public._t_p('{"scoring_preset":"xx"}')));
  assert v_msg = 'desafio_pontuacao_invalida', format('modo inexistente: %s', v_msg);
  -- Personalizado: sem nenhuma forma ligada
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)',
    public._t_p('{"daily_points_cap":50}', 0, 'personalizado')));
  assert v_msg = 'desafio_pontuacao_invalida', format('personalizado sem forma: %s', v_msg);
  -- ... sem máximo por dia
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)',
    public._t_p('{"points_per_entry":5}', 0, 'personalizado')));
  assert v_msg = 'desafio_pontuacao_invalida', format('personalizado sem teto: %s', v_msg);
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)',
    public._t_p('{"points_per_entry":5,"daily_points_cap":0}', 0, 'personalizado')));
  assert v_msg = 'desafio_pontuacao_invalida', format('personalizado teto 0: %s', v_msg);
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)',
    public._t_p('{"points_per_entry":5,"daily_points_cap":10001}', 0, 'personalizado')));
  assert v_msg = 'desafio_pontuacao_invalida', format('personalizado teto 10001: %s', v_msg);
  -- ... valor fora da faixa, tempo sem passo / passo inválido
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)',
    public._t_p('{"points_per_entry":1001,"daily_points_cap":50}', 0, 'personalizado')));
  assert v_msg = 'desafio_pontuacao_invalida', format('personalizado 1001: %s', v_msg);
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)',
    public._t_p('{"points_per_time":5,"daily_points_cap":50}', 0, 'personalizado')));
  assert v_msg = 'desafio_pontuacao_invalida', format('tempo sem passo: %s', v_msg);
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)',
    public._t_p('{"points_per_time":5,"time_step_min":7,"daily_points_cap":50}', 0, 'personalizado')));
  assert v_msg = 'desafio_pontuacao_invalida', format('passo 7: %s', v_msg);
  -- ... por atividade: tudo zero, atividade inexistente, repetida
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)',
    public._t_p('{"activity_rules":[{"activity_key":"corrida","points":0}],"daily_points_cap":50}', 0, 'personalizado')));
  assert v_msg = 'desafio_pontuacao_invalida', format('atividades todas zero: %s', v_msg);
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)',
    public._t_p('{"activity_rules":[{"activity_key":"nao_existe","points":5}],"daily_points_cap":50}', 0, 'personalizado')));
  assert v_msg = 'desafio_pontuacao_invalida', format('atividade inexistente: %s', v_msg);
  v_msg := public._t_err(v_u, format('select public.create_challenge(%L::jsonb)',
    public._t_p('{"activity_rules":[{"activity_key":"corrida","points":5},{"activity_key":"corrida","points":6}],"daily_points_cap":50}', 0, 'personalizado')));
  assert v_msg = 'desafio_pontuacao_invalida', format('atividade repetida: %s', v_msg);

  -- Nada foi criado por D até aqui.
  assert not exists (select 1 from public.challenges where owner_id = v_u), 'validações não criam nada';
  raise notice 'OK 3: validações do create_challenge';
end $$;

-- ---------------------------------------------------------------------
-- 4. Criação (modo pronto e Personalizado) e leitura
-- ---------------------------------------------------------------------
do $$
declare
  v_d uuid := public._t_u(1);
  v_a uuid := public._t_u(6);
  v jsonb;
  d jsonb;
  v_id uuid;
begin
  -- D cria "presença" começando hoje.
  perform public._t_as(v_d::text);
  v := public.create_challenge(public._t_p('{"description":"  desc onda1  "}'));
  perform public._t_as(null);
  v_id := (v ->> 'id')::uuid;
  assert (v ->> 'invite_code') ~ '^[A-HJ-NP-Z2-9]{8}$', format('código de 8 caracteres sem 0/O/1/I: %s', v ->> 'invite_code');
  perform public._t_set('ch1', v_id::text);
  perform public._t_set('code1', v ->> 'invite_code');

  assert (select scoring_preset = 'presenca' and points_per_entry = 10 and points_per_time = 0
                 and time_step_min is null and daily_points_cap = 20 and description = 'desc onda1'
                 and timezone = 'America/Sao_Paulo' and max_members = 40 and main_period = 'day'
                 and max_entries_per_day = 3 and backlog_days = 1 and allow_other
            from public.challenges where id = v_id), 'presença preenche as colunas e os padrões';
  assert (select role = 'owner' and status = 'active' and decided_at is not null and decided_by = v_d
            from public.challenge_members where challenge_id = v_id and user_id = v_d), 'dono ativo com decided_at';

  perform public._t_as(v_d::text);
  d := public.challenge_detail(v_id);
  perform public._t_as(null);
  assert d ->> 'invite_code' = v ->> 'invite_code', 'dono vê o código';
  assert d ->> 'estado' = 'andamento', 'começa hoje = em andamento';
  assert (d ->> 'my_joined_on')::date = public._t_hoje(), format('my_joined_on do dono = hoje: %s', d ->> 'my_joined_on');
  assert (d ->> 'today_local')::date = public._t_hoje(), 'today_local';
  assert (d ->> 'members_count')::int = 1 and d ->> 'my_role' = 'owner' and (d ->> 'pending_requests')::int = 0, 'detalhe do dono';
  assert jsonb_array_length(d -> 'activity_rules') = 0, 'sem regras por atividade';

  -- Modos prontos ignoram os números enviados e preenchem pelo preset (A é aluno de professor Premium).
  perform public._t_as(v_a::text);
  v := public.create_challenge(public._t_p('{"points_per_entry":999,"daily_points_cap":1}', 0, 'minutos'));
  perform public._t_as(null);
  assert (select points_per_time = 10 and time_step_min = 10 and daily_points_cap = 120 and points_per_entry = 0
            from public.challenges where id = (v ->> 'id')::uuid), 'minutos: 10 a cada 10 min, teto 120';
  perform public._t_as(v_a::text);
  v := public.create_challenge(public._t_p('{}', 0, 'calorias'));
  perform public._t_as(null);
  assert (select points_per_100kcal = 10 and daily_points_cap = 100 from public.challenges where id = (v ->> 'id')::uuid),
    'calorias: 10 por 100 kcal, teto 100';
  perform public._t_as(v_a::text);
  v := public.create_challenge(public._t_p('{}', 0, 'distancia'));
  perform public._t_as(null);
  assert (select points_per_km = 10 and daily_points_cap is null from public.challenges where id = (v ->> 'id')::uuid),
    'distância: 10 por km, sem teto';

  -- Lotado: presença começando hoje (usado na seção 9).
  perform public._t_as(v_a::text);
  v := public.create_challenge(public._t_p('{"name":"Lotado onda1"}'));
  perform public._t_as(null);
  perform public._t_set('chL', v ->> 'id');
  perform public._t_set('codeL', v ->> 'invite_code');

  -- Personalizado válido (futuro): por lançamento + por tempo + por atividade; zero não vira linha.
  perform public._t_as(v_a::text);
  v := public.create_challenge(public._t_p(
    '{"points_per_entry":5,"points_per_time":3,"time_step_min":15,"daily_points_cap":80,
      "activity_rules":[{"activity_key":"musculacao","points":20},{"activity_key":"corrida","points":0}],
      "points_per_km":999}', 3, 'personalizado'));
  d := public.challenge_detail((v ->> 'id')::uuid);
  perform public._t_as(null);
  perform public._t_set('chP', v ->> 'id');
  assert (select points_per_entry = 5 and points_per_time = 3 and time_step_min = 15 and daily_points_cap = 80
                 and points_per_km = 0 and points_per_100kcal = 0
            from public.challenges where id = (v ->> 'id')::uuid), 'personalizado grava só as formas ligadas';
  assert (select count(*) from public.challenge_activity_rules where challenge_id = (v ->> 'id')::uuid) = 1,
    'só a modalidade com pontos > 0 vira linha';
  assert d ->> 'estado' = 'futuro', 'começa em 3 dias = futuro';
  assert d -> 'activity_rules' -> 0 ->> 'label' = 'Musculação' and (d -> 'activity_rules' -> 0 ->> 'points')::int = 20,
    'detalhe traz label e pontos da regra';

  -- Aluno de professor Premium cria sem limite (já criou 5 desafios acima).
  assert (select count(*) from public.challenge_members where user_id = v_a and status = 'active') = 5,
    'aluno de professor Premium cria vários';
  raise notice 'OK 4: criação, modos prontos, Personalizado, aluno premium';
end $$;

-- ---------------------------------------------------------------------
-- 5. RLS: pendente e não membro não leem nada; membro não escreve direto
-- ---------------------------------------------------------------------
do $$
declare
  v_d uuid := public._t_u(1);
  v_m uuid := public._t_u(2);
  v_ch uuid := public._t_get('ch1')::uuid;
  v_e_novo uuid := gen_random_uuid();
  v_e_velho uuid := gen_random_uuid();
begin
  insert into public.challenge_entries (id, challenge_id, user_id, activity_key, occurred_at, local_day, duration_min, created_at) values
    (v_e_novo,  v_ch, v_d, 'musculacao', now(), public._t_hoje(), 30, now()),
    (v_e_velho, v_ch, v_d, 'musculacao', now() - interval '2 days', public._t_hoje() - 2, 30, now() - interval '2 days');
  -- T27: como na produção, o que está no formato antigo é migrado antes das leituras.
  perform public._desafio_migrar_lancamentos_v2();

  -- M não é membro: nada vem.
  assert public._t_rls_count(v_m, format('select count(*) from public.challenges where id = %L', v_ch)) = 0, 'não membro não lê o desafio';
  assert public._t_rls_count(v_m, format('select count(*) from public.challenge_members where challenge_id = %L', v_ch)) = 0, 'não membro não lê membros';
  assert public._t_rls_count(v_m, format('select count(*) from public.challenge_entries where challenge_id = %L', v_ch)) = 0, 'não membro não lê lançamentos';
  assert public._t_rls_count(v_m, format('select count(*) from public.challenge_activity_rules where challenge_id = %L', v_ch)) = 0, 'não membro não lê regras';
  assert public._t_err(v_m, format('select public.challenge_detail(%L)', v_ch)) = 'desafio_nao_encontrado', 'detalhe para não membro';
  assert public._t_err(v_m, format('select * from public.list_challenge_members(%L)', v_ch)) = 'desafio_nao_encontrado', 'membros para não membro';

  -- Dono lê.
  assert public._t_rls_count(v_d, format('select count(*) from public.challenges where id = %L', v_ch)) = 1, 'dono lê o desafio';
  assert public._t_rls_count(v_d, format('select count(*) from public.challenge_entries where challenge_id = %L', v_ch)) = 2, 'dono lê lançamentos';

  -- Ninguém insere/atualiza direto.
  assert public._t_rls_err(v_m, format($q$insert into public.challenge_members (challenge_id, user_id, status) values (%L, %L, 'active')$q$, v_ch, v_m)) = '42501',
    'membro não insere direto em challenge_members';
  assert public._t_rls_err(v_d, format($q$insert into public.challenge_entries (challenge_id, user_id, activity_key, occurred_at, local_day, duration_min) values (%L, %L, 'corrida', now(), current_date, 10)$q$, v_ch, v_d)) = '42501',
    'nem o dono insere lançamento direto';
  assert public._t_rls_err(v_d, format($q$update public.challenges set name = 'hack' where id = %L$q$, v_ch)) = '42501',
    'dono não altera challenges direto';
  assert public._t_rls_err(v_d, format($q$update public.challenge_members set role = 'owner' where challenge_id = %L$q$, v_ch)) = '42501',
    'ninguém altera membros direto';
  assert public._t_rls_err(v_d, format($q$insert into public.challenges (owner_id, name, invite_code, starts_on, ends_on, scoring_preset) values (%L, 'abc', 'ABCDEFGH', current_date, current_date, 'presenca')$q$, v_d)) = '42501',
    'ninguém insere desafio direto';

  -- Delete do próprio lançamento: até 24 h; de outro, nunca.
  assert public._t_rls_count(v_m, format('with d as (delete from public.challenge_entries where id = %L returning 1) select count(*) from d', v_e_novo)) = 0,
    'outro usuário não apaga';
  assert public._t_rls_count(v_d, format('with d as (delete from public.challenge_entries where id = %L returning 1) select count(*) from d', v_e_velho)) = 0,
    'lançamento com mais de 24 h não é apagado';
  assert public._t_rls_count(v_d, format('with d as (delete from public.challenge_entries where id = %L returning 1) select count(*) from d', v_e_novo)) = 1,
    'o próprio lançamento recente é apagado';
  perform public._t_set('e_velho', v_e_velho::text);
  raise notice 'OK 5: RLS';
end $$;

-- ---------------------------------------------------------------------
-- 6. Pedido, pendente sem acesso, aprovação, gate do plano (free com 1 → PT402)
-- ---------------------------------------------------------------------
do $$
declare
  v_d uuid := public._t_u(1);
  v_m uuid := public._t_u(2);
  v_ch uuid := public._t_get('ch1')::uuid;
  v_code text := public._t_get('code1');
  v jsonb;
  v_msg text;
begin
  -- Código inválido (formato e inexistente) não revela nada.
  -- (DS-09: código inválido não dá raise, devolve {erro}; assim a tentativa fica gravada.)
  assert public._t_erro(v_m, $q$select public.request_join_challenge('XXXX')$q$) = 'desafio_codigo_invalido', 'código curto';
  assert public._t_erro(v_m, $q$select public.request_join_challenge('ABCDEFGH')$q$) = 'desafio_codigo_invalido', 'código inexistente';
  assert public._t_erro(v_m, $q$select public.request_join_challenge(null)$q$) = 'desafio_codigo_invalido', 'código nulo';
  assert public._t_erro(v_m, $q$select public.challenge_preview('01OI0000')$q$) = 'desafio_codigo_invalido', 'preview com código inválido';
  -- Zera o contador de M: o limite de 10/hora é coberto na seção 11 e não pode contaminar o resto.
  delete from public.challenge_join_attempts where user_id = v_m;

  -- Preview do código válido (aceita minúsculas e hífen).
  perform public._t_as(v_m::text);
  v := public.challenge_preview(lower(substr(v_code, 1, 4) || '-' || substr(v_code, 5)));
  perform public._t_as(null);
  assert (v ->> 'challenge_id')::uuid = v_ch and v ->> 'name' = 'Desafio onda1' and v ->> 'owner_name' = 'D dono onda1'
         and (v ->> 'members_count')::int = 1 and (v ->> 'lotado')::boolean = false and v ->> 'my_status' is null
         and v ->> 'estado' = 'andamento', format('preview: %s', v);
  -- T15: resumo da pontuação no preview (presença: 10 por lançamento, teto 20; sem regras por atividade).
  assert v #>> '{scoring,scoring_preset}' = 'presenca' and (v #>> '{scoring,points_per_entry}')::int = 10
         and (v #>> '{scoring,daily_points_cap}')::int = 20 and (v #>> '{scoring,points_per_time}')::int = 0
         and v #> '{scoring,time_step_min}' = 'null'::jsonb
         and jsonb_array_length(v #> '{scoring,activity_rules}') = 0, format('preview: scoring: %s', v -> 'scoring');

  -- Pedido
  perform public._t_as(v_m::text);
  v := public.request_join_challenge(v_code);
  perform public._t_as(null);
  assert v ->> 'status' = 'pending' and (v ->> 'challenge_id')::uuid = v_ch, 'pedido fica pending';
  -- Pedido repetido: membro/pendente é checado ANTES do gate do plano (T15), então o free recebe
  -- desafio_ja_participa e não o paywall.
  v_msg := public._t_err(v_m, format('select public.request_join_challenge(%L)', v_code));
  assert v_msg = 'desafio_ja_participa', format('pedido repetido (free): %s', v_msg);
  -- Premium (F) repetindo o pedido: desafio_ja_participa. Subbloco desfeito para não sujar o resto.
  begin
    perform public._t_as(public._t_u(13)::text);
    perform public.request_join_challenge(v_code);
    v_msg := public._t_err(public._t_u(13), format('select public.request_join_challenge(%L)', v_code));
    raise exception 'desfaz:%', v_msg;
  exception when others then
    v_msg := sqlerrm;
  end;
  perform public._t_as(null);
  assert v_msg = 'desfaz:desafio_ja_participa', format('pedido repetido (premium): %s', v_msg);

  -- Gate do plano: free com 1 (pendente conta) pedindo outro → PT402.
  v_msg := public._t_err(v_m, format('select public.request_join_challenge(%L)', public._t_get('codeL')));
  assert v_msg = 'needs_upgrade:challenge_multi', format('free com 1 pendente: %s', v_msg);
  assert public._t_state(v_m, format('select public.request_join_challenge(%L)', public._t_get('codeL'))) = 'PT402', 'errcode PT402 no pedido';
  -- D (free, dono de 1 ativo) criar outro → PT402.
  assert public._t_state(v_d, format('select public.create_challenge(%L::jsonb)', public._t_p('{"name":"Segundo onda1"}'))) = 'PT402',
    'free com 1 criando outro → PT402';

  -- Pendente não lê nada.
  assert public._t_err(v_m, format('select public.challenge_detail(%L)', v_ch)) = 'desafio_nao_encontrado', 'pendente sem detalhe';
  assert public._t_err(v_m, format('select * from public.list_challenge_members(%L)', v_ch)) = 'desafio_nao_encontrado', 'pendente sem membros';
  assert public._t_rls_count(v_m, format('select count(*) from public.challenges where id = %L', v_ch)) = 0, 'pendente não lê o desafio (RLS)';
  assert public._t_rls_count(v_m, format('select count(*) from public.challenge_entries where challenge_id = %L', v_ch)) = 0, 'pendente não lê lançamentos (RLS)';
  assert public._t_rls_count(v_m, format('select count(*) from public.challenge_members where challenge_id = %L', v_ch)) = 1,
    'pendente enxerga só a própria linha';
  perform public._t_as(v_m::text);
  assert (select my_status from public.my_challenges() where challenge_id = v_ch) = 'pending', 'my_challenges mostra pending';
  assert (select my_rank from public.my_challenges() where challenge_id = v_ch) is null, 'my_rank nulo na T01';
  perform public._t_as(null);

  -- Só o dono vê e decide pedidos.
  assert public._t_err(v_m, format('select * from public.list_join_requests(%L)', v_ch)) = 'desafio_nao_encontrado', 'pendente não lista pedidos';
  perform public._t_as(v_d::text);
  assert (select count(*) from public.list_join_requests(v_ch) where user_id = v_m) = 1, 'dono vê o pedido';
  assert public.challenge_pending_badge() = 1, 'selo = 1';
  assert (public.challenge_detail(v_ch) ->> 'pending_requests')::int = 1, 'detalhe traz pedidos pendentes';
  assert (select pending_requests from public.my_challenges() where challenge_id = v_ch) = 1, 'my_challenges traz pedidos pendentes ao dono';
  assert public._t_err(v_d, format('select public.decide_join_request(%L, %L, null)', v_ch, v_m)) = 'desafio_config_invalida', 'decisão nula';
  assert public._t_err(v_d, format('select public.decide_join_request(%L, %L, true)', v_ch, public._t_u(16))) = 'desafio_pedido_inexistente', 'sem pedido';
  perform public._t_as(v_d::text); -- _t_err zera a identidade ao terminar
  v := public.decide_join_request(v_ch, v_m, true);
  perform public._t_as(null);
  assert v ->> 'status' = 'active', 'aprovado = active';
  assert (select decided_by = v_d and decided_at is not null from public.challenge_members where challenge_id = v_ch and user_id = v_m),
    'aprovação grava decided_at/decided_by';

  -- Agora M é membro ativo: lê, mas não é dono.
  perform public._t_as(v_m::text);
  assert (public.challenge_detail(v_ch) ->> 'my_role') = 'member' and public.challenge_detail(v_ch) -> 'invite_code' = 'null'::jsonb,
    'membro não vê o código';
  assert (public.challenge_detail(v_ch) ->> 'my_joined_on')::date = public._t_hoje(), 'my_joined_on do aprovado = hoje';
  assert (select count(*) from public.list_challenge_members(v_ch)) = 2, 'lista 2 ativos';
  assert (select count(*) from public.list_challenge_members(v_ch) where role = 'owner' and user_id = v_d) = 1, 'dono aparece como owner';
  assert (select my_status from public.my_challenges() where challenge_id = v_ch) = 'active', 'my_challenges active';
  perform public._t_as(null);
  assert public._t_rls_count(v_m, format('select count(*) from public.challenge_members where challenge_id = %L', v_ch)) = 2,
    'ativo enxerga os ativos (RLS)';
  assert public._t_rls_count(v_m, format('select count(*) from public.challenge_entries where challenge_id = %L', v_ch)) = 1,
    'ativo lê lançamentos (RLS)';
  assert public._t_err(v_m, format('select public.decide_join_request(%L, %L, true)', v_ch, public._t_u(16))) = 'desafio_sem_permissao', 'membro não decide';
  assert public._t_err(v_m, format('select * from public.list_join_requests(%L)', v_ch)) = 'desafio_sem_permissao', 'membro não lista pedidos';
  assert public._t_err(v_m, format('select public.rotate_invite_code(%L)', v_ch)) = 'desafio_sem_permissao', 'membro não gira o código';
  assert public._t_err(v_m, format('select public.delete_challenge(%L)', v_ch)) = 'desafio_sem_permissao', 'membro não exclui';
  assert public._t_err(v_m, format('select public.ban_member(%L, %L)', v_ch, v_d)) = 'desafio_sem_permissao', 'membro não bane';
  assert public._t_err(v_m, format('select public.update_challenge(%L, %L::jsonb)', v_ch, '{"name":"Hack onda1"}')) = 'desafio_sem_permissao', 'membro não edita';
  perform public._t_as(v_d::text);
  assert public.challenge_pending_badge() = 0, 'selo volta a 0';
  assert public._t_err(v_d, format('select * from public.list_banned_members(%L)', v_ch)) is null, 'dono lista banidos';
  perform public._t_as(null);
  assert public._t_err(v_m, format('select * from public.list_banned_members(%L)', v_ch)) = 'desafio_sem_permissao', 'membro não lista banidos';
  raise notice 'OK 6: pedido, pendente sem acesso, aprovação, gate do plano';
end $$;

-- ---------------------------------------------------------------------
-- 7. Rotate do código, recusa só volta com código diferente, banimento
-- ---------------------------------------------------------------------
do $$
declare
  v_d uuid := public._t_u(1);
  v_b uuid := public._t_u(4);
  v_r uuid := public._t_u(10);
  v_ch uuid := public._t_get('ch1')::uuid;
  v_old text := public._t_get('code1');
  v_new text;
  v_new2 text;
  v jsonb;
begin
  -- R pede com o código atual; o dono recusa.
  perform public._t_as(v_r::text);
  perform public.request_join_challenge(v_old);
  perform public._t_as(v_d::text);
  v := public.decide_join_request(v_ch, v_r, false);
  perform public._t_as(null);
  assert v ->> 'status' = 'rejected', 'recusado';
  -- Mesmo código: não revela a recusa.
  assert public._t_erro(v_r, format('select public.request_join_challenge(%L)', v_old)) = 'desafio_codigo_invalido',
    'recusado com o mesmo código';
  assert public._t_erro(v_r, format('select public.request_join_challenge(%L)', lower(v_old))) = 'desafio_codigo_invalido',
    'recusado com o mesmo código em minúsculas';

  -- Dono gira o código: o antigo morre na hora.
  perform public._t_as(v_d::text);
  v_new := public.rotate_invite_code(v_ch);
  perform public._t_as(null);
  assert v_new ~ '^[A-HJ-NP-Z2-9]{8}$' and v_new <> v_old, 'código novo diferente';
  assert (select invite_code from public.challenges where id = v_ch) = v_new, 'código gravado';
  assert public._t_erro(v_b, format('select public.request_join_challenge(%L)', v_old)) = 'desafio_codigo_invalido',
    'código antigo parou de funcionar';
  assert public._t_erro(v_b, format('select public.challenge_preview(%L)', v_old)) = 'desafio_codigo_invalido',
    'preview com código antigo';

  -- Recusado volta com código diferente.
  perform public._t_as(v_r::text);
  v := public.request_join_challenge(v_new);
  perform public._t_as(null);
  assert v ->> 'status' = 'pending', 'recusado volta com código novo';
  assert (select requested_code = v_new and decided_at is null from public.challenge_members where challenge_id = v_ch and user_id = v_r),
    'pedido novo regrava o código e limpa a decisão';

  -- Banimento: B entra, é banido e fica recusado mesmo com código novo.
  perform public._t_as(v_b::text);
  perform public.request_join_challenge(v_new);
  perform public._t_as(v_d::text);
  perform public.decide_join_request(v_ch, v_b, true);
  perform public.ban_member(v_ch, v_b);
  v_new2 := public.rotate_invite_code(v_ch);
  perform public._t_as(null);
  assert (select status from public.challenge_members where challenge_id = v_ch and user_id = v_b) = 'banned', 'banido';
  assert public._t_err(v_b, format('select public.request_join_challenge(%L)', v_new2)) = 'desafio_pedido_recusado',
    'banido recusado mesmo com código novo';
  assert public._t_err(v_b, format('select public.challenge_detail(%L)', v_ch)) = 'desafio_nao_encontrado', 'banido não lê';
  assert public._t_err(v_d, format('select public.ban_member(%L, %L)', v_ch, v_d)) = 'desafio_nao_encontrado', 'não bane o dono';
  assert public._t_err(v_d, format('select public.remove_member(%L, %L)', v_ch, v_d)) = 'desafio_nao_encontrado', 'não remove o dono';
  perform public._t_as(v_d::text);
  assert (select count(*) from public.list_banned_members(v_ch) where user_id = v_b) = 1, 'banido na lista do dono';
  assert (select count(*) from public.list_challenge_members(v_ch) where user_id = v_b) = 0, 'banido fora dos ativos';
  perform public.unban_member(v_ch, v_b);
  perform public._t_as(null);
  assert (select status from public.challenge_members where challenge_id = v_ch and user_id = v_b) = 'removed', 'desbanido vira removed';
  perform public._t_as(v_b::text);
  v := public.request_join_challenge(v_new2);
  perform public._t_as(null);
  assert v ->> 'status' = 'pending', 'desbanido pode pedir de novo';
  perform public._t_set('code1', v_new2);
  raise notice 'OK 7: rotate, recusado, banido';
end $$;

-- ---------------------------------------------------------------------
-- 8. Remover, sair, dono não sai
-- ---------------------------------------------------------------------
do $$
declare
  v_d uuid := public._t_u(1);
  v_m uuid := public._t_u(2);
  v_b uuid := public._t_u(4);
  v_ch uuid := public._t_get('ch1')::uuid;
  v_code text := public._t_get('code1');
  v jsonb;
begin
  assert public._t_err(v_d, format('select public.leave_challenge(%L)', v_ch)) = 'desafio_dono_nao_sai', 'dono não sai';

  -- Dono remove M (ativo): M perde o acesso e pode voltar com novo pedido.
  perform public._t_as(v_d::text);
  perform public.remove_member(v_ch, v_m);
  perform public._t_as(null);
  assert (select status from public.challenge_members where challenge_id = v_ch and user_id = v_m) = 'removed', 'removido';
  assert public._t_err(v_m, format('select public.challenge_detail(%L)', v_ch)) = 'desafio_nao_encontrado', 'removido não lê';
  perform public._t_as(v_m::text);
  v := public.request_join_challenge(v_code);
  perform public._t_as(null);
  assert v ->> 'status' = 'pending', 'removido pode pedir de novo';
  assert public._t_err(v_d, format('select public.remove_member(%L, %L)', v_ch, v_m)) = 'desafio_nao_encontrado', 'remover quem está pendente: não se aplica';

  -- Aprovado de novo: decided_at renovado (base do "lança a partir de hoje").
  perform public._t_as(v_d::text);
  perform public.decide_join_request(v_ch, v_m, true);
  perform public._t_as(null);

  -- Sair.
  perform public._t_as(v_m::text);
  perform public.leave_challenge(v_ch);
  perform public._t_as(null);
  assert (select status from public.challenge_members where challenge_id = v_ch and user_id = v_m) = 'left', 'saiu';
  assert public._t_err(v_m, format('select public.leave_challenge(%L)', v_ch)) = 'desafio_nao_encontrado', 'sair de novo';
  assert public._t_err(v_m, format('select public.leave_challenge(%L)', gen_random_uuid())) = 'desafio_nao_encontrado', 'sair de desafio inexistente';

  -- B (pendente) cancela o pedido saindo.
  perform public._t_as(v_b::text);
  perform public.leave_challenge(v_ch);
  perform public._t_as(null);
  assert (select status from public.challenge_members where challenge_id = v_ch and user_id = v_b) = 'left', 'pendente que sai';
  raise notice 'OK 8: remover, sair';
end $$;

-- ---------------------------------------------------------------------
-- 9. Lotado (40) e 41º pedido
-- ---------------------------------------------------------------------
do $$
declare
  v_a uuid := public._t_u(6);
  v_ch uuid := public._t_get('chL')::uuid;
  v_code text := public._t_get('codeL');
  v_msg text;
  v jsonb;
begin
  -- A (dono) + 39 fakes = 40 ativos.
  insert into public.challenge_members (challenge_id, user_id, role, status, decided_at)
  select v_ch, public._t_u(100 + i), 'member', 'active', now() from generate_series(1, 39) i;

  perform public._t_as(public._t_u(12)::text);
  assert (public.challenge_preview(v_code) ->> 'lotado')::boolean, 'preview marca lotado';
  assert (public.challenge_preview(v_code) ->> 'members_count')::int = 40, '40 membros';
  perform public._t_as(null);
  v_msg := public._t_err(public._t_u(12), format('select public.request_join_challenge(%L)', v_code));
  assert v_msg = 'desafio_lotado', format('41º pedido: %s', v_msg);

  -- Pedido pendente que já existia: aprovar o 41º é recusado.
  insert into public.challenge_members (challenge_id, user_id, role, status, requested_code)
  values (v_ch, public._t_u(16), 'member', 'pending', v_code);
  v_msg := public._t_err(v_a, format('select public.decide_join_request(%L, %L, true)', v_ch, public._t_u(16)));
  assert v_msg = 'desafio_lotado', format('aprovar o 41º: %s', v_msg);
  -- Recusar continua permitido.
  perform public._t_as(v_a::text);
  v := public.decide_join_request(v_ch, public._t_u(16), false);
  perform public._t_as(null);
  assert v ->> 'status' = 'rejected', 'recusar com lotado';
  raise notice 'OK 9: lotado';
end $$;

-- ---------------------------------------------------------------------
-- 10. Plano: trial Pro não passa; quem cai de plano continua mas não entra em novo; encerrado não conta
-- ---------------------------------------------------------------------
do $$
declare
  v_t uuid := public._t_u(7);
  v_f uuid := public._t_u(13);
  v_e uuid := public._t_u(14);
  v jsonb;
  v_msg text;
  v_c2 text;
begin
  -- Trial de servidor é Pro: 1 desafio, o segundo pede upgrade.
  perform public._t_as(v_t::text);
  perform public.create_challenge(public._t_p('{"name":"Trial onda1"}'));
  perform public._t_as(null);
  v_msg := public._t_err(v_t, format('select public.create_challenge(%L::jsonb)', public._t_p('{"name":"Trial 2 onda1"}')));
  assert v_msg = 'needs_upgrade:challenge_multi', format('trial Pro não passa: %s', v_msg);

  -- Premium: cria 2; cai de plano: continua ativo nos dois, mas não cria nem entra em novo.
  perform public._t_as(v_f::text);
  perform public.create_challenge(public._t_p('{"name":"Premium 1 onda1"}'));
  v := public.create_challenge(public._t_p('{"name":"Premium 2 onda1"}'));
  perform public._t_as(null);
  v_c2 := v ->> 'invite_code';
  update public.subscriptions set tier = 'free', status = 'expired', period_end = now() - interval '1 day'
   where user_id = v_f;
  assert (select count(*) from public.challenge_members where user_id = v_f and status = 'active') = 2,
    'cair de plano não tira de desafio';
  perform public._t_as(v_f::text);
  assert (select count(*) from public.my_challenges()) = 2, 'my_challenges continua mostrando os 2';
  perform public._t_as(null);
  assert public._t_state(v_f, format('select public.create_challenge(%L::jsonb)', public._t_p('{"name":"Premium 3 onda1"}'))) = 'PT402',
    'caiu de plano: não cria novo';
  assert public._t_state(v_f, format('select public.request_join_challenge(%L)', public._t_get('codeL'))) = 'PT402',
    'caiu de plano: não entra em novo';

  -- Desafio encerrado não conta no limite (E, free, só tem um encerrado).
  insert into public.challenges (id, owner_id, name, invite_code, starts_on, ends_on, scoring_preset, points_per_entry, daily_points_cap)
  values ('de5af10e-0000-0000-0001-000000000001', v_e, 'Encerrado onda1', 'ENCERRAD', '2020-01-01', '2020-02-01', 'presenca', 10, 20);
  insert into public.challenge_members (challenge_id, user_id, role, status, decided_at)
  values ('de5af10e-0000-0000-0001-000000000001', v_e, 'owner', 'active', now());
  perform public._t_as(v_e::text);
  assert (select estado from public.my_challenges() where challenge_id = 'de5af10e-0000-0000-0001-000000000001') = 'encerrado', 'estado encerrado';
  perform public.create_challenge(public._t_p('{"name":"Depois do encerrado onda1"}'));
  perform public._t_as(null);

  -- Pedir entrada em desafio encerrado: recusa (V é free sem participações).
  v_msg := public._t_err(public._t_u(12), $q$select public.request_join_challenge('ENCERRAD')$q$);
  assert v_msg = 'desafio_encerrado', format('encerrado: %s', v_msg);
  assert public._t_err(v_e, format('select public.update_challenge(%L, %L::jsonb)', 'de5af10e-0000-0000-0001-000000000001', '{"name":"Novo nome onda1"}')) = 'desafio_encerrado',
    'não edita encerrado';
  raise notice 'OK 10: plano (trial Pro, queda de plano, encerrado)';
end $$;

-- ---------------------------------------------------------------------
-- 11. 10 tentativas por hora
-- ---------------------------------------------------------------------
do $$
declare
  v_w uuid := public._t_u(11);
  v_code text := public._t_get('code1');
  i int;
begin
  -- Tentativas antigas (> 1 h) não contam.
  insert into public.challenge_join_attempts (user_id, attempted_at)
  select v_w, now() - interval '2 hours' from generate_series(1, 20);
  insert into public.challenge_join_attempts (user_id, attempted_at)
  select v_w, now() - interval '5 minutes' from generate_series(1, 9);

  perform public._t_as(v_w::text);
  perform public.challenge_preview(v_code); -- 10ª tentativa: ainda passa e fica registrada
  perform public._t_as(null);
  assert (select count(*) from public.challenge_join_attempts where user_id = v_w and attempted_at > now() - interval '1 hour') = 10,
    'preview válido registra a tentativa';
  assert public._t_erro(v_w, format('select public.challenge_preview(%L)', v_code)) = 'desafio_muitas_tentativas', '11ª tentativa no preview';
  assert public._t_erro(v_w, format('select public.request_join_challenge(%L)', v_code)) = 'desafio_muitas_tentativas', 'pedido também respeita o limite';

  -- Correção DS-09: os códigos INVÁLIDOS também contam (a tentativa fica gravada porque a função
  -- retorna {erro} em vez de dar raise). X: 5 previews + 5 pedidos inválidos, sem tentativa antiga.
  -- (X já entrou em desafios_liberados no seed: a FK é com auth.users e só passa em replica.)
  insert into public.challenge_terms_acceptances (user_id, version) values (public._t_u(17), 'v1')
    on conflict (user_id) do nothing;
  delete from public.challenge_join_attempts where user_id = public._t_u(17);
  for i in 1..5 loop
    assert public._t_erro(public._t_u(17), $q$select public.challenge_preview('ABCDEFGH')$q$) = 'desafio_codigo_invalido',
      format('preview inválido %s', i);
    assert public._t_erro(public._t_u(17), $q$select public.request_join_challenge('ABCDEFGH')$q$) = 'desafio_codigo_invalido',
      format('pedido inválido %s', i);
  end loop;
  assert (select count(*) from public.challenge_join_attempts where user_id = public._t_u(17)) = 10,
    'as 10 tentativas inválidas ficaram gravadas';
  assert public._t_erro(public._t_u(17), format('select public.challenge_preview(%L)', v_code)) = 'desafio_muitas_tentativas',
    '11ª chamada (código até válido) devolve desafio_muitas_tentativas';
  assert public._t_erro(public._t_u(17), $q$select public.request_join_challenge('ABCDEFGH')$q$) = 'desafio_muitas_tentativas',
    'pedido na 11ª também devolve desafio_muitas_tentativas';
  raise notice 'OK 11: limite de tentativas';
end $$;

-- ---------------------------------------------------------------------
-- 12. update_challenge por estado
-- ---------------------------------------------------------------------
do $$
declare
  v_d uuid := public._t_u(1);
  v_a uuid := public._t_u(6);
  v_ch uuid := public._t_get('ch1')::uuid;
  v_p uuid := public._t_get('chP')::uuid;
  v_ends date;
  v_msg text;
begin
  -- Em andamento: nome, descrição, capa e estender o fim.
  perform public._t_as(v_d::text);
  perform public.update_challenge(v_ch, '{"name":"  Novo nome onda1 ","description":"outra","cover_preset":"violeta"}');
  perform public._t_as(null);
  assert (select name = 'Novo nome onda1' and description = 'outra' and cover_preset = 'violeta'
            from public.challenges where id = v_ch), 'edita nome, descrição e capa';

  select ends_on into v_ends from public.challenges where id = v_ch;
  perform public._t_as(v_d::text);
  perform public.update_challenge(v_ch, jsonb_build_object('ends_on', v_ends + 10));
  perform public._t_as(null);
  assert (select ends_on from public.challenges where id = v_ch) = v_ends + 10, 'estende o fim';
  assert public._t_err(v_d, format('select public.update_challenge(%L, %L::jsonb)', v_ch, jsonb_build_object('ends_on', v_ends))) = 'desafio_datas_invalidas',
    'não encurta o fim depois de começar';
  assert public._t_err(v_d, format('select public.update_challenge(%L, %L::jsonb)', v_ch, jsonb_build_object('ends_on', public._t_hoje() + 366))) = 'desafio_datas_invalidas',
    'fim além de início + 365';
  assert public._t_err(v_d, format('select public.update_challenge(%L, %L::jsonb)', v_ch, '{"scoring_preset":"minutos"}')) = 'desafio_regras_travadas',
    'pontuação travada depois de começar';
  assert public._t_err(v_d, format('select public.update_challenge(%L, %L::jsonb)', v_ch, '{"daily_points_cap":50}')) = 'desafio_regras_travadas', 'teto travado';
  assert public._t_err(v_d, format('select public.update_challenge(%L, %L::jsonb)', v_ch, '{"allow_other":false}')) = 'desafio_regras_travadas', 'allow_other travado';
  assert public._t_err(v_d, format('select public.update_challenge(%L, %L::jsonb)', v_ch, '{"name":"ab"}')) = 'desafio_nome_invalido', 'nome inválido na edição';
  assert public._t_err(v_d, format('select public.update_challenge(%L, %L::jsonb)', v_ch, '{"cover_preset":"x"}')) = 'desafio_config_invalida', 'capa inválida na edição';
  assert (select scoring_preset from public.challenges where id = v_ch) = 'presenca', 'regras intactas';
  assert public._t_err(public._t_u(3), format('select public.update_challenge(%L, %L::jsonb)', v_ch, '{"name":"Hack onda1"}')) = 'desafio_nao_encontrado',
    'não membro não edita (nem sabe que existe)';

  -- Futuro: tudo editável, inclusive trocar de Personalizado para modo pronto.
  perform public._t_as(v_a::text);
  perform public.update_challenge(v_p, '{"scoring_preset":"minutos","backlog_days":0,"allow_other":false}');
  perform public._t_as(null);
  assert (select scoring_preset = 'minutos' and points_per_time = 10 and time_step_min = 10 and daily_points_cap = 120
                 and points_per_entry = 0 and backlog_days = 0 and not allow_other
            from public.challenges where id = v_p), 'futuro: troca para minutos';
  assert (select count(*) from public.challenge_activity_rules where challenge_id = v_p) = 0, 'regras por atividade limpas';

  -- Volta ao Personalizado: inválido sem forma ligada; válido com nova regra.
  v_msg := public._t_err(v_a, format('select public.update_challenge(%L, %L::jsonb)', v_p, '{"scoring_preset":"personalizado","points_per_time":0,"daily_points_cap":50}'));
  assert v_msg = 'desafio_pontuacao_invalida', format('personalizado sem forma na edição: %s', v_msg);
  perform public._t_as(v_a::text);
  perform public.update_challenge(v_p, '{"scoring_preset":"personalizado","points_per_time":0,"time_step_min":null,"points_per_entry":7,"daily_points_cap":40,
    "activity_rules":[{"activity_key":"yoga","points":9}]}');
  perform public._t_as(null);
  assert (select points_per_entry = 7 and points_per_time = 0 and time_step_min is null and daily_points_cap = 40
            from public.challenges where id = v_p), 'futuro: personalizado novo';
  assert (select count(*) from public.challenge_activity_rules where challenge_id = v_p and activity_key = 'yoga' and points = 9) = 1,
    'regra por atividade nova';

  -- Mudar o início no futuro: valida janela.
  assert public._t_err(v_a, format('select public.update_challenge(%L, %L::jsonb)', v_p, jsonb_build_object('starts_on', public._t_hoje() - 1))) = 'desafio_datas_invalidas',
    'início no passado na edição';
  perform public._t_as(v_a::text);
  perform public.update_challenge(v_p, jsonb_build_object('starts_on', public._t_hoje() + 5, 'ends_on', public._t_hoje() + 20));
  perform public._t_as(null);
  assert (select starts_on = public._t_hoje() + 5 and ends_on = public._t_hoje() + 20 from public.challenges where id = v_p), 'muda o período no futuro';
  raise notice 'OK 12: update_challenge';
end $$;

-- ---------------------------------------------------------------------
-- 13. delete_challenge e cascata da exclusão de conta (DS-18)
-- ---------------------------------------------------------------------
do $$
declare
  v_a uuid := public._t_u(6);
  v_k uuid := public._t_u(15);
  v_p uuid := public._t_get('chP')::uuid;
  v_ch1 uuid := public._t_get('ch1')::uuid;
  v jsonb;
  v_kch uuid;
begin
  -- Excluir apaga tudo (regras, membros).
  assert public._t_err(public._t_u(2), format('select public.delete_challenge(%L)', v_p)) = 'desafio_nao_encontrado', 'não membro não exclui';
  perform public._t_as(v_a::text);
  perform public.delete_challenge(v_p);
  perform public._t_as(null);
  assert not exists (select 1 from public.challenges where id = v_p), 'desafio excluído';
  assert not exists (select 1 from public.challenge_members where challenge_id = v_p), 'membros em cascata';
  assert not exists (select 1 from public.challenge_activity_rules where challenge_id = v_p), 'regras em cascata';

  -- K cria um desafio com lançamento, e participa do desafio de D.
  perform public._t_as(v_k::text);
  v := public.create_challenge(public._t_p('{"name":"K onda1"}'));
  perform public._t_as(null);
  v_kch := (v ->> 'id')::uuid;
  insert into public.challenge_entries (challenge_id, user_id, activity_key, occurred_at, local_day, duration_min)
  values (v_kch, v_k, 'corrida', now(), public._t_hoje(), 20);
  insert into public.challenge_members (challenge_id, user_id, role, status, decided_at)
  values (v_ch1, v_k, 'member', 'active', now());
  insert into public.challenge_entries (challenge_id, user_id, activity_key, occurred_at, local_day, duration_min)
  values (v_ch1, v_k, 'corrida', now(), public._t_hoje(), 20);

  -- Exclusão de conta: auth.users → profiles (cascata) → tudo dos Desafios.
  delete from public.profiles where id = v_k;
  assert not exists (select 1 from public.challenges where owner_id = v_k), 'desafios do usuário somem';
  assert not exists (select 1 from public.challenge_members where user_id = v_k), 'participações somem';
  assert not exists (select 1 from public.challenge_entries where user_id = v_k), 'lançamentos somem';
  assert not exists (select 1 from public.challenge_entries where challenge_id = v_kch), 'lançamentos do desafio apagado somem';
  assert exists (select 1 from public.challenges where id = v_ch1), 'desafio dos outros continua';
  raise notice 'OK 13: exclusão e cascata de conta';
end $$;

-- ---------------------------------------------------------------------
-- 14. admin_list_challenges (DS-17)
-- ---------------------------------------------------------------------
do $$
declare
  v_ch uuid := public._t_get('ch1')::uuid;
  v_msg text;
  r record;
begin
  -- Lançamento recente e antigo (só o recente conta nos últimos 7 dias).
  insert into public.challenge_entries (challenge_id, user_id, activity_key, occurred_at, local_day, duration_min, created_at)
  values (v_ch, public._t_u(1), 'musculacao', now(), public._t_hoje(), 25, now() - interval '1 day'),
         (v_ch, public._t_u(1), 'musculacao', now(), public._t_hoje(), 25, now() - interval '10 days');

  v_msg := public._t_err(public._t_u(1), 'select * from public.admin_list_challenges()');
  assert v_msg = 'forbidden', format('não admin: %s', v_msg);
  assert public._t_err(null, 'select * from public.admin_list_challenges()') = 'forbidden', 'anônimo';

  perform public._t_as(public._t_u(9)::text);
  select * into r from public.admin_list_challenges() where challenge_id = v_ch;
  perform public._t_as(null);
  assert r.name = 'Novo nome onda1' and r.owner_id = public._t_u(1) and r.owner_name = 'D dono onda1'
         and r.estado = 'andamento', format('admin: dados do desafio: %s', r);
  -- D (dono) + B e M já saíram/removidos; R pendente. Ativos = D (1); pendentes = R (1).
  assert r.active_members = 1 and r.pending_requests = 1, format('admin: contagens: ativos %s pendentes %s', r.active_members, r.pending_requests);
  assert r.entries_last_7d = 2, format('admin: lançamentos em 7 dias (o de 2 dias atrás + o do último dia): %s', r.entries_last_7d);
  raise notice 'OK 14: admin_list_challenges';
end $$;

-- ---------------------------------------------------------------------
-- 15. Ajustes do teste (T15): membro/pendente/banido antes do plano, preview com pontuação,
--     my_challenges com top_members
-- ---------------------------------------------------------------------
do $$
declare
  v_d uuid := public._t_u(1);
  v_w uuid := public._t_u(11);
  v_v uuid := public._t_u(12);
  v_x uuid := 'de5af10e-0000-0000-0015-000000000001';
  v_y uuid := 'de5af10e-0000-0000-0015-000000000002';
  v_z uuid := 'de5af10e-0000-0000-0015-000000000003';
  v jsonb;
  v_msg text;
  r record;
begin
  -- X: Personalizado em andamento (por lançamento 10, por tempo 5/10 min, teto 50, corrida 20).
  -- Y: futuro. Z: onde V está banido.
  insert into public.challenges (id, owner_id, name, invite_code, starts_on, ends_on, scoring_preset,
    points_per_entry, points_per_time, time_step_min, daily_points_cap) values
    (v_x, v_d, 'Personalizado X onda1', 'TESTEHAK', public._t_hoje() - 2, public._t_hoje() + 20, 'personalizado', 10, 5, 10, 50),
    (v_y, v_d, 'Futuro Y onda1', 'TESTEJAK', public._t_hoje() + 5, public._t_hoje() + 25, 'presenca', 10, 0, null, 20),
    (v_z, v_d, 'Banido Z onda1', 'TESTEMAK', public._t_hoje() - 2, public._t_hoje() + 20, 'presenca', 10, 0, null, 20);
  insert into public.challenge_activity_rules (challenge_id, activity_key, points) values (v_x, 'corrida', 20);
  insert into public.challenge_members (challenge_id, user_id, role, status, decided_at) values
    (v_x, v_d, 'owner', 'active', now()), (v_y, v_d, 'owner', 'active', now()), (v_z, v_d, 'owner', 'active', now()),
    (v_x, v_w, 'member', 'active', now()),
    (v_x, public._t_u(101), 'member', 'active', now()), (v_x, public._t_u(102), 'member', 'active', now()),
    (v_x, v_v, 'member', 'pending', null), (v_z, v_v, 'member', 'banned', now());
  insert into public.challenge_entries (challenge_id, user_id, activity_key, occurred_at, local_day, duration_min, points_raw) values
    (v_x, v_w, 'corrida', now(), public._t_hoje(), 30, 30),
    (v_x, v_d, 'corrida', now(), public._t_hoje(), 30, 10);
  -- T27: como na produção, o que está no formato antigo é migrado antes de ler o ranking.
  perform public._desafio_migrar_lancamentos_v2();

  -- (1) V é free e tem 1 pedido pendente (X): repetir o pedido → desafio_ja_participa, não o paywall.
  v_msg := public._t_err(v_v, $q$select public.request_join_challenge('TESTEHAK')$q$);
  assert v_msg = 'desafio_ja_participa', format('pendente repetindo: %s', v_msg);
  -- Banido em Z, mesmo free e com outro pedido: desafio_pedido_recusado, não o paywall.
  v_msg := public._t_err(v_v, $q$select public.request_join_challenge('TESTEMAK')$q$);
  assert v_msg = 'desafio_pedido_recusado', format('banido: %s', v_msg);
  -- Quem entraria num desafio novo continua barrado pelo plano.
  v_msg := public._t_err(v_v, $q$select public.request_join_challenge('TESTEJAK')$q$);
  assert v_msg = 'needs_upgrade:challenge_multi', format('desafio novo: %s', v_msg);
  assert public._t_state(v_v, $q$select public.request_join_challenge('TESTEJAK')$q$) = 'PT402', 'errcode PT402';
  -- Dono (free) pedindo o próprio desafio: ja_participa.
  v_msg := public._t_err(v_d, $q$select public.request_join_challenge('TESTEHAK')$q$);
  assert v_msg = 'desafio_ja_participa', format('dono: %s', v_msg);

  -- (2) Preview do Personalizado: formas ligadas, teto e regras por atividade.
  perform public._t_as(v_v::text);
  v := public.challenge_preview('TESTEHAK');
  perform public._t_as(null);
  assert v ->> 'my_status' = 'pending' and v #>> '{scoring,scoring_preset}' = 'personalizado'
         and (v #>> '{scoring,points_per_entry}')::int = 10 and (v #>> '{scoring,points_per_time}')::int = 5
         and (v #>> '{scoring,time_step_min}')::int = 10 and (v #>> '{scoring,daily_points_cap}')::int = 50
         and (v #>> '{scoring,points_per_km}')::int = 0 and (v #>> '{scoring,points_per_100kcal}')::int = 0,
    format('preview personalizado: %s', v -> 'scoring');
  assert jsonb_array_length(v #> '{scoring,activity_rules}') = 1
         and v #>> '{scoring,activity_rules,0,activity_key}' = 'corrida'
         and (v #>> '{scoring,activity_rules,0,points}')::int = 20
         and v #>> '{scoring,activity_rules,0,label}' is not null, format('preview: regras: %s', v #> '{scoring,activity_rules}');

  -- (3) my_challenges.top_members: andamento = topo de hoje com pontos > 0 (W 30, D 10).
  perform public._t_as(v_d::text);
  select * into r from public.my_challenges() where challenge_id = v_x;
  assert r.members_count = 4 and r.my_rank = 2, format('X do dono: %s', r);
  -- Só quem tem pontos > 0 entra (101 e 102 têm 0 e ficam de fora); cada item traz `points`.
  assert jsonb_array_length(r.top_members) = 2, format('só com pontos: %s', r.top_members);
  assert (r.top_members #>> '{0,user_id}')::uuid = v_w and (r.top_members #>> '{1,user_id}')::uuid = v_d
         and (r.top_members #>> '{0,points}')::int = 30 and (r.top_members #>> '{1,points}')::int = 10,
    format('ordem e pontos do topo: %s', r.top_members);
  assert r.top_members #>> '{0,full_name}' = 'W tentativas onda1' and (r.top_members -> 0) ? 'avatar_url',
    format('campos do topo: %s', r.top_members -> 0);
  -- Futuro: sem ranking, lista vazia.
  select * into r from public.my_challenges() where challenge_id = v_y;
  assert r.estado = 'futuro' and r.my_rank is null and r.top_members = '[]'::jsonb, format('futuro: %s', r);
  perform public._t_as(v_v::text);
  select * into r from public.my_challenges() where challenge_id = v_x;
  assert r.my_status = 'pending' and r.my_rank is null and r.top_members = '[]'::jsonb, format('pendente: %s', r);
  perform public._t_as(null);
  raise notice 'OK 15: ajustes do teste (T15)';
end $$;

do $$ begin raise notice 'DESAFIOS_FASE1: ALL PASS'; end $$;

rollback;
