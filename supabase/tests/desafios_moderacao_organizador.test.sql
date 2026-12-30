-- =====================================================================
-- Teste do banco dos Desafios, Fase 2 / T44 (2026-12-31): revisão pelo organizador
-- Cobre: list_challenge_reports, resolve_report (as quatro ações; remover participante e banir
--        deixam o lançamento "removido" de vez), selo, reports_open do detalhe e de my_challenges
--        contando itens (não denúncias) e a policy de storage que apaga a foto removida.
--
-- Transacional + ROLLBACK: não polui o banco. Rodar contra o LOCAL, depois de aplicar as
-- migrations até 20261231130000_desafios_moderacao_organizador.sql:
--   docker exec -i supabase_db_nutrion psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < supabase/tests/desafios_moderacao_organizador.test.sql
-- Saída esperada ao final: NOTICE "DESAFIOS_MODERACAO_ORGANIZADOR: ALL PASS".
--
-- Dados de teste: ids fixos 'de5af44e-...', nomes com sufixo "onda2". Os objetos de storage são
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
  select ('de5af44e-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function public._t_c(n int) returns uuid language sql immutable as $$
  select ('de5af44e-0000-0000-000c-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function public._t_e(n int) returns uuid language sql immutable as $$
  select ('de5af44e-0000-0000-000e-' || lpad(n::text, 12, '0'))::uuid;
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
create function public._t_apaga(p_user int, p_name text) returns bigint language sql as $$
  select public._t_rls(p_user, format(
    'delete from storage.objects where bucket_id = ''challenge-media'' and name = %L', p_name));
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
    'title', 'Treino onda2', 'started_at', public._t_hora('12:00'), 'total_minutes', 60,
    'photo_taken_at', public._t_hora('11:58'), 'photo_original_name', 'IMG_onda2.HEIC',
    'activities', jsonb_build_array(jsonb_build_object(
      'activity_key', 'outro', 'activity_label', 'Slackline onda2', 'duration_min', 60,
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
create function public._t_lista(p_user int, p_c int) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform public._t_as(public._t_u(p_user));
  select coalesce(jsonb_agg(to_jsonb(l) order by l.ord), '[]'::jsonb) into v
    from public.list_challenge_reports(public._t_c(p_c)) with ordinality
         as l(entry_id, user_id, full_name, avatar_url, title, started_at, local_day, total_minutes,
              points_raw, photo_path, oculto, denunciantes, motivos, detalhes, primeira_denuncia_at,
              activities, ord);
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
create function public._t_reserr(p_user int, p_e int, p_acao text) returns text language sql as $$
  select public._t_err(p_user, format('select public.resolve_report(%L, %L)', public._t_e(p_e), p_acao));
$$;
create function public._t_selo(p_user int) returns int language plpgsql as $$
declare v int;
begin
  perform public._t_as(public._t_u(p_user));
  v := public.challenge_pending_badge();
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
create function public._t_meus(p_user int, p_c int) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform public._t_as(public._t_u(p_user));
  select to_jsonb(m) into v from public.my_challenges() m where m.challenge_id = public._t_c(p_c);
  perform public._t_as(null);
  return v;
end;
$$;
create function public._t_detalhe(p_user int, p_e int) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform public._t_as(public._t_u(p_user));
  v := public.challenge_entry_detail(public._t_e(p_e));
  perform public._t_as(null);
  return v;
end;
$$;
create function public._t_feed3(p_user int, p_c int, p_e int) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform public._t_as(public._t_u(p_user));
  select to_jsonb(f) into v from public.challenge_feed_v3(public._t_c(p_c)) f where f.entry_id = public._t_e(p_e);
  perform public._t_as(null);
  return v;
end;
$$;

-- ---------------------------------------------------------------------
-- Seed: 1 dono · 2 e 3 membros · 4 e 5 membros (autores) · 6 pendente · 7 removido · 8 de fora
--       9 admin
-- ---------------------------------------------------------------------
insert into public.profiles (id, role, coach_id, user_number, full_name, avatar_url)
select public._t_u(n), 'comum', null, 9440 + n, 'Revisão ' || n || ' onda2', 'avatar-' || n || '-onda2'
  from generate_series(1, 8) n;
insert into public.admin_users (id, full_name) values (public._t_u(9), 'Admin onda2');
insert into public.challenge_terms_acceptances (user_id, version)
values (public._t_u(3), 'onda2'), (public._t_u(5), 'onda2');
insert into public.desafios_liberados (user_id, observacao)
values (public._t_u(3), 'teste onda2'), (public._t_u(5), 'teste onda2');

set local session_replication_role = origin;

-- 1 revisão (dono 1) · 2 encerrado (dono 1) · 3 de outro dono (2)
do $$
begin
  insert into public.challenges
    (id, owner_id, name, invite_code, starts_on, ends_on, scoring_preset, points_per_entry,
     max_entries_per_day, backlog_days, allow_other)
  select public._t_c(n), public._t_u(case when n = 3 then 2 else 1 end), 'Desafio ' || n || ' onda2',
         public._desafio_gerar_codigo(), public._t_hoje() - 8, public._t_hoje() + 20, 'presenca', 10, 10, 1, true
    from generate_series(1, 3) n;

  insert into public.challenge_members (challenge_id, user_id, role, status, decided_at)
  select public._t_c(1), public._t_u(u), case when u = 1 then 'owner' else 'member' end, 'active',
         now() - interval '10 days'
    from generate_series(1, 5) u;
  insert into public.challenge_members (challenge_id, user_id, role, status) values
    (public._t_c(1), public._t_u(6), 'member', 'pending'),
    (public._t_c(1), public._t_u(7), 'member', 'active'),
    (public._t_c(2), public._t_u(1), 'owner', 'active'),
    (public._t_c(2), public._t_u(2), 'member', 'active'),
    (public._t_c(2), public._t_u(4), 'member', 'active'),
    (public._t_c(2), public._t_u(8), 'member', 'pending'),
    (public._t_c(3), public._t_u(2), 'owner', 'active'),
    (public._t_c(3), public._t_u(4), 'member', 'active');
  -- Entrada antiga: a janela de lançamento conta a partir dela.
  update public.challenge_members set decided_at = now() - interval '10 days'
   where challenge_id in (public._t_c(2), public._t_c(3));
end $$;

-- Desafio 1: 10 de 4 · 11 do dono · 12 de 3 · 13 de 4 (já resolvida) · 15 de 5 · 16 de 5
-- Desafio 2: 20 de 4 · Desafio 3: 30 de 4
select public._t_add(4, 1, 10), public._t_add(1, 1, 11), public._t_add(3, 1, 12), public._t_add(4, 1, 13),
       public._t_add(5, 1, 15), public._t_add(5, 1, 16), public._t_add(4, 2, 20), public._t_add(4, 3, 30);

-- 14: lançamento de quem já foi removido (inserido direto).
insert into public.challenge_entries (id, challenge_id, user_id, title, started_at, total_minutes, local_day, points_raw)
values (public._t_e(14), public._t_c(1), public._t_u(7), 'Removido onda2', public._t_hora('10:00'), 30,
        public._t_hoje() - 1, 10);

select public._t_sobe(public._t_capa(1)), public._t_sobe(public._t_capa(3));
update public.challenges set cover_path = public._t_capa(1) where id = public._t_c(1);

-- Denúncias. 10: três pessoas (oculta na 2ª) · 12: uma · 11 (dono): duas · capa: uma
select public._t_denuncia(2, 'entry', public._t_e(10), 'spam');
select public._t_denuncia(3, 'entry', public._t_e(10), 'nudez', 'primeiro texto onda2');
select public._t_denuncia(5, 'entry', public._t_e(10), 'nudez', 'segundo texto onda2');
select public._t_denuncia(2, 'entry', public._t_e(12), 'outro', 'outro texto onda2');
select public._t_denuncia(2, 'entry', public._t_e(11)), public._t_denuncia(3, 'entry', public._t_e(11));
select public._t_denuncia(2, 'cover', public._t_c(1));
select public._t_denuncia(2, 'entry', public._t_e(13));
select public._t_denuncia(2, 'entry', public._t_e(14));
-- O autor do 14 sai do desafio depois de denunciado.
update public.challenge_members set status = 'removed'
 where challenge_id = public._t_c(1) and user_id = public._t_u(7);
select public._t_denuncia(2, 'entry', public._t_e(20));
update public.challenge_reports set resolved_at = now(), resolution = 'manter' where entry_id = public._t_e(13);

-- now() é o mesmo na transação inteira: a ordem das denúncias é fixada aqui.
update public.challenge_reports set created_at = now() - interval '3 hours'
 where entry_id = public._t_e(12);
update public.challenge_reports set created_at = now() - interval '2 hours'
 where entry_id = public._t_e(10) and reporter_id = public._t_u(2);
update public.challenge_reports set created_at = now() - interval '1 hour'
 where entry_id = public._t_e(10) and reporter_id = public._t_u(3);
update public.challenge_reports set created_at = now() - interval '30 minutes'
 where entry_id = public._t_e(10) and reporter_id = public._t_u(5);

-- O desafio 2 encerra depois de lançado e denunciado.
update public.challenges set starts_on = public._t_hoje() - 30, ends_on = public._t_hoje() - 1
 where id = public._t_c(2);

-- ---------------------------------------------------------------------
-- 1. Permissões
-- ---------------------------------------------------------------------
do $$
declare v_fn text;
begin
  foreach v_fn in array array[
    'public.list_challenge_reports(uuid)', 'public.resolve_report(uuid, text)',
    'public.challenge_pending_badge()', 'public.challenge_detail(uuid)', 'public.my_challenges()',
    'public._challenge_media_pode_apagar_moderacao(text)'
  ] loop
    assert has_function_privilege('authenticated', v_fn, 'execute')
       and not has_function_privilege('anon', v_fn, 'execute'), 'grants: ' || v_fn;
  end loop;
  foreach v_fn in array array[
    'public._challenge_resolver_denuncias(text, uuid, text)', 'public._challenge_denuncias_a_revisar(uuid)',
    'public._challenge_remover_lancamento(uuid)'
  ] loop
    assert not has_function_privilege('authenticated', v_fn, 'execute')
       and not has_function_privilege('anon', v_fn, 'execute'), 'interna: ' || v_fn;
  end loop;
  raise notice 'OK 1: grants';
end $$;

-- ---------------------------------------------------------------------
-- 2. Lista do organizador
-- ---------------------------------------------------------------------
do $$
declare v jsonb; x jsonb;
begin
  v := public._t_lista(1, 1);
  -- Fora: o do dono (11), capa, autor removido (14) e denúncia já resolvida (13).
  assert jsonb_array_length(v) = 2
     and v -> 0 ->> 'entry_id' = public._t_e(12)::text
     and v -> 1 ->> 'entry_id' = public._t_e(10)::text, 'itens e ordem: ' || v;

  x := v -> 1;
  assert x ->> 'user_id' = public._t_u(4)::text and x ->> 'full_name' = 'Revisão 4 onda2'
     and x ->> 'avatar_url' = 'avatar-4-onda2', 'autor: ' || x;
  assert x ->> 'title' = 'Treino onda2' and x ->> 'photo_path' = public._t_path(1, 4, 10)
     and x #>> '{activities,0,label}' = 'Slackline onda2', 'sem máscara: ' || x;
  assert (x ->> 'oculto')::boolean and (x ->> 'denunciantes')::int = 3, 'oculto e pessoas: ' || x;
  assert x -> 'motivos' = '[{"reason":"nudez","count":2},{"reason":"spam","count":1}]'::jsonb, 'motivos: ' || x;
  assert x -> 'detalhes' = '["segundo texto onda2","primeiro texto onda2"]'::jsonb, 'detalhes: ' || x;
  assert (x ->> 'primeira_denuncia_at')::timestamptz = now() - interval '2 hours'
     and (x ->> 'total_minutes')::int = 60 and (x ->> 'points_raw')::int > 0
     and (x ->> 'local_day')::date = public._t_hoje() - 1, 'campos: ' || x;
  assert not (v -> 0 ->> 'oculto')::boolean and (v -> 0 ->> 'denunciantes')::int = 1, '12: ' || v;

  assert public._t_err(3, format('select * from public.list_challenge_reports(%L)', public._t_c(1)))
         = 'desafio_sem_permissao', 'membro';
  assert public._t_err(8, format('select * from public.list_challenge_reports(%L)', public._t_c(1)))
         = 'desafio_nao_encontrado', 'de fora';
  assert public._t_err(6, format('select * from public.list_challenge_reports(%L)', public._t_c(1)))
         = 'desafio_nao_encontrado', 'pendente';
  raise notice 'OK 2: lista';
end $$;

-- ---------------------------------------------------------------------
-- 3. Selo, reports_open e my_challenges contam ITENS a revisar (o 10 tem 3 denúncias = 1 item)
-- ---------------------------------------------------------------------
do $$
declare v jsonb;
begin
  assert public._t_selo(1) = 3, 'selo: 1 pedido + 2 itens, veio ' || public._t_selo(1);
  assert public._t_selo(3) = 0, 'selo de membro';
  v := public._t_desafio(1, 1);
  assert (v ->> 'reports_open')::int = 2 and (v ->> 'pending_requests')::int = 1
     and (v ->> 'capa_em_moderacao')::boolean, 'detalhe do dono: ' || v;
  assert (public._t_desafio(3, 1) ->> 'reports_open')::int = 0, 'detalhe de membro';
  v := public._t_meus(1, 1);
  assert (v ->> 'reports_open')::int = 2 and (v ->> 'pending_requests')::int = 1, 'my_challenges do dono: ' || v;
  assert (public._t_meus(1, 2) ->> 'reports_open')::int = 1, 'my_challenges do encerrado';
  assert (public._t_meus(3, 1) ->> 'reports_open')::int = 0, 'my_challenges de membro';
  raise notice 'OK 3: selo e reports_open';
end $$;

-- ---------------------------------------------------------------------
-- 4. Recusas de resolve_report: nada muda
-- ---------------------------------------------------------------------
do $$
declare v_antes int;
begin
  select count(*) into v_antes from public.challenge_reports
   where challenge_id = public._t_c(1) and resolved_at is null;
  assert public._t_reserr(1, 10, 'apagar') = 'denuncia_acao_invalida', 'ação inválida';
  assert public._t_reserr(1, 10, null) = 'denuncia_acao_invalida', 'ação nula';
  assert public._t_reserr(1, 99, 'manter') = 'desafio_nao_encontrado', 'inexistente';
  assert public._t_reserr(3, 10, 'manter') = 'desafio_sem_permissao', 'membro';
  assert public._t_reserr(4, 10, 'manter') = 'desafio_sem_permissao', 'autor';
  assert public._t_reserr(8, 10, 'manter') = 'desafio_nao_encontrado', 'de fora';
  assert public._t_reserr(1, 11, 'manter') = 'denuncia_nao_encontrada', 'lançamento do dono';
  assert public._t_reserr(1, 13, 'manter') = 'denuncia_nao_encontrada', 'já resolvida';
  assert public._t_reserr(1, 14, 'banir') = 'denuncia_nao_encontrada', 'autor removido';
  assert (select count(*) from public.challenge_reports
           where challenge_id = public._t_c(1) and resolved_at is null) = v_antes
     and (select hidden_at is not null and photo_status = 'visible'
            from public.challenge_entries where id = public._t_e(10)), 'nada mudou';
  raise notice 'OK 4: recusas';
end $$;

-- ---------------------------------------------------------------------
-- 5. Remover foto
-- ---------------------------------------------------------------------
do $$
declare v jsonb; v_pts int;
begin
  select points_raw into v_pts from public.challenge_entries where id = public._t_e(10);
  v := public._t_resolve(1, 10, 'remover_foto');
  assert v = jsonb_build_object('acao', 'remover_foto', 'foto_para_apagar', public._t_path(1, 4, 10)), 'retorno: ' || v;
  assert (select photo_status = 'removed' and hidden_at is null and points_raw = v_pts
               and photo_path = public._t_path(1, 4, 10)
            from public.challenge_entries where id = public._t_e(10)), 'lançamento';
  assert (select count(*) = 3 and bool_and(resolved_at is not null and resolved_by = public._t_u(1)
                                           and resolution = 'remover_foto')
            from public.challenge_reports where entry_id = public._t_e(10)), 'denúncias fechadas';
  assert public._t_reserr(1, 10, 'manter') = 'denuncia_nao_encontrada', 'de novo';
  assert public._t_selo(1) = 2, 'selo depois: ' || public._t_selo(1);
  assert (public._t_desafio(1, 1) ->> 'reports_open')::int = 1
     and (public._t_meus(1, 1) ->> 'reports_open')::int = 1, 'reports_open depois';
  assert jsonb_array_length(public._t_lista(1, 1)) = 1, 'saiu da lista';

  -- Sem foto visível: não há o que remover; a lista não devolve o caminho.
  perform public._t_denuncia(4, 'entry', public._t_e(16));
  update public.challenge_entries set photo_status = 'removed' where id = public._t_e(16);
  assert public._t_reserr(1, 16, 'remover_foto') = 'denuncia_acao_invalida', 'sem foto visível';
  assert (select x ->> 'photo_path' is null from jsonb_array_elements(public._t_lista(1, 1)) x
           where x ->> 'entry_id' = public._t_e(16)::text), 'lista sem a foto removida';
  assert public._t_resolve(1, 16, 'manter') = '{"acao":"manter","foto_para_apagar":null}', 'manter sem foto';
  raise notice 'OK 5: remover foto';
end $$;

-- ---------------------------------------------------------------------
-- 6. Manter: volta para todos, menos para quem denunciou
-- ---------------------------------------------------------------------
do $$
declare v jsonb;
begin
  perform public._t_denuncia(2, 'entry', public._t_e(15));
  perform public._t_denuncia(3, 'entry', public._t_e(15));
  assert public._t_feed3(4, 1, 15) ->> 'moderacao' = 'oculto', 'oculto antes';
  v := public._t_resolve(1, 15, 'manter');
  assert v = '{"acao":"manter","foto_para_apagar":null}', 'retorno: ' || v;
  assert (select hidden_at is null and photo_status = 'visible'
            from public.challenge_entries where id = public._t_e(15)), 'hidden_at';
  assert public._t_feed3(4, 1, 15) ->> 'moderacao' is null
     and public._t_feed3(4, 1, 15) ->> 'title' = 'Treino onda2', 'volta para os demais';
  assert public._t_feed3(2, 1, 15) ->> 'moderacao' = 'denunciado'
     and public._t_feed3(3, 1, 15) ->> 'moderacao' = 'denunciado', 'continua denunciado';
  assert (select count(*) = 2 and bool_and(resolved_by = public._t_u(1) and resolution = 'manter')
            from public.challenge_reports where entry_id = public._t_e(15)), 'fechadas';
  raise notice 'OK 6: manter';
end $$;

-- ---------------------------------------------------------------------
-- 7. Remover participante e banir: o lançamento sai de vez ("removido"), não fica "em revisão"
-- ---------------------------------------------------------------------
do $$
declare v jsonb; v_codigo text; v_pts int;
begin
  select invite_code into v_codigo from public.challenges where id = public._t_c(1);
  select points_raw into v_pts from public.challenge_entries where id = public._t_e(12);

  -- O 12 tem 1 denúncia só: não estava oculto.
  v := public._t_resolve(1, 12, 'remover_participante');
  assert v = jsonb_build_object('acao', 'remover_participante', 'foto_para_apagar', public._t_path(1, 3, 12)),
    'retorno: ' || v;
  assert (select status = 'removed' and decided_by = public._t_u(1) and decided_at is not null
            from public.challenge_members where challenge_id = public._t_c(1) and user_id = public._t_u(3)), 'removed';
  assert (select removed_at is not null and hidden_at is not null and photo_status = 'removed' and points_raw = v_pts
            from public.challenge_entries where id = public._t_e(12)), 'removido de vez';
  assert (select bool_and(resolution = 'remover_participante' and resolved_by = public._t_u(1))
            from public.challenge_reports where entry_id = public._t_e(12)), 'fechadas';
  assert public._t_err(3, format('select public.request_join_challenge(%L)', v_codigo)) is null, 'pode pedir';
  assert (select status = 'pending' from public.challenge_members
           where challenge_id = public._t_c(1) and user_id = public._t_u(3)), 'pediu de novo';

  -- Volta ao desafio: "removido" para ele e para os outros, sem foto nem título, sem denunciar de novo.
  update public.challenge_members set status = 'active', decided_at = now()
   where challenge_id = public._t_c(1) and user_id = public._t_u(3);
  v := public._t_feed3(3, 1, 12);
  assert v ->> 'moderacao' = 'removido' and v ->> 'title' = '' and v ->> 'photo_path' is null, 'autor: ' || v;
  v := public._t_feed3(4, 1, 12);
  assert v ->> 'moderacao' = 'removido' and v ->> 'title' = '' and v ->> 'photo_path' is null, 'outro: ' || v;
  v := public._t_detalhe(3, 12);
  assert v ->> 'moderacao' = 'removido' and not (v ->> 'pode_editar')::boolean and v ->> 'title' = '', 'detalhe do autor: ' || v;
  v := public._t_detalhe(4, 12);
  assert v ->> 'moderacao' = 'removido' and not (v ->> 'pode_denunciar')::boolean, 'detalhe de outro: ' || v;
  assert public._t_err(4, format('select public.report_content(''entry'', %L, ''spam'')', public._t_e(12)))
         = 'denuncia_invalida', 'não volta para a revisão';
  assert public._t_rls(3, format('delete from public.challenge_entries where id = %L', public._t_e(12))) = 0,
    'autor não apaga';
  assert jsonb_array_length(public._t_lista(1, 1)) = 0, 'fora da lista';
end $$;

do $$
declare v jsonb; v_codigo text;
begin
  select invite_code into v_codigo from public.challenges where id = public._t_c(1);
  -- 15 já foi mantido; uma pessoa que ainda não tinha denunciado denuncia de novo.
  perform public._t_denuncia(4, 'entry', public._t_e(15));
  update public.challenge_entries set hidden_at = now() where id = public._t_e(15);
  v := public._t_resolve(1, 15, 'banir');
  assert v = jsonb_build_object('acao', 'banir', 'foto_para_apagar', public._t_path(1, 5, 15)), 'retorno: ' || v;
  assert (select status = 'banned' and decided_by = public._t_u(1)
            from public.challenge_members where challenge_id = public._t_c(1) and user_id = public._t_u(5)), 'banned';
  assert (select removed_at is not null and hidden_at is not null and photo_status = 'removed'
            from public.challenge_entries where id = public._t_e(15)), 'removido de vez';
  assert exists (select 1 from public.challenge_reports
                  where entry_id = public._t_e(15) and reporter_id = public._t_u(4)
                    and resolution = 'banir' and resolved_by = public._t_u(1)), 'fechada';
  assert public._t_err(5, format('select public.request_join_challenge(%L)', v_codigo))
         = 'desafio_pedido_recusado', 'novo pedido recusado';
  raise notice 'OK 7: remover participante e banir';
end $$;

-- ---------------------------------------------------------------------
-- 8. Encerrado não conta no selo
-- ---------------------------------------------------------------------
do $$
begin
  assert (public._t_desafio(1, 2) ->> 'reports_open')::int = 1, 'encerrado ainda revisável';
  -- Desafio 1: só o pedido do 6 (o 3 voltou na seção 7); o encerrado (pedido e denúncia) não entra.
  assert public._t_selo(1) = 1, 'selo sem o encerrado: ' || public._t_selo(1);
  raise notice 'OK 8: encerrado';
end $$;

-- ---------------------------------------------------------------------
-- 9. Storage: apagar a foto removida
-- ---------------------------------------------------------------------
do $$
declare
  v_removida text := public._t_path(1, 4, 10);
  v_outro text := public._t_path(3, 4, 30);
  v_solta text := public._t_path(1, 4, 99);
begin
  update public.challenge_entries set photo_status = 'removed' where id = public._t_e(30);

  assert public._t_apaga(2, v_removida) = 0, 'outro membro';
  assert public._t_apaga(4, v_removida) = 0, 'autor não apaga a foto em uso';
  assert public._t_apaga(1, public._t_path(1, 4, 13)) = 0, 'foto visível';
  assert public._t_apaga(1, v_outro) = 0, 'foto removida de outro desafio';
  assert public._t_apaga(1, v_removida) = 1, 'dono apaga a removida';

  -- Policies antigas: o autor apaga o arquivo que ninguém usa; o dono, a capa sem moderação.
  perform public._t_sobe(v_solta);
  assert public._t_apaga(4, v_solta) = 1, 'autor';
  update public.challenge_reports set resolved_at = now()
   where challenge_id = public._t_c(1) and target = 'cover';
  assert public._t_apaga(1, public._t_capa(1)) = 1, 'capa do dono';

  assert public._t_apaga(9, public._t_path(1, 4, 13)) = 1, 'admin: foto visível';
  assert public._t_apaga(9, v_outro) = 1, 'admin: outro desafio';
  assert public._t_apaga(9, public._t_capa(3)) = 1, 'admin: capa';
  perform public._t_sobe(public._t_c(1)::text || '/onda2.txt');
  assert public._t_apaga(9, public._t_c(1)::text || '/onda2.txt') = 0, 'admin: fora do formato';
  raise notice 'OK 9: storage';
  raise notice 'DESAFIOS_MODERACAO_ORGANIZADOR: ALL PASS';
end $$;

rollback;
