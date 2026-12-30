-- =====================================================================
-- Teste do pedido de inclusão no catálogo (20261229120000)
-- Spec: .specs/features/2026-12-29-importar-treino-pdf (CA-02, CA-04)
--
-- Transacional + ROLLBACK: não polui o banco. Rodar contra o LOCAL, depois
-- de aplicar a migration:
--   docker exec -i supabase_db_nutrion psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < supabase/tests/exercicio_pedido_publico.test.sql
-- Saída esperada ao final: NOTICE "EXERCICIO_PEDIDO_PUBLICO: ALL PASS".
--
-- Os dados do teste têm o sufixo "onda1".
-- =====================================================================
begin;

-- Antes de criar qualquer dado: o backfill preencheu o autor das linhas antigas.
do $$
begin
  assert (select count(*) from public.exercises
           where owner_id is not null and created_by is null) = 0,
    'backfill: toda linha de professor tem created_by';
end;
$$;

set local session_replication_role = replica;

create function public._t_as(p_uid text)
returns void language sql as $$
  select set_config('request.jwt.claims',
    case when p_uid is null then '' else
      format('{"sub":"%s","role":"authenticated"}', p_uid) end, true);
$$;

-- a0 = admin (sem perfil). a1 e a2 = professores.
insert into auth.users (id, email) values
  ('a1a1a1a1-0000-0000-0000-000000000000', 'admin-onda1@teste.local'),
  ('a1a1a1a1-0000-0000-0000-000000000001', 'prof-onda1@teste.local'),
  ('a1a1a1a1-0000-0000-0000-000000000002', 'prof2-onda1@teste.local');
insert into public.admin_users (id, full_name) values
  ('a1a1a1a1-0000-0000-0000-000000000000', 'Admin onda1');
insert into public.profiles (id, role, user_number, full_name) values
  ('a1a1a1a1-0000-0000-0000-000000000001', 'professor', 98711, 'Prof onda1'),
  ('a1a1a1a1-0000-0000-0000-000000000002', 'professor', 98712, 'Prof Dois onda1');

-- Público de professor antigo, como o backfill o deixa (sem trigger).
insert into public.exercises (id, group_id, name, modality, owner_id, visibility, created_by)
values ('a1a1a1a1-1111-0000-0000-000000000001',
        (select id from public.exercise_groups where slug = 'back'),
        'Remada antiga onda1', 'musculacao',
        'a1a1a1a1-0000-0000-0000-000000000001', 'publico',
        'a1a1a1a1-0000-0000-0000-000000000001');

set local session_replication_role = origin;

-- ---------------------------------------------------------------------
-- 1. Inserções do professor
-- ---------------------------------------------------------------------
select public._t_as('a1a1a1a1-0000-0000-0000-000000000001');

do $$
declare
  v_grupo uuid := (select id from public.exercise_groups where slug = 'chest');
  v_prof uuid := 'a1a1a1a1-0000-0000-0000-000000000001';
  v_outro uuid := 'a1a1a1a1-0000-0000-0000-000000000002';
  r record;
begin
  assert (select array_agg(tgname::text order by tgname) from pg_trigger
           where tgrelid = 'public.exercises'::regclass and not tgisinternal
             and tgname in ('exercises_a_classification_guard',
                            'exercises_b_public_request', 'exercises_classify'))
         = array['exercises_a_classification_guard', 'exercises_b_public_request',
                 'exercises_classify'],
    'ordem dos triggers';

  -- (a) público vira pedido pendente.
  insert into public.exercises (id, group_id, name, modality, owner_id, visibility)
  values ('a1a1a1a1-1111-0000-0000-000000000002', v_grupo, 'Supino pendente onda1',
          'musculacao', v_prof, 'publico');
  select * into r from public.exercises where id = 'a1a1a1a1-1111-0000-0000-000000000002';
  assert r.visibility = 'exclusivo' and r.public_request_status = 'pendente'
         and r.public_requested_at is not null and r.created_by = v_prof,
    '(a) insert público fica exclusivo + pendente';

  -- (b) exclusivo não pede nada.
  insert into public.exercises (id, group_id, name, modality, owner_id, visibility)
  values ('a1a1a1a1-1111-0000-0000-000000000003', v_grupo, 'Crucifixo exclusivo onda1',
          'calistenia', v_prof, 'exclusivo');
  select * into r from public.exercises where id = 'a1a1a1a1-1111-0000-0000-000000000003';
  assert r.visibility = 'exclusivo' and r.public_request_status is null
         and r.public_requested_at is null and r.created_by = v_prof,
    '(b) insert exclusivo sem pedido';

  -- (d) no insert, colunas de revisão e autor forjados são descartados.
  insert into public.exercises (id, group_id, name, modality, owner_id, visibility,
    public_request_status, public_requested_at, public_reviewed_at, public_review_note, created_by)
  values ('a1a1a1a1-1111-0000-0000-000000000004', v_grupo, 'Flexão forjada onda1',
          'crossfit', v_prof, 'exclusivo', 'aprovado', '2020-01-01', '2020-01-01',
          'forjado', v_outro);
  select * into r from public.exercises where id = 'a1a1a1a1-1111-0000-0000-000000000004';
  assert r.public_request_status is null and r.public_requested_at is null
         and r.public_reviewed_at is null and r.public_review_note is null
         and r.created_by = v_prof,
    '(d) insert: autoaprovação descartada';
end;
$$;

-- Sem JWT (service_role na edge de save): a regra vale igual.
select public._t_as(null);

do $$
declare
  v_prof uuid := 'a1a1a1a1-0000-0000-0000-000000000001';
  r record;
begin
  insert into public.exercises (id, group_id, name, modality, owner_id, visibility,
    public_request_status)
  values ('a1a1a1a1-1111-0000-0000-000000000005',
          (select id from public.exercise_groups where slug = 'legs'),
          'Passada importada onda1', 'musculacao', v_prof, 'exclusivo', 'pendente');
  select * into r from public.exercises where id = 'a1a1a1a1-1111-0000-0000-000000000005';
  assert r.visibility = 'exclusivo' and r.public_request_status = 'pendente'
         and r.public_requested_at is not null and r.created_by = v_prof,
    'service_role pede com pendente direto';

  -- (g) catálogo global não é tocado.
  insert into public.exercises (id, group_id, name, modality, visibility)
  values ('a1a1a1a1-1111-0000-0000-000000000006',
          (select id from public.exercise_groups where slug = 'legs'),
          'Agachamento global onda1', 'musculacao', 'publico');
  select * into r from public.exercises where id = 'a1a1a1a1-1111-0000-0000-000000000006';
  assert r.visibility = 'publico' and r.public_request_status is null and r.created_by is null,
    '(g) linha sem dono não é tocada';
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Admin grava livre: envelhece o pendente e recusa outro
-- ---------------------------------------------------------------------
select public._t_as('a1a1a1a1-0000-0000-0000-000000000000');

do $$
declare
  r record;
begin
  update public.exercises set public_requested_at = '2026-01-10 12:00+00'
   where id = 'a1a1a1a1-1111-0000-0000-000000000002';
  update public.exercises
     set public_request_status = 'recusado', public_requested_at = '2026-01-11 12:00+00',
         public_reviewed_at = '2026-01-12 12:00+00', public_review_note = 'Já existe onda1'
   where id = 'a1a1a1a1-1111-0000-0000-000000000005';
  select * into r from public.exercises where id = 'a1a1a1a1-1111-0000-0000-000000000005';
  assert r.public_request_status = 'recusado' and r.public_review_note = 'Já existe onda1'
         and r.public_reviewed_at = '2026-01-12 12:00+00',
    '(f) admin grava livre';
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Professor logado pela REST (papel authenticated + RLS)
-- ---------------------------------------------------------------------
select public._t_as('a1a1a1a1-0000-0000-0000-000000000001');
set local role authenticated;

do $$
declare
  v_prof uuid := 'a1a1a1a1-0000-0000-0000-000000000001';
  v_outro uuid := 'a1a1a1a1-0000-0000-0000-000000000002';
  v_antigo uuid := 'a1a1a1a1-1111-0000-0000-000000000001';
  v_pend uuid := 'a1a1a1a1-1111-0000-0000-000000000002';
  v_excl uuid := 'a1a1a1a1-1111-0000-0000-000000000003';
  v_rec uuid := 'a1a1a1a1-1111-0000-0000-000000000005';
  r record;
begin
  -- (i) legado público editado continua público e mantém o autor.
  update public.exercises
     set name = 'Remada corrigida onda1', visibility = 'publico',
         public_request_status = 'pendente', created_by = null
   where id = v_antigo;
  select * into r from public.exercises where id = v_antigo;
  assert r.name = 'Remada corrigida onda1' and r.visibility = 'publico'
         and r.public_request_status is null and r.created_by = v_prof,
    '(i) legado segue público, sem pedido e com o autor';

  -- (j) pendente editado mantendo Público não reinicia a data.
  update public.exercises set name = 'Supino revisado onda1', visibility = 'publico'
   where id = v_pend;
  select * into r from public.exercises where id = v_pend;
  assert r.visibility = 'exclusivo' and r.public_request_status = 'pendente'
         and r.public_requested_at = '2026-01-10 12:00+00',
    '(j) data do pedido mantida';

  -- (d) no update, autoaprovação e autor forjado voltam ao valor antigo.
  update public.exercises
     set public_request_status = 'aprovado', public_reviewed_at = now(),
         public_review_note = 'forjado', created_by = v_outro,
         public_requested_at = '2020-01-01'
   where id = v_pend;
  select * into r from public.exercises where id = v_pend;
  assert r.public_request_status = 'pendente' and r.public_reviewed_at is null
         and r.public_review_note is null and r.created_by = v_prof
         and r.public_requested_at = '2026-01-10 12:00+00',
    '(d) pendente não se autoaprova';
  update public.exercises set public_request_status = 'recusado' where id = v_pend;
  assert (select public_request_status = 'pendente' from public.exercises where id = v_pend),
    '(d) professor não grava recusado';
  update public.exercises
     set public_request_status = null, public_reviewed_at = null, public_review_note = null
   where id = v_rec;
  select * into r from public.exercises where id = v_rec;
  assert r.public_request_status = 'recusado' and r.public_review_note = 'Já existe onda1'
         and r.public_reviewed_at = '2026-01-12 12:00+00',
    '(d) recusa não é apagada';

  -- Recusado editado sem pedir continua recusado.
  update public.exercises set name = 'Passada ajustada onda1', visibility = 'exclusivo'
   where id = v_rec;
  assert (select public_request_status = 'recusado' from public.exercises where id = v_rec),
    'editar recusado não reenvia';

  -- (c) recusado pedindo público volta à fila, sem a revisão anterior.
  update public.exercises set visibility = 'publico' where id = v_rec;
  select * into r from public.exercises where id = v_rec;
  assert r.visibility = 'exclusivo' and r.public_request_status = 'pendente'
         and r.public_requested_at = now() and r.public_reviewed_at is null
         and r.public_review_note is null,
    '(c) pede de novo';

  -- (e) cancelar o pedido.
  update public.exercises set visibility = 'exclusivo', public_request_status = null
   where id = v_pend;
  select * into r from public.exercises where id = v_pend;
  assert r.public_request_status is null and r.public_requested_at is null,
    '(e) cancela o pendente';

  -- Exclusivo que passa a público entra na fila.
  update public.exercises set visibility = 'publico' where id = v_excl;
  select * into r from public.exercises where id = v_excl;
  assert r.visibility = 'exclusivo' and r.public_request_status = 'pendente'
         and r.public_requested_at = now(),
    'update para público vira pedido';
end;
$$;

-- ---------------------------------------------------------------------
-- 4. (h) Outro professor não lê pendente nem recusado
-- ---------------------------------------------------------------------
reset role;
select public._t_as('a1a1a1a1-0000-0000-0000-000000000000');
update public.exercises
   set public_request_status = 'recusado', public_review_note = 'Nome confuso onda1'
 where id = 'a1a1a1a1-1111-0000-0000-000000000005';

select public._t_as('a1a1a1a1-0000-0000-0000-000000000002');
set local role authenticated;
do $$
begin
  assert (select count(*) from public.exercises
           where id in ('a1a1a1a1-1111-0000-0000-000000000003',
                        'a1a1a1a1-1111-0000-0000-000000000005')) = 0,
    '(h) pendente e recusado são invisíveis para outro professor';
  assert (select count(*) from public.exercises
           where id = 'a1a1a1a1-1111-0000-0000-000000000001') = 1,
    'legado público segue visível';
  raise notice 'EXERCICIO_PEDIDO_PUBLICO: ALL PASS';
end;
$$;
reset role;

rollback;
