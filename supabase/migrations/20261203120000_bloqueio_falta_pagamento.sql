-- =====================================================================
-- Persona Fit — Bloqueio de acesso por falta de pagamento (2026-12-03)
-- Spec: .specs/features/2026-12-03-bloqueio-falta-pagamento/
--
-- Quem paga por fora e atrasa perde o acesso, e se for professor os
-- alunos dele também. Nada é apagado: desbloquear é remover a linha.
--
-- Fica numa tabela própria (e não em profiles) porque o usuário edita o
-- próprio perfil e poderia se desbloquear. Só admin lê e escreve, sempre
-- pelas RPCs abaixo.
--
-- Não confundir com profiles.suspended_at: aquela é a reconciliação do
-- limite de alunos do plano e se desfaz sozinha (sync_coach_student_access).
-- =====================================================================

create table if not exists public.access_blocks (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  note text,
  blocked_at timestamptz not null default now(),
  blocked_by uuid references auth.users (id) on delete set null
);
comment on table public.access_blocks is
  'Bloqueio de acesso por falta de pagamento. Bloquear um professor bloqueia os alunos dele. Só as RPCs admin_* escrevem.';

alter table public.access_blocks enable row level security;
revoke all on table public.access_blocks from anon, authenticated;

-- ---------------------------------------------------------------------
-- Regra única de quem está bloqueado (interna):
--   'payment' → a própria conta está bloqueada
--   'coach'   → aluno cujo professor está bloqueado
--   null      → acesso normal
-- ---------------------------------------------------------------------
create or replace function public._access_block(p_uid uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when exists (select 1 from public.access_blocks b where b.user_id = p_uid) then 'payment'
    when exists (select 1
                   from public.profiles p
                   join public.access_blocks b on b.user_id = p.coach_id
                  where p.id = p_uid and p.role = 'aluno') then 'coach'
  end;
$$;

revoke all on function public._access_block(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Compat com o JS sem o OTA desta feature: o (tabs)/_layout antigo só
-- conhece a suspensão, então aluno de professor bloqueado responde
-- "suspenso" aqui. Não grava suspended_at (desbloquear volta na hora).
-- Resto da função igual a 20260723000000_student_suspension.sql.
-- ---------------------------------------------------------------------
create or replace function public.check_and_sync_my_suspension()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_coach uuid;
  v_suspended timestamptz;
begin
  if v_uid is null then
    return false;
  end if;

  select role, coach_id into v_role, v_coach
    from public.profiles where id = v_uid;

  if v_role is distinct from 'aluno' then
    return false;
  end if;

  if public._access_block(v_uid) = 'coach' then
    return true;
  end if;

  if v_coach is not null then
    perform public.sync_coach_student_access(v_coach);
  end if;

  select suspended_at into v_suspended
    from public.profiles where id = v_uid;

  return v_suspended is not null;
end;
$$;

-- ---------------------------------------------------------------------
-- App (JS novo): a única pergunta que layouts e push fazem ao abrir.
-- Bloqueio por pagamento vence a suspensão por limite de alunos.
--   'payment' | 'coach' → /blocked · 'suspended' → /suspended · null → normal
-- ---------------------------------------------------------------------
create or replace function public.my_access_gate()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_block text := public._access_block(auth.uid());
begin
  if v_block is not null then
    return v_block;
  end if;
  if public.check_and_sync_my_suspension() then
    return 'suspended';
  end if;
  return null;
end;
$$;

revoke all on function public.my_access_gate() from public, anon;
grant execute on function public.my_access_gate() to authenticated;

-- ---------------------------------------------------------------------
-- Painel admin
-- ---------------------------------------------------------------------
create or replace function public.admin_access_block(p_uid uuid)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._admin_assert();
  return (select row_to_json(b) from public.access_blocks b where b.user_id = p_uid);
end;
$$;

create or replace function public.admin_block_access(p_uid uuid, p_note text default null)
returns json
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  perform public._admin_assert();

  if not exists (select 1 from public.profiles where id = p_uid) then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;

  -- Bloquear de novo mantém a data original; só atualiza a nota se vier uma.
  insert into public.access_blocks (user_id, note, blocked_by)
  values (p_uid, nullif(trim(p_note), ''), auth.uid())
  on conflict (user_id) do update set
    note = coalesce(excluded.note, public.access_blocks.note);

  return public.admin_access_block(p_uid);
end;
$$;

create or replace function public.admin_unblock_access(p_uid uuid)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  perform public._admin_assert();
  delete from public.access_blocks where user_id = p_uid;
end;
$$;

revoke all on function public.admin_access_block(uuid) from public, anon;
revoke all on function public.admin_block_access(uuid, text) from public, anon;
revoke all on function public.admin_unblock_access(uuid) from public, anon;
grant execute on function public.admin_access_block(uuid) to authenticated;
grant execute on function public.admin_block_access(uuid, text) to authenticated;
grant execute on function public.admin_unblock_access(uuid) to authenticated;
