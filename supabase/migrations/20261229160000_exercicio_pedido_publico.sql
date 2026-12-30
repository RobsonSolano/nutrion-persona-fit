-- =====================================================================
-- Persona Fit — Exercício público vira pedido de inclusão no catálogo
-- Spec: .specs/features/2026-12-29-importar-treino-pdf (CA-02, CA-04)
--
-- "Público" de quem não é admin passa a ser um pedido pendente: a linha
-- fica exclusiva até o admin aprovar. Vale para qualquer cliente (inclusive
-- a 1.6.0 sem OTA) e para service_role. Os públicos de professor antigos
-- não são alterados.
--
-- Idempotente — pode rodar múltiplas vezes.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Colunas
-- ---------------------------------------------------------------------
alter table public.exercises
  add column if not exists public_request_status text,
  add column if not exists public_requested_at timestamptz,
  add column if not exists public_reviewed_at timestamptz,
  add column if not exists public_review_note text,
  add column if not exists created_by uuid references public.profiles(id) on delete set null;

comment on column public.exercises.public_request_status is
  'Pedido de inclusão no catálogo: pendente, aprovado ou recusado. Null = nunca pediu.';
comment on column public.exercises.public_requested_at is
  'Quando o pedido atual foi feito.';
comment on column public.exercises.public_reviewed_at is
  'Quando o admin aprovou ou recusou o pedido.';
comment on column public.exercises.public_review_note is
  'Motivo da recusa (até 200 caracteres).';
comment on column public.exercises.created_by is
  'Professor que criou. Guarda o crédito depois que owner_id vira null na aprovação.';

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'exercises_public_request_status_check'
       and conrelid = 'public.exercises'::regclass
  ) then
    alter table public.exercises
      add constraint exercises_public_request_status_check
      check (public_request_status in ('pendente', 'aprovado', 'recusado'));
  end if;

  if not exists (
    select 1 from pg_constraint
     where conname = 'exercises_public_review_note_check'
       and conrelid = 'public.exercises'::regclass
  ) then
    alter table public.exercises
      add constraint exercises_public_review_note_check
      check (char_length(public_review_note) <= 200);
  end if;
end $$;

create index if not exists exercises_public_request_pending_idx
  on public.exercises (public_requested_at)
  where public_request_status = 'pendente';

-- ---------------------------------------------------------------------
-- 2. Backfill do autor
-- Precisa rodar SEM o trigger abaixo: a migration não tem JWT, então ele a
-- trataria como não admin e devolveria created_by ao valor antigo (null).
-- O drop cobre a reexecução da migration.
-- ---------------------------------------------------------------------
drop trigger if exists exercises_b_public_request on public.exercises;

update public.exercises
   set created_by = owner_id
 where owner_id is not null
   and created_by is null;

-- ---------------------------------------------------------------------
-- 3. Regra do pedido e trava contra autoaprovação
--
-- Vale para qualquer quem-não-é-admin, inclusive service_role (a edge que
-- salva o treino importado). Linhas sem owner_id (catálogo global) não são
-- tocadas.
--
-- Transições permitidas ao não admin em public_request_status: manter;
-- null/recusado → pendente; pendente → null (cancelar).
--
-- Público de professor antigo que continua público fica como está: tirá-lo
-- do catálogo esconderia o exercício de quem já o usa.
-- ---------------------------------------------------------------------
create or replace function public._exercises_public_request_trg()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_status text;
begin
  if new.owner_id is null or public._is_admin_caller() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.owner_id);
    new.public_reviewed_at := null;
    new.public_review_note := null;

    if new.visibility = 'publico' or new.public_request_status = 'pendente' then
      new.visibility := 'exclusivo';
      new.public_request_status := 'pendente';
      new.public_requested_at := now();
    else
      new.public_request_status := null;
      new.public_requested_at := null;
    end if;
    return new;
  end if;

  -- UPDATE
  v_status := new.public_request_status;
  new.created_by := old.created_by;
  new.public_request_status := old.public_request_status;
  new.public_requested_at := old.public_requested_at;
  new.public_reviewed_at := old.public_reviewed_at;
  new.public_review_note := old.public_review_note;

  -- Público antigo que segue público: nada a pedir.
  if new.visibility = 'publico' and old.visibility = 'publico' then
    return new;
  end if;

  if new.visibility = 'publico'
     or (v_status = 'pendente'
         and coalesce(old.public_request_status, 'recusado') = 'recusado') then
    new.visibility := 'exclusivo';
    new.public_request_status := 'pendente';
    if old.public_request_status is distinct from 'pendente' then
      new.public_requested_at := now();
      new.public_reviewed_at := null;
      new.public_review_note := null;
    end if;
  elsif v_status is null and old.public_request_status = 'pendente' then
    new.public_request_status := null;
    new.public_requested_at := null;
  end if;
  return new;
end;
$$;

revoke all on function public._exercises_public_request_trg() from public;

-- "exercises_b_": roda depois de exercises_a_classification_guard e antes de
-- exercises_classify (ordem alfabética).
create trigger exercises_b_public_request
  before insert or update
  on public.exercises
  for each row execute function public._exercises_public_request_trg();
