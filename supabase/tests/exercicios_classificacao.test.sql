-- =====================================================================
-- Teste da classificação de exercícios + funções admin do painel — 2026-12-03
-- Spec: .specs/features/2026-12-03-gestao-exercicios/spec.md
--
-- Transacional + ROLLBACK: não polui o banco. Rodar contra o LOCAL:
--   supabase start
--   docker exec -i supabase_db_nutrion psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < supabase/tests/exercicios_classificacao.test.sql
-- Saída esperada ao final: NOTICE "EXERCICIOS_CLASSIFICACAO: ALL PASS".
--
-- Os exercícios do teste têm "teste-zz" no nome: a busca da lista isola eles
-- do catálogo seed.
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

-- e0 = admin (sem perfil). e1 = professor. e2 = professor sem exercício.
insert into auth.users (id, email) values
  ('eeeeeeee-0000-0000-0000-000000000000', 'admin@exerc-teste.local'),
  ('eeeeeeee-0000-0000-0000-000000000001', 'prof@exerc-teste.local'),
  ('eeeeeeee-0000-0000-0000-000000000002', 'prof2@exerc-teste.local');
insert into public.admin_users (id, full_name) values
  ('eeeeeeee-0000-0000-0000-000000000000', 'Admin');
insert into public.profiles (id, role, user_number, full_name) values
  ('eeeeeeee-0000-0000-0000-000000000001', 'professor', 9801, 'Prof Exercício'),
  ('eeeeeeee-0000-0000-0000-000000000002', 'professor', 9802, 'Prof Dois');

-- O trigger de classificação é trigger comum: não dispara em modo replica.
set local session_replication_role = origin;

do $$
declare
  v_legs uuid := (select id from public.exercise_groups where slug = 'legs');
  v_cardio uuid := (select id from public.exercise_groups where slug = 'cardio');
  v_chest uuid := (select id from public.exercise_groups where slug = 'chest');
  v_prof uuid := 'eeeeeeee-0000-0000-0000-000000000001';
  v_id uuid;
  v_id2 uuid;
  r record;
  n int;
begin
  -- -------------------------------------------------------------------
  -- 1. classify_exercise (amostra; a paridade completa é o script TS×SQL)
  -- -------------------------------------------------------------------
  select * into r from public.classify_exercise('AGACHAMENTO PÊNDULO', 'peso corporal', 'legs', 'musculacao');
  assert r.muscle_focus = array['quadriceps'] and r.needs_gym and r.priority = 900
         and r.movement_pattern = 'agachamento' and not r.finisher_ok,
    'pêndulo: quadríceps, academia (aparelho pelo nome), incomum';
  select * into r from public.classify_exercise('Agachamento búlgaro (halteres)', 'halteres', 'legs', 'musculacao');
  assert r.muscle_focus = array['gluteo','quadriceps'] and not r.needs_gym and r.priority = 5,
    'búlgaro: glúteo+quadríceps, em casa, 5º básico';
  select * into r from public.classify_exercise('Cadeira extensora', 'máquina', 'legs', 'musculacao');
  assert r.movement_pattern = 'cadeira extensora' and r.needs_gym and r.priority = 3,
    'prefixo genérico vira duas palavras';
  select * into r from public.classify_exercise('Stiff (halteres)', 'halteres', 'chest', 'musculacao');
  assert r.muscle_focus = '{}', 'foco só vale para legs';
  select * into r from public.classify_exercise('Esteira (caminhada)', 'esteira', 'cardio', 'musculacao');
  assert r.finisher_ok and r.needs_gym, 'cárdio simples da musculação é finalização';
  select * into r from public.classify_exercise('Prowler sprint (trenó)', 'trenó', 'cardio', 'musculacao');
  assert not r.finisher_ok and r.priority = 900, 'cárdio intenso não é finalização; trenó é incomum';
  select * into r from public.classify_exercise('Esteira (caminhada)', 'esteira', 'cardio', 'crossfit');
  assert not r.finisher_ok, 'finalização só na musculação';
  select * into r from public.classify_exercise('Corrida (ao ar livre)', null, 'cardio', 'corrida');
  assert not r.needs_gym, 'ao ar livre não precisa de academia';
  raise notice 'OK 1: classify_exercise';

  -- -------------------------------------------------------------------
  -- 1b. Padrão de movimento (20261203190000; espelho de
  --     movementPatternFromName em planValidation.ts)
  -- -------------------------------------------------------------------
  for r in
    select * from (values
      ('Leg press 45°', 'leg press'),
      ('Leg press horizontal', 'leg press'),
      ('Leg raise no banco', 'leg raise'),
      ('Pular corda', 'pular corda'),
      ('Pular corda (alta intensidade)', 'pular corda'),
      ('Elevação de quadril (ponte)', 'elevação quadril'),
      ('ELEVAÇÃO DE QUADRIL (PONTE)', 'elevação quadril'),
      ('Elevação lateral (halteres)', 'elevação lateral'),
      ('Agachamento búlgaro (halteres)', 'agachamento'),
      ('Cadeira extensora', 'cadeira extensora'),
      ('Mesa flexora', 'mesa flexora'),
      ('Levantamento terra (barra)', 'levantamento terra'),
      ('Abdominal supra', 'abdominal supra'),
      ('Prancha lateral', 'prancha lateral'),
      ('Prancha (frontal)', 'prancha'),
      ('Barra fixa (pronada)', 'barra fixa'),
      ('Alongamento de isquiotibiais 90/90', 'alongamento isquiotibiais'),
      ('Panturrilha em pé (máquina)', 'panturrilha'),
      ('Panturrilha sentado (barra)', 'panturrilha'),
      ('Flexão de braço', 'flexão'),
      ('Flexão diamante', 'flexão'),
      ('Rosca 21 (barra)', 'rosca'),
      ('Row 500m', 'row'),
      ('Ab wheel / rodinha', 'ab'),
      ('  Supino   reto(halteres) ', 'supino'),
      ('(sem nome antes)', null)
    ) as t(nome, esperado)
  loop
    assert (select c.movement_pattern from public.classify_exercise(r.nome, null, 'legs', 'musculacao') c)
           is not distinct from r.esperado,
      format('padrão de %s: esperado %s, veio %s', r.nome, r.esperado,
             (select c.movement_pattern from public.classify_exercise(r.nome, null, 'legs', 'musculacao') c));
  end loop;
  raise notice 'OK 1b: padrão de movimento';

  -- -------------------------------------------------------------------
  -- 2. Trigger: exercício novo de professor é classificado sozinho
  -- -------------------------------------------------------------------
  insert into public.exercises (group_id, name, equipment, modality, owner_id, visibility)
  values (v_legs, 'Agachamento pêndulo teste-zz', 'peso corporal', 'musculacao', v_prof, 'exclusivo')
  returning id into v_id;
  select * into r from public.exercises where id = v_id;
  assert r.muscle_focus = array['quadriceps'] and r.needs_gym and r.priority = 900
         and r.movement_pattern = 'agachamento' and not r.classified_manually,
    'insert classifica';

  -- Ainda automático: trocar o nome reclassifica.
  update public.exercises set name = 'Stiff teste-zz', equipment = 'halteres' where id = v_id;
  select * into r from public.exercises where id = v_id;
  assert r.muscle_focus = array['gluteo','posterior'] and not r.needs_gym and r.priority is null
         and r.movement_pattern = 'stiff',
    'update do nome reclassifica';

  -- Mudar grupo também (foco some fora de legs).
  update public.exercises set group_id = v_chest where id = v_id;
  assert (select muscle_focus = '{}' from public.exercises where id = v_id), 'update do grupo reclassifica';
  update public.exercises set group_id = v_legs where id = v_id;
  raise notice 'OK 2: trigger classifica exercício novo e alterado';

  -- -------------------------------------------------------------------
  -- 3. classified_manually impede o automático
  -- -------------------------------------------------------------------
  update public.exercises
     set muscle_focus = array['quadriceps'], needs_gym = true, priority = 7, classified_manually = true
   where id = v_id;
  update public.exercises set name = 'Elevação de quadril teste-zz', equipment = 'peso corporal' where id = v_id;
  select * into r from public.exercises where id = v_id;
  assert r.muscle_focus = array['quadriceps'] and r.needs_gym and r.priority = 7
         and r.movement_pattern = 'stiff',
    'manual: trocar o nome não mexe na classificação';

  -- Voltar ao automático recalcula na hora.
  update public.exercises set classified_manually = false where id = v_id;
  select * into r from public.exercises where id = v_id;
  assert r.muscle_focus = array['gluteo'] and not r.needs_gym and r.priority is null
         and r.movement_pattern = 'elevação quadril',
    'classified_manually=false recalcula';
  raise notice 'OK 3: classified_manually';

  -- -------------------------------------------------------------------
  -- 4. Não-admin barrado (professor logado e anônimo)
  -- -------------------------------------------------------------------
  foreach n in array array[1, 2] loop
    perform public._t_as(case n when 1 then v_prof::text else null end);
    assert public._t_err($q$select * from public.admin_list_exercises()$q$) = 'forbidden',
      'list barrado ' || n;
    assert public._t_err($q$select * from public.admin_list_exercise_owners()$q$) = 'forbidden',
      'owners barrado ' || n;
    assert public._t_err($q$select public.admin_upsert_exercise(null, '{"name":"x teste-zz","group_slug":"legs"}')$q$)
      = 'forbidden', 'upsert barrado ' || n;
    assert public._t_err(format('select public.admin_set_exercise_archived(%L, true)', v_id))
      = 'forbidden', 'archive barrado ' || n;
  end loop;
  assert not has_function_privilege('anon', 'public.admin_list_exercises(text, text, text, uuid, boolean, boolean, int, int)', 'execute'),
    'anon sem execute';
  assert has_function_privilege('authenticated', 'public.admin_upsert_exercise(uuid, jsonb)', 'execute'),
    'authenticated com execute';
  raise notice 'OK 4: não-admin barrado';

  -- -------------------------------------------------------------------
  -- 5. admin_upsert_exercise
  -- -------------------------------------------------------------------
  perform public._t_as('eeeeeeee-0000-0000-0000-000000000000');

  -- Criar sem classificação: nasce global, público, classificado pelo automático.
  v_id2 := public.admin_upsert_exercise(null, jsonb_build_object(
    'name', '  Esteira teste-zz  ', 'group_slug', 'cardio', 'modality', 'musculacao',
    'equipment', 'esteira', 'visibility', 'exclusivo',
    'image_urls', jsonb_build_array('https://x/1.jpg', 'https://x/2.jpg')));
  select * into r from public.exercises where id = v_id2;
  assert r.owner_id is null and r.visibility = 'publico' and r.name = 'Esteira teste-zz'
         and r.image_urls = array['https://x/1.jpg', 'https://x/2.jpg'],
    'criado pelo admin nasce global e público';
  assert r.finisher_ok and r.needs_gym and not r.classified_manually, 'criado sem classificação: automático';

  -- Editar com campo de classificação → manual.
  assert public.admin_upsert_exercise(v_id2, '{"priority": 3, "finisher_ok": false}') = v_id2, 'devolve o id';
  select * into r from public.exercises where id = v_id2;
  assert r.priority = 3 and not r.finisher_ok and r.classified_manually and r.needs_gym
         and r.name = 'Esteira teste-zz' and r.equipment = 'esteira',
    'classificação manual; o resto fica como estava';

  -- Editar só o nome de exercício manual: classificação fica.
  perform public.admin_upsert_exercise(v_id2, '{"name": "Bicicleta teste-zz"}');
  assert (select priority = 3 and classified_manually from public.exercises where id = v_id2),
    'manual não é recalculado ao trocar o nome';

  -- Devolver ao automático.
  perform public.admin_upsert_exercise(v_id2, '{"classified_manually": false}');
  select * into r from public.exercises where id = v_id2;
  assert not r.classified_manually and r.priority is null and r.finisher_ok, 'volta ao automático';

  -- Admin edita a classificação do exercício do professor.
  perform public.admin_upsert_exercise(v_id, '{"muscle_focus": ["gluteo","posterior"], "movement_pattern": " Ponte "}');
  select * into r from public.exercises where id = v_id;
  assert r.muscle_focus @> array['gluteo','posterior'] and cardinality(r.muscle_focus) = 2
         and r.movement_pattern = 'ponte' and r.classified_manually and r.owner_id = v_prof,
    'admin classifica exercício de professor';

  -- Validações.
  assert public._t_err($q$select public.admin_upsert_exercise(null, '{"group_slug":"legs"}')$q$) = 'invalid_name',
    'nome obrigatório';
  assert public._t_err($q$select public.admin_upsert_exercise(null, '{"name":"y teste-zz","group_slug":"nada"}')$q$)
    = 'invalid_group', 'grupo inválido';
  assert public._t_err($q$select public.admin_upsert_exercise(gen_random_uuid(), '{"name":"y"}')$q$)
    = 'exercise_not_found', 'id inexistente';
  assert public._t_err(format('select public.admin_upsert_exercise(%L, %L)', v_id2, '{"visibility":"exclusivo"}'))
    = 'invalid_visibility', 'catálogo global não pode ser exclusivo';
  assert public._t_err(format('select public.admin_upsert_exercise(%L, %L)', v_id2, '{"muscle_focus":["biceps"]}'))
    like '%exercises_muscle_focus_check%', 'foco fora da lista é recusado';
  raise notice 'OK 5: admin_upsert_exercise';

  -- -------------------------------------------------------------------
  -- 6. admin_list_exercises: filtros, uso, total; admin_set_exercise_archived
  -- -------------------------------------------------------------------
  -- Um não classificado (manual sem needs_gym) e um de calistenia.
  insert into public.exercises (group_id, name, equipment, modality, needs_gym, classified_manually)
  values (v_legs, 'Agachamento livre teste-zz', null, 'calistenia', null, true);

  -- Uso: 2 rotinas + 1 template com o exercício do professor (a 2ª rotina com ele duas vezes).
  set local session_replication_role = replica;
  insert into public.workout_routines (id, user_id, name) values
    ('eeeeeeee-1111-0000-0000-000000000001', v_prof, 'R1'),
    ('eeeeeeee-1111-0000-0000-000000000002', v_prof, 'R2');
  insert into public.workout_routine_exercises (routine_id, exercise_id, exercise_name) values
    ('eeeeeeee-1111-0000-0000-000000000001', v_id, 'x'),
    ('eeeeeeee-1111-0000-0000-000000000002', v_id, 'x'),
    ('eeeeeeee-1111-0000-0000-000000000002', v_id, 'x');
  insert into public.workout_templates (id, coach_id, name) values
    ('eeeeeeee-2222-0000-0000-000000000001', v_prof, 'T1');
  insert into public.workout_template_exercises (template_id, exercise_id, exercise_name) values
    ('eeeeeeee-2222-0000-0000-000000000001', v_id, 'x');
  set local session_replication_role = origin;

  select count(*) into n from public.admin_list_exercises(p_search => 'teste-zz');
  assert n = 3, 'busca acha os 3 do teste: ' || n;
  assert (select total_count from public.admin_list_exercises(p_search => 'TESTE-ZZ', p_limit => 1)) = 3
         and (select count(*) from public.admin_list_exercises(p_search => 'TESTE-ZZ', p_limit => 1)) = 1,
    'busca sem caixa; total_count é o total, não a página';
  assert (select count(*) from public.admin_list_exercises(p_search => 'teste-zz', p_limit => 2, p_offset => 2)) = 1,
    'offset pagina';

  select * into r from public.admin_list_exercises(p_search => 'teste-zz', p_owner_id => v_prof);
  assert r.id = v_id and r.owner_name = 'Prof Exercício' and r.usage_count = 3
         and r.group_slug = 'legs' and r.group_name is not null and r.total_count = 1,
    'filtro por professor + uso (2 rotinas + 1 template)';
  assert (select count(*) from public.admin_list_exercises(p_search => 'teste-zz',
            p_owner_id => '00000000-0000-0000-0000-000000000000')) = 2,
    'uuid zero = só catálogo global';
  assert (select count(*) from public.admin_list_exercises(p_search => 'teste-zz', p_group_slug => 'cardio')) = 1,
    'filtro por grupo';
  assert (select count(*) from public.admin_list_exercises(p_search => 'teste-zz', p_modality => 'calistenia')) = 1,
    'filtro por modalidade';
  assert (select name from public.admin_list_exercises(p_search => 'teste-zz', p_only_unclassified => true))
         = 'Agachamento livre teste-zz',
    'só sem classificação (needs_gym null)';

  perform public.admin_set_exercise_archived(v_id2, true);
  assert (select archived_at is not null from public.exercises where id = v_id2), 'arquivou';
  assert (select count(*) from public.admin_list_exercises(p_search => 'teste-zz')) = 2, 'oculto sai da lista';
  assert (select count(*) from public.admin_list_exercises(p_search => 'teste-zz', p_include_archived => true)) = 3,
    'mostrar ocultos';
  perform public.admin_set_exercise_archived(v_id2, false);
  assert (select archived_at is null from public.exercises where id = v_id2), 'reexibiu';
  assert public._t_err($q$select public.admin_set_exercise_archived(gen_random_uuid(), true)$q$) = 'exercise_not_found',
    'arquivar id inexistente';
  raise notice 'OK 6: admin_list_exercises e ocultar';

  -- -------------------------------------------------------------------
  -- 7. admin_list_exercise_owners
  -- -------------------------------------------------------------------
  select * into r from public.admin_list_exercise_owners() o where o.owner_id = v_prof;
  assert r.owner_name = 'Prof Exercício' and r.total = 1, 'professor com exercício próprio';
  assert not exists (select 1 from public.admin_list_exercise_owners() o
                      where o.owner_id = 'eeeeeeee-0000-0000-0000-000000000002'),
    'professor sem exercício fica fora';
  raise notice 'OK 7: admin_list_exercise_owners';

  perform public._t_as(null);
end;
$$;

-- ---------------------------------------------------------------------
-- 8. Storage: admin grava em qualquer pasta do bucket; professor só na dele
-- ---------------------------------------------------------------------
select public._t_as('eeeeeeee-0000-0000-0000-000000000000');
set local role authenticated;
insert into storage.objects (bucket_id, name)
values ('exercise-photos', 'eeeeeeee-0000-0000-0000-000000000001/teste-zz-admin.jpg');
reset role;

select public._t_as('eeeeeeee-0000-0000-0000-000000000001');
set local role authenticated;
do $$
begin
  assert public._t_err($q$insert into storage.objects (bucket_id, name)
                          values ('exercise-photos', 'eeeeeeee-0000-0000-0000-000000000002/teste-zz.jpg')$q$)
    like '%row-level security%', 'professor não grava na pasta de outro';
  assert public._t_err($q$insert into storage.objects (bucket_id, name)
                          values ('exercise-photos', 'eeeeeeee-0000-0000-0000-000000000001/teste-zz-prof.jpg')$q$)
    is null, 'professor grava na própria pasta';
end;
$$;
reset role;

do $$
begin
  assert (select count(*) from storage.objects
           where bucket_id = 'exercise-photos' and name like '%teste-zz%') = 2, 'dois objetos gravados';
  raise notice 'OK 8: storage do admin';
end;
$$;

-- ---------------------------------------------------------------------
-- 9. Trava (20261203190000): professor não grava as colunas de classificação
-- ---------------------------------------------------------------------
reset role;
select public._t_as(null);

do $$
begin
  assert (select array_agg(tgname::text order by tgname) from pg_trigger
           where tgrelid = 'public.exercises'::regclass and not tgisinternal
             and tgname in ('exercises_a_classification_guard', 'exercises_classify'))
         = array['exercises_a_classification_guard', 'exercises_classify'],
    'trava dispara antes do exercises_classify (ordem alfabética)';

  -- Exercício do professor, no automático.
  insert into public.exercises (id, group_id, name, equipment, modality, owner_id, visibility)
  values ('eeeeeeee-3333-0000-0000-000000000001',
          (select id from public.exercise_groups where slug = 'legs'),
          'Leg press 45° teste-zz', 'máquina', 'musculacao',
          'eeeeeeee-0000-0000-0000-000000000001', 'exclusivo');
  assert (select movement_pattern = 'leg press' and needs_gym and muscle_focus = array['quadriceps']
            from public.exercises where id = 'eeeeeeee-3333-0000-0000-000000000001'),
    'insert de teste classificado';
end;
$$;

-- Professor logado pela REST (papel authenticated + RLS).
select public._t_as('eeeeeeee-0000-0000-0000-000000000001');
set local role authenticated;
do $$
declare
  r record;
  n int;
begin
  -- Tenta gravar só a classificação: ignorado.
  update public.exercises
     set muscle_focus = array['gluteo'], movement_pattern = 'zzz', needs_gym = false,
         finisher_ok = true, priority = 1, classified_manually = true
   where id = 'eeeeeeee-3333-0000-0000-000000000001';
  get diagnostics n = row_count;
  assert n = 1, 'professor alcança a própria linha (RLS)';
  select * into r from public.exercises where id = 'eeeeeeee-3333-0000-0000-000000000001';
  assert r.muscle_focus = array['quadriceps'] and r.movement_pattern = 'leg press' and r.needs_gym
         and not r.finisher_ok and r.priority is null and not r.classified_manually,
    'professor: classificação enviada é ignorada';

  -- Muda o nome (e tenta de novo a classificação): o automático recalcula.
  update public.exercises
     set name = 'Cadeira flexora teste-zz', needs_gym = false, classified_manually = true,
         description = 'desc teste-zz'
   where id = 'eeeeeeee-3333-0000-0000-000000000001';
  select * into r from public.exercises where id = 'eeeeeeee-3333-0000-0000-000000000001';
  assert r.name = 'Cadeira flexora teste-zz' and r.description = 'desc teste-zz'
         and r.movement_pattern = 'cadeira flexora' and r.muscle_focus = array['posterior']
         and r.needs_gym and not r.classified_manually,
    'professor muda o nome: automático recalcula, o resto da edição vale';
  raise notice 'OK 9a: professor não grava a classificação; automático recalcula';
end;
$$;
reset role;

-- Admin classifica à mão (admin_upsert_exercise, security definer).
select public._t_as('eeeeeeee-0000-0000-0000-000000000000');
do $$
declare
  r record;
  v_novo uuid;
begin
  perform public.admin_upsert_exercise('eeeeeeee-3333-0000-0000-000000000001',
    '{"needs_gym": false, "priority": 4, "movement_pattern": "Mesa flexora"}');
  select * into r from public.exercises where id = 'eeeeeeee-3333-0000-0000-000000000001';
  assert not r.needs_gym and r.priority = 4 and r.movement_pattern = 'mesa flexora'
         and r.classified_manually,
    'admin via admin_upsert_exercise grava a classificação';

  -- Admin cria com classificação: vale (não é forçado ao automático).
  v_novo := public.admin_upsert_exercise(null,
    '{"name": "Agachamento teste-zz admin", "group_slug": "legs", "needs_gym": true, "priority": 2}');
  select * into r from public.exercises where id = v_novo;
  assert r.needs_gym and r.priority = 2 and r.classified_manually, 'admin cria classificado à mão';
end;
$$;

-- Professor de novo: não desfaz a classificação manual do admin.
select public._t_as('eeeeeeee-0000-0000-0000-000000000001');
set local role authenticated;
do $$
declare r record;
begin
  update public.exercises
     set name = 'Stiff teste-zz', equipment = 'halteres', classified_manually = false, priority = null
   where id = 'eeeeeeee-3333-0000-0000-000000000001';
  select * into r from public.exercises where id = 'eeeeeeee-3333-0000-0000-000000000001';
  assert r.name = 'Stiff teste-zz' and not r.needs_gym and r.priority = 4
         and r.movement_pattern = 'mesa flexora' and r.classified_manually,
    'professor não devolve ao automático nem mexe na classificação manual';
  raise notice 'OK 9b: admin classifica; professor não desfaz';
end;
$$;
reset role;

-- INSERT de professor: classified_manually forçado a false, o resto automático.
-- (Claims de professor no papel postgres: a policy de insert exige plano
-- premium; aqui o alvo é só a trava.)
do $$
declare r record;
begin
  insert into public.exercises (id, group_id, name, equipment, modality, owner_id, visibility,
                                muscle_focus, movement_pattern, needs_gym, finisher_ok, priority,
                                classified_manually)
  values ('eeeeeeee-3333-0000-0000-000000000002',
          (select id from public.exercise_groups where slug = 'legs'),
          'Agachamento búlgaro teste-zz', 'halteres', 'musculacao',
          'eeeeeeee-0000-0000-0000-000000000001', 'exclusivo',
          array['posterior'], 'zzz', true, true, 1, true);
  select * into r from public.exercises where id = 'eeeeeeee-3333-0000-0000-000000000002';
  assert not r.classified_manually and r.muscle_focus = array['gluteo','quadriceps']
         and r.movement_pattern = 'agachamento' and not r.needs_gym and not r.finisher_ok
         and r.priority is null,
    'insert de professor: classificação enviada ignorada';
  raise notice 'OK 9c: insert de professor';
end;
$$;

-- service_role e SQL direto (sem JWT) passam.
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
update public.exercises set needs_gym = true, priority = 7
 where id = 'eeeeeeee-3333-0000-0000-000000000002';
reset role;
select public._t_as(null);
do $$
begin
  assert (select needs_gym and priority = 7 from public.exercises
           where id = 'eeeeeeee-3333-0000-0000-000000000002'),
    'service_role grava a classificação';
  update public.exercises set priority = 8 where id = 'eeeeeeee-3333-0000-0000-000000000002';
  assert (select priority = 8 from public.exercises where id = 'eeeeeeee-3333-0000-0000-000000000002'),
    'SQL direto (sem JWT) grava a classificação';
  raise notice 'OK 9d: service_role e SQL direto';
  raise notice 'EXERCICIOS_CLASSIFICACAO: ALL PASS';
end;
$$;

rollback;
