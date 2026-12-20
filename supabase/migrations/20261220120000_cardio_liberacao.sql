-- =====================================================================
-- Liberação gradual do Cárdio (feature flag) — CA-30 (2026-12-20)
-- Spec: .specs/features/2026-12-19-cardio/spec.md ("Liberação gradual")
--
-- liberado = cardio_liberado OU o usuário está em cardio_liberado_ids.
-- Ligar/desligar é um update em app_config (sem build nem OTA).
-- A lista de ids nunca vai ao app: só o booleano da RPC cardio_liberado().
-- Idempotente: pode rodar mais de uma vez sem sobrescrever ajustes feitos depois.
-- =====================================================================

alter table public.app_config
  add column if not exists cardio_liberado boolean not null default false;

alter table public.app_config
  add column if not exists cardio_liberado_ids uuid[];

comment on column public.app_config.cardio_liberado is
  'Cárdio liberado para todos. true ignora cardio_liberado_ids.';
comment on column public.app_config.cardio_liberado_ids is
  'Usuários liberados enquanto cardio_liberado = false (null = lista vazia). Nunca exposta ao app.';

-- Valores iniciais: dev, revisão da Apple e revisão da Google. Só se a lista ainda estiver null.
update public.app_config
   set cardio_liberado_ids = array[
         '4c2c6c6f-6871-4f13-a587-bf469d19975f', -- dev (robsonsolano06@gmail.com)
         '39078131-fcf8-4b97-b246-d02238950ada', -- revisão Apple (rsolanoodev+revisaoapple@gmail.com)
         'a6aa147d-bc3a-4ab6-890c-0e2d16f83434'  -- revisão Google (rsolanoodev+review@gmail.com)
       ]::uuid[]
 where id = true
   and cardio_liberado_ids is null;

create or replace function public.cardio_liberado()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select c.cardio_liberado
             or (auth.uid() is not null and auth.uid() = any (coalesce(c.cardio_liberado_ids, '{}'::uuid[])))
        from public.app_config c
       where c.id = true
    ),
    false
  );
$$;

revoke all on function public.cardio_liberado() from public, anon;
grant execute on function public.cardio_liberado() to authenticated;
