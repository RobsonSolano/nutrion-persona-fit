-- =====================================================================
-- Teste das funções admin do pedido de inclusão no catálogo — 2026-12-29
-- Spec: .specs/features/2026-12-29-importar-treino-pdf (CA-04 a CA-07)
--
-- Transacional + ROLLBACK: não polui o banco. Rodar contra o LOCAL, depois
-- das migrations 20261229120000 e 20261229130000:
--   docker exec -i supabase_db_nutrion psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < supabase/tests/exercicio_pedido_admin.test.sql
-- Saída esperada ao final: NOTICE "EXERCICIO_PEDIDO_ADMIN: ALL PASS".
--
-- Os dados têm o sufixo "onda2"; nada depende de o banco estar vazio.
-- =====================================================================
begin;
set local session_replication_role = replica;

-- Mensagem do erro que o comando levanta (null se não levantar).
create function public._t_err(p_sql text)
returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end;
$$;

create function public._t_as(p_uid text)
returns void language sql as $$
  select set_config('request.jwt.claims',
    case when p_uid is null then '' else
      format('{"sub":"%s","role":"authenticated"}', p_uid) end, true);
$$;

-- a0 = admin (sem perfil). a1 = professora. a2 = aluno.
insert into auth.users (id, email) values
  ('a0a0a0a0-0000-0000-0000-000000000000', 'admin-onda2@teste.local'),
  ('a0a0a0a0-0000-0000-0000-000000000001', 'professora-onda2@teste.local'),
  ('a0a0a0a0-0000-0000-0000-000000000002', 'aluno-onda2@teste.local');
insert into public.admin_users (id, full_name) values
  ('a0a0a0a0-0000-0000-0000-000000000000', 'Admin onda2');
insert into public.profiles (id, role, user_number, full_name) values
  ('a0a0a0a0-0000-0000-0000-000000000001', 'professor', 992901, 'Professora onda2'),
  ('a0a0a0a0-0000-0000-0000-000000000002', 'aluno', 992902, 'Aluno onda2');
insert into public.coaches (id) values ('a0a0a0a0-0000-0000-0000-000000000001');

-- Catálogo global: g1..g3 visíveis, g4 oculto.
insert into public.exercises (id, group_id, name, equipment, modality, owner_id, visibility, archived_at)
select v.id::uuid, (select id from public.exercise_groups where slug = v.slug),
       v.name, 'máquina', 'musculacao', null, 'publico', v.archived::timestamptz
  from (values
    ('a0a0a0a0-1000-0000-0000-000000000001', 'legs',  'Cadeira extensora onda2', null),
    ('a0a0a0a0-1000-0000-0000-000000000002', 'legs',  'Elevação pélvica onda2', null),
    ('a0a0a0a0-1000-0000-0000-000000000003', 'back',  'Remada cavalinho onda2', null),
    ('a0a0a0a0-1000-0000-0000-000000000004', 'chest', 'Crucifixo declinado onda2', '2026-01-01')
  ) as v(id, slug, name, archived);

-- Pedidos (p1..p6), legados (l1, l2), um recusado (r1) e um particular (s1).
-- Em modo replica a trigger do pedido não mexe no estado montado aqui.
insert into public.exercises (
  id, group_id, name, equipment, modality, owner_id, created_by, visibility,
  requires_lower_limbs, public_request_status, public_requested_at, created_at)
select ('a0a0a0a0-2000-0000-0000-0000000000' || v.suf)::uuid,
       (select id from public.exercise_groups where slug = v.slug),
       v.name, 'halteres', 'musculacao',
       'a0a0a0a0-0000-0000-0000-000000000001',
       case when v.status = 'pendente' then 'a0a0a0a0-0000-0000-0000-000000000001'::uuid end,
       v.visibility, v.lower_limbs, v.status, v.requested::timestamptz, v.created::timestamptz
  from (values
    -- p1: pedido mais antigo; será aprovado.
    ('01', 'legs',  'Cadeira extensora uni onda2', 'exclusivo', true,  'pendente', '2026-02-01', '2026-02-01'),
    -- p2: mais novo; sem classificação e, depois, mesmo nome de um global.
    ('02', 'legs',  'Elevação pélvica onda2',      'exclusivo', null,  'pendente', '2026-02-03', '2026-01-01'),
    -- p3: meio; será juntado.
    ('03', 'back',  'Remada cavalinho neutra onda2', 'exclusivo', false, 'pendente', '2026-02-02', '2026-02-02'),
    -- p4: será recusado.
    ('04', 'chest', 'Voador invertido onda2',      'exclusivo', false, 'pendente', '2026-02-04', '2026-02-04'),
    ('11', 'back',  'Puxada triângulo onda2',      'publico',   false, null, null, '2026-01-10'),
    ('12', 'legs',  'Afundo cruzado onda2',        'publico',   true,  null, null, '2026-01-05'),
    ('21', 'chest', 'Supino pegada curta onda2',   'exclusivo', false, 'recusado', '2026-01-02', '2026-01-02'),
    ('31', 'chest', 'Flexão com pausa onda2',      'exclusivo', false, null, null, '2026-01-03')
  ) as v(suf, slug, name, visibility, lower_limbs, status, requested, created);

-- Uso dos pedidos p1 (2 rotinas, 1 modelo) e p3 (rotina, modelo e registro).
insert into public.workout_routines (id, user_id, name) values
  ('a0a0a0a0-3000-0000-0000-000000000001', 'a0a0a0a0-0000-0000-0000-000000000002', 'Treino A onda2'),
  ('a0a0a0a0-3000-0000-0000-000000000002', 'a0a0a0a0-0000-0000-0000-000000000002', 'Treino B onda2');
insert into public.workout_routine_exercises (routine_id, exercise_id, exercise_name) values
  ('a0a0a0a0-3000-0000-0000-000000000001', 'a0a0a0a0-2000-0000-0000-000000000001', 'Extensora uni (ficha) onda2'),
  ('a0a0a0a0-3000-0000-0000-000000000002', 'a0a0a0a0-2000-0000-0000-000000000001', 'Extensora uni (ficha) onda2'),
  ('a0a0a0a0-3000-0000-0000-000000000001', 'a0a0a0a0-2000-0000-0000-000000000003', 'Cavalinho da prof onda2');
insert into public.workout_templates (id, coach_id, name) values
  ('a0a0a0a0-4000-0000-0000-000000000001', 'a0a0a0a0-0000-0000-0000-000000000001', 'Modelo onda2');
insert into public.workout_template_exercises (template_id, exercise_id, exercise_name) values
  ('a0a0a0a0-4000-0000-0000-000000000001', 'a0a0a0a0-2000-0000-0000-000000000001', 'Extensora uni (ficha) onda2'),
  ('a0a0a0a0-4000-0000-0000-000000000001', 'a0a0a0a0-2000-0000-0000-000000000003', 'Cavalinho da prof onda2');
insert into public.workout_logs (user_id, exercise_id, exercise_name) values
  ('a0a0a0a0-0000-0000-0000-000000000002', 'a0a0a0a0-2000-0000-0000-000000000003', 'Cavalinho da prof onda2');

set local session_replication_role = origin;

do $$
declare
  v_admin text := 'a0a0a0a0-0000-0000-0000-000000000000';
  v_prof uuid := 'a0a0a0a0-0000-0000-0000-000000000001';
  g1 uuid := 'a0a0a0a0-1000-0000-0000-000000000001';
  g2 uuid := 'a0a0a0a0-1000-0000-0000-000000000002';
  g3 uuid := 'a0a0a0a0-1000-0000-0000-000000000003';
  g4 uuid := 'a0a0a0a0-1000-0000-0000-000000000004';
  p1 uuid := 'a0a0a0a0-2000-0000-0000-000000000001';
  p2 uuid := 'a0a0a0a0-2000-0000-0000-000000000002';
  p3 uuid := 'a0a0a0a0-2000-0000-0000-000000000003';
  p4 uuid := 'a0a0a0a0-2000-0000-0000-000000000004';
  l1 uuid := 'a0a0a0a0-2000-0000-0000-000000000011';
  l2 uuid := 'a0a0a0a0-2000-0000-0000-000000000012';
  r1 uuid := 'a0a0a0a0-2000-0000-0000-000000000021';
  s1 uuid := 'a0a0a0a0-2000-0000-0000-000000000031';
  v_call text;
  v_uid text;
  v_before jsonb;
  v_after jsonb;
  v_ids uuid[];
  r record;
  n int;
begin
  -- -------------------------------------------------------------------
  -- 1. Só admin
  -- -------------------------------------------------------------------
  foreach v_uid in array array['', v_prof::text] loop
    perform public._t_as(nullif(v_uid, ''));
    foreach v_call in array array[
      'select * from public.admin_list_exercise_requests()',
      'select public.admin_count_exercise_requests()',
      format('select public.admin_approve_exercise_request(%L)', p1),
      format('select public.admin_reject_exercise_request(%L, %L)', p1, 'não'),
      format('select public.admin_merge_exercise_request(%L, %L)', p1, g1)
    ] loop
      assert public._t_err(v_call) = 'forbidden', 'não admin passou: ' || v_call;
    end loop;
  end loop;
  assert has_function_privilege('authenticated', 'public.admin_list_exercise_requests(text, int, int)', 'execute')
         and has_function_privilege('authenticated', 'public.admin_count_exercise_requests()', 'execute')
         and has_function_privilege('authenticated', 'public.admin_approve_exercise_request(uuid)', 'execute')
         and has_function_privilege('authenticated', 'public.admin_reject_exercise_request(uuid, text)', 'execute')
         and has_function_privilege('authenticated', 'public.admin_merge_exercise_request(uuid, uuid)', 'execute'),
    'authenticated executa as admin_*';
  assert not has_function_privilege('anon', 'public.admin_list_exercise_requests(text, int, int)', 'execute')
         and not has_function_privilege('anon', 'public.admin_count_exercise_requests()', 'execute')
         and not has_function_privilege('anon', 'public.admin_approve_exercise_request(uuid)', 'execute')
         and not has_function_privilege('anon', 'public.admin_reject_exercise_request(uuid, text)', 'execute')
         and not has_function_privilege('anon', 'public.admin_merge_exercise_request(uuid, uuid)', 'execute'),
    'anon não executa';
  assert not has_function_privilege('anon', 'public._exercise_ref_tables()', 'execute')
         and not has_function_privilege('authenticated', 'public._exercise_ref_tables()', 'execute'),
    '_exercise_ref_tables é interna';
  raise notice 'OK 1: só admin';

  perform public._t_as(v_admin);

  -- -------------------------------------------------------------------
  -- 2. Listagem: ordem, uso, parecidos, legado, contador
  -- -------------------------------------------------------------------
  select array_agg(l.id order by l.ordinality) into v_ids
    from public.admin_list_exercise_requests('pendentes', 200, 0) with ordinality as l
   where l.id in (p1, p2, p3, p4, l1, l2, r1, s1);
  assert v_ids = array[p1, p3, p2, p4], 'pendentes do mais antigo ao mais novo: ' || v_ids::text;

  select * into r from public.admin_list_exercise_requests('pendentes', 200, 0) l where l.id = p1;
  assert r.name = 'Cadeira extensora uni onda2' and r.group_slug = 'legs' and r.group_name is not null
         and r.modality = 'musculacao' and r.equipment = 'halteres' and r.requires_lower_limbs
         and r.owner_id = v_prof and r.owner_name = 'Professora onda2' and r.created_by = v_prof
         and r.public_request_status = 'pendente' and r.public_requested_at = '2026-02-01'::timestamptz,
    'colunas do pedido';
  assert r.usage_routines = 2 and r.usage_templates = 1,
    format('uso: %s rotinas, %s modelos', r.usage_routines, r.usage_templates);
  assert jsonb_array_length(r.similar) between 1 and 3
         and r.similar -> 0 ->> 'id' = g1::text
         and r.similar -> 0 ->> 'name' = 'Cadeira extensora onda2'
         and r.similar -> 0 ->> 'group_slug' = 'legs'
         and (r.similar -> 0 ->> 'similarity')::numeric between 0.3 and 1,
    'parecido do global: ' || r.similar::text;
  assert r.total_count >= 4, 'total_count';
  assert not exists (
    select 1 from public.admin_list_exercise_requests('pendentes', 200, 0) l,
                  jsonb_array_elements(l.similar) s
     where (s ->> 'id')::uuid in (g4, p1, p2, p3, p4, l1, l2)),
    'parecidos só do global visível';
  select count(*) into n from public.admin_list_exercise_requests('pendentes', 1, 0);
  assert n = 1, 'limite';

  select array_agg(l.id order by l.ordinality) into v_ids
    from public.admin_list_exercise_requests('legado', 200, 0) with ordinality as l
   where l.id in (p1, p2, p3, p4, l1, l2, r1, s1, g1);
  assert v_ids = array[l2, l1], 'legado por criação: ' || coalesce(v_ids::text, 'vazio');
  assert (select owner_name from public.admin_list_exercise_requests('legado', 200, 0) l where l.id = l1)
         = 'Professora onda2', 'owner_name no legado';
  assert public._t_err($q$select * from public.admin_list_exercise_requests('outro')$q$) = 'invalid_kind'
         and public._t_err($q$select * from public.admin_list_exercise_requests(null)$q$) = 'invalid_kind',
    'kind inválido';

  v_before := public.admin_count_exercise_requests();
  assert (v_before ->> 'pendentes')::int >= 4 and (v_before ->> 'legado')::int >= 2, 'contador';
  raise notice 'OK 2: listagem e contador';

  -- -------------------------------------------------------------------
  -- 3. Aprovar
  -- -------------------------------------------------------------------
  assert public._t_err(format('select public.admin_approve_exercise_request(%L)', gen_random_uuid()))
         = 'exercise_not_found', 'id inexistente';
  foreach v_call in array array[r1::text, s1::text, g1::text] loop
    assert public._t_err(format('select public.admin_approve_exercise_request(%L)', v_call))
           = 'not_a_request', 'nem pendente nem legado: ' || v_call;
  end loop;
  assert public._t_err(format('select public.admin_approve_exercise_request(%L)', p2))
         = 'classifique ''exige membros inferiores'' antes de aprovar', 'sem classificação';
  perform public.admin_upsert_exercise(p2, '{"requires_lower_limbs": true}');
  assert public._t_err(format('select public.admin_approve_exercise_request(%L)', p2))
         = 'Já existe no catálogo — use Juntar', 'nome já no global';
  assert (select owner_id = v_prof and public_request_status = 'pendente'
            from public.exercises where id = p2), 'falha não altera o pedido';

  perform public.admin_approve_exercise_request(p1);
  select * into r from public.exercises where id = p1;
  assert r.owner_id is null and r.visibility = 'publico' and r.created_by = v_prof
         and r.public_request_status = 'aprovado' and r.public_reviewed_at is not null
         and r.public_review_note is null,
    'aprovado na mesma linha';
  assert (select count(*) from public.workout_routine_exercises
           where exercise_id = p1
             and routine_id in ('a0a0a0a0-3000-0000-0000-000000000001',
                                'a0a0a0a0-3000-0000-0000-000000000002')) = 2,
    'rotina do aluno continua apontando';

  -- Legado sem created_by recebe o dono antigo.
  perform public.admin_approve_exercise_request(l1);
  assert (select owner_id is null and created_by = v_prof and public_request_status = 'aprovado'
            from public.exercises where id = l1), 'legado aprovado';
  v_after := public.admin_count_exercise_requests();
  assert (v_after ->> 'pendentes')::int = (v_before ->> 'pendentes')::int - 1
         and (v_after ->> 'legado')::int = (v_before ->> 'legado')::int - 1,
    'contador desce';
  raise notice 'OK 3: aprovar';

  -- -------------------------------------------------------------------
  -- 4. Recusar
  -- -------------------------------------------------------------------
  foreach v_call in array array[
    format('select public.admin_reject_exercise_request(%L, null)', p4),
    format('select public.admin_reject_exercise_request(%L, %L)', p4, E'   \n '),
    format('select public.admin_reject_exercise_request(%L, %L)', p4, repeat('x', 201))
  ] loop
    assert public._t_err(v_call) = 'Informe o motivo da recusa (até 200 caracteres)', 'motivo: ' || v_call;
  end loop;
  assert public._t_err(format('select public.admin_reject_exercise_request(%L, %L)', gen_random_uuid(), 'x'))
         = 'exercise_not_found', 'recusar inexistente';
  assert public._t_err(format('select public.admin_reject_exercise_request(%L, %L)', l2, 'x'))
         = 'not_a_request', 'legado não se recusa';
  assert public._t_err(format('select public.admin_reject_exercise_request(%L, %L)', p1, 'x'))
         = 'not_a_request', 'aprovado não se recusa';

  perform public.admin_reject_exercise_request(p4, '  ' || repeat('m', 200) || '  ');
  select * into r from public.exercises where id = p4;
  assert r.public_request_status = 'recusado' and r.visibility = 'exclusivo' and r.owner_id = v_prof
         and r.public_review_note = repeat('m', 200) and r.public_reviewed_at is not null,
    'recusado continua particular';
  raise notice 'OK 4: recusar';

  -- -------------------------------------------------------------------
  -- 5. Juntar
  -- -------------------------------------------------------------------
  assert public._t_err(format('select public.admin_merge_exercise_request(%L, %L)', gen_random_uuid(), g3))
         = 'exercise_not_found', 'pedido inexistente';
  assert public._t_err(format('select public.admin_merge_exercise_request(%L, %L)', g2, g3))
         = 'not_a_request', 'global não é pedido';
  foreach v_call in array array[l2::text, p3::text, g4::text, gen_random_uuid()::text] loop
    assert public._t_err(format('select public.admin_merge_exercise_request(%L, %L)', p3, v_call))
           = 'O destino precisa ser do catálogo global e não pode estar oculto', 'destino: ' || v_call;
  end loop;
  assert public._t_err(format('select public.admin_merge_exercise_request(%L, null)', p3))
         = 'O destino precisa ser do catálogo global e não pode estar oculto', 'destino nulo';

  perform public.admin_merge_exercise_request(p3, g3);
  assert not exists (select 1 from public.exercises where id = p3), 'pedido apagado';
  assert (select count(*) from public.workout_routine_exercises
           where exercise_id = g3 and exercise_name = 'Cavalinho da prof onda2') = 1, 'rotina repontada';
  assert (select count(*) from public.workout_template_exercises
           where exercise_id = g3 and exercise_name = 'Cavalinho da prof onda2') = 1, 'modelo repontado';
  assert (select count(*) from public.workout_logs
           where exercise_id = g3 and exercise_name = 'Cavalinho da prof onda2') = 1, 'registro repontado';

  -- Legado também pode ser juntado.
  perform public.admin_merge_exercise_request(l2, g1);
  assert not exists (select 1 from public.exercises where id = l2), 'legado juntado';
  raise notice 'OK 5: juntar';

  perform public._t_as(null);

  -- -------------------------------------------------------------------
  -- 6. A lista de tabelas repontadas é igual às FKs de exercises(id)
  -- -------------------------------------------------------------------
  assert array(select conrelid::regclass::text from pg_constraint
                where contype = 'f' and confrelid = 'public.exercises'::regclass order by 1)
         = array(select t from unnest(public._exercise_ref_tables()) as t order by 1),
    'FK nova para exercises(id): inclua a tabela em _exercise_ref_tables()';
  raise notice 'OK 6: tabelas repontadas';

  raise notice 'EXERCICIO_PEDIDO_ADMIN: ALL PASS';
end;
$$;

rollback;
