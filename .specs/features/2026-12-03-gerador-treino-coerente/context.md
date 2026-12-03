# Contexto — Gerador de treino coerente

## Origem

Usuária real (Camila, #278, cadastro em 2026-12-02): mulher, 24 anos, 60 kg, 1,58 m, objetivo
emagrecer (meta 56 kg até 2027-01-31), musculação + luta, 3-4x/semana, sem restrição de saúde.
Recebeu da IA (sem fallback, `ai_usage_log` = success):

- Peito e Tríceps, Costas e Bíceps, Mobilidade Corporal (5 alongamentos).
- Nenhum exercício de perna/glúteo (o catálogo tem 60) e nenhum cárdio (o catálogo tem 27 de musculação).
- "Luta" virou rotina `generico` de alongamento (`mapSportsToModalities` manda todo esporte sem catálogo pra `generico`).
- Alongamentos com `duration_min = 60` (a IA quis dizer 60 s; a tela mostra "60 min").
- "Crossover com elástico" (grupo `chest`) no dia de costas, com nota "Isolamento de bíceps".
- 1.940 kcal, praticamente a manutenção dela (Mifflin × 1,55 ≈ 2.025); a regra do prompt pede déficit de 15-20%.

Ela disse que não entendeu os treinos. Se regenerar hoje, o gerador produz algo parecido: a IA decide
a estrutura inteira e o código aceita qualquer coisa que case com o nome do catálogo.

## Decisões do dev (2026-12-03)

1. **Esporte sem catálogo** (luta, dança, natação, ciclismo, outro) = **atividade externa**: não gera
   rotina, desconta da frequência semanal, e a explicação do plano cita isso. Powerlifting = musculação.
2. **Escopo da 1ª entrega = só o gerador (backend/edge functions).** Salvar e mostrar o "Por que esse
   plano" depois do onboarding fica para uma entrega futura (migration + tela + OTA).

## Abordagem escolhida

O código decide o que o plano precisa ter; a IA só escolhe os exercícios dentro disso.

- Esqueleto da semana (quantas rotinas, quais grupos cada uma exige, cárdio sim/não) montado em código.
- Metas (kcal/proteína/água) calculadas em código e passadas à IA só para ela explicar.
- Validação depois da IA → 1 nova tentativa com a lista de erros → se ainda falhar, completa/corrige com o catálogo.

Alternativa descartada: só reescrever o prompt. O modelo (`gpt-oss-120b`) já ignorava regras explícitas
("finalização aeróbica", "distribua grupos incluindo Pernas"), então prompt sozinho não dá garantia.
