-- =====================================================================
-- Persona Fit — Desafios: fila da limpeza de fotos não pode travar (T22, 2026-12-22)
--
-- challenge_media_pendentes devolvia sempre os mais antigos: um desafio que falha
-- sempre ficava no topo do lote e, passando do limite, travava a fila. Agora o job
-- registra cada tentativa, e quem já foi tentado vai para o fim (nunca tentados
-- primeiro, depois a tentativa mais antiga).
--
-- Depende da 20261222120000. Idempotente.
-- =====================================================================

alter table public.challenges
  add column if not exists media_purge_attempted_at timestamptz;

comment on column public.challenges.media_purge_attempted_at is
  'Última tentativa da limpeza de fotos. Só ordena a fila do job.';

create or replace function public.challenge_media_pendentes(p_limit int default 20)
returns table (challenge_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select c.id
    from public.challenges c
   where c.media_purged_at is null
     and c.ends_on < (now() at time zone c.timezone)::date
   order by c.media_purge_attempted_at nulls first, c.ends_on, c.created_at, c.id
   limit least(greatest(coalesce(p_limit, 20), 1), 500);
$$;

create or replace function public.challenge_media_registrar_tentativa(p_challenge_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.challenges
     set media_purge_attempted_at = now()
   where id = p_challenge_id and media_purged_at is null;
$$;

revoke all on function
  public.challenge_media_pendentes(int),
  public.challenge_media_registrar_tentativa(uuid)
  from public, anon, authenticated;
grant execute on function
  public.challenge_media_pendentes(int),
  public.challenge_media_registrar_tentativa(uuid)
  to service_role;
