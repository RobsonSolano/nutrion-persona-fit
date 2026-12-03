-- Desfaz o backfill de 20261203160000_plan_rationale.
--
-- As explicações antigas das revisões de plano (ago–out/2026) foram escritas
-- para o PROFESSOR ler: jargão ("rotinas monomodais", "TDEE", "4 sets"), uma
-- em inglês, e os treinos podem ter mudado desde então. Não servem para o
-- bloco "Por que esse plano" do aluno. Fica só o que for gerado a partir de
-- agora, com o prompt novo (linguagem simples, falando com a pessoa).
--
-- Tudo com data anterior ao lançamento da feature veio do backfill.

update public.profiles
set plan_rationale = null,
    plan_rationale_at = null
where plan_rationale_at < '2026-12-03 12:00:00+00';
