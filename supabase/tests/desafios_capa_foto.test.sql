-- =====================================================================
-- Teste do banco dos Desafios, capa por foto / T19 (2026-12-22)
-- Cobre: bucket, policies de challenge-media, set_challenge_cover, cover_path em
--        challenge_detail e my_challenges, e as RPCs da limpeza (DS-21, DS-29).
--
-- Transacional + ROLLBACK: não polui o banco. Rodar contra o LOCAL, depois de aplicar a migration
-- 20261222120000_desafios_capa_foto.sql:
--   docker exec -i supabase_db_nutrion psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < supabase/tests/desafios_capa_foto.test.sql
-- Saída esperada ao final: NOTICE "DESAFIOS_CAPA_FOTO: ALL PASS".
--
-- Dados de teste: ids fixos 'de5af19e-...', nomes com sufixo "onda1". Os objetos de storage são
-- inseridos por SQL só para simular o arquivo (o rollback desfaz).
-- =====================================================================
begin;
set local session_replication_role = replica;

create function public._t_u(n int) returns uuid language sql immutable as $$
  select ('de5af19e-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
$$;
-- desafio n: 1 andamento (com capa) · 2 encerrado · 3 futuro, de outro dono
create function public._t_c(n int) returns uuid language sql immutable as $$
  select ('de5af19e-0000-0000-000c-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function public._t_capa(n int) returns text language sql immutable as $$
  select public._t_c(n)::text || '/cover.webp';
$$;
create function public._t_as(p_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when p_uid is null then '' else
      format('{"sub":"%s","role":"authenticated"}', p_uid) end, true);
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
-- ou -1 se a policy recusou (42501).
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
-- Quantos objetos do desafio n o usuário enxerga.
create function public._t_ve(p_uid uuid, n int) returns bigint language sql as $$
  select public._t_rls(p_uid, format(
    'select 1 from storage.objects where bucket_id = ''challenge-media'' and name like %L',
    public._t_c(n)::text || '/%'));
$$;
create function public._t_grava(p_uid uuid, p_name text) returns bigint language sql as $$
  select public._t_rls(p_uid, format(
    'insert into storage.objects (bucket_id, name) values (''challenge-media'', %L)', p_name));
$$;

-- ---------------------------------------------------------------------
-- Seed: 1 dono · 2 membro · 3 pendente · 4 de fora · 5 dono do desafio 3 · 9 admin
-- ---------------------------------------------------------------------
insert into public.profiles (id, role, coach_id, user_number, full_name)
select public._t_u(n), 'comum', null, 9900 + n, 'Capa ' || n || ' onda1'
  from unnest(array[1, 2, 3, 4, 5, 9]) n;

insert into public.admin_users (id, full_name) values (public._t_u(9), 'ADM onda1');

insert into public.challenges (id, owner_id, name, invite_code, starts_on, ends_on, scoring_preset)
select public._t_c(x.n), public._t_u(x.dono), 'Capa ' || x.n || ' onda1', x.codigo, x.ini, x.fim, 'presenca'
  from (values
    (1, 1, 'TQZCAPA2', (now() at time zone 'America/Sao_Paulo')::date - 1,
                       (now() at time zone 'America/Sao_Paulo')::date + 10),
    (2, 1, 'TQZCAPA3', date '2000-01-01', date '2000-01-31'),
    (3, 5, 'TQZCAPA4', (now() at time zone 'America/Sao_Paulo')::date + 5,
                       (now() at time zone 'America/Sao_Paulo')::date + 10)
  ) as x (n, dono, codigo, ini, fim);

insert into public.challenge_members (challenge_id, user_id, role, status)
values
  (public._t_c(1), public._t_u(1), 'owner',  'active'),
  (public._t_c(1), public._t_u(2), 'member', 'active'),
  (public._t_c(1), public._t_u(3), 'member', 'pending'),
  (public._t_c(2), public._t_u(1), 'owner',  'active'),
  (public._t_c(2), public._t_u(2), 'member', 'active'),
  (public._t_c(3), public._t_u(5), 'owner',  'active');

set local session_replication_role = origin;

-- ---------------------------------------------------------------------
-- 1. Bucket e permissões das funções
-- ---------------------------------------------------------------------
do $$
begin
  assert (select not public and file_size_limit = 512000 and allowed_mime_types = array['image/webp']
            from storage.buckets where id = 'challenge-media'), 'bucket challenge-media';

  assert not has_function_privilege('authenticated', 'public.challenge_media_pendentes(int)', 'execute'),
    'authenticated não executa challenge_media_pendentes';
  assert not has_function_privilege('authenticated', 'public.challenge_media_marcar_limpo(uuid)', 'execute'),
    'authenticated não executa challenge_media_marcar_limpo';
  assert not has_function_privilege('anon', 'public.challenge_media_marcar_limpo(uuid)', 'execute'),
    'anon não executa challenge_media_marcar_limpo';
  assert has_function_privilege('service_role', 'public.challenge_media_pendentes(int)', 'execute')
     and has_function_privilege('service_role', 'public.challenge_media_marcar_limpo(uuid)', 'execute'),
    'service_role executa a limpeza';
  assert not has_function_privilege('anon', 'public.set_challenge_cover(uuid, boolean)', 'execute'),
    'anon não executa set_challenge_cover';
  assert not has_function_privilege('anon', 'public.my_challenges()', 'execute'), 'anon não executa my_challenges';
  raise notice 'OK 1: bucket e grants';
end $$;

-- ---------------------------------------------------------------------
-- 2. set_challenge_cover sem arquivo e sem permissão
-- ---------------------------------------------------------------------
do $$
declare v_msg text;
begin
  v_msg := public._t_err(public._t_u(1),
    format('select public.set_challenge_cover(%L, true)', public._t_c(1)));
  assert v_msg = 'desafio_capa_sem_arquivo', format('sem arquivo: %s', v_msg);
  v_msg := public._t_err(public._t_u(2),
    format('select public.set_challenge_cover(%L, false)', public._t_c(1)));
  assert v_msg = 'desafio_sem_permissao', format('membro comum: %s', v_msg);
  v_msg := public._t_err(public._t_u(4),
    format('select public.set_challenge_cover(%L, false)', public._t_c(1)));
  assert v_msg = 'desafio_nao_encontrado', format('de fora: %s', v_msg);
  v_msg := public._t_err(public._t_u(1),
    format('select public.set_challenge_cover(%L, false)', public._t_c(2)));
  assert v_msg = 'desafio_encerrado', format('encerrado: %s', v_msg);
  raise notice 'OK 2: recusas de set_challenge_cover';
end $$;

-- ---------------------------------------------------------------------
-- 3. Policies de gravação
-- ---------------------------------------------------------------------
do $$
declare v_capa text := public._t_capa(1);
begin
  assert public._t_grava(public._t_u(2), v_capa) = -1, 'membro não grava a capa';
  assert public._t_grava(public._t_u(3), v_capa) = -1, 'pendente não grava a capa';
  assert public._t_grava(public._t_u(4), v_capa) = -1, 'de fora não grava a capa';
  assert public._t_grava(public._t_u(1), public._t_c(1)::text || '/outra.webp') = -1, 'só o nome exato';
  assert public._t_grava(public._t_u(1), public._t_c(1)::text || '/x/cover.webp') = -1, 'sem subpasta';
  assert public._t_grava(public._t_u(1), public._t_capa(2)) = -1, 'encerrado não recebe capa';
  assert public._t_grava(public._t_u(1), public._t_capa(3)) = -1, 'dono não grava no desafio de outro';
  assert public._t_grava(public._t_u(1), 'nao-e-uuid/cover.webp') = -1, 'nome malformado: recusa, sem erro';
  assert public._t_grava(public._t_u(1), 'cover.webp') = -1, 'sem pasta';
  assert public._t_grava(public._t_u(1), v_capa) = 1, 'dono grava a capa';

  assert public._t_rls(public._t_u(2), format(
    'update storage.objects set metadata = ''{}'' where bucket_id = ''challenge-media'' and name = %L', v_capa)) = 0,
    'membro não sobrescreve';
  assert public._t_rls(public._t_u(1), format(
    'update storage.objects set metadata = ''{}'' where bucket_id = ''challenge-media'' and name = %L', v_capa)) = 1,
    'dono sobrescreve';
  raise notice 'OK 3: gravação';
end $$;

-- Arquivos que o app não grava por estas policies (foto de lançamento, capa antiga, nome ruim).
insert into storage.objects (bucket_id, name) values
  ('challenge-media', public._t_c(1)::text || '/' || public._t_u(2)::text || '/foto.webp'),
  ('challenge-media', public._t_capa(2)),
  ('challenge-media', 'lixo-onda1/cover.webp'),
  ('challenge-media', 'de5af19e-onda1-sem-barra');

-- ---------------------------------------------------------------------
-- 4. Policies de leitura
-- ---------------------------------------------------------------------
do $$
begin
  assert public._t_ve(public._t_u(1), 1) = 2, 'dono lê a pasta';
  assert public._t_ve(public._t_u(2), 1) = 2, 'membro ativo lê a pasta';
  assert public._t_ve(public._t_u(3), 1) = 1, 'pendente lê só a capa';
  assert public._t_ve(public._t_u(3), 2) = 0, 'pendente não lê outra pasta';
  assert public._t_ve(public._t_u(4), 1) = 0, 'de fora não lê nada';
  assert public._t_ve(public._t_u(9), 1) = 2, 'admin lê';
  -- Nome malformado no bucket não quebra a consulta de ninguém.
  assert public._t_rls(public._t_u(4),
    'select 1 from storage.objects where bucket_id = ''challenge-media'' and name like ''%onda1%''') = 0,
    'nome malformado fica invisível';
  raise notice 'OK 4: leitura';
end $$;

-- ---------------------------------------------------------------------
-- 5. set_challenge_cover com arquivo, cover_path nas RPCs e voltar à capa pronta
-- ---------------------------------------------------------------------
do $$
declare
  v_path text;
  v jsonb;
  r record;
begin
  perform public._t_as(public._t_u(1));
  v_path := public.set_challenge_cover(public._t_c(1), true);
  assert v_path = public._t_capa(1), format('caminho gravado: %s', v_path);

  perform public._t_as(public._t_u(2));
  v := public.challenge_detail(public._t_c(1));
  assert v ->> 'cover_path' = public._t_capa(1), format('detail: %s', v);
  select * into r from public.my_challenges() where challenge_id = public._t_c(1);
  assert r.cover_path = public._t_capa(1) and r.cover_preset = 'neon', format('my_challenges: %s', r);

  perform public._t_as(public._t_u(1));
  assert public.set_challenge_cover(public._t_c(1), false) is null, 'false devolve null';
  v := public.challenge_detail(public._t_c(1));
  assert v ? 'cover_path' and v ->> 'cover_path' is null, format('detail zerado: %s', v);
  select * into r from public.my_challenges() where challenge_id = public._t_c(1);
  assert r.cover_path is null, format('my_challenges zerado: %s', r);

  perform public.set_challenge_cover(public._t_c(1), true);
  perform public._t_as(null);
  raise notice 'OK 5: capa gravada, lida e zerada';
end $$;

-- ---------------------------------------------------------------------
-- 6. Limpeza do fim (DS-29)
-- ---------------------------------------------------------------------
update public.challenges set cover_path = public._t_capa(2) where id = public._t_c(2);

set local session_replication_role = replica;
insert into public.challenge_entries
  (challenge_id, user_id, activity_key, occurred_at, local_day, duration_min, photo_path, photo_status)
values
  (public._t_c(2), public._t_u(2), 'corrida', timestamptz '2000-01-10 12:00-03', date '2000-01-10', 30,
   public._t_c(2)::text || '/' || public._t_u(2)::text || '/foto.webp', 'visible');
set local session_replication_role = origin;

do $$
declare
  v_antes timestamptz := timestamptz '2001-01-01';
  c public.challenges;
begin
  assert exists (select 1 from public.challenge_media_pendentes(500) p where p.challenge_id = public._t_c(2)),
    'encerrado entra na fila';
  assert not exists (select 1 from public.challenge_media_pendentes(500) p
                      where p.challenge_id in (public._t_c(1), public._t_c(3))),
    'em andamento e futuro ficam fora';

  perform public.challenge_media_marcar_limpo(public._t_c(2));
  select * into c from public.challenges where id = public._t_c(2);
  assert c.cover_path is null and c.media_purged_at is not null, 'capa zerada e marca gravada';
  assert (select photo_path is null and photo_status = 'none'
            from public.challenge_entries where challenge_id = public._t_c(2)), 'foto do lançamento zerada';
  assert not exists (select 1 from public.challenge_media_pendentes(500) p where p.challenge_id = public._t_c(2)),
    'já limpo sai da fila';

  update public.challenges set media_purged_at = v_antes where id = public._t_c(2);
  perform public.challenge_media_marcar_limpo(public._t_c(2));
  assert (select media_purged_at from public.challenges where id = public._t_c(2)) = v_antes,
    'rodar de novo não muda nada';
  raise notice 'OK 6: limpeza';
end $$;

-- Desafio não encerrado mas já marcado como limpo também não recebe capa.
update public.challenges set media_purged_at = now() where id = public._t_c(1);

do $$
declare v_msg text;
begin
  v_msg := public._t_err(public._t_u(1),
    format('select public.set_challenge_cover(%L, true)', public._t_c(1)));
  assert v_msg = 'desafio_encerrado', format('já limpo: %s', v_msg);
  assert public._t_rls(public._t_u(1), format(
    'update storage.objects set metadata = ''{}'' where bucket_id = ''challenge-media'' and name = %L',
    public._t_capa(1))) = 0, 'já limpo não aceita arquivo';
  raise notice 'OK 7: já limpo';
end $$;

do $$ begin raise notice 'DESAFIOS_CAPA_FOTO: ALL PASS'; end $$;

rollback;
