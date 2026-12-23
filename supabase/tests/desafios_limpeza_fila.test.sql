-- =====================================================================
-- Teste do banco dos Desafios, fila da limpeza de fotos / T22 (2026-12-22)
--
-- Transacional + ROLLBACK: não polui o banco. Rodar contra o LOCAL, depois de aplicar as
-- migrations 20261222120000 e 20261222130000:
--   docker exec -i supabase_db_nutrion psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < supabase/tests/desafios_limpeza_fila.test.sql
-- Saída esperada ao final: NOTICE "DESAFIOS_LIMPEZA_FILA: ALL PASS".
--
-- Dados de teste: ids fixos 'de5af22e-...', nomes com sufixo "onda2".
-- =====================================================================
begin;
set local session_replication_role = replica;

insert into public.profiles (id, role, coach_id, user_number, full_name)
values ('de5af22e-0000-0000-0000-000000000001', 'comum', null, 9922, 'Fila onda2');

-- 1 é o mais antigo; os dois encerrados.
insert into public.challenges (id, owner_id, name, invite_code, starts_on, ends_on, scoring_preset)
values
  ('de5af22e-0000-0000-000c-000000000001', 'de5af22e-0000-0000-0000-000000000001',
   'Fila 1 onda2', 'TQZFILA2', date '1990-01-01', date '1990-01-31', 'presenca'),
  ('de5af22e-0000-0000-000c-000000000002', 'de5af22e-0000-0000-0000-000000000001',
   'Fila 2 onda2', 'TQZFILA3', date '1991-01-01', date '1991-01-31', 'presenca');

do $$
declare
  c1 constant uuid := 'de5af22e-0000-0000-000c-000000000001';
  c2 constant uuid := 'de5af22e-0000-0000-000c-000000000002';
  v_ordem uuid[];
begin
  assert not has_function_privilege('authenticated', 'public.challenge_media_registrar_tentativa(uuid)', 'execute')
     and not has_function_privilege('anon', 'public.challenge_media_registrar_tentativa(uuid)', 'execute')
     and not has_function_privilege('authenticated', 'public.challenge_media_pendentes(int)', 'execute'),
    'só o service_role mexe na fila';
  assert has_function_privilege('service_role', 'public.challenge_media_registrar_tentativa(uuid)', 'execute')
     and has_function_privilege('service_role', 'public.challenge_media_pendentes(int)', 'execute'),
    'service_role executa as duas';

  select array_agg(p.challenge_id order by p.n) into v_ordem
    from public.challenge_media_pendentes(500) with ordinality as p (challenge_id, n)
   where p.challenge_id in (c1, c2);
  assert v_ordem = array[c1, c2], 'sem tentativa: mais antigo primeiro';

  perform public.challenge_media_registrar_tentativa(c1);
  select array_agg(p.challenge_id order by p.n) into v_ordem
    from public.challenge_media_pendentes(500) with ordinality as p (challenge_id, n)
   where p.challenge_id in (c1, c2);
  assert v_ordem = array[c2, c1], 'quem já foi tentado vai para o fim e continua pendente';

  raise notice 'DESAFIOS_LIMPEZA_FILA: ALL PASS';
end $$;

rollback;
