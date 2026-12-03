# Spec — "Por que esse plano"

**Origem:** usuária real (Camila, 2026-12-02) não entendeu o porquê dos treinos gerados. A explicação da IA
(`plan.rationale`) só aparecia uma vez, na tela final do onboarding, e não era salva para aluno autônomo.
Aprovado pelo dev em 2026-12-03, para sair no mesmo OTA do gerador de treino coerente.

## Requisitos

### PQ-01 — A explicação fica salva no perfil
- QUANDO o usuário conclui (ou refaz) o onboarding com plano, ENTÃO `profiles.plan_rationale` recebe o texto da IA e
  `profiles.plan_rationale_at` a data.
- QUANDO o professor salva o plano do aluno (`coach-save-student-plan`), ENTÃO o perfil do aluno recebe o mesmo.
- Sem backfill: só aparece explicação gerada a partir de 2026-12-03. *(O backfill a partir das revisões de plano foi
  aplicado e desfeito no mesmo dia — os 6 textos antigos eram técnicos, escritos para o professor, um em inglês.)*

### PQ-02 — Bloco "Por que esse plano" na tela Meus Treinos
- QUANDO há explicação salva e o usuário tem treinos, ENTÃO aparece um bloco acima da lista, fechado, com o título,
  a data e uma prévia de uma linha.
- QUANDO o usuário toca no bloco, ENTÃO ele abre e mostra o texto completo (com a formatação em markdown).
- QUANDO não há explicação ou não há treinos, ENTÃO o bloco não aparece.

### PQ-03 — Prévia sem markdown
- A prévia remove a marcação (`**`, `-`, `>`, títulos) e corta na primeira frase, com no máximo ~120 caracteres.

## Fora do escopo
- O chat passar a ler as rotinas e a explicação (achado anotado para domingo).
- Atualizar a explicação quando o usuário edita os treinos à mão (a data mostra de quando é).
