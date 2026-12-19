# Spec — Gerar novo treino com IA

Escopo: aba Treinos do usuário comum + nova edge function `generate-workout`.
Branch: `feature/gerar-novo-treino`. Escopo Medium.

## Decisões do dev (2026-12-18)
- Professor: sem mudança nesta entrega. Ele continua gerando o plano completo pela ficha do aluno.
  O alvo específico para o professor fica para uma próxima entrega.
- Treino completo **arquiva** as rotinas ativas (some da lista, histórico de sessões intacto).
- Elite = 2 por dia (premium ou acima).
- Alvos: Peito, Costas, Pernas, Glúteo, Ombros, Braços, Abdômen/Core, Full Body, Corrida ao ar livre,
  Aeróbico, Em casa (sem academia), HIIT/Funcional.

## Requisitos

### GN-01 — Botão no topo da aba Treinos
- QUANDO o papel é `comum`, ENTÃO o cabeçalho de "Meus Treinos" mostra o botão "Gerar novo treino".
- QUANDO o papel é `aluno`, ENTÃO o botão não aparece (quem monta treino de aluno é o professor).

### GN-02 — Escolha do tipo
- QUANDO toca em "Gerar novo treino", ENTÃO abre uma folha com duas opções: "Treino completo"
  (a semana inteira, pelo objetivo do perfil) e "Alvo específico" (lista de 12 alvos).
- A folha mostra quantas gerações restam hoje.

### GN-03 — Aviso antes do completo
- QUANDO escolhe "Treino completo" e já tem treino ativo, ENTÃO aparece a confirmação
  "Seu treino atual será removido. Deseja criar um novo?". Cancelar não gera nada.
- QUANDO escolhe um alvo específico, ENTÃO não há aviso: o treino novo é **adicionado** aos atuais.
- O completo grava os treinos novos e só depois arquiva os anteriores: falha no meio nunca deixa a
  lista vazia.

### GN-04 — Geração
- Completo: usa o mesmo gerador do onboarding (esqueleto + IA + reparo) com os dados do **perfil salvo**
  (objetivo, frequência, esportes, sexo, restrições, anamnese). Metas de calorias/proteína/água **não**
  mudam; a explicação "Por que esse plano" é atualizada.
- Alvo: gera **1 rotina** focada no alvo, respeitando objetivo (cárdio de finalização para quem quer
  emagrecer, nos alvos de força), sexo e restrições corporais.
- QUANDO o alvo exige perna (Pernas, Glúteo, Corrida) e há restrição de membro inferior, ENTÃO a
  geração é recusada com mensagem clara, sem gastar cota.
- QUANDO a IA falha ou a cota da Groq estoura, ENTÃO entra o plano reserva (mesmo esqueleto, sem IA).

### GN-05 — Limites diários (servidor é a autoridade)
- Assinatura própria premium ou elite: 2 por dia. Free, trial e pro: 1 por dia.
- Conta as linhas `status = 'success'` do dia (UTC, como as outras cotas), feature `workout_generate`.
  Treino entregue pelo plano reserva também é `success`, com `error_code` `<motivo>_fallback`
  (mesmo padrão do sanity check). O log só é gravado depois de confirmar que saiu rotina.
- QUANDO estoura, ENTÃO 429 `daily_limit` e o app mostra "Você já gerou seu treino hoje", sem alerta de erro.
- QUANDO o papel não é `comum`, ENTÃO 403 `not_allowed` (app usa o mesmo predicado `canGenerateWorkout`).

### GN-06 — Excluir treino pela lista
- QUANDO o usuário comum segura (long press) um treino na lista, ENTÃO aparece "Excluir treino?" com a
  mesma regra da tela de detalhe (sessões antigas mantêm o nome). Aluno não tem essa ação.

## Fora do escopo
- Alvo específico para o professor (ficha do aluno).
- Pré-visualizar o treino antes de salvar.

## Deploy (ordem obrigatória)
1. Migration `20261218120000_ai_usage_workout_generate` (libera a feature no CHECK de `ai_usage_log`).
   Sem ela, todo log da função falha e a cota nunca conta.
2. `supabase functions deploy generate-workout`.
3. OTA do app (só JS; nenhuma dependência nativa nova).

## Achados guardados (fora do escopo)
- Painel admin (`painel/src/lib/aiLabels.ts`, `theme.ts`, `plans.ts`, `AiHeadline.tsx`) não conhece
  `workout_generate`: aparece sem rótulo/cor.
- `loadPlanInput` compartilhado entre `generate-workout` e `coach-generate-plan` (select do perfil,
  anamnese e montagem do `PlanInput` duplicados).
- `postFn` de `src/services/enrollment.ts` privado: exportar e usar no lugar dos `fetch` repetidos
  (`onboarding.ts`, `workoutGenerator.ts`).
- Confirmação de exclusão duplicada entre `app/(tabs)/treino.tsx` e `app/rotina/[id].tsx`.
- Gravação ainda não é transacional (RPC `replace_routines`) e `insertPlanRoutines` faz 2 requests por
  rotina (insert em lote).
- `todayKey()` (data local) na chave do cache × `day` em UTC na contagem: vale para todas as cotas.
