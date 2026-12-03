-- "Por que esse plano" (spec .specs/features/2026-12-03-por-que-esse-plano).
--
-- A explicação que a IA escreve ao gerar o plano só aparecia na tela final do
-- onboarding e se perdia — aluno autônomo nunca mais via o porquê dos treinos.
-- Agora fica no perfil e aparece num bloco na tela Meus Treinos.
--
-- Gravada pelo onboarding (o próprio usuário, policy profiles_update_own) e
-- pelo coach-save-student-plan (service role).

alter table public.profiles
  add column if not exists plan_rationale text,
  add column if not exists plan_rationale_at timestamptz;

comment on column public.profiles.plan_rationale is
  'Explicação do plano atual (markdown), escrita pela IA ao gerar o plano. Mostrada em Meus Treinos.';
comment on column public.profiles.plan_rationale_at is
  'Quando o plano da explicação foi gerado.';

-- Backfill: aluno de professor já tem a explicação na revisão de plano mais
-- recente do professor ATUAL (quem saiu do professor não herda a explicação
-- dele). Aluno autônomo antigo fica sem — o texto dele nunca foi salvo.
update public.profiles p
set plan_rationale = r.rationale,
    plan_rationale_at = r.created_at
from (
  select distinct on (student_id, coach_id) student_id, coach_id, rationale, created_at
  from public.student_plan_revisions
  where rationale is not null and btrim(rationale) <> ''
  order by student_id, coach_id, created_at desc
) r
where p.id = r.student_id
  and p.coach_id = r.coach_id
  and p.plan_rationale is null;
