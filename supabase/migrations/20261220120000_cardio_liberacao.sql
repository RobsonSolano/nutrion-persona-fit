-- =====================================================================
-- Liberação gradual do Cárdio (feature flag) — CA-30 (2026-12-20)
-- Spec: .specs/features/2026-12-19-cardio/spec.md ("Liberação gradual")
--
-- liberado = app_config.cardio_liberado OU o usuário está em cardio_liberados.
-- Ligar/desligar é um update em app_config (sem build nem OTA).
-- A lista nunca vai ao app (tabela sem policies): só o booleano da RPC cardio_liberado().
-- Idempotente: pode rodar mais de uma vez sem sobrescrever ajustes feitos depois.
-- =====================================================================

alter table public.app_config
  add column if not exists cardio_liberado boolean not null default false;

-- Lista de liberados numa tabela própria, e não em app_config: app_config é legível por
-- qualquer um (até deslogado, por causa da checagem de versão), e a lista não pode vazar.
-- RLS ligada e nenhuma policy: só service role e a RPC security definer leem.
create table if not exists public.cardio_liberados (
  user_id uuid primary key references auth.users (id) on delete cascade,
  observacao text,
  created_at timestamptz not null default now()
);

comment on table public.cardio_liberados is
  'Usuários com o Cárdio liberado enquanto app_config.cardio_liberado = false. Sem policies: nunca exposta ao app.';

alter table public.cardio_liberados enable row level security;
revoke all on public.cardio_liberados from anon, authenticated;

-- Valores iniciais: dev, revisão da Apple e revisão da Google.
insert into public.cardio_liberados (user_id, observacao) values
  ('4c2c6c6f-6871-4f13-a587-bf469d19975f', 'dev (robsonsolano06@gmail.com)'),
  ('39078131-fcf8-4b97-b246-d02238950ada', 'revisão Apple (rsolanoodev+revisaoapple@gmail.com)'),
  ('a6aa147d-bc3a-4ab6-890c-0e2d16f83434', 'revisão Google (rsolanoodev+review@gmail.com)')
on conflict (user_id) do nothing;

create or replace function public.cardio_liberado()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select c.cardio_liberado from public.app_config c where c.id = true), false)
      or (
        auth.uid() is not null
        and exists (select 1 from public.cardio_liberados l where l.user_id = auth.uid())
      );
$$;

revoke all on function public.cardio_liberado() from public, anon;
grant execute on function public.cardio_liberado() to authenticated;
