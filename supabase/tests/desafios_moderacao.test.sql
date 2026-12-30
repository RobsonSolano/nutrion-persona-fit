-- =====================================================================
-- Teste do banco dos Desafios, Fase 2 / T40 (2026-12-31): moderação
-- Cobre: report_content (recusas e ocultação na 2ª pessoa), máscaras no feed, no detalhe e na
--        capa, bloqueio no app, leitura de fotos no storage, travas de editar, apagar e trocar a
--        capa, push_history 'duplicate' e a exclusão em cascata.
--
-- Transacional + ROLLBACK: não polui o banco. Rodar contra o LOCAL, depois de aplicar as
-- migrations até 20261231120000_desafios_moderacao.sql:
--   docker exec -i supabase_db_nutrion psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < supabase/tests/desafios_moderacao.test.sql
-- Saída esperada ao final: NOTICE "DESAFIOS_MODERACAO: ALL PASS".
--
-- Dados de teste: ids fixos 'de5af40e-...', nomes com sufixo "onda1". Os objetos de storage são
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
  select ('de5af40e-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function public._t_c(n int) returns uuid language sql immutable as $$
  select ('de5af40e-0000-0000-000c-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function public._t_e(n int) returns uuid language sql immutable as $$
  select ('de5af40e-0000-0000-000e-' || lpad(n::text, 12, '0'))::uuid;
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
create function public._t_le(p_user int, p_name text) returns bigint language sql as $$
  select public._t_rls(p_user, format(
    'select 1 from storage.objects where bucket_id = ''challenge-media'' and name = %L', p_name));
$$;
create function public._t_grava(p_user int, p_name text) returns bigint language sql as $$
  select public._t_rls(p_user, format(
    'insert into storage.objects (bucket_id, name) values (''challenge-media'', %L)', p_name));
$$;
create function public._t_sobrescreve(p_user int, p_name text) returns bigint language sql as $$
  select public._t_rls(p_user, format(
    'update storage.objects set metadata = ''{}'' where bucket_id = ''challenge-media'' and name = %L', p_name));
$$;
create function public._t_apaga(p_user int, p_name text) returns bigint language sql as $$
  select public._t_rls(p_user, format(
    'delete from storage.objects where bucket_id = ''challenge-media'' and name = %L', p_name));
$$;

-- Lançamento p_e do usuário no desafio p_c: uma atividade Outro com nome livre.
create function public._t_payload(p_c int, p_e int) returns jsonb language sql as $$
  select jsonb_build_object(
    'challenge_id', public._t_c(p_c), 'entry_id', public._t_e(p_e), 'checkin_id', public._t_e(p_e),
    'title', 'Treino onda1', 'started_at', public._t_hora('12:00'), 'total_minutes', 60,
    'activities', jsonb_build_array(jsonb_build_object(
      'activity_key', 'outro', 'activity_label', 'Slackline onda1', 'duration_min', 60,
      'started_at', public._t_hora('12:00'))));
$$;
create function public._t_add(p_user int, p_c int, p_e int) returns void language plpgsql as $$
begin
  insert into storage.objects (bucket_id, name) values ('challenge-media', public._t_path(p_c, p_user, p_e));
  perform public._t_as(public._t_u(p_user));
  perform public.add_challenge_checkin(public._t_payload(p_c, p_e) || jsonb_build_object(
    'photo_taken_at', public._t_hora('11:58'), 'photo_original_name', 'IMG_onda1.HEIC'));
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
create function public._t_denerr(p_user int, p_target text, p_id uuid, p_reason text default 'spam',
  p_details text default null) returns text language sql as $$
  select public._t_err(p_user, format('select public.report_content(%L, %L, %L, %L)',
                                      p_target, p_id, p_reason, p_details));
$$;
-- Linha do lançamento p_e em cada feed, como o usuário n (null = não veio).
create function public._t_feed3(p_user int, p_c int, p_e int) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform public._t_as(public._t_u(p_user));
  select to_jsonb(f) into v from public.challenge_feed_v3(public._t_c(p_c)) f where f.entry_id = public._t_e(p_e);
  perform public._t_as(null);
  return v;
end;
$$;
create function public._t_antigos(p_user int, p_c int, p_e int) returns int language plpgsql as $$
declare v int;
begin
  perform public._t_as(public._t_u(p_user));
  select (select count(*) from public.challenge_feed(public._t_c(p_c)) a where a.entry_id = public._t_e(p_e))
       + (select count(*) from public.challenge_feed_v2(public._t_c(p_c)) b where b.entry_id = public._t_e(p_e))
    into v;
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
create function public._t_rank(p_user int, p_c int, p_quem int) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform public._t_as(public._t_u(p_user));
  select to_jsonb(l) into v from public.challenge_leaderboard(public._t_c(p_c), 'all') l
   where l.user_id = public._t_u(p_quem);
  perform public._t_as(null);
  return v;
end;
$$;

-- ---------------------------------------------------------------------
-- Seed: 1 dono · 2 A · 3 B · 4 C (autor) · 5 D · 6 pendente · 7 removido · 8 de fora · 9 admin
-- ---------------------------------------------------------------------
insert into public.profiles (id, role, coach_id, user_number, full_name, avatar_url)
select public._t_u(n), 'comum', null, 9400 + n, 'Moderação ' || n || ' onda1', 'avatar-' || n || '-onda1'
  from generate_series(1, 8) n;
insert into public.admin_users (id, full_name) values (public._t_u(9), 'Admin onda1');

set local session_replication_role = origin;

-- 1 denúncias · 2 segundo desafio (bloqueio em todos) · 3 capa denunciada · 4 capa sem foto
do $$
declare n int;
begin
  for n in 1..4 loop
    insert into public.challenges
      (id, owner_id, name, invite_code, starts_on, ends_on, scoring_preset, points_per_entry,
       max_entries_per_day, backlog_days, allow_other)
    values (public._t_c(n), public._t_u(1), 'Desafio ' || n || ' onda1', public._desafio_gerar_codigo(),
            public._t_hoje() - 8, public._t_hoje() + 20, 'presenca', 10, 10, 1, true);
    insert into public.challenge_members (challenge_id, user_id, role, status, decided_at)
    select public._t_c(n), public._t_u(u), case when u = 1 then 'owner' else 'member' end, 'active',
           now() - interval '10 days'
      from generate_series(1, 5) u;
    insert into public.challenge_members (challenge_id, user_id, role, status) values
      (public._t_c(n), public._t_u(6), 'member', 'pending'),
      (public._t_c(n), public._t_u(7), 'member', 'removed');
  end loop;
end $$;

-- 10 de C (vai ser ocultado) · 11 do dono · 12 de C (foto removida) · 13 de C (apagável)
-- 14 de C (editável) · 20 de C no desafio 2
select public._t_add(4, 1, 10), public._t_add(1, 1, 11), public._t_add(4, 1, 12),
       public._t_add(4, 1, 13), public._t_add(4, 1, 14), public._t_add(4, 2, 20);

insert into storage.objects (bucket_id, name)
values ('challenge-media', public._t_capa(1)), ('challenge-media', public._t_capa(3));
update public.challenges set cover_path = public._t_capa(n)
  from unnest(array[1, 3]) n where id = public._t_c(n);

-- ---------------------------------------------------------------------
-- 1. Permissões, RLS e catálogo
-- ---------------------------------------------------------------------
do $$
declare v_fn text;
begin
  foreach v_fn in array array[
    'public.report_content(text, uuid, text, text)', 'public.block_user(uuid)', 'public.unblock_user(uuid)',
    'public.list_blocked_users()', 'public.challenge_feed_v3(uuid, timestamptz, uuid, int)'
  ] loop
    assert has_function_privilege('authenticated', v_fn, 'execute')
       and not has_function_privilege('anon', v_fn, 'execute'), 'grants: ' || v_fn;
  end loop;
  foreach v_fn in array array[
    'public._challenge_moderacao(timestamptz, uuid, uuid, boolean, boolean)', 'public._challenge_bloqueei(uuid)',
    'public._challenge_mascarado(text)', 'public._challenge_denunciei(text, uuid)',
    'public._challenge_lancamento_em_moderacao(timestamptz, text)',
    'public._challenge_denunciantes_abertos(text, uuid)', 'public._challenge_capa_em_moderacao(uuid)'
  ] loop
    assert not has_function_privilege('authenticated', v_fn, 'execute')
       and not has_function_privilege('anon', v_fn, 'execute'), 'interna: ' || v_fn;
  end loop;

  assert public._t_rls(2, 'select 1 from public.challenge_reports') = -1, 'denúncias sem select direto';
  assert public._t_rls(2, format(
    'insert into public.challenge_reports (challenge_id, target, reporter_id, reason) values (%L, ''cover'', %L, ''spam'')',
    public._t_c(1), public._t_u(2))) = -1, 'denúncias sem insert direto';
  assert public._t_rls(2, format('insert into public.user_blocks (blocker_id, blocked_id) values (%L, %L)',
    public._t_u(3), public._t_u(4))) = -1, 'não bloqueia em nome de outro';
  assert exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
                  where t.typname = 'push_type' and e.enumlabel = 'challenge_content_reported'), 'push_type';
  raise notice 'OK 1: grants, RLS e push_type';
end $$;

-- ---------------------------------------------------------------------
-- 2. Recusas, na ordem do contrato; nada é gravado
-- ---------------------------------------------------------------------
do $$
declare v_e uuid := public._t_e(10); v_c uuid := public._t_c(1);
begin
  assert public._t_denerr(2, 'perfil', v_e, 'xx') = 'denuncia_invalida', 'alvo';
  assert public._t_denerr(2, null, v_e) = 'denuncia_invalida', 'alvo nulo';
  assert public._t_denerr(2, 'entry', public._t_e(99), 'xx') = 'denuncia_motivo_invalido', 'motivo antes do item';
  assert public._t_denerr(2, 'entry', v_e, null) = 'denuncia_motivo_invalido', 'motivo nulo';
  assert public._t_denerr(2, 'entry', v_e, 'outro') = 'denuncia_detalhe_invalido', 'outro sem texto';
  assert public._t_denerr(2, 'entry', v_e, 'outro', '   ') = 'denuncia_detalhe_invalido', 'outro em branco';
  assert public._t_denerr(2, 'entry', v_e, 'spam', repeat('a', 201)) = 'denuncia_detalhe_invalido', '201';
  assert public._t_denerr(2, 'entry', public._t_e(99)) = 'desafio_nao_encontrado', 'inexistente';
  assert public._t_denerr(6, 'entry', v_e) = 'desafio_nao_encontrado', 'pendente';
  assert public._t_denerr(7, 'entry', v_e) = 'desafio_nao_encontrado', 'removido';
  assert public._t_denerr(8, 'entry', v_e) = 'desafio_nao_encontrado', 'de fora';
  assert public._t_denerr(8, 'cover', v_c) = 'desafio_nao_encontrado', 'de fora na capa';
  assert public._t_denerr(4, 'entry', v_e) = 'denuncia_invalida', 'próprio lançamento';
  assert public._t_denerr(1, 'cover', v_c) = 'denuncia_invalida', 'dono na capa';
  assert public._t_denerr(2, 'cover', public._t_c(4)) = 'denuncia_invalida', 'capa sem foto';
  assert not exists (select 1 from public.challenge_reports
                      where challenge_id in (public._t_c(1), public._t_c(4))), 'nada gravado';
  raise notice 'OK 2: recusas';
end $$;

-- ---------------------------------------------------------------------
-- 3. 1ª denúncia some para quem denunciou; 2ª pessoa oculta para todos
-- ---------------------------------------------------------------------
do $$
declare
  v jsonb; f jsonb; v_rank jsonb; v_pts int;
begin
  v_rank := public._t_rank(5, 1, 4);
  select points_raw into v_pts from public.challenge_entries where id = public._t_e(10);

  v := public._t_denuncia(2, 'entry', public._t_e(10), 'outro', repeat('a', 200));
  assert v = '{"ocultou": false, "avisar_organizador": false}', '1ª: ' || v;

  f := public._t_feed3(2, 1, 10);
  assert f ->> 'moderacao' = 'denunciado' and f ->> 'title' = '' and f ->> 'photo_path' is null
     and f #>> '{activities,0,label}' = 'Outro' and (f ->> 'points_raw')::int = v_pts, 'máscara de A: ' || f;
  f := public._t_feed3(3, 1, 10);
  assert f ->> 'moderacao' is null and f ->> 'title' = 'Treino onda1' and f ->> 'photo_path' is not null
     and f #>> '{activities,0,label}' = 'Slackline onda1', 'B vê normal: ' || f;
  assert public._t_antigos(2, 1, 10) = 0 and public._t_antigos(3, 1, 10) = 2, 'feeds antigos com 1 denúncia';
  assert public._t_denerr(2, 'entry', public._t_e(10)) = 'denuncia_duplicada', 'duplicada';
  assert (select hidden_at is null from public.challenge_entries where id = public._t_e(10)),
    'mesma pessoa 2x não oculta';

  v := public._t_det(2, 10);
  assert v ->> 'moderacao' = 'denunciado' and v ->> 'title' = '' and v ->> 'photo_path' is null
     and v ->> 'photo_original_name' is null and v #>> '{activities,0,label}' = 'Outro'
     and not (v ->> 'pode_denunciar')::boolean, 'detalhe de A: ' || v;
  v := public._t_det(3, 10);
  assert v ->> 'moderacao' is null and (v ->> 'pode_denunciar')::boolean
     and v ->> 'photo_original_name' = 'IMG_onda1.HEIC' and not (v ->> 'foto_removida')::boolean, 'detalhe de B';
  v := public._t_det(4, 10);
  assert not (v ->> 'pode_denunciar')::boolean and (v ->> 'pode_editar')::boolean, 'autor';

  v := public._t_denuncia(3, 'entry', public._t_e(10), 'nudez');
  assert v = '{"ocultou": true, "avisar_organizador": true}', '2ª: ' || v;
  assert (select hidden_at is not null from public.challenge_entries where id = public._t_e(10)), 'hidden_at';
  f := public._t_feed3(5, 1, 10);
  assert f ->> 'moderacao' = 'oculto' and f ->> 'title' = '' and f ->> 'photo_path' is null
     and f #>> '{activities,0,label}' = 'Outro', 'D: ' || f;
  f := public._t_feed3(4, 1, 10);
  assert f ->> 'moderacao' = 'em_revisao' and f ->> 'title' = 'Treino onda1' and f ->> 'photo_path' is not null
     and f #>> '{activities,0,label}' = 'Slackline onda1', 'autor: ' || f;
  assert public._t_antigos(5, 1, 10) = 0 and public._t_antigos(4, 1, 10) = 2, 'feeds antigos: oculto';
  assert public._t_det(5, 10) ->> 'moderacao' = 'oculto' and public._t_det(5, 10) ->> 'title' = '', 'detalhe D';
  v := public._t_det(4, 10);
  assert v ->> 'moderacao' = 'em_revisao' and not (v ->> 'pode_editar')::boolean, 'autor em revisão: ' || v;
  assert public._t_rank(5, 1, 4) = v_rank, 'ranking não muda';
  assert (select points_raw from public.challenge_entries where id = public._t_e(10)) = v_pts, 'pontos';

  -- Uma 3ª denúncia não volta a "ocultar" (o push é um só).
  assert public._t_denuncia(5, 'entry', public._t_e(10)) = '{"ocultou": false, "avisar_organizador": false}', '3ª';

  -- Quem denunciou continua sem ver depois da revisão ("manter").
  update public.challenge_reports set resolved_at = now() where entry_id = public._t_e(10);
  update public.challenge_entries set hidden_at = null where id = public._t_e(10);
  assert public._t_feed3(2, 1, 10) ->> 'moderacao' = 'denunciado', 'denunciado para sempre';
  assert public._t_feed3(1, 1, 10) ->> 'moderacao' is null, 'os demais voltam a ver';
  update public.challenge_entries set hidden_at = now() where id = public._t_e(10);

  -- Lançamento do próprio dono: oculta, mas não avisa o organizador.
  perform public._t_denuncia(2, 'entry', public._t_e(11));
  assert public._t_denuncia(3, 'entry', public._t_e(11)) = '{"ocultou": true, "avisar_organizador": false}', 'dono';

  -- RLS: o texto oculto também não sai pela leitura direta da tabela.
  assert public._t_rls(5, format('select 1 from public.challenge_entries where id = %L', public._t_e(10))) = 0
     and public._t_rls(5, format('select 1 from public.challenge_entry_activities where entry_id = %L',
                                 public._t_e(10))) = 0, 'oculto fora do select direto';
  assert public._t_rls(4, format('select 1 from public.challenge_entries where id = %L', public._t_e(10))) = 1
     and public._t_rls(5, format('select 1 from public.challenge_entries where id = %L', public._t_e(14))) = 1,
    'autor e itens normais seguem legíveis';
  raise notice 'OK 3: denúncia e ocultação';
end $$;

-- ---------------------------------------------------------------------
-- 4. Editar e apagar o lançamento em moderação
-- ---------------------------------------------------------------------
do $$
declare v_n int;
begin
  update public.challenge_entries set photo_status = 'removed' where id = public._t_e(12);
  assert (public._t_det(4, 12) ->> 'foto_removida')::boolean
     and not (public._t_det(4, 12) ->> 'pode_editar')::boolean
     and public._t_det(4, 12) ->> 'photo_path' is null, 'foto removida no detalhe';

  select count(*) into v_n from public.challenge_reports where entry_id = public._t_e(10);
  assert public._t_err(4, format('select public.update_challenge_checkin(%L, %L)',
    public._t_e(10), public._t_payload(1, 10) || '{"title": "Trocado onda1"}')) = 'lancamento_em_moderacao', 'editar oculto';
  assert public._t_err(4, format('select public.update_challenge_checkin(%L, %L)',
    public._t_e(12), public._t_payload(1, 12) || '{"title": "Trocado onda1"}')) = 'lancamento_em_moderacao', 'editar removida';
  assert (select bool_and(title = 'Treino onda1') from public.challenge_entries
           where id in (public._t_e(10), public._t_e(12))), 'nada mudou';
  assert public._t_err(4, format('select public.delete_challenge_entry(%L)', public._t_e(10)))
         = 'lancamento_em_moderacao', 'apagar oculto';
  assert public._t_err(4, format('select public.delete_challenge_entry(%L)', public._t_e(12)))
         = 'lancamento_em_moderacao', 'apagar removida';
  -- O delete direto pela tabela (policy) também recusa.
  assert public._t_rls(4, format('delete from public.challenge_entries where id in (%L, %L)',
    public._t_e(10), public._t_e(12))) = 0, 'delete direto';
  assert (select count(*) from public.challenge_entries where id in (public._t_e(10), public._t_e(12))) = 2
     and (select count(*) from public.challenge_reports where entry_id = public._t_e(10)) = v_n, 'seguem no banco';

  assert public._t_err(4, format('select public.update_challenge_checkin(%L, %L)',
    public._t_e(14), public._t_payload(1, 14) || '{"title": "Editado onda1"}')) is null, 'edita sem moderação';
  assert public._t_err(4, format('select public.delete_challenge_entry(%L)', public._t_e(13))) is null, 'apagar';
  assert not exists (select 1 from public.challenge_entries where id = public._t_e(13)), 'apaga sem moderação';

  -- O prazo de 24 h continua valendo primeiro.
  update public.challenge_entries set created_at = now() - interval '25 hours' where id = public._t_e(10);
  assert public._t_err(4, format('select public.delete_challenge_entry(%L)', public._t_e(10)))
         = 'lancamento_prazo_apagar', 'prazo de apagar';
  assert public._t_err(4, format('select public.update_challenge_checkin(%L, %L)',
    public._t_e(10), public._t_payload(1, 10))) = 'lancamento_prazo_editar', 'prazo de editar';
  raise notice 'OK 4: editar e apagar';
end $$;

-- ---------------------------------------------------------------------
-- 5. Storage: fotos de lançamento
-- ---------------------------------------------------------------------
do $$
declare p text;
begin
  -- 10 oculto e 12 com foto removida, ambos de C.
  foreach p in array array[public._t_path(1, 4, 10), public._t_path(1, 4, 12)] loop
    assert public._t_le(4, p) = 1, 'autor lê';
    assert public._t_le(1, p) = 1, 'dono do desafio lê';
    assert public._t_le(9, p) = 1, 'admin lê';
    assert public._t_le(5, p) = 0, 'outro membro não lê';
  end loop;
  assert public._t_le(5, public._t_path(1, 4, 14)) = 1, 'foto normal: membro lê';
  assert public._t_le(8, public._t_path(1, 4, 14)) = 0, 'de fora não lê';
  raise notice 'OK 5: leitura das fotos';
end $$;

-- ---------------------------------------------------------------------
-- 6. Capa: denúncia, trava da troca e ocultação
-- ---------------------------------------------------------------------
do $$
declare
  v jsonb;
  v_capa text := public._t_capa(1);

begin
  v := public._t_desafio(2, 1);
  assert v ->> 'cover_path' = v_capa and (v ->> 'pode_denunciar_capa')::boolean
     and not (v ->> 'capa_em_revisao')::boolean and not (v ->> 'capa_denunciada_por_mim')::boolean, 'antes: ' || v;
  assert not (public._t_desafio(1, 1) ->> 'pode_denunciar_capa')::boolean, 'dono não denuncia';
  assert not (public._t_desafio(2, 4) ->> 'pode_denunciar_capa')::boolean, 'sem foto';

  assert public._t_denuncia(2, 'cover', public._t_c(1)) = '{"ocultou": false, "avisar_organizador": false}', '1ª capa';
  v := public._t_desafio(2, 1);
  assert v ->> 'cover_path' is null and (v ->> 'capa_denunciada_por_mim')::boolean
     and not (v ->> 'pode_denunciar_capa')::boolean and not (v ->> 'capa_em_revisao')::boolean, 'quem denunciou';
  assert public._t_meus(2, 1) ->> 'cover_path' is null, 'meus desafios de quem denunciou';
  assert public._t_desafio(3, 1) ->> 'cover_path' = v_capa and public._t_meus(3, 1) ->> 'cover_path' = v_capa, 'B normal';
  assert public._t_denerr(2, 'cover', public._t_c(1)) = 'denuncia_duplicada', 'duplicada';
  assert (public._t_desafio(1, 1) ->> 'capa_em_moderacao')::boolean, 'dono: em moderação';
  assert not (public._t_desafio(3, 1) ->> 'capa_em_moderacao')::boolean, 'membro: false';

  -- Trava com 1 denúncia (ainda não oculta) e depois com a capa oculta.
  for i in 1..2 loop
    assert public._t_err(1, format('select public.set_challenge_cover(%L, true)', public._t_c(1))) = 'capa_em_moderacao', 'trocar';
    assert public._t_err(1, format('select public.set_challenge_cover(%L, false)', public._t_c(1))) = 'capa_em_moderacao', 'remover';
    assert public._t_sobrescreve(1, v_capa) = 0, 'update recusado';
    assert public._t_apaga(1, v_capa) = 0, 'delete recusado';
    delete from storage.objects where bucket_id = 'challenge-media' and name = v_capa;
    assert public._t_grava(1, v_capa) = -1, 'insert recusado';
    insert into storage.objects (bucket_id, name) values ('challenge-media', v_capa);
    if i = 1 then
      assert public._t_denuncia(3, 'cover', public._t_c(1)) = '{"ocultou": true, "avisar_organizador": false}', '2ª capa';
    end if;
  end loop;

  assert (select cover_hidden_at is not null from public.challenges where id = public._t_c(1)), 'cover_hidden_at';
  for i in 1..5 loop
    v := public._t_desafio(i, 1);
    assert v ->> 'cover_path' is null and (v ->> 'capa_em_revisao')::boolean
       and not (v ->> 'pode_denunciar_capa')::boolean, 'oculta para ' || i;
    assert public._t_meus(i, 1) ->> 'cover_path' is null, 'meus desafios ' || i;
  end loop;
  assert public._t_le(1, v_capa) = 1 and public._t_le(9, v_capa) = 1, 'dono e admin leem';
  assert public._t_le(5, v_capa) = 0 and public._t_le(6, v_capa) = 0, 'membro e pendente não';
  assert public._t_le(5, public._t_capa(3)) = 1 and public._t_le(6, public._t_capa(3)) = 1, 'capa normal';

  -- Resolvidas e sem ocultação: trocar e remover voltam.
  update public.challenge_reports set resolved_at = now() where challenge_id = public._t_c(1) and target = 'cover';
  update public.challenges set cover_hidden_at = null where id = public._t_c(1);
  assert public._t_sobrescreve(1, v_capa) = 1, 'sobrescreve';
  assert public._t_err(1, format('select public.set_challenge_cover(%L, true)', public._t_c(1))) is null, 'troca';
  assert public._t_err(1, format('select public.set_challenge_cover(%L, false)', public._t_c(1))) is null, 'remove';
  assert public._t_apaga(1, v_capa) = 1, 'apaga';
  raise notice 'OK 6: capa';
end $$;

-- ---------------------------------------------------------------------
-- 7. Bloqueio no app
-- ---------------------------------------------------------------------
do $$
declare v jsonb; v_antes jsonb;
begin
  assert public._t_err(2, format('select public.block_user(%L)', public._t_u(2))) = 'bloqueio_invalido', 'si mesmo';
  assert public._t_err(2, 'select public.block_user(null)') = 'bloqueio_invalido', 'nulo';
  assert public._t_err(2, format('select public.block_user(%L)', public._t_u(99))) = 'bloqueio_invalido', 'inexistente';

  v_antes := public._t_rank(5, 1, 4);
  assert public._t_err(5, format('select public.block_user(%L)', public._t_u(4))) is null
     and public._t_err(5, format('select public.block_user(%L)', public._t_u(4))) is null, 'repetir não falha';

  assert public._t_feed3(5, 1, 14) is null and public._t_feed3(5, 2, 20) is null
     and public._t_antigos(5, 1, 14) = 0 and public._t_antigos(5, 2, 20) = 0, 'some em todos os desafios';
  assert public._t_feed3(3, 1, 14) is not null and public._t_antigos(3, 2, 20) = 2, 'só para quem bloqueou';
  assert public._t_err(5, format('select public.challenge_entry_detail(%L)', public._t_e(14))) = 'desafio_nao_encontrado', 'detalhe';
  v := public._t_rank(5, 1, 4);
  assert v ->> 'avatar_url' is null and v ->> 'full_name' = v_antes ->> 'full_name'
     and v -> 'points' = v_antes -> 'points' and v -> 'rank' = v_antes -> 'rank', 'ranking sem foto: ' || v;
  assert public._t_rank(3, 1, 4) ->> 'avatar_url' = 'avatar-4-onda1', 'ranking dos outros';

  -- C lançou ontem; o topo de "Meus desafios" é do dia: um lançamento de hoje.
  insert into public.challenge_entries (id, challenge_id, user_id, title, started_at, total_minutes, local_day, points_raw)
  values (public._t_e(30), public._t_c(2), public._t_u(4), 'Hoje onda1', now(), 30, public._t_hoje(), 10);
  -- Quem eu bloqueei não aparece no topo do card (nem sem foto).
  assert not exists (select 1 from jsonb_array_elements(public._t_meus(5, 2) -> 'top_members') x
                      where x ->> 'user_id' = public._t_u(4)::text), 'top_members sem o bloqueado';
  select x into v from jsonb_array_elements(public._t_meus(3, 2) -> 'top_members') x
   where x ->> 'user_id' = public._t_u(4)::text;
  assert v ->> 'avatar_url' = 'avatar-4-onda1' and (v ->> 'points')::int > 0, 'top_members dos outros: ' || v;

  perform public._t_as(public._t_u(5));
  assert (select count(*) from public.list_blocked_users()) = 1
     and (select bool_and(user_id = public._t_u(4) and full_name = 'Moderação 4 onda1'
                          and avatar_url = 'avatar-4-onda1') from public.list_blocked_users()), 'minha lista';
  perform public._t_as(public._t_u(4));
  assert (select count(*) from public.list_blocked_users()) = 0, 'o bloqueado não vê';
  perform public._t_as(null);

  assert public._t_err(5, format('select public.unblock_user(%L)', public._t_u(4))) is null
     and public._t_err(5, format('select public.unblock_user(%L)', public._t_u(4))) is null, 'idempotente';
  assert public._t_feed3(5, 1, 14) is not null and public._t_antigos(5, 2, 20) = 2
     and public._t_rank(5, 1, 4) ->> 'avatar_url' = 'avatar-4-onda1'
     and exists (select 1 from jsonb_array_elements(public._t_meus(5, 2) -> 'top_members') x
                  where x ->> 'user_id' = public._t_u(4)::text), 'volta tudo';
  raise notice 'OK 7: bloqueio';
end $$;

-- ---------------------------------------------------------------------
-- 8. push_history e exclusão de conta
-- ---------------------------------------------------------------------
do $$
declare m text;
begin
  foreach m in array array['duplicate', 'opted_out', 'active_today'] loop
    insert into public.push_history (user_id, type, title, body, status, skip_reason)
    values (public._t_u(1), 'challenge_join_request', 'onda1', 'onda1', 'skipped', m);
  end loop;
  begin
    insert into public.push_history (user_id, type, title, body, status, skip_reason)
    values (public._t_u(1), 'challenge_join_request', 'onda1', 'onda1', 'skipped', 'motivo_onda1');
    assert false, 'motivo desconhecido deveria falhar';
  exception when check_violation then null;
  end;

  perform public._t_as(public._t_u(2));
  perform public.block_user(public._t_u(4));
  perform public._t_as(null);
  assert exists (select 1 from public.challenge_reports where reporter_id = public._t_u(2)), 'há denúncia';
  delete from public.profiles where id = public._t_u(2);
  assert not exists (select 1 from public.challenge_reports where reporter_id = public._t_u(2))
     and not exists (select 1 from public.user_blocks where blocker_id = public._t_u(2)), 'cascata';
  raise notice 'OK 8: push_history e exclusão de conta';
  raise notice 'DESAFIOS_MODERACAO: ALL PASS';
end $$;

rollback;
