-- =====================================================================
-- Teste do banco dos Desafios, Fase 2 / T47 (2026-12-31): moderação no painel
-- Cobre: admin_moderation_queue, admin_resolve_report (as quatro ações, lançamento e capa),
--        admin_block_user / admin_unblock_user / admin_list_desafios_bloqueados, o bloqueio em
--        create_challenge e request_join_challenge, RLS e exclusão de conta.
--
-- Transacional + ROLLBACK: não polui o banco. Rodar contra o LOCAL, depois de aplicar as
-- migrations até 20261231140000_desafios_moderacao_admin.sql:
--   docker exec -i supabase_db_nutrion psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < supabase/tests/desafios_moderacao_admin.test.sql
-- Saída esperada ao final: NOTICE "DESAFIOS_MODERACAO_ADMIN: ALL PASS".
--
-- Dados de teste: ids fixos 'de5af47e-...', nomes com sufixo "onda3".
-- =====================================================================
begin;
set local session_replication_role = replica;

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create function public._t_u(n int) returns uuid language sql immutable as $$
  select ('de5af47e-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function public._t_c(n int) returns uuid language sql immutable as $$
  select ('de5af47e-0000-0000-000c-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function public._t_e(n int) returns uuid language sql immutable as $$
  select ('de5af47e-0000-0000-000e-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function public._t_path(p_c int, p_u int, p_e int) returns text language sql immutable as $$
  select public._t_c(p_c)::text || '/' || public._t_u(p_u)::text || '/' || public._t_e(p_e)::text || '.webp';
$$;
create function public._t_capa(p_c int) returns text language sql immutable as $$
  select public._t_c(p_c)::text || '/cover.webp';
$$;
create function public._t_as(p_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when p_uid is null then '' else
      format('{"sub":"%s","role":"authenticated"}', p_uid) end, true);
$$;
create function public._t_hoje() returns date language sql as $$
  select (now() at time zone 'America/Sao_Paulo')::date;
$$;
create function public._t_hora(p_hora time, p_dias int default 1) returns timestamptz language sql as $$
  select ((public._t_hoje() - p_dias) + p_hora) at time zone 'America/Sao_Paulo';
$$;
-- Mensagem de erro da chamada feita como o usuário n (ou null se aceita).
create function public._t_err(p_user int, p_sql text) returns text language plpgsql as $$
begin
  perform public._t_as(public._t_u(p_user));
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
create function public._t_rls(p_user int, p_sql text) returns bigint language plpgsql as $$
declare v bigint;
begin
  perform public._t_as(public._t_u(p_user));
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
create function public._t_sobe(p_name text) returns void language sql as $$
  insert into storage.objects (bucket_id, name) values ('challenge-media', p_name);
$$;

-- Lançamento p_e do usuário no desafio p_c: uma atividade Outro com nome livre.
create function public._t_add(p_user int, p_c int, p_e int) returns void language plpgsql as $$
begin
  perform public._t_sobe(public._t_path(p_c, p_user, p_e));
  perform public._t_as(public._t_u(p_user));
  perform public.add_challenge_checkin(jsonb_build_object(
    'challenge_id', public._t_c(p_c), 'entry_id', public._t_e(p_e), 'checkin_id', public._t_e(p_e),
    'title', 'Treino onda3', 'started_at', public._t_hora('12:00'), 'total_minutes', 60,
    'photo_taken_at', public._t_hora('11:58'), 'photo_original_name', 'IMG_onda3.HEIC',
    'activities', jsonb_build_array(jsonb_build_object(
      'activity_key', 'outro', 'activity_label', 'Slackline onda3', 'duration_min', 60,
      'started_at', public._t_hora('12:00')))));
  perform public._t_as(null);
end;
$$;
create function public._t_denuncia(p_user int, p_target text, p_id uuid, p_reason text default 'spam',
  p_details text default null) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform public._t_as(public._t_u(p_user));
  v := public.report_content(p_target, p_id, p_reason, p_details);
  perform public._t_as(null);
  return v;
end;
$$;
create function public._t_resolve(p_user int, p_e int, p_acao text) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform public._t_as(public._t_u(p_user));
  v := public.resolve_report(public._t_e(p_e), p_acao);
  perform public._t_as(null);
  return v;
end;
$$;
create function public._t_desafio(p_user int, p_c int) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform public._t_as(public._t_u(p_user));
  v := public.challenge_detail(public._t_c(p_c));
  perform public._t_as(null);
  return v;
end;
$$;

create function public._t_fila(p_user int) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform public._t_as(public._t_u(p_user));
  -- Só os desafios deste teste: o banco pode ter outras denúncias.
  select coalesce(jsonb_agg(to_jsonb(q) - 'ord' order by q.ord), '[]'::jsonb) into v
    from public.admin_moderation_queue() with ordinality
         as q(target, item_id, challenge_id, challenge_name, owner_id, author_id, author_name,
              author_avatar_url, photo_path, title, oculto, denunciantes, motivos, detalhes,
              primeira_denuncia_at, ultima_denuncia_at, autor_status, autor_bloqueado, ord)
   where q.challenge_id in (public._t_c(1), public._t_c(2), public._t_c(3));
  perform public._t_as(null);
  return v;
end;
$$;
create function public._t_item(p_id uuid) returns jsonb language sql as $$
  select x from jsonb_array_elements(public._t_fila(9)) x where x ->> 'item_id' = p_id::text;
$$;
create function public._t_adm(p_target text, p_id uuid, p_acao text, p_motivo text default null)
returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform public._t_as(public._t_u(9));
  v := public.admin_resolve_report(p_target, p_id, p_acao, p_motivo);
  perform public._t_as(null);
  return v;
end;
$$;
create function public._t_admerr(p_user int, p_target text, p_id uuid, p_acao text) returns text language sql as $$
  select public._t_err(p_user,
    format('select public.admin_resolve_report(%L, %L, %L)', p_target, p_id, p_acao));
$$;
create function public._t_bloq(p_user int, p_motivo text default null) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform public._t_as(public._t_u(9));
  v := public.admin_block_user(public._t_u(p_user), p_motivo);
  perform public._t_as(null);
  return v;
end;
$$;
create function public._t_status(p_c int, p_u int) returns text language sql as $$
  select status from public.challenge_members
   where challenge_id = public._t_c(p_c) and user_id = public._t_u(p_u);
$$;
create function public._t_fechadas(p_target text, p_id uuid, p_res text) returns boolean language sql as $$
  select count(*) > 0 and bool_and(resolved_at is not null and resolved_by = public._t_u(9) and resolution = p_res)
    from public.challenge_reports
   where target = p_target and case when p_target = 'entry' then entry_id = p_id else challenge_id = p_id end;
$$;
create function public._t_novo(p_nome text default 'Criado onda3') returns text language sql as $$
  select format('select public.create_challenge(%L::jsonb)', jsonb_build_object(
    'name', p_nome, 'cover_preset', 'neon', 'starts_on', public._t_hoje(),
    'ends_on', public._t_hoje() + 30, 'scoring_preset', 'presenca'));
$$;

-- ---------------------------------------------------------------------
-- Seed: 1 dono · 2 e 3 denunciantes · 4 e 5 autores · 6 sem desafio · 7 professor
--       8 dono dos desafios 2 e 3 · 9 admin
-- ---------------------------------------------------------------------
insert into public.profiles (id, role, coach_id, user_number, full_name, avatar_url)
select public._t_u(n), case when n = 7 then 'professor' else 'comum' end, null, 9470 + n,
       'Painel ' || n || ' onda3', 'avatar-' || n || '-onda3'
  from generate_series(1, 9) n;
insert into public.admin_users (id, full_name) values (public._t_u(9), 'Admin onda3');
insert into public.challenge_terms_acceptances (user_id, version)
select public._t_u(n), 'onda3' from generate_series(1, 8) n;
insert into public.desafios_liberados (user_id, observacao)
select public._t_u(n), 'teste onda3' from generate_series(1, 8) n;

set local session_replication_role = origin;

-- 1 (dono 1): membros 2..5 · 2 (dono 8): 2, 3, 4 ativos · 3 (dono 8): 4 pendente
do $$
begin
  insert into public.challenges
    (id, owner_id, name, invite_code, starts_on, ends_on, scoring_preset, points_per_entry,
     max_entries_per_day, backlog_days, allow_other)
  select public._t_c(n), public._t_u(case when n = 1 then 1 else 8 end), 'Desafio ' || n || ' onda3',
         public._desafio_gerar_codigo(), public._t_hoje() - 8, public._t_hoje() + 20, 'presenca', 10, 10, 1, true
    from generate_series(1, 3) n;

  insert into public.challenge_members (challenge_id, user_id, role, status, decided_at)
  select public._t_c(1), public._t_u(u), case when u = 1 then 'owner' else 'member' end, 'active',
         now() - interval '10 days'
    from generate_series(1, 5) u;
  insert into public.challenge_members (challenge_id, user_id, role, status, decided_at) values
    (public._t_c(2), public._t_u(8), 'owner', 'active', now() - interval '10 days'),
    (public._t_c(2), public._t_u(2), 'member', 'active', now() - interval '10 days'),
    (public._t_c(2), public._t_u(3), 'member', 'active', now() - interval '10 days'),
    (public._t_c(2), public._t_u(4), 'member', 'active', now() - interval '10 days'),
    (public._t_c(3), public._t_u(8), 'owner', 'active', now() - interval '10 days'),
    (public._t_c(3), public._t_u(4), 'member', 'pending', null);
end $$;

-- Desafio 1: 10 e 13 de 4 · 11 do dono · 12, 14 e 16 de 5 · Desafio 2: 20 de 4
select public._t_add(4, 1, 10), public._t_add(1, 1, 11), public._t_add(5, 1, 12), public._t_add(4, 1, 13),
       public._t_add(5, 1, 14), public._t_add(5, 1, 16), public._t_add(4, 2, 20);

select public._t_sobe(public._t_capa(1)), public._t_sobe(public._t_capa(2));
update public.challenges set cover_path = public._t_capa(1) where id = public._t_c(1);
update public.challenges set cover_path = public._t_capa(2) where id = public._t_c(2);

select public._t_denuncia(2, 'entry', public._t_e(10), 'spam');
select public._t_denuncia(3, 'entry', public._t_e(10), 'nudez', 'texto onda3');
select public._t_denuncia(2, 'entry', public._t_e(11));
select public._t_denuncia(2, 'entry', public._t_e(12));
select public._t_denuncia(2, 'entry', public._t_e(13));
select public._t_denuncia(2, 'entry', public._t_e(14));
select public._t_denuncia(2, 'entry', public._t_e(16));
select public._t_denuncia(2, 'entry', public._t_e(20));
select public._t_denuncia(2, 'cover', public._t_c(1)), public._t_denuncia(3, 'cover', public._t_c(1));
select public._t_denuncia(2, 'cover', public._t_c(2));

-- now() é o mesmo na transação inteira: a ordem das denúncias é fixada aqui.
update public.challenge_reports set created_at = now() - interval '5 hours'
 where challenge_id = public._t_c(2) and target = 'cover';
update public.challenge_reports set created_at = now() - interval '4 hours'
 where entry_id = public._t_e(10) and reporter_id = public._t_u(2);
update public.challenge_reports set created_at = now() - interval '1 hour'
 where entry_id = public._t_e(10) and reporter_id = public._t_u(3);
update public.challenge_reports set created_at = now() - interval '3 hours'
 where entry_id = public._t_e(11);

-- ---------------------------------------------------------------------
-- 1. Permissões e RLS
-- ---------------------------------------------------------------------
do $$
declare v_fn text;
begin
  foreach v_fn in array array[
    'public.admin_moderation_queue()', 'public.admin_resolve_report(text, uuid, text, text)',
    'public.admin_block_user(uuid, text)', 'public.admin_unblock_user(uuid)',
    'public.admin_list_desafios_bloqueados()', 'public.request_join_challenge(text)'
  ] loop
    assert has_function_privilege('authenticated', v_fn, 'execute')
       and not has_function_privilege('anon', v_fn, 'execute'), 'grants: ' || v_fn;
  end loop;
  foreach v_fn in array array[
    'public._desafio_recusar_bloqueado(uuid)', 'public._desafio_gate_entrada(uuid)'
  ] loop
    assert not has_function_privilege('authenticated', v_fn, 'execute')
       and not has_function_privilege('anon', v_fn, 'execute'), 'interna: ' || v_fn;
  end loop;

  assert public._t_err(1, 'select * from public.admin_moderation_queue()') = 'forbidden', 'fila';
  assert public._t_admerr(1, 'entry', public._t_e(10), 'restaurar') = 'forbidden', 'resolver';
  assert public._t_err(1, format('select public.admin_block_user(%L)', public._t_u(2))) = 'forbidden', 'bloquear';
  assert public._t_err(1, format('select public.admin_unblock_user(%L)', public._t_u(2))) = 'forbidden', 'desbloquear';
  assert public._t_err(1, 'select * from public.admin_list_desafios_bloqueados()') = 'forbidden', 'listar';

  assert public._t_rls(6, 'select * from public.desafios_bloqueados') = -1, 'select direto';
  assert public._t_rls(6, format('insert into public.desafios_bloqueados (user_id) values (%L)', public._t_u(2))) = -1,
    'insert direto';
  raise notice 'OK 1: permissões';
end $$;

-- ---------------------------------------------------------------------
-- 2. Fila
-- ---------------------------------------------------------------------
do $$
declare v jsonb; x jsonb;
begin
  v := public._t_fila(9);
  assert jsonb_array_length(v) = 9, 'itens: ' || v;
  assert v -> 0 ->> 'item_id' = public._t_c(2)::text and v -> 1 ->> 'item_id' = public._t_e(10)::text
     and v -> 2 ->> 'item_id' = public._t_e(11)::text, 'mais antigos primeiro: ' || v;

  x := v -> 1;
  assert x ->> 'target' = 'entry' and x ->> 'challenge_id' = public._t_c(1)::text
     and x ->> 'challenge_name' = 'Desafio 1 onda3' and x ->> 'owner_id' = public._t_u(1)::text
     and x ->> 'author_id' = public._t_u(4)::text and x ->> 'author_name' = 'Painel 4 onda3'
     and x ->> 'author_avatar_url' = 'avatar-4-onda3', 'autor: ' || x;
  assert x ->> 'photo_path' = public._t_path(1, 4, 10) and x ->> 'title' = 'Treino onda3'
     and (x ->> 'oculto')::boolean and (x ->> 'denunciantes')::int = 2
     and x ->> 'autor_status' = 'active' and not (x ->> 'autor_bloqueado')::boolean, 'campos: ' || x;
  assert x -> 'motivos' = '[{"reason":"nudez","count":1},{"reason":"spam","count":1}]'::jsonb
     and x -> 'detalhes' = '["texto onda3"]'::jsonb, 'motivos: ' || x;
  assert (x ->> 'primeira_denuncia_at')::timestamptz = now() - interval '4 hours'
     and (x ->> 'ultima_denuncia_at')::timestamptz = now() - interval '1 hour', 'datas: ' || x;

  x := public._t_item(public._t_c(1));
  assert x ->> 'target' = 'cover' and x ->> 'photo_path' = public._t_capa(1) and x ->> 'title' is null
     and x ->> 'author_id' = public._t_u(1)::text and (x ->> 'oculto')::boolean
     and (x ->> 'denunciantes')::int = 2 and x -> 'detalhes' = '[]'::jsonb, 'capa: ' || x;
  assert public._t_item(public._t_e(11)) ->> 'author_id' = public._t_u(1)::text, 'do organizador';
  raise notice 'OK 2: fila';
end $$;

-- ---------------------------------------------------------------------
-- 3. Recusas: nada muda
-- ---------------------------------------------------------------------
do $$
declare v_antes int;
begin
  select count(*) into v_antes from public.challenge_reports
   where challenge_id in (public._t_c(1), public._t_c(2)) and resolved_at is null;
  assert public._t_admerr(9, 'foto', public._t_e(10), 'restaurar') = 'denuncia_acao_invalida', 'alvo';
  assert public._t_admerr(9, null, public._t_e(10), 'restaurar') = 'denuncia_acao_invalida', 'alvo nulo';
  assert public._t_admerr(9, 'entry', public._t_e(10), 'manter') = 'denuncia_acao_invalida', 'ação';
  assert public._t_admerr(9, 'entry', public._t_e(10), null) = 'denuncia_acao_invalida', 'ação nula';
  assert public._t_admerr(9, 'entry', public._t_e(99), 'restaurar') = 'denuncia_nao_encontrada', 'inexistente';
  assert public._t_admerr(9, 'cover', public._t_c(3), 'restaurar') = 'denuncia_nao_encontrada', 'sem denúncia';
  assert public._t_admerr(9, 'entry', public._t_e(11), 'banir') = 'denuncia_acao_invalida', 'autor dono';
  assert public._t_admerr(9, 'cover', public._t_c(1), 'banir') = 'denuncia_acao_invalida', 'banir capa';
  assert (select count(*) from public.challenge_reports
           where challenge_id in (public._t_c(1), public._t_c(2)) and resolved_at is null) = v_antes,
    'nada mudou';
  raise notice 'OK 3: recusas';
end $$;

-- ---------------------------------------------------------------------
-- 4. Restaurar e remover foto (lançamento e capa)
-- ---------------------------------------------------------------------
do $$
declare v jsonb;
begin
  v := public._t_adm('entry', public._t_e(10), 'restaurar');
  assert v = '{"acao":"restaurar","foto_para_apagar":null,"desafios_banidos":0}'::jsonb, 'retorno: ' || v;
  assert (select hidden_at is null and photo_status = 'visible'
            from public.challenge_entries where id = public._t_e(10)), 'restaurado';
  assert public._t_fechadas('entry', public._t_e(10), 'restaurar'), 'fechadas';
  assert public._t_item(public._t_e(10)) is null, 'saiu da fila';
  assert public._t_admerr(9, 'entry', public._t_e(10), 'restaurar') = 'denuncia_nao_encontrada', 'de novo';

  v := public._t_adm('entry', public._t_e(11), 'remover_foto');
  assert v ->> 'foto_para_apagar' = public._t_path(1, 1, 11), 'retorno: ' || v;
  assert (select photo_status = 'removed' and hidden_at is null
            from public.challenge_entries where id = public._t_e(11)), 'removida';
  assert public._t_fechadas('entry', public._t_e(11), 'remover_foto'), 'fechadas';

  assert (public._t_desafio(1, 1) ->> 'capa_em_moderacao')::boolean, 'capa travada';
  perform public._t_adm('cover', public._t_c(1), 'restaurar');
  assert (select cover_hidden_at is null from public.challenges where id = public._t_c(1)), 'capa visível';
  assert public._t_fechadas('cover', public._t_c(1), 'restaurar'), 'capa fechada';
  v := public._t_desafio(1, 1);
  assert v ->> 'cover_path' = public._t_capa(1) and not (v ->> 'capa_em_moderacao')::boolean, 'detalhe: ' || v;
  assert public._t_err(1, format('select public.set_challenge_cover(%L, true)', public._t_c(1))) is null,
    'troca liberada';

  v := public._t_adm('cover', public._t_c(2), 'remover_foto');
  assert v ->> 'foto_para_apagar' = public._t_capa(2), 'retorno: ' || v;
  assert (select cover_path is null and cover_hidden_at is null
            from public.challenges where id = public._t_c(2)), 'capa removida';
  assert public._t_fechadas('cover', public._t_c(2), 'remover_foto'), 'fechadas';
  assert not (public._t_desafio(8, 2) ->> 'capa_em_moderacao')::boolean, 'destravada';
  assert public._t_err(8, format('select public.set_challenge_cover(%L, true)', public._t_c(2))) is null,
    'nova capa';
  raise notice 'OK 4: restaurar e remover foto';
end $$;

-- ---------------------------------------------------------------------
-- 5. Banir; organizador removendo/banindo tira os outros lançamentos da fila
-- ---------------------------------------------------------------------
do $$
declare v jsonb;
begin
  -- O organizador remove o 5 pela tela de membros: os três itens dele saem; se voltar, voltam.
  perform public._t_as(public._t_u(1));
  perform public.remove_member(public._t_c(1), public._t_u(5));
  perform public._t_as(null);
  assert public._t_item(public._t_e(12)) is null and public._t_item(public._t_e(14)) is null
     and public._t_item(public._t_e(16)) is null, 'removido sai da fila';
  update public.challenge_members set status = 'left'
   where challenge_id = public._t_c(1) and user_id = public._t_u(5);
  assert public._t_item(public._t_e(12)) ->> 'autor_status' = 'left', 'quem sai continua na fila';
  update public.challenge_members set status = 'active'
   where challenge_id = public._t_c(1) and user_id = public._t_u(5);

  -- Organizador bane ao revisar um: os outros também saem da fila do admin.
  perform public._t_resolve(1, 12, 'banir');
  assert public._t_item(public._t_e(14)) is null and public._t_item(public._t_e(16)) is null,
    'banido sai da fila';
  update public.challenge_members set status = 'active'
   where challenge_id = public._t_c(1) and user_id = public._t_u(5);

  v := public._t_adm('entry', public._t_e(14), 'banir');
  assert v = jsonb_build_object('acao', 'banir', 'foto_para_apagar', public._t_path(1, 5, 14), 'desafios_banidos', 1),
    'retorno: ' || v::text;
  assert (select removed_at is not null and hidden_at is not null and photo_status = 'removed'
            from public.challenge_entries where id = public._t_e(14)), 'removido de vez';
  assert public._t_status(1, 5) = 'banned'
     and (select decided_by = public._t_u(9) from public.challenge_members
           where challenge_id = public._t_c(1) and user_id = public._t_u(5)), 'banido';
  assert public._t_fechadas('entry', public._t_e(14), 'banir'), 'fechadas';
  assert not exists (select 1 from public.desafios_bloqueados where user_id = public._t_u(5)),
    'banir não bloqueia';
  raise notice 'OK 5: banir';
end $$;

-- ---------------------------------------------------------------------
-- 6. Bloquear pela fila (lançamento e capa)
-- ---------------------------------------------------------------------
do $$
declare v jsonb;
begin
  update public.challenge_entries set hidden_at = now() where id = public._t_e(13);
  v := public._t_adm('entry', public._t_e(13), 'bloquear', '  abuso onda3  ');
  assert v = jsonb_build_object('acao', 'bloquear', 'foto_para_apagar', public._t_path(1, 4, 13), 'desafios_banidos', 3),
    'retorno: ' || v::text;
  assert public._t_status(1, 4) = 'banned' and public._t_status(2, 4) = 'banned'
     and public._t_status(3, 4) = 'banned', 'banido em todos';
  assert (select motivo = 'abuso onda3' and blocked_by = public._t_u(9)
            from public.desafios_bloqueados where user_id = public._t_u(4)), 'linha';
  assert (select removed_at is not null and hidden_at is not null and photo_status = 'removed'
            from public.challenge_entries where id = public._t_e(13)), 'removido de vez';
  assert public._t_fechadas('entry', public._t_e(13), 'bloquear'), 'fechadas';

  perform public._t_denuncia(3, 'cover', public._t_c(2));
  update public.challenges set cover_hidden_at = now() where id = public._t_c(2);
  v := public._t_adm('cover', public._t_c(2), 'bloquear');
  assert (v ->> 'desafios_banidos')::int = 0 and v ->> 'foto_para_apagar' is null, 'retorno: ' || v;
  assert exists (select 1 from public.desafios_bloqueados where user_id = public._t_u(8) and motivo is null),
    'dono bloqueado';
  assert public._t_status(2, 8) = 'active' and public._t_status(3, 8) = 'active', 'segue dono';
  assert (select cover_hidden_at is not null from public.challenges where id = public._t_c(2)), 'capa oculta';
  assert exists (select 1 from public.challenge_reports
                  where challenge_id = public._t_c(2) and target = 'cover' and resolution = 'bloquear'), 'fechada';
  raise notice 'OK 6: bloquear pela fila';
end $$;

-- ---------------------------------------------------------------------
-- 7. admin_block_user, gate, desbloqueio e lista
-- ---------------------------------------------------------------------
do $$
declare v jsonb; v_codigo text;
begin
  select invite_code into v_codigo from public.challenges where id = public._t_c(1);

  assert public._t_err(9, format('select public.admin_block_user(%L)', public._t_u(99))) = 'bloqueio_invalido',
    'inexistente';
  assert public._t_err(9, 'select public.admin_block_user(null)') = 'bloqueio_invalido', 'nulo';

  assert public._t_bloq(6, '   ') = '{"desafios_banidos":0}'::jsonb, 'sem desafios';
  assert (select motivo is null from public.desafios_bloqueados where user_id = public._t_u(6)), 'motivo vazio';
  perform public._t_bloq(6, repeat('x', 250));
  assert (select char_length(motivo) = 200 from public.desafios_bloqueados where user_id = public._t_u(6)),
    'repetir atualiza e corta';

  assert public._t_err(6, public._t_novo()) = 'desafios_bloqueado', 'criar';
  assert public._t_err(6, format('select public.request_join_challenge(%L)', v_codigo)) = 'desafios_bloqueado',
    'pedir entrada';
  assert public._t_status(1, 6) is null, 'sem pedido';

  perform public._t_bloq(7);
  assert public._t_err(7, public._t_novo()) = 'desafios_indisponivel', 'professor: criar';
  assert public._t_err(7, format('select public.request_join_challenge(%L)', v_codigo)) = 'desafios_indisponivel',
    'professor: entrar';

  perform public._t_as(public._t_u(9));
  select jsonb_agg(to_jsonb(l)) into v from public.admin_list_desafios_bloqueados() l
   where l.user_id = public._t_u(4);
  perform public.admin_unblock_user(public._t_u(6));
  perform public.admin_unblock_user(public._t_u(6)); -- idempotente
  perform public.admin_unblock_user(public._t_u(4));
  perform public._t_as(null);
  assert v -> 0 ->> 'full_name' = 'Painel 4 onda3' and v -> 0 ->> 'blocked_by_name' = 'Admin onda3'
     and v -> 0 ->> 'motivo' = 'abuso onda3', 'lista: ' || v;

  assert public._t_status(1, 4) = 'banned', 'banimento fica';
  assert public._t_err(4, format('select public.request_join_challenge(%L)', v_codigo))
         = 'desafio_pedido_recusado', 'banido continua recusado';
  assert public._t_err(6, public._t_novo()) is null, 'desbloqueado cria';
  raise notice 'OK 7: bloqueio e gate';
end $$;

-- ---------------------------------------------------------------------
-- 8. Exclusão de conta
-- ---------------------------------------------------------------------
do $$
begin
  perform public._t_bloq(3);
  delete from public.profiles where id = public._t_u(3);
  assert not exists (select 1 from public.desafios_bloqueados where user_id = public._t_u(3)), 'cascade';

  delete from public.profiles where id = public._t_u(9);
  assert (select blocked_by is null from public.desafios_bloqueados where user_id = public._t_u(8)), 'set null';
  raise notice 'OK 8: exclusão de conta';
  raise notice 'DESAFIOS_MODERACAO_ADMIN: ALL PASS';
end $$;

rollback;
