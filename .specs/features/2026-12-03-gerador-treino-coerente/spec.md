# Spec — Gerador de treino coerente

Escopo: `supabase/functions/_shared/` (usado por `onboarding-plan` e `coach-generate-plan`).
Sem migration, sem mudança no app. O formato de saída (`PlanOut`) não muda.

## Requisitos

### GT-01 — Esportes sem catálogo viram atividade externa
- QUANDO os esportes incluem luta, dança, natação, ciclismo ou outro, ENTÃO nenhuma rotina é gerada
  para eles (não existe mais rotina `generico` vinda de esporte).
- QUANDO o esporte é powerlifting, ENTÃO conta como musculação.
- QUANDO há atividade externa, ENTÃO cada uma desconta 1 dia da frequência disponível para o app, e a
  explicação do plano cita a atividade pelo nome.
- QUANDO só há atividade externa (nenhuma modalidade com catálogo) e a pessoa treina, ENTÃO gera
  2 rotinas Full Body de musculação como força complementar, e a explicação diz isso.
  *(Aprovado pelo dev em 2026-12-03.)*

### GT-07 — Sem academia quando a pessoa não faz musculação
- QUANDO as rotinas de força são complementares (GT-01, só atividade externa), ENTÃO só entram
  exercícios de peso corporal, halteres, elástico ou corda, e nunca máquina/aparelho de academia —
  o filtro olha o equipamento E o nome (pêndulo, smith, máquina, cabo, polia, leg press, cadeira,
  hack, esteira, ergômetro, barra fixa, paralelas…), porque o catálogo tem aparelho cadastrado como
  "peso corporal" (ex.: "AGACHAMENTO PÊNDULO").
- QUANDO a pessoa não pratica esporte hoje e escolheu musculação no plano (iniciante), ENTÃO o prompt
  pede exercícios simples (máquinas e halteres, sem movimento olímpico/técnico).

### GT-02 — Divisão da semana definida em código
Dias no app = limite superior da frequência − atividades externas (mínimo 2; sem frequência = 3).
Rotinas de musculação por dias:

| Dias no app | Masculino / outro | Feminino |
|---|---|---|
| 1 | Full Body | Full Body |
| 2 | Full Body A, Full Body B | Full Body A, Full Body B (glúteo em cada) |
| 3 | Inferiores, Superiores, Full Body | Quadríceps e Glúteo, Superiores, Posterior e Glúteo |
| 4 | Inferiores A, Superiores A, Inferiores B, Superiores B | Quadríceps e Glúteo, Superiores A, Posterior e Glúteo, Superiores B |
| 5 | Pernas, Peito/Ombro/Tríceps, Costas/Bíceps, Posterior e Glúteo, Ombros e Core | Quadríceps e Glúteo, Superiores A, Posterior e Glúteo, Superiores B, Glúteo e Core |

- QUANDO o sexo é feminino, ENTÃO toda rotina de inferiores exige ≥ 2 exercícios de glúteo
  (identificados pelo nome: glúteo, ponte/elevação de quadril, abdução, coice, sumô, stiff, búlgaro,
  terra, pull through, monster walk) e todo Full Body ≥ 1.
- Dia de quadríceps (Quadríceps e Glúteo, Inferiores, Pernas) exige ≥ 2 de quadríceps; dia de posterior
  exige ≥ 2 de posterior de coxa (stiff, flexora, terra).
- Máximo de 5 rotinas no total.

- QUANDO há mais de uma modalidade com catálogo (ex.: musculação + corrida), ENTÃO corrida, calistenia
  e crossfit ficam com 1 rotina cada (2 se dias ≥ 5) e a musculação com o restante.
- QUANDO há restrição de membro inferior (`blockLowerLimbs`), ENTÃO nenhuma rotina exige perna e as
  de inferiores viram superiores/core.
- QUANDO um grupo exigido não tem nenhum exercício no catálogo filtrado, ENTÃO a exigência é
  reduzida ao que existe (nunca trava o plano).
- Caso Camila (f, 3-4, musculação + luta) → 3 dias → Quadríceps e Glúteo, Superiores, Posterior e Glúteo.

### GT-03 — Cada rotina tem o conteúdo exigido
Para cada rotina do esqueleto, o resultado precisa ter:
- os grupos obrigatórios (ex.: Inferiores ≥ 3 de `legs`; Superiores ≥ 1 de `chest`, `back` e `shoulders`;
  Full Body ≥ 1 de `legs`, `chest` e `back`);
- só exercícios de grupos permitidos na rotina (nada de peito no dia de costas);
- de 5 a 8 exercícios de força em musculação (calistenia 4-6, crossfit 3-6, corrida 1);
- QUANDO o objetivo é emagrecer ou reduzir gordura e a modalidade é musculação, ENTÃO 1 cárdio
  (grupo `cardio`) no fim de cada rotina.

### GT-04 — Validação e reparo
- QUANDO a resposta da IA viola GT-03, ENTÃO o código repara: remove exercício fora do grupo, reaproveita
  em outra rotina o que a IA escolheu, completa grupo/foco faltante e cárdio com o catálogo e corta o excesso.
- O reparo prefere exercícios básicos (lista curada), não repete exercício entre dias, aceita no máximo 2
  variações do mesmo movimento por rotina e evita aparelho incomum (pêndulo, smith, kettlebell).
- O plano final SEMPRE cumpre GT-02 e GT-03.
- *Mudança na execução (2026-12-03):* a nova tentativa com a IA foi removida. Os testes reais mostraram
  que a 2ª chamada no mesmo minuto estoura a cota da Groq (8k tokens/min, ~5k por plano) e empurra outras
  pessoas para o plano reserva; o reparo já garante o esqueleto com exercícios básicos.
- O plano reserva (IA fora do ar / cota estourada) usa o mesmo esqueleto + reparo, sem IA. A lista fixa
  Full Body A/B/C com barra foi removida.

### GT-05 — Metas calculadas em código
- Mifflin-St Jeor × fator de atividade pela frequência (1-2 e 2-3 → 1,375; 3-4 e 4-5 → 1,55;
  5-6 e 6-7 → 1,725; sem treino → 1,2).
- Ajuste: emagrecer −20%, reduzir gordura −15%, ganhar massa +10%, manter 0. Nunca abaixo da TMB.
- Proteína: emagrecer/reduzir 2,0 g/kg, ganhar 1,8, manter 1,6. Água: 35 ml/kg + 500 ml se a
  frequência começa em 3 ou mais.
- QUANDO falta peso, altura, idade ou sexo, ENTÃO usa o valor da IA com os limites atuais.
- As metas vão no prompt como "já calculadas" para a explicação citar os mesmos números.
- O plano reserva (`fallbackPlan.ts`) usa o mesmo cálculo.
- Caso Camila → ~1.620 kcal, 120 g de proteína, 2.600 ml.

### GT-06 — Tempo de hold não vira minutos; finalização aeróbica simples
- Cárdio de finalização sai com 1 série e 10-30 min, e só entra cárdio simples (sem prowler, HIIT, tabata,
  sprint, natação…).
- QUANDO um exercício que não é cárdio (musculação/calistenia) vem com `duration_min`, ENTÃO o valor é
  descartado (null). O prompt manda o tempo de hold/isometria nas observações ("segurar 30-45 s").

## Fora do escopo (próximas entregas)
- Classificação dos exercícios por coluna no banco (subgrupo de perna, padrão de movimento, precisa de
  academia, cárdio de finalização, prioridade de básico) no lugar das regex/listas por nome — padrão
  `requires_lower_limbs`.
- `src/lib/baselineGoals.ts` (metas do aluno criado por template) espelhava a conta antiga do plano
  reserva; agora diverge de `planGoals.ts` — unificar.
- Plano reserva busca o catálogo de novo quando a IA falha (2 consultas a mais).
- Salvar a explicação do plano e mostrar "Por que esse plano" na tela de treinos (migration + tela + OTA).
- `sort_order` das rotinas salvo como 0 em `src/services/onboarding.ts`.
- Catálogo: "AGACHAMENTO PÊNDULO" e "GÊMEOS PÊNDULO" com equipamento "peso corporal" (dado errado).
- Cárdio de musculação é salvo com `metric_type = 'strength'` pelo app (`src/services/onboarding.ts`),
  então aparece como "1 série · 1 reps · 20 min" — corrigir no app junto com a entrega da tela.
