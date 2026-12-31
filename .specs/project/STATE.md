# STATE — memória de decisões, blockers e pendências

> Atualizado conforme as features avançam. Carregado no contexto base do nano-spec.

### Gestão de exercícios no painel + classificação por coluna (2026-12-03)

Spec: `.specs/features/2026-12-03-gestao-exercicios/spec.md`. Colunas novas em `exercises` (`muscle_focus`,
`movement_pattern`, `needs_gym`, `finisher_ok`, `priority`, `classified_manually`, `archived_at`), preenchidas por
`classify_exercise` (porta SQL das regras do gerador; 0 divergência nos 508 do catálogo local, inclusive em CAIXA ALTA)
num trigger que também classifica exercício novo de professor. Gerador lê as colunas (regex só se `needs_gym` null);
plano reserva reaproveita o catálogo. Painel (`nutrion-painel`, branch `feature/gestao-exercicios`): página
Exercícios com filtros por grupo/modalidade/professor, cadastro/edição, upload no bucket `exercise-photos`,
ocultar/reexibir e "voltar à classificação automática". Feito por 3 subagentes em paralelo (banco, gerador, painel).
**Ordem obrigatória de publicação:** (1) `supabase db push` (migration `20261203180000`) — o código novo pede as
colunas; (2) `functions deploy onboarding-plan coach-generate-plan`; (3) painel `vercel deploy --prod --yes` dentro de
`painel/` (conferir `vercel teams ls` — a CLI estava em outra conta); (4) OTA (amanhã) — o seletor do app esconde
exercício oculto.
**Publicado em 2026-12-03:** migrations `20261203180000` e `20261203190000` (trava da classificação contra professor
+ padrão de movimento melhor), functions do gerador, painel na Vercel e OTA "1.34.0: melhorias gerais" (grupo
`24736ce5`). Produção conferida: 534 exercícios classificados, 0 sem classificação.

### Gerador de treino coerente (2026-12-03)

Usuária real (#278) recebeu da IA Peito/Tríceps, Costas/Bíceps e alongamento: sem perna, sem cárdio, "luta" virou
mobilidade, alongamento com `duration_min = 60` e 1.940 kcal (manutenção) para emagrecer. **Causa:** a IA decidia a
estrutura inteira e o código aceitava qualquer coisa que casasse com o catálogo. **Correção** (spec em
`.specs/features/2026-12-03-gerador-treino-coerente/`): esqueleto da semana em código (`_shared/planSkeleton.ts`, por
sexo/frequência/objetivo/modalidade; esporte sem catálogo = atividade externa; só atividade externa = força em casa),
metas em código (`planGoals.ts`), validação + reparo com catálogo (`planValidation.ts`). O plano reserva usa o mesmo
esqueleto + reparo.
**Lições:** (1) o `gpt-oss-120b` ignora regra escrita no prompt ("finalização aeróbica", "inclua pernas") — garantia
tem que estar no código. (2) Com 8k tokens/min e ~5k por plano, uma 2ª chamada no mesmo minuto dá 429 e empurra outras
pessoas para o reserva — por isso não há nova tentativa, e o reserva precisa ser bom. (3) Catálogo tem dado sujo
(aparelho como "peso corporal", cárdio com equipamento "equipamento") — contornado por nome; virar coluna no banco.
**Deploy:** functions `onboarding-plan`, `coach-generate-plan`, `coach-save-student-plan` e a migration
`20261203150000_equipamento_do_catalogo` — publicadas em 2026-12-03.
**Mesmo OTA — "Por que esse plano"** (`.specs/features/2026-12-03-por-que-esse-plano/`): a explicação da IA fica em
`profiles.plan_rationale` e aparece num bloco em Meus Treinos. **Ordem obrigatória:** `supabase db push` (migration
`20261203160000_plan_rationale`) e `functions deploy coach-save-student-plan` ANTES do OTA — o app novo grava a
coluna no fim do onboarding; sem ela, salvar o plano dá erro. Depois o OTA único (`npm run update:production`), com a
nota de `releaseNotes.melhorias`. Também vão no OTA: aeróbico salvo como cárdio e metas do aluno por template.
**Publicado em 2026-12-03:** release 1.33.0 (tag) e OTA "1.33.0: treinos mais inteligentes" (grupo `330ce333`,
Android + iOS, runtime 1.5.0). Conferido antes no Simulador (iOS 26.5, build Debug) com conta `@nutrion.test`
temporária: cadastro igual ao da Camila → plano Quadríceps e Glúteo / Superiores / Posterior e Glúteo, 1.620 kcal,
explicação salva e bloco "Por que esse plano" fechado e aberto, caminhada de finalização como "20 min".
**1.33.1 (mesmo dia):** o chat passa a conhecer os treinos do plano — `chat-ai/trainingContext.ts` põe no contexto um
JSON `{treino: [exercícios]}` das rotinas ativas (só nomes, ~210 tokens p/ 4 treinos), o último treino feito e a
instrução de sugerir o próximo. Edge `chat-ai` publicada; OTA "1.33.1: melhorias gerais" (grupo `1ebb004c`) só com a
nota genérica de melhorias, a pedido do dev.

### Hotfix 1.28.1: análise de refeição com "Failed to validate JSON" (2026-11-10)

Usuário viu "502 · 400: Failed to validate JSON..." no formulário de refeição. **Causa medida** (reprodução com o
prompt real e a chave de produção): o `gpt-oss-120b` é modelo de raciocínio, e o raciocínio sai do mesmo `max_tokens`.
No default ele gastou 1247 de 1400, o JSON truncava → `json_validate_failed` (geração vazia) ou 200 cortado. O código
supunha "llama no texto, não raciocina", o que deixou de valer quando o llama-3.3 saiu do ar.
**Correção:** `reasoningEffortFor` (low no gpt-oss, none no qwen) aplicado em toda chamada via `groqBody`;
`max_tokens` do texto 1400 → 2000 (pior caso medido em `low`: 1451); `groqFetchWithFailover` em `_shared/groqRetry.ts`
(texto 120b → 20b, 1 tentativa por modelo; 429 pula de modelo; foto 3 tentativas no qwen). Validado 7/7 contra o Groq.
**Por que vazou:** `MealForm` montava o alerta com `err.message` em vez de `showError`. `parseError` foi para
`src/lib/friendlyError.ts` (testável) com guarda contra texto técnico; ~18 telas trocaram `err.message` por
`friendlyMessage(err)`. Alerta de cota unificado em `sanityDoneAlert` (`src/lib/dailyLimit.ts`).
**Limite que segue:** plano gratuito do Groq ≈ 1 análise/min por modelo (backlog: Dev Tier).
**Deploy:** edge `chat-ai` (`supabase functions deploy chat-ai`) + OTA da branch `hotfix/1.28.1` (sem migration).
**Hotfix 1.28.2 (mesmo dia, para não voltar):** modelo descontinuado (`model_not_found`/`model_decommissioned`) passa
para o próximo da cadeia em vez de falhar. `cron-ai-quota-alert` passa a alertar também com **3+ falhas de IA por hora**
(regra em `alertRule.ts`) e manda **e-mail** aos admins (Gmail SMTP) além do push — o único admin não tinha push
habilitado e o alerta nunca tinha sido entregue. Teste ponta a ponta: chamar a function com body `{"test": true}`.
Deploy: `chat-ai` e `cron-ai-quota-alert` (sem OTA).
**Hotfix 1.28.3:** o alerta continuava sem rodar. O job manual `cron-ai-quota-alert` tinha JSON inválido nos headers
(quebra de linha no token) e falhou em 100% das execuções; e a function, com `verify_jwt` ligado, dá 401 a chamadas do
pg_cron sem JWT. Migration `20261108120000_agenda_alerta_ia` agenda `nutrion-ai-quota-alert` (minuto 5 de cada hora,
segredo do Vault) e remove os `cron-*` quebrados (guardavam service role key em texto puro); `config.toml` ganhou
`verify_jwt = false` para a function; falha de SMTP volta em `emailError`. Achado maior no backlog: os lembretes
`nutrion-*` também tomam 401 e nunca chegaram aos usuários.

**Hotfix 1.29.1 (2026-11-25):** o app iOS fechava ao abrir **Editar perfil** (caminho de Excluir conta, exigido pela
Apple). Crash nativo no Hermes (SIGSEGV), reproduzido sempre no Simulador com o build Release de produção. Causa: as
telas modais trocavam a apresentação com `<Stack.Screen options={{ presentation: 'modal' }}>` dentro da própria tela;
o mesmo padrão deixava a próxima tela modal sem reagir depois de salvar um registro (a foto da galeria não entrava na
análise de prato). A apresentação agora é declarada nos layouts (raiz e professor). **Lição:** opções de navegação
(`presentation`, `animation`) vão no layout, nunca em `<Stack.Screen>` dentro da tela. Achado no ensaio do vídeo pedido
pela Apple (Guideline 2.1).

**Hotfix 1.29.2 (2026-11-25):** o plano com IA do onboarding (e o do professor) saía sempre em "modo de segurança".
O `ai_usage_log` marcava `groq_api_error`; reproduzido com o gerador real: o gpt-oss devolve 400 `json_validate_failed`
em ~1 de cada 4 planos, e o `plan-generator` tinha a própria cópia do retry, que tratava isso como erro definitivo.
Passou a usar o `groqFetchWithFailover`. **Lição:** toda chamada à Groq passa pelo `groqRetry.ts`; cópia local de
retry fica para trás quando a compartilhada aprende um caso novo. Hipótese descartada no caminho: limite de 8000
tokens/min da conta (o pedido do plano tem ~3.400 tokens de prompt, cabe com os 3.500 de resposta).

**Correções de assinatura no iOS (2026-11-26, feature/correcoes-assinatura-ios):** achadas na gravação do vídeo da
Apple. (1) O alerta global (`GlobalAlertProvider` → `ConfirmModal`, um `<Modal>` na raiz) **não aparece no iOS com uma
tela modal aberta** (paywall, editar perfil, registro, análise de prato) e deixa uma camada invisível bloqueando os
toques: era o "app travado" depois da compra. Agora o alerta global usa `FullWindowOverlay` no iOS (`overlay` no
`ConfirmModal`). **Lição:** `<Modal>` montado fora da tela ativa não se apresenta por cima de tela modal nativa no iOS;
alerta de raiz vai em overlay. (2) Webhook do RevenueCat passou a tratar `TRANSFER` (mesmo Apple ID assinando ou
restaurando numa conta nova): antes a conta nova pagava e ficava sem plano. Usa a API do RevenueCat com
`RC_SECRET_API_KEY` (secret do Supabase); sem ela, copia o plano da conta de origem.

### Plano Elite e Pessoal Premium (2026-11-04)

Ordem dos tiers: free < pro < premium < elite (SQL `_tier_rank`, app `src/lib/tier.ts`).
Professor nunca fica sem limite de alunos: free 2 · pro 5 · premium 20 · elite 50.
Pessoal Premium (`nutrion_comum_premium`, R$ 29,90): busca de professores (gate no servidor, erro
PT402 `needs_upgrade:coach_discovery`) + cotas de IA 20 chat / 15 análises por dia. Cota maior só
para assinatura **própria** premium+ (`own_tier`); aluno que herda do professor fica em 10/8.
Sem regra de "Premium legado": consulta de 2026-11-04 mostrou nenhum professor com mais de 20 alunos.

**Ordem de deploy (obrigatória):** 1) produtos `nutrion_prof_elite` e `nutrion_comum_premium` na Play
+ entitlement `elite` e produtos no RevenueCat → 2) migration (`supabase db push`) → 3) edge functions
(webhook e chat-ai; o webhook com `elite` falha no check constraint sem a migration) → 4) app (só JS/TS mudou, sem dependência
nativa: OTA `npm run update:production` serve; publicar logo após a migration: no app antigo, comum sem Premium vê erro genérico na busca de professores em vez do paywall) → 5) painel (`vercel --prod`) e hotsite.

**Publicado em produção (2026-11-05):**
- Play: assinaturas `nutrion_prof_elite` (R$ 49,90) e `nutrion_comum_premium` (R$ 29,90), base plan `mensal`, com benefícios preenchidos em todos os planos.
- RevenueCat: entitlement `elite` com 1 produto; `premium` com os 2 produtos premium; offering `default` com 5 pacotes.
- Migration `20261104000000` e functions `chat-ai` e `revenuecat-webhook` (`--no-verify-jwt`).
- OTA 1.28.0 (runtime 1.5.0, update group `9d60567a`) e painel `vercel deploy --prod`.
- Hotsite: o código está na main do GitHub, mas o site no ar continuava antigo; o projeto Vercel dele está em outra conta, não na SolanooDev.

Uma entitlement nova no RevenueCat cai como `pro` no webhook (`mapEvent.ts`). Por isso o Pessoal Premium usa a entitlement `premium`, igual ao `pro`, que já junta comum e professor.

**Custo (maestro):** planejamento 0,53 M tokens · onda 1 0,58 M · onda 2 0,58 M · onda 3 0,36 M.

**Ideias para depois (fora desta entrega):**
- Franquia de alunos extras: ~R$ 2,00 por aluno acima de 50 (ou pacotes).
- Oferta para academias (B2B), separada do Elite; por isso não usar "Studio/Business" como nome agora.
- Limite de alunos calculado num lugar só (`_resolve_entitlement`): a franquia entra somando assentos extras.

### Exercícios em conjunto / bi-set (2026-09-15)

Aluno com 30-40 min não termina o treino fazendo um exercício depois do outro. O
professor passa série conjunta ("faz a 1ª do lateral, emenda na 1ª do frontal"),
mas o app só sabia cadastrar exercícios soltos.

**Modelagem — duas linhas irmãs, não tabela auxiliar.** O primeiro instinto (e a
sugestão inicial) era uma tabela `exercicio_conjunto`. Não funciona:
`replaceRoutineExercises` APAGA todas as linhas da rotina e reinsere a cada save,
então os `id` de `workout_routine_exercises` não sobrevivem a uma edição e
qualquer FK pra eles morre no primeiro "Editar treino". A saída foi marcar o par
na própria linha: `pair_key` + `pair_role`, com
`unique (routine_id, pair_key, pair_role)` — o banco recusa um terceiro no par,
não é regra só do app. Verificado em Postgres local: as 3 constraints rejeitam
terceiro exercício, meio preenchido e papel inválido.

**`pair_key` é `text`, não `uuid`.** A chave é gerada no cliente (os dois lados do
par entram no mesmo insert em lote). Não há lib de uuid no projeto e
`expo-crypto` é módulo nativo — usar obrigaria a gerar APK novo, e a entrega é
OTA. Reusa o formato do `uid()` que o `RoutineEditor` já tinha.

**Gotcha do modelo Groq.** O script de geração das descrições copiou o default
`llama-3.3-70b-versatile` do `pushAi.ts` e tomou 404 em 66 lotes: o modelo foi
descontinuado. O certo é `DEFAULT_TEXT_MODEL` (`openai/gpt-oss-120b`) de
`_shared/groqRetry.ts`. **O `pushAi.ts` ainda não foi corrigido** — está em
`.specs/backlog/ajustes.md`.

**Gotcha da cota Groq.** Tier `on_demand` dá 8000 tokens/minuto. Disparar lote
atrás de lote gera 429 em série e cada retry custa até 70s, ficando mais lento do
que esperar de propósito: o script pausa 9s entre lotes. E casar a resposta do
modelo pelo NOME do exercício não funciona (ele reescreve o nome e o lote volta
vazio) — a lista vai numerada e o casamento é por índice.

**Teto de payload a vigiar.** `description` entra em todo `select('*')` de
`exercises`, somando ~65 KB crus à query `all-exercises` (cacheada 60 min, gzip
~18 KB) — ok hoje. Com os 1000+ exercícios que o roadmap mira vira ~215 KB por
fetch; aí compensa estreitar o select dos consumidores de mídia para
`id, image_urls, video_url, description`.

**Lint:** a baseline registrada aqui ("6 erros + 34 warnings") estava
desatualizada. Medição real na develop em 2026-09-15: **6 erros + 41 warnings**.

### Sanity check: total determinístico (2026-09-02)

Continuação do 121-vs-290. O fix só-de-prompt (mandar o modelo calcular) NÃO
resolveu: testando 6x ao vivo (harness que cria/apaga user temp + insere sub
premium), o modelo **omitia itens** (largava o pão francês, o de 165 kcal) e
variava formato (objeto vs string) — é confiabilidade de modelo, o épico "IA
robusta". Solução robusta e determinística, toda **server-side (fn:deploy, sem
OTA)**:

- **Itens vêm da DESCRIÇÃO, não do modelo.** `parseDescricao` (sanityMath.ts)
  extrai "N g|ml de <alimento>" — lista TODOS os itens de forma determinística
  quando o coach digita a gramagem. Vence o modelo quando tem mais itens;
  descrição livre/foto → cai no modelo (sem regressão).
- **kcal por código:** `matchReferencia` + `enrichWithReferencia` casam o item
  com a TACO e calculam kcal = tabela × gramas / 100. Fim do "cálculo de cabeça".
- `mergeKcalDoModelo` aproveita o kcal do modelo pra itens fora da TACO.
- Morango adicionado à TACO. `parseSanityItems` passou a extrair qty_g de item
  string ("pão francês (55 g)").
- **Resiliência 502:** retry do sanity 2→3; e se o Groq cair, fallback que
  computa o total pela descrição e devolve 200 degradado (feedback genérico) em
  vez de "instabilidade".

Verificado ao vivo: refeição do jhonatan → 200, 6 itens, **271 kcal**, pão
francês presente (era 121). Total agora independe do modelo. Testes: 324 (com 16
novos em sanityMathTaco.test.ts). Limite conhecido: item fora da TACO sem kcal
do modelo fica sem kcal (contribui 0) — pequeno; ampliar a TACO resolve caso a
caso. Foto/descrição livre ainda dependem do modelo (é o épico IA robusta).

### Sanity check subestimava kcal (2026-08-27, noite)

Jhonatan registrou café da manhã (90g banana, 55g pão francês, morango, granola,
aveia, chia, mel, café) e a IA deu **121 kcal** — o real é ~**290** (só o pão de
55g já dá ~165). Causa: o prompt do `chat-ai` (SANITY_PERSONA_PROMPT) pedia kcal
por item mas só dizia "estime" — o modelo chutava baixo mesmo tendo qty_g E a
referência TACO (que tem banana=98, pão francês=300, aveia=394, mel=309 por 100g).
O `sanityMath` soma os itens em código certinho, mas soma lixo se o kcal/item vier
chutado. Fix: instrução de CÁLCULO OBRIGATÓRIO no prompt — `kcal = round(kcal_100g
× qty_g / 100)` com exemplos (pão 55g→165, banana 90g→88). **Server-side: fn:deploy
do chat-ai, sem OTA** (cliente não muda). Se ainda ficar impreciso, próximo passo é
recalcular kcal em código a partir de qty_g × match na TACO (determinístico), em vez
de confiar na aritmética do LLM. Não confundir com o épico "IA robusta" (parado até
faturamento) — isto é ajuste cirúrgico de prompt.


### Painel admin v2 + plano manual + suporte e sugestões (2026-10-14/15)

Specs: `.specs/features/2026-10-14-painel-admin-v2/` e `.specs/features/2026-10-15-suporte-sugestoes/`.
Painel = repo `RobsonSolano/nutrion-painel`, no ar em https://admin-personafit.vercel.app (Vercel
time SolanooDev, **sem integração Git** — publicar com `vercel deploy --prod` dentro de `painel/`).

- **Dados do painel só por funções `admin_*`** (SECURITY DEFINER, todas começam com `_admin_assert()`):
  estão no mesmo banco do app e qualquer usuário logado alcança com a anon key.
- **Plano manual** (`subscriptions.source` = `partner` | `external`): parceria não paga; "pago por
  fora" tem `monthly_amount`, `external_since`, `external_recurring`, `external_billing_day`. Vale até
  `period_end` (null = sem fim). `_resolve_entitlement` devolve `via`, `store_active` e `manual`
  (uma fonte só das regras de plano — o painel lê dali). Pagante = loja ativa ou pago por fora,
  mesmo que o aluno herde plano maior do professor.
- **Receita do mês** = pagantes da Play × preço de tabela (`painel/src/lib/plans.ts`: 15,90 /
  15,90 / 29,90, do manual de billing) + mensais por fora. Avulsos ficam à parte.
- **Uso da IA só em contadores** (`ai_usage_log` status/error_code + `push_history`), nunca o texto
  das conversas — decisão do dev.
- **Suporte e sugestões:** app escreve só por `send_support_message` (papel gravado do perfil,
  10/dia); resposta pelo painel via edge `admin-support-update`, que manda push quando
  `admin_support_update` devolve `reply_changed`.

**LIÇÕES:**
- `coach-import-workout-ai` gravava `feature = 'coach_import_workout'` fora do check de
  `ai_usage_log` → insert falhava calado, importações nunca foram contadas (corrigido no check).
  `pushAi.ts` grava colunas inexistentes (backlog). Insert de log sem checar erro esconde isso.
- Painel antigo travava em "Carregando…" no reload: chamada ao supabase **dentro** do
  `onAuthStateChange` trava no lock de auth. Adiar com `setTimeout`.
- `trial_end` no passado com `status = in_trial` gravado é free — o banco nunca atualiza o status;
  sempre decidir pela data.

**Pendências com o dev:** e-mail do Claudio gravado como `...@gmail.comt`; trocar a senha antiga do
admin (está no histórico do git do painel); responder/encerrar a mensagem de teste "Teste do fluxo
de suporte" (conta `comum@nutrion.test`). Backlog: webhook x plano manual, SubscriptionCard sem
saber de plano manual, pushAi, e-mail "NutriOn".

### Avisos do Play Console na 1.5.0 (7) → R8 ligado + scanner destravado (2026-10-14)

A Play acusou 3 coisas na 1.5.0 (7). Correção vai no **1.5.0 (8)** — mesma versão, pra não abrir
runtime de OTA nova; o build 8 substitui o 7.

- **R8 — agora COM prazo:** "DEX code optimization / Obfuscation 2%", obrigatório a partir de
  **fev/2027**. A decisão de 2026-08-26 ("opcional, sem prazo, deixar desligado") caiu. Ligado via
  `expo-build-properties` (`enableMinifyInReleaseBuilds` + `enableShrinkResourcesInReleaseBuilds`).
  APK release local testado no emulador sem nenhuma proguard rule extra: login e-mail, seletor do
  Google abre, abas de aluno e coach, treino com imagens, contratações; logcat sem
  `ClassNotFound`/`NoSuchMethod`. RevenueCat responde (`BILLING_UNAVAILABLE` do emulador) — compra
  real não testada.
- **Orientação travada:** a activity `GmsBarcodeScanningDelegateActivity` (leitor de QR do
  `expo-dev-launcher`, que declara `play-services-code-scanner` como `implementation`) entra no
  release com `portrait`. `plugins/withUnlockedScannerOrientation.js` sobrescreve pra `unspecified`
  com `tools:replace`. Correção mais funda (tirar a dep do release) foi pro backlog de melhorias.
- **Edge-to-edge:** continua não acionável — vem de `com.facebook.react` e `material`. Sai com
  upgrade de SDK.

**Mapping:** o .aab de produção leva o `mapping.txt` e a Play desofusca sozinha. Sentry nativo fica
ofuscado (plugin dele desligado); JS não é afetado (Hermes).

**Enviado (2026-10-14):** build EAS `93f3b403` (versionCode 8) conferido — manifesto sem `portrait`
em nenhuma activity, `proguard.map` dentro do .aab — e enviado por `eas submit` como rascunho na
produção. Falta (dev): lançar no Console e, depois de a Play liberar, `recommended_version = 1.5.0`.

### Play In-App Updates + binário 1.5.0 (2026-10-14)

Item #3. Spec em `.specs/features/2026-10-14-play-in-app-updates/`. `expo-in-app-updates`
0.12.0 (Play `app-update` 2.1.0). O "Atualizar" do aviso de versão abre a atualização
**imediata** da Play quando ela já conhece a versão nova; senão, o link da loja.

**Por que não o modo flexível:** a lib chama `completeUpdate()` sozinha ao terminar o
download → reinicia o app de repente, no meio do uso.

**LIÇÃO — `try { require(pkg) } catch` NÃO protege módulo nativo ausente.** O require em
tempo de execução roda a inicialização do módulo dentro do guard do Metro, que reporta o erro
como **fatal** (no release, derruba o app) em vez de lançar pra quem chamou. O certo:
`requireOptionalNativeModule('Nome')` (do `expo`) devolve null sem lançar — perguntar antes,
importar depois. Achado testando no dev client 1.3.0 do emulador (sem o módulo): a primeira
versão mostrava "Uncaught Error"; a corrigida devolve null e o app segue.

**Roteiro de lançamento da 1.5.0:**
1. `.aab` 1.5.0 (versionCode 7) do EAS → Play Console → Produção → nova versão.
2. Só depois que a Play mostrar a 1.5.0 disponível: `app_config.recommended_version = 1.5.0`
   (aviso com "Depois" pra quem está na 1.4.0 — leva à loja, porque a 1.4.0 não tem o módulo).
3. Dias depois, se quiser forçar: `min_version = 1.5.0`.
4. A partir da 1.5.0, o "Atualizar" das próximas versões usa o fluxo nativo.

**Verificado (2026-10-14, aparelho real do dev na 1.4.0):** aviso "Nova versão disponível" (OTA 1.21.0
na runtime 1.4.0) → Atualizar → Play Store → atualizou pra 1.5.0 → abriu normal. Pegadinha: o OTA só
vale na abertura seguinte, então o aviso pode levar duas aberturas pra aparecer.

**Ainda não verificado:** o fluxo nativo de verdade — exige app instalado pela Play + versão mais nova
publicada (a próxima release, ou Internal App Sharing).

**Teste local com o app no Supabase local:** `EXPO_PUBLIC_SUPABASE_URL` no ambiente do
`expo start` NÃO trocou o banco do bundle (seguiu indo pra produção) — não resolvido; o
[INA]-04 foi provado com log temporário em vez disso.

### Avisos remotos + atualização pela loja (2026-10-13, noite)

Item #2 da ordem. Spec em `.specs/features/2026-10-13-avisos-remotos/`.

**Como usar (tudo no Table Editor do Supabase, sem build nem OTA):**
- **Aviso:** inserir linha em `announcements` — `title`, `body`, `audience`
  (`todos|comum|aluno|professor`), opcional `cta_label` + `cta_url` (rota do app
  tipo `/encontrar-professor` ou URL), `starts_at` (padrão agora), `ends_at`
  (opcional), `active`. Aparece uma vez por usuário, depois do login.
- **Atualização:** `app_config` (linha única). `recommended_version` → aviso com
  "Depois"; `min_version` → bloqueia até atualizar, inclusive no login. Vazio =
  nada. `update_title`/`update_message`/`android_store_url` opcionais.
- **Roteiro do próximo `.aab` (1.5.0):** subir na Play → `recommended_version =
  1.5.0` → depois de uns dias, se quiser forçar, `min_version = 1.5.0`.

**Versão instalada = `Updates.runtimeVersion`** (sem módulo nativo novo — sai por
OTA). Só funciona porque a política de runtime é `appVersion`; se virar
fingerprint, a runtime vira hash e o app trata como desconhecida (nunca bloqueia,
com teste). **O popup só alcança quem recebe OTA: tem que estar publicado ANTES do
`.aab` que sobe a versão.**

**Um modal por vez:** bloqueio de versão > avisos de vínculo > aviso remoto. Cada
gate checa `useAppUpdate().blocked`; o aviso remoto espera os de vínculo
(`useHasPending{Student,Coach}LinkNotice`). Coordenador central foi avaliado e
descartado por ora (2 regras não pagam o custo).

### Aluno contrata professor (2026-08-29)

Épico #8 do BACKLOG implementado numa branch (`feature/aluno-contrata-professor`),
8 commits. Spec em `.specs/features/2026-08-29-aluno-contrata-professor/`.

**Decisões que valem além desta feature:**

- **CREF não tem API pública.** Verificado em 2026-08-29: CONFEF só expõe busca
  web; cada regional tem portal próprio (vários em `implanta.net.br`,
  `spiderware`), nenhum com API documentada. A validação implementada é
  ESTRUTURAL (formato `NNNNNN-G/UF`, UF real, anti-degenerado) — barra lixo
  óbvio, não fraude. **Próximo passo registrado:** fila de revisão manual por
  admin ("aguarde enquanto validamos"), único caminho que prova o registro.
  Existe `admin_users` desde 2026-05-14 pra construir em cima.
- **Aluno agora recebe `max(tier próprio, tier do coach)`** no
  `_resolve_entitlement`. Antes só herdava `ai_personal`. Sem isso, quem já
  pagava Pro viraria aluno e continuaria sendo cobrado sem contrapartida — o
  app não cancela assinatura da loja.
- **`expo-clipboard` é nativo.** Foi cortado do botão "copiar telefone" porque
  forçaria `.aab`. `Linking` (WhatsApp, tel:) sai por OTA.

**Armadilha que custou tempo — mover tela de Stack pra Tab:** ao converter
`(coach)/perfil.tsx` em aba, o `<Stack.Screen options>` ficou no JSX e derrubou
o app na montagem (`addViewAt: failed to insert view` / `The specified child
already has a parent`, via `ReactClippingViewManager`). O primeiro palpite
(Modal vs `removeClippedSubviews` do ScrollView) foi testado e NÃO era. Sempre
remover `<Stack.Screen>` ao mover uma tela para dentro de `Tabs`.

**~~Limitação do ambiente local~~ — diagnóstico ERRADO, corrigido em 2026-10-13.**
A anotação original dizia que o `functions serve` não resolvia bare specifiers
dentro de `_shared/`. O erro apontava para a linha 20 da PRÓPRIA
`coach-respond-enrollment/index.ts`: era a única das 27 functions **sem
`deno.json`** (o import map `@supabase/supabase-js` + `std/` vive em cada pasta).
Copiado o arquivo padrão, ela sobe local. Sem isso o deploy provavelmente
também falharia. **Edge function roda local sim:**
`npx supabase@latest start -x vector` + `npx supabase@latest functions serve
--no-verify-jwt`, e a e2e aponta pro local sobrescrevendo
`EXPO_PUBLIC_SUPABASE_URL`/`_ANON_KEY`/`SUPABASE_SERVICE_ROLE_KEY` na linha de
comando (o `--env-file` do node não sobrescreve env já setada).

**Retomada em 2026-10-13 — integração com a develop:**
- **Painel em abas saiu antes, separado** (release 1.18, `cac8993`). O merge da
  develop deu conflito add/add nos 4 arquivos de `(coach)/(painel)/`; em todos a
  versão da feature era superset (develop + contratação + CREF validado). Ficou
  a da feature.
- **Migrations renomeadas `20260829*` → `20261013*`.** Produção já tinha
  `20260915*` e `20261001*` aplicadas; com a data antiga o `db push` recusaria
  por ordem (ou exigiria `--include-all`). Conferido que nenhuma das 9 estava em
  produção e que nenhuma migration posterior mexe nos mesmos objetos.
- **e2e: 9 testes antigos estavam quebrados, sem relação com a feature.**
  (1) chamavam `signup-professor` com `{}`, e o CREF já era obrigatório na main;
  (2) `adminClient.auth.signInWithPassword(...)` grava a sessão do aluno no
  client compartilhado — toda consulta "admin" das suítes seguintes passava a
  rodar sob RLS como aquele aluno (perfil volta `null`). Corrigido na raiz:
  `signInAs()` em `scripts/e2e/lib/clients.mjs` loga num client descartável;
  `callFn`, `TEST_CREF` e `promoteToCoach()` também foram para lá.
  **Lição: nunca chamar `auth.signIn*` num client compartilhado.**
- Verificado local: 371 unitários, 4 suítes SQL, **34/34 e2e** (incluindo as 6
  que dependem da function e nunca tinham rodado).

**Retomada em 2026-10-13 (tarde) — achados do teste no emulador, todos com teste:**
- **Aviso velho de aceite:** aceito e desvinculado antes de abrir o app, o
  aluno via "você agora tem professor". `outcomesToAnnounce` só anuncia aceite
  de quem ainda é o professor dele, e o desvínculo marca o aceite como visto.
- **Desvínculo sem aviso no app** (só push): `coach_unlink_notices` registra
  os dois lados (`initiated_by` coach|student, `reason`, snapshots de nome).
- **Aluno refém:** `student-leave-coach` — o aluno sai sozinho, motivo
  obrigatório (10–500), o professor lê no aviso de abertura.
- **Limite de 5 solicitações abertas** em `request_coach`.
- **Avaliação com comentário** opcional (só o professor lê, via
  `list_my_coach_ratings`); aluno atual cadastrado pelo professor também avalia
  (`can_rate_coach`, interna — revogada de authenticated).
- **"Aluno desde"** (`profiles.coach_linked_at`, trigger).
- **Máscara de telefone** + `whatsappUrl` põe o 55 (sem ele, `wa.me/11…` era +1).

**BUG DE PRIVACIDADE ANTIGO (desde 2026-07):** o desvínculo fazia
`student_plan_revisions.coach_id = null`, mas a coluna era NOT NULL. Como o
passo era best-effort (só logava), falhou em silêncio em todo desvínculo e o
ex-professor seguiu lendo o histórico de planos do ex-aluno (3 casos em
produção, reparados). **Lição: passo de privacidade não pode ser "best-effort
que só loga".** Os passos viraram uma transação (`unlink_coach_student`,
só service_role); trial e reconciliação de vagas seguem best-effort.

**Gotchas do emulador (dev client):**
- `adb shell input text` com dois "r" próximos dispara o **reload do dev
  client** (atalho R-R). Usar texto sem "rr".
- O preenchimento automático do Google enche login com a conta pessoal salva.
  Desligar durante o teste: `settings put secure autofill_service null`
  (e devolver depois).
- O toast do LogBox (RevenueCat sem billing no emulador) cobre a barra de abas
  até y≈2208; tocar na aba pelo texto ou limpar o LogBox antes.
- IP de LAN muda: `adb reverse tcp:8081 tcp:8081` + deep link com `localhost`.
- Capturar erro de privilégio trocando de role dentro de `do $$` deu
  **segfault no Postgres local**; testar privilégio com `has_function_privilege`.

**Estado da entrega (2026-10-13):** backend inteiro em produção — 15
migrations `20261013*` e as functions `coach-respond-enrollment`,
`signup-professor`, `coach-unlink-student`, `student-leave-coach`. App via OTA.
Professores públicos: LUCAS MIGUEL (cidade preenchida como São Paulo/SP como
placeholder — ele ajusta no Perfil; passou a premium pra aparecer). Coach Teste
fora da busca.

### Professor edita metas do aluno (2026-08-27)

Lápis na card "Metas atuais" (aba Plano do coach) → popup com calorias,
proteína e água preenchidas. Gate: cliente mostra cadeado+upsell pro coach
free; servidor (coach-update-student) rejeita 402 quando um campo de meta
MUDA e o coach não é pro/premium — só na mudança de fato, pra não travar o
free editando nome/peso pelo mesmo endpoint. Verificado ponta a ponta.

**Só existem 3 metas** no modelo: daily_calorie_goal, protein_goal_g,
water_goal_ml. NÃO há meta de gordura (fats_g é por refeição no food_logs).
Carboidrato também não existia; criei a coluna `carbs_goal_g` (nullable) +
allowlist + patch como terreno, mas SEM UI a pedido do dev ("editar o que
tem"). Ligar carbo = 1 campo no popup + 1 linha na card + display no
lado do aluno (home/perfil), sem migração nova.

Gate = `ai_coach` (pro OU premium). OTA publicado (runtime 1.4.0).

### Cadastro de aluno: sucesso parcial tratado (2026-08-27, noite)

Desdobramento do incidente do 502: o cadastro é multi-passo (criar aluno → gerar
plano/aplicar treinos → enviar e-mail). Se um passo POSTERIOR à criação falhava,
o coach via "Instabilidade" genérico e recadastrava → batia em "e-mail já
cadastrado" (o aluno já existia). Agora `aluno-novo.tsx` trata os 3 pontos com
mensagem de sucesso parcial (`type: warning`):
- Gerar plano/aplicar treinos falha → "Aluno cadastrado — plano pendente. Abra o
  aluno e gere o plano" + volta pra lista (via `createdStudentId` local, porque o
  state `studentId` ainda não atualizou no closure do catch).
- Salvar plano falha → "Aluno cadastrado — plano não salvo".
- Enviar e-mail falha → "Aluno cadastrado — e-mail não enviado" + mostra e-mail e
  senha pro coach enviar manualmente.
Sabrina (aluna do reginaldo) teve as metas populadas manualmente via SQL com a
fórmula `computeBaselineGoals` (1560 kcal / 137g), já que a IA 502-ou; treinos o
reginaldo vincula depois.

### CAUSA RAIZ REAL do 500 do reginaldo: ano de nascimento inválido (2026-08-27, noite)

**Correção da entrada anterior:** a hipótese "leftover `.coms` no auth.users" estava
**ERRADA** — query provou que não havia leftover (0 rows). A causa real, achada
puxando os logs pela Management API + inspecionando os CHECK constraints:

**O reginaldo digitava a IDADE (`46`) no campo "Ano nasc.".** A tabela tem
`profiles_birth_year_check: CHECK (birth_year >= 1900 AND birth_year <= ano_atual)`.
`46 < 1900` → o UPDATE do profile no `coach-create-student` estourava →
`profile_update_failed` → 500 "Instabilidade" → rollback (deleta o auth criado) →
0 alunos. Por isso e-mail/senha/entitlement despistaram: o problema era a
**biometria**, não a identidade. O dev passava porque usava ano válido.

**Como foi cravado (ferramentas novas desta sessão):**
- Management API de logs: `GET /v1/projects/{ref}/analytics/endpoints/logs.all?sql=...`
  com PAT (token `cli_`/`sbp_`). Mostra `POST | status | url` por invocação
  (function_edge_logs) — foi assim que vimos 500→200 do dev vs 500 do reginaldo.
  ⚠️ O output de `console.log/error` do Deno **NÃO** é consultável por essa API
  (só a linha de status HTTP); só aparece no dashboard ao vivo.
- Management API de SQL: `POST /v1/projects/{ref}/database/query` `{"query":"..."}`
  — rodei SELECT/DELETE e li os `pg_constraint` direto.

**Fix (branch `bugfix/cadastro-aluno-ano-nascimento`, testado 308/308):**
- `src/lib/birthYear.ts` (novo, com testes) — `isValidBirthYear(year, currentYear)`
  (1900..ano atual), espelha o CHECK.
- `aluno-novo.tsx` — campo do ano em linha própria, **label "Ano de nascimento"**,
  placeholder "Ex: 1999 (o ano, não a idade)", validação + borda vermelha,
  bloqueia submit; peso/altura ganharam label + exemplo; `bio` ganhou
  `maxLength={500}` (outro CHECK latente de 500 chars). `disability_notes` já
  tinha limite.
- `coach-create-student` — valida `birth_year` antes do UPDATE → 400
  `invalid_birth_year` claro em vez de 500.
- `parseError` — branch `invalid_birth_year`.

**Destrave imediato do reginaldo (sem deploy):** ano `1980` ou deixar em branco
(campo é opcional).

### Cadastro de aluno: 500 "Instabilidade" com e-mail malformado (2026-08-27, fim de tarde)

**Sintoma:** professor Reginaldo não conseguia cadastrar aluno — sempre "Tivemos
uma instabilidade neste recurso". Só com ele; o dev cadastra normal pro
`coach@teste`. Nenhum aluno criado pra ele (0 rows). Ele colava um e-mail com
`.coms` no fim (typo copiado de algum lugar).

**Caça à causa (o que NÃO era, pra registro):**
- Senha curta/política de senha → descartado: alunos `@nutrion.test` existem com
  `123456789` (9 dígitos, sem símbolo/maiúscula). Política não exige classes.
- `resolve_entitlement` lançando → descartado: a função é robusta (SELECT INTO
  sem STRICT, coalesce em tudo, cai pra 'free'; não lança).
- **Auto-correção honesta:** cheguei a apostar em "regex de formato pega o
  `.coms`" — ERRADO. `nome@gmail.coms` é *bem formado*; o GoTrue aceita (não faz
  MX/DNS). Freei antes de deployar fix baseado em premissa errada.

**Causa raiz provável (a confirmar com log/SQL):** deletar a conta antiga
`.coms` (sabrina) tirou só o `profiles`, o `auth.users` ficou. Ao recolar o
mesmo `.coms`, `admin.createUser` bate na constraint unique de e-mail e o GoTrue
devolve erro CRU de banco que NÃO contém "already/registered" → nosso código
classificava como `create_user_failed` → **500 genérico → "Instabilidade"**.

**Por que ficamos cegos:** o path de falha do `createUser` retornava SEM
`console.error`. No dashboard só aparecia "500", sem `detail`. Lição: todo path
de erro de edge function tem que logar contexto estruturado.

**Fix implementado (branch `bugfix/cadastro-aluno-email`, testado local 302/302,
deploy+OTA PENDENTES):**
- `src/lib/email.ts` (novo, com testes) — `isValidEmail`, fonte única; `auth.ts`
  passou a usar (removida regex duplicada).
- Cliente `aluno-novo.tsx` — `canSubmitForm` valida formato de verdade (era
  `email.length > 3`) + borda/texto vermelho no campo (o `Input` já suporta
  `error`). Pega `nome@`, espaço, sem `@` — NÃO pega `.coms` (é bem formado),
  por isso a mensagem mostra o e-mail pro professor revisar.
- Servidor `coach-create-student` — guard de formato (`invalid_email` 400);
  classificação de duplicado ampliada (`duplicate|unique` + code `email_exists`)
  pra pegar o conflito de banco → 409 claro em vez de 500; `console.error`
  estruturado em todo path de falha (createUser + profile_update).
- `parseError` — branch `invalid_email` + mensagem de "e-mail já cadastrado"
  reforçada ("um caractere sobrando no fim é comum").

**Pendências pra fechar:** (1) SQL hard-delete do `auth.users` órfão do `.coms`;
(2) `fn deploy coach-create-student`; (3) OTA production (conta EAS estava em
`dizerodireito` — trocar pra `solanusdev`); (4) confirmar com o log real o
`detail` exato do GoTrue (agora que loga).

### Três pontas resolvidas (2026-08-27, tarde)

1. **Foto do sanity check mais robusta.** `chat-ai` ganhou retry (era o único
   caminho de IA sem nenhuma resiliência) e o secret `GROQ_VISION_MODEL` mudou
   de `qwen/qwen3.6-27b` → `qwen/qwen3.8-27b`. Ambos aceitam imagem (testado com
   JPEG real), mas o 3.8 é mais rápido e mais robusto com JSON estrito (o 3.6
   falhava JSON no meu teste de plano). Verificado: foto via função → 200,
   modelo qwen3.8. Degradação graciosa em parse-fail já existia (macros null →
   aviso amigável, não crash).

2. **Coach FREE cadastra aluno por template.** Era contradição: free tinha 2
   slots mas o `aiCoachLocked` barrava tudo. Agora só o modo IA exige premium
   (aparece com cadeado + upsell); template funciona no free, com metas por
   Mifflin-St Jeor no cliente (`computeBaselineGoals`) em vez de IA. Verificado
   ponta a ponta como free: save 200 + apply-template 200, sem chamada de IA.
   **Cadastro de exercício próprio segue premium-only** (useCanCreateExercise +
   RLS) — barreira anti-spam, como o dev pediu.

3. **git push destravado.** Era `gh auth switch` (alias trocar_git) pra a conta
   pessoal RobsonSolano. Feito, push OK.

### Auditoria de pontas soltas (2026-08-27, pós-incidente do cadastro)

Dev perguntou direto: "vai ter outra surpresa dessas?". Auditei em vez de
tranquilizar no vácuo.

**FECHADO hoje:**
- Failover de modelo no gerador de plano (coach-generate-plan, onboarding-plan) — deployado.
- Retry no chat-ai (sanity texto + FOTO) — era o único caminho de IA sem
  resiliência nenhuma; deployado e verificado.
- Cache do "aplicar template mostrava 0 treinos" — invalidava `routines` em vez
  de `student_detail`; corrigido, OTA publicado.
- Default de modelo de texto morto (llama-3.3) → gpt-oss-120b em 4 functions.

**Auditado e OK (não é bug):**
- Criar/editar/reordenar/deletar rotina do aluno pelo coach e save do plano JÁ
  invalidam `student_detail`. O template era o único dessa classe.

**AINDA ARMADO — riscos conhecidos, por prioridade:**

1. **Modelo de visão fraco pra JSON.** O sanity check COM FOTO roda em
   `qwen/qwen3.6-27b` (via secret GROQ_VISION_MODEL). Esse modelo FALHOU meu
   teste de JSON estrito ("400: Failed to validate JSON") — o mesmo tipo de erro
   que já assombrou o caminho de foto. O retry absorve 5xx transiente, mas NÃO
   um 400 de JSON inválido. Curioso: `qwen/qwen3.8-27b` PASSOU o teste de JSON —
   pode ser um vision model melhor SE aceitar imagem (não verificado). Não há
   vision model dedicado na conta Groq (llama-4-scout saiu). **Ação: validar se
   qwen3.8-27b aceita imagem e, se sim, trocar o secret. É mudança de secret, sem
   deploy.**
2. **Cadastro de aluno por coach FREE** continua bloqueado (aiCoachLocked barra
   antes de criar, mesmo com 2 slots de direito). Decisão de monetização pendente
   — não toca quem demonstra como premium.
3. **git push 403** — conta errada do gh ativa (robsonsolano-nano). `develop`
   local à frente do origin; funções e OTA já publicados, então runtime não
   depende disso. Trocar a conta e push.
4. **Play Console**: edge-to-edge (não acionável, camada Expo) e resizability
   (feita, aguarda próximo build) — advisory, não bloqueiam.

**Causa-mãe de tudo hoje:** dependência de modelos externos do Groq que são
descontinuados sem aviso + falta de failover. Agora os caminhos de plano e
sanity têm retry/failover. O de visão é o elo mais fraco que resta.

### Instabilidade no cadastro de aluno = Groq 5xx transiente sem retry (2026-08-27)

**Sintoma:** dev relatou "de novo com instabilidade no cadastro de aluno... modelo
de novo". Segunda vez que o cadastro pela IA falha.

**Diagnóstico (evidência real, não palpite):** `ai_usage_log` feature `coach_plan`
mostra `groq_api_error` recorrente — 08-27 07:58, 08-26 19:10, 08-22, sequência
em 07-22 — sempre ~8-9s. Reproduzi a chamada contra o Groq: `openai/gpt-oss-120b`
responde **200** com prompt curto e grande. Ou seja, o modelo funciona; as falhas
são **5xx transiente do servidor sob carga**.

**Causa raiz:** `plan-generator.ts` fazia UMA chamada e desistia no primeiro erro.
`coach-generate-plan` não tem fallback (decisão: coach quer plano por IA), então o
5xx virava "instabilidade" na cara do professor. `onboarding-plan` mascarava com o
fallback genérico.

**Correção:** `fetchGroqWithRetry` — 1 retry com backoff curto (600ms) em 429/5xx.
4xx fora 429 não repete (erro nosso). Beneficia coach e onboarding (bundlam o
plan-generator). Deployado nas 4 functions.

**Bomba adjacente desarmada:** o default de modelo de texto no código era
`llama-3.3-70b-versatile` — **descontinuado no Groq (404)**. Produção sobrepõe via
secret `GROQ_MODEL=openai/gpt-oss-120b`, então não estava quebrado, mas se o secret
cair, 4 functions 404am juntas. Trocado por `DEFAULT_TEXT_MODEL` compartilhado.

**⚠️ ACHADO SEM CORREÇÃO — precisa de decisão:** o **modelo de VISÃO default
(`meta-llama/llama-4-scout-17b-16e-instruct`) também está 404**. A lista atual da
conta Groq (puxada da API em 2026-08-27) NÃO tem modelo multimodal óbvio:
`gpt-oss-120b/20b` são texto; `groq/compound` é agêntico (talvez aceite imagem,
não verificado). O sanity check COM FOTO depende do secret `GROQ_VISION_MODEL`
estar setado e apontando pra algo que exista. **Se esse secret cair ou o modelo
sair, a análise por foto quebra sem fallback de modelo.** Verificar o valor do
secret em produção e definir um vision model atual válido.

**Rate limit é outra coisa:** no teste, 3 gerações em 20s deram 429 (TPM do free
tier). Não é bug — é uso irreal. Um retry não vence rate limit sustentado, e coach
sem fallback falha nesse caso por decisão de produto.

### AAB de polimento 1.4.0 — preparado, build e submit pendentes (2026-08-26)

**`version` 1.3.0 → 1.4.0, e isso é a decisão mais consequente daqui.**
`runtimeVersion` é `appVersion`, então subir a version **isola o binário antigo
do canal OTA**. O comentário no `app.config.ts` já prescrevia exatamente isso
para mudança nativa — e este build muda nativo duas vezes (orientação
destravada + 5 módulos nativos em patch novo).

Sem o bump, um OTA publicado em 1.3.0 depois deste build entregaria JS
compilado contra `expo-updates@29.0.20` para binários rodando `29.0.17`. Com o
bump: quem está no versionCode 4 **mantém o último OTA de hoje** e para de
receber novos até instalar o AAB. Ninguém perde nada; só congela.

**Patches do SDK aplicados** (decisão do dev de mandar junto, que é o único
momento sem janela de risco): `expo` 54.0.34→54.0.37, `expo-updates`
29.0.17→29.0.20, `expo-router` 6.0.23→6.0.24, `expo-constants` e
`expo-file-system` pelo lockfile. `expo install --check` agora diz
"Dependencies are up to date". 280 testes e typecheck passam depois do bump.

**`submit.production.android.track = "alpha"`** — closed testing. O default do
`eas submit` é `internal`, que **não** alcança quem está no closed testing.
Decisão do dev, gravada no `eas.json` pra não depender de escolher na hora.

**Release notes voltaram a arrays vazios.** Descreviam o OTA anterior e ficaram
obsoletas no instante em que ele foi publicado. Anunciar conteúdo errado é pior
que cair no modal genérico. Preencher antes de cada `eas update` — segue sem
guarda automático (a ideia de um script no `update:*` continua não aplicada).

**Pendente, e é do dev:**

1. **Rotacionar o emulador antes do build.** É o único risco que OTA não
   conserta: o app foi desenhado em portrait e nenhuma tela foi vista em
   landscape. Checar aba de treino, modal de imagens do exercício, paywall e
   onboarding.
2. `eas build --platform android --profile production` → sai `versionCode 5`
   sozinho (`appVersionSource: remote` + `autoIncrement`).
3. **Submit: MANUAL, por decisão do dev (2026-08-26).** `npx eas-cli credentials`
   confirmou `Submissions: Google Service Account Key for Play Store Submissions
   — None assigned yet`. Configurar exigiria habilitar a Play Android Developer
   API no projeto `nutrion-d9acc`, criar service account, baixar JSON e convidar
   o e-mail no Play Console — duas UIs web, fora do meu alcance. O dev avaliou
   como trabalho demais para o retorno agora: **sobe o `.aab` à mão** no Play
   Console → Closed testing → nova versão.

   O `submit.production.android.track = "production"` fica no `eas.json`
   **dormente**, pronto se um dia a service account existir.

   **Correção (2026-08-26):** eu havia escrito `alpha`, assumindo que o app
   estava cumprindo closed testing e sem acesso a produção. **O app já está
   publicado em produção** — o dev corrigiu. Consequência maior que uma linha de
   config: os **dois OTAs de hoje foram para usuários reais em produção**, não
   para uma plateia de testadores. Não há público de teste absorvendo o primeiro
   impacto de um update.

   Vale reabrir quando o submit virar rotina (várias releases por mês).

### Play Console — resizability feita, edge-to-edge não é acionável (2026-08-26)

Item #7 do backlog, escopo escolhido pelo dev: **edge-to-edge + resizability,
sem R8**.

**Resizability — feita.** `orientation: 'portrait'` → `'default'`. Confirmei que
nada no projeto declarava `resizeableActivity=false`: a trava de orientação era
a única restrição, então essa linha resolve a recomendação.

Junto veio um bug que a rotação exporia: `ExerciseImagesModal` usava
`Dimensions.get('window').width`, que captura o valor **uma vez**. Cada slide do
carrossel tem largura fixa em px, então rotacionar desalinharia tudo. Trocado
por `useWindowDimensions`.

**Edge-to-edge — NÃO é acionável do nosso lado.** Investigado antes de mexer:

- `grep` em `app/`, `src/` e `app.config.ts` por `setStatusBarColor`,
  `setNavigationBarColor`, `androidStatusBar`, `androidNavigationBar`,
  `NavigationBar` e `windowOptOutEdgeToEdge`: **zero ocorrências**.
- `edgeToEdgeEnabled: true` já estava setado.
- `<StatusBar style="light" />` sem `backgroundColor`.
- `expo-status-bar@3.0.9` e `react-native-screens@4.16.0` estão nas versões que
  o SDK 54 espera (`npx expo install --check` não os aponta).

O aviso vem de dentro da camada Expo/RN. Só sai com upgrade de SDK ou
biblioteca — reavaliar no próximo bump. **Não fiz mudança cosmética pra alegar
que resolveu.**

**R8 fora por decisão do dev.** Primeira ativação em RN/Expo quebra release por
proguard rules, e o bug só aparece no build de release. Merece um build só dele,
onde dá pra atribuir a quebra.

**Risco a checar ANTES do AAB:** o app foi desenhado em portrait. Destravar a
orientação deixa telefone rodar em landscape, e nenhuma tela foi vista assim.
Rotacionar no emulador com o dev build **antes** de gerar o binário — OTA não
conserta config nativa.

**Observação separada, não aplicada:** `npx expo install --check` aponta 5
pacotes atrás do patch esperado pelo SDK 54 — `expo@54.0.34→54.0.37`,
`expo-constants`, `expo-file-system`, `expo-router`, `expo-updates@29.0.17→29.0.20`.
Não bumpei de propósito: não faz parte do item #7, e subir versão de módulo
nativo cria janela de risco entre o bump e o binário novo chegar (OTA publicado
nesse meio carrega JS que espera nativo mais novo). Decisão do dev.

### Sanity check — instrumentação e guard-rails (item #1) — 2026-08-26

O item #1 do backlog eram as ondas **1 e 2**; o que foi entregue mais cedo hoje
eram as ondas **3 e 4**. Confusão fácil de fazer, então: verificado no código
antes de começar que nada da onda 1 existia (`ai_kcal_original`,
`macros_source`, `scale_weight_g` não apareciam em migration nenhuma).

| Onda | Estado antes | Agora |
|---|---|---|
| 2a — reconciliar kcal ↔ macros | ✅ já feito (veio de carona na onda 3) | — |
| 2b — teto de densidade calórica | ❌ | ✅ `aplicarTetoDensidade` |
| 2c — baixar temperature no sanity | ❌ estava em **0.6** | ✅ **0.15** |
| 1 — instrumentar procedência | ❌ nada | ✅ 3 colunas + derivação |

**O teto é 9 kcal/g** — gordura pura, limite físico. Deliberadamente NÃO é um
teto "de prato" (4-5 kcal/g), que pegaria mais casos: 15 g de azeite sozinhos
dão ~8,8 kcal/g e seriam corrigidos indevidamente. Pega menos e nunca erra
contra o usuário. Quando corrige, escala os quatro macros no mesmo fator —
corrigir só o total recriaria a divergência que a onda 2a resolveu.

**`temperature` de 0.6 → 0.15 só no sanity** (`isChatMode ? 0.6 : 0.15`). O
chat conversacional segue em 0.6. Contagem de caloria não quer criatividade, e
0.6 adicionava variância entre duas análises da MESMA refeição — justo o que
atrapalha medir.

**A instrumentação é o ponto todo.** O `MealForm` preenche o campo com a
estimativa da IA e o campo segue editável; quando o usuário corrige 500 para
350 antes de salvar, essa diferença é o erro da IA medido de graça em produção.
Até hoje o original era descartado. Agora `ai_kcal_original` +
`macros_source` (`manual` | `ai` | `ai_edited`) transformam cada correção num
ponto de medição.

Os dois pontos de save foram instrumentados, e o **compilador apontou os dois**
— `FoodLogInsert` é `Omit<FoodLog, ...>`, então estender o tipo quebrou
`app/sanity-check.tsx:128` e `MealForm.tsx:171` na hora. `sanity-check.tsx`
salva a estimativa como veio (`macros_source: 'ai'` sem ambiguidade) e é o
único que tem peso de balança.

**INS-06 verificado no banco:** tudo nullable e os checks só barram valor
absurdo. Inserir refeição sem nenhum campo novo continua funcionando —
instrumentação não pode impedir alguém de registrar comida.

**Teste de ponta a ponta** (aluno3, 150 g arroz + 120 g frango, balança 270 g):
383 kcal, densidade 1,42 kcal/g. Os itens voltaram como
`Arroz, tipo 1, cozido 150g/192kcal` e `Frango, peito sem pele, grelhado
120g/190,8kcal` — batem **exatamente** com a TACO (128 e 159 kcal/100 g).

**Ainda sem verificação:** o `macros_source = 'ai_edited'` pela tela (precisa
analisar, corrigir o campo e salvar). E o teto de densidade nunca disparou de
verdade — só foi exercitado por teste unitário, porque exige o modelo errar
por mais de 9 kcal/g.

**O que isto desbloqueia:** depois de algumas semanas de uso, `select` em
`food_logs` responde "a IA erra pra cima em quantos %?" com dado. É a baseline
que o item #6 (IA paga) precisa pra deixar de ser fé.

### Enriquecimento do catálogo: 271 → 522 — 2026-08-26

Fonte: `yuhonas/free-exercise-db` (CC0), a mesma que já alimentava as imagens —
então os 251 novos nascem **com as duas imagens** de demonstração (verificado
por HEAD no CDN).

| | antes | depois |
|---|---|---|
| Total | 271 | **522** |
| Sem imagem | 13 | **9** |
| Disponível com restrição de membro inferior | 120 | 247 |

Por grupo depois: chest 45, back 60, legs 87, shoulders 51, biceps 31,
triceps 28, core 64, full_body 118, cardio 38.

**Decisões do dev aplicadas:** sem nível `expert` (45 descartados); kettlebell
completo (41); nomes em PT-BR com o inglês entre parênteses quando o termo não
se traduz (`Bom dia pernas estendidas (good morning)`).

**63 candidatos podados na mão** por serem variação de pegada/lateralidade do
mesmo movimento — seis roscas de punho, quatro flexões inclinadas, três
extensões de tríceps curvado, nove desenvolvimentos de kettlebell. Isso é o que
separa 522 de "586 com enchimento": o prompt da IA recebe só **8 exercícios por
grupo**, então variação redundante empurra movimento útil pra fora. O dev pediu
quantidade *com categorização correta*, e near-duplicata não é nem uma nem outra.

**Zero colisão de nome** com o catálogo existente — validado antes de gerar a
migration, não depois. Cinco candidatos foram descartados justamente por
colidirem (`Flexão inclinada`, `Flexão pegada larga`, `Supino reto (máquina)`,
`Agachamento livre (barra)`, `Sled push`).

**Grupo por categoria, não por músculo primário.** O dataset marca quadríceps
como primário em clean, snatch e box jump, o que jogaria 60 exercícios em
`legs`. Mas os equivalentes que já existem (`Power clean`, `Snatch`, `Box jump`,
`Sled push`, `Wall ball`) moram em `full_body` — então halterofilismo olímpico,
pliometria e strongman vão pra `full_body`, exceto agachamentos olímpicos.

**`requires_lower_limbs`:** classificado por músculo primário + categoria, com
19 correções manuais para movimentos que usam a perna como apoio ou alavanca
sem citá-la no nome (sit-up, superman, prancha caminhando, figura 8). Resultado:
275 true, 247 false, **0 null** — nada entrou não classificado.

**Não precisa de OTA:** catálogo é dado de servidor. Os 251 aparecem no app
assim que o cache de query expira (5 min no picker, 60 min no mapa de imagens).

### Poluição do catálogo global por import de IA — 13 linhas em CAIXA ALTA

Achado ao listar o catálogo: `ABDUÇÃO`, `ADUÇÃO`, `AGACHAMENTO PÊNDULO`,
`EXTENSÃO`, `FLEXÃO CADEIRA`, `FLEXÃO MESA`, `GÊMEOS PÊNDULO`, `GLÚTEO MÁQUINA`,
`ELEVAÇÃO PÉLVICA SOLO UNI`, `ROSCA DIRETA POLIA`, `REMADA BAIXA ABERTA`,
`REMADA CURVADA PRON.`, `PULLEY FRENTE`.

São do `coach-save-imported-workout` **antes** do item #5, quando o import por
IA criava exercício no catálogo global com `owner_id = null` e sem convenção de
nome. Vários duplicam entradas próprias (`EXTENSÃO` vs `Cadeira extensora`,
`FLEXÃO MESA` vs `Mesa flexora`).

O item #5 fechou a torneira (import agora nasce `exclusivo` do professor), mas
a spec de julho deixou a limpeza retroativa explicitamente fora de escopo.
**Pendente de decisão do dev**: renomear para a convenção, ou apagar. Apagar é
seguro — `exercise_id` é `on delete set null` nas três tabelas que referenciam,
e `exercise_name` é snapshot.

### Cadastro de exercício pelo professor (item #5) — 2026-08-26

Implementado a partir da spec e do plano de 2026-07-29 (`docs/superpowers/`),
41 commits atrás. Os deltas que a base exigiu estão em
`.specs/features/2026-08-26-exercicios-professor/deltas.md`.

**Onde o professor cadastra:** dentro do `ExercisePickerModal` ("Escolher
exercício"), botão `+ Novo exercício` abaixo do estado vazio e acima da lista.
Caminho: aluno → Plano → Treinos → + → escolher exercício. Nenhuma rota nova.

**Cinco furos do plano de julho**, todos corrigidos e documentados:

1. A Task 9 mandava resolver o coach dentro do `plan-generator` usando "o
   identificador que já existe no escopo" — **não existia**. `generatePlan` não
   recebe id de usuário. Resolvido com `visible_owner_id` no `PlanInput`.
2. Eram 4 functions para deploy, não 5: `coach-save-student-plan` importa só
   `type PlanOut`, apagado no bundle.
3. `fallbackPlan.ts` foi reescrito no dia 26 — as linhas apontadas não existiam.
4. `fetchCatalog` ganhou parâmetro de restrição corporal; o filtro de
   visibilidade teve de compor com ele.
5. A policy de insert chamava `_resolve_entitlement(uuid)`, que **não tem grant
   para authenticated** — daria permission denied. Trocado pelo wrapper
   `resolve_entitlement()`.

**Decisão nova (dev):** `requires_lower_limbs` virou nullable sem default.
O item #5 é o primeiro portão que cria exercício fora do seed, e `default false`
significava "liberado" — um "Agachamento Ravi" chegaria a quem declarou
paraplegia. Com `null` = não classificado e o filtro sendo `eq.false`, o não
classificado já sai dos planos com restrição. O form ganhou o toggle "Exige uso
das pernas?", com estado inicial derivado do grupo pela distribuição real do
catálogo.

**Verificado contra o banco (não é UAT de tela):**

| O que | Resultado |
|---|---|
| Policy de leitura | Exclusivo do professor: dono VÊ, aluno dele VÊ, avulso não vê |
| Policy de insert | Professor premium insere; aluno bloqueado; professor com `owner_id` de outro bloqueado |
| Seed | 271/271 visíveis pros três papéis — nada ficou invisível |
| Fail-safe | Insert sem a coluna deixa `requires_lower_limbs = null` |
| Índices parciais | Professor consegue criar homônimo de exercício do seed |
| `fetchCatalog` | Aluno do coach 152 exercícios · autônomo 150, e **zero exclusivos de qualquer um** |
| `fallbackPlan` | `.is('owner_id', null)` casa 1 em vez de 2 no nome duplicado |
| Bucket | `exercise-photos` público, 2 MB |

**Dois defeitos meus, achados na revisão do próprio diff:** `tocouPerna` não
resetava ao reabrir o modal (segunda abertura ignorava a sugestão por grupo), e
`valoresIniciais()` lia `groupsQ.data` que pode não ter respondido ainda —
o default caía em "Sim" pra exercício de peito e nunca era recalculado.

**Achado de brinde:** o `ExercisePickerModal` tinha o mesmo bug de safe area do
`TemplatePicker` (`Platform.OS === 'ios' ? 50 : 16` fixo). Corrigido em commit
separado da extração.

**Sem verificação: nenhuma tela foi renderizada.** Task 10 (UAT) é do dev.
Falta ver o botão, o form, o upload de imagem, o badge "meu", o lápis de edição,
o fluxo de duplicata e a exclusão. E o gate depende de `tier === 'premium'`, que
por D3 do billing só resolve com assinatura de loja.

### Restrição corporal declarada (PCD) — 2026-08-26

**O bug relatado:** usuário de teste selecionou musculação e escreveu no campo livre
"Conta um pouco sobre você": *"Sou paraplégico, então não preciso ter treino de pernas"*.
A IA gerou treino de pernas.

**Eram três causas, não uma:**

| # | Onde | Causa |
|---|---|---|
| 1 | `plan-generator.ts:341` | O `bio` chegava como **última** das 11 linhas do perfil, rotulado "Bio". A única regra de obediência apontava pra `physical_limitations` — campo que o usuário deixou vazio. O placeholder da tela pede "trabalho sentado 8h, durmo ~6h", então o modelo leu como preferência de rotina |
| 2 | `sanitizePlan()` | Valida modalidade, nome no catálogo e clamps numéricos. **Nada anatômico** |
| 3 | `buildFallbackPlan()` | Agachamento/terra/afundo/stiff/panturrilha **hardcoded** — com circuit breaker aberto, prescrevia perna independentemente de qualquer prompt |

E como `coach-generate-plan` usa o mesmo gerador, o professor tinha o bug idêntico.

**Princípio da correção:** pedir educadamente pro LLM não é correção. O filtro mora em
`fetchCatalog`, antes do prompt. Aproveita uma propriedade que já existia — `sanitizePlan`
descarta o que não está no catálogo recebido — então **um** filtro fecha as duas pontas.

**Decisões:**

- Pergunta "Você é PCD?" entra no passo 4 (Hábitos e restrições), não em tela nova: funil segue em 6 passos.
- Bloqueio determinístico **só pra membro inferior**. Amputação de membro superior não vira
  bloqueio — amputar *um* braço não impede treino de membro superior e o campo não diz
  lateralidade; bloquear o grupo deixaria o plano vazio. Vira regra de prompt. Auditiva
  **não tem implicação de prescrição** e não inventamos uma.
- Responder "Não" **desarma** a rede de palavra-chave. É o escape hatch de quem escreve
  "meu pai é cadeirante". Contradição inversa (respondeu não mas marcou tipo) → segurança vence.
- Bloqueio vindo de texto livre é **anunciado no rationale** com como desfazer. Bloquear
  errado e avisar é melhor que liberar errado e calar.
- LGPD: coberto pelo `consentimento_saude` existente. Sem fluxo novo.

**Achado durante a implementação:** `Levantamento terra (barra)` e `Deadlift (CrossFit)` moram
no grupo `back`; `Push press` e `Handstand push-up` em `shoulders`. A lista curada restrita a
cardio/full_body/core deixava os quatro passarem — precisou de passada catalog-wide.

**Efeito medido do filtro:** 140 exercícios bloqueados, **117 livres** (peito 25, costas 22,
ombros 19, bíceps 13, tríceps 13, core 8, full_body 14 de mobilidade, cardio 3 + handbike).
Dá 3-5 rotinas cheias. Sem o handbike não sobrava **um** cardio.

**Limitação assumida:** classificar 300 exercícios pra treino adaptado não é algo que se faça
sem autoridade clínica. A linha traçada foi "assume função de perna pra ser executado".
Mobilidade de solo e foam roll de perna ficam liberados — pra quem usa cadeira de rodas são,
no pior caso, inúteis, não perigosos. Mora em coluna de banco pra ser corrigível sem deploy.

**Fora de escopo, e o dev sabe:** cadastro manual de treino de perna pelo próprio usuário
(decisão dele: é mau uso, não falha do app). `coach-apply-template` também não filtra —
aplicar template é ação deliberada do professor.

**Buraco conhecido que ficou:** o `chat-ai` não conhece a condição. Se o aluno pedir treino
de perna no chat, nada bloqueia. É função separada, com persona própria — não entrou nesta leva.

**Verificado contra o banco e a IA reais (2026-08-26, após `db:push` + `fn:deploy`):**

| O que | Resultado |
|---|---|
| `onboarding-plan` — controle sem restrição | IA prescreveu perna (agachamento, leg press, terra, stiff) — o detector funciona |
| `onboarding-plan` — **paraplegia só no `bio`** (o caso relatado) | Peito/Tríceps + Ombro/Core + Costas/Bíceps. **Zero perna.** O modelo escreveu "foco em grupos superiores devido à paraplegia" |
| `onboarding-plan` — mesmo caso, **caminho do fallback** | `Superior A/B/C`, zero perna, aviso de texto livre presente |
| `onboarding-plan` — campo estruturado | `Superior A/B/C`, zero perna, **sem** aviso (correto) |
| `onboarding-plan` — respondeu "Não", `bio` cita cadeirante | `Full Body` **com** agachamento/terra — escape hatch confirmado |
| `coach-create-student` com os 3 campos | 200, persistiu `wheelchair_paraplegia` + nota; e o **espelho de e-mail funcionou num signup novo** |
| `coach-generate-plan` pro aluno paraplégico | Peito/Tríceps + Costas/Bíceps + Ombros/Core. **Zero perna** |
| `coach-update-student` | Patch dos 3 campos atravessou a allowlist |
| Gravação pelo client (shape do `saveOnboardingResult`), RLS ligada | 4 formas válidas gravaram: sim+tipo+nota, múltiplos tipos com "other", "não" limpando, e null |
| Check constraints | Slug inválido (`paraplegico`) rejeitado; nota de 501 chars rejeitada; 500 passou |
| Classificação no catálogo real | 270 exercícios, 148 bloqueados, 122 livres. Os 13 movimentos críticos todos bloqueados |

O caminho do fallback foi testado **por acidente**: o teste de controle estourou o rate limit da
Groq, o circuit breaker abriu, e as três chamadas seguintes caíram no fallback. Foi sorte — é
exatamente o buraco #3, o que ignorava qualquer prompt por construção.

**Funil da tela verificado (aluno4, 2026-08-26 17:08):** o dev criou uma conta pelo app,
marcou "Cadeirante / paraplegia" no passo 4 e completou o onboarding. No banco:
`has_disability=true`, `disability_types=["wheelchair_paraplegia"]`. Plano gerado com 4 rotinas
e 20 exercícios, **nenhum** com `requires_lower_limbs`. A IA escolheu o handbike sozinha de novo.

Isso fecha a cadeia `DisabilityFields` → store → `loading.tsx` → `generatePlan` →
`saveOnboardingResult`, que antes só tinha typecheck.

**E isolou o campo estruturado por acidente.** O dev escreveu no "sobre":
*"Inoperante da cintura pra baixo"* — frase que a rede de palavra-chave **não pega** (não diz
paraplegia, cadeirante nem amputação). Confirmado por teste: com só esse `bio`,
`blockLowerLimbs=false`. Ou seja, quem bloqueou foi exclusivamente o campo estruturado — a
prova de que texto livre sozinho não bastaria, e a justificativa da pergunta nova existir.
Virou caso permanente em `bodyRestrictions.test.ts`.

**Ainda sem verificação:** a linha de e-mail no perfil do aluno, o `formatDisability` exibido,
a dica laranja de formulário incompleto e o `continueDisabled` — nenhum foi visto renderizado.

### D3 do billing bloqueia teste de IA de professor (descoberto em 2026-08-26)

`_resolve_entitlement` (20260722000000) só concede `ai_coach` e limite elevado de alunos quando
`source in ('store_play','store_apple','stripe')`. A linha 79 diz explicitamente
`-- D3: grandfather/early NÃO concede coach`. Consequência prática: **promover `coach@nutrion.test`
a `premium/grandfather` NÃO libera `coach-generate-plan` nem passa do limite de 2 alunos** — a RPC
devolve `tier: free, ai_coach: false, student_limit: 2`.

Pra testar o lado professor é preciso `source = 'store_play'`. Foi o que fiz nesta verificação,
restaurando `premium/grandfather` no fim. Não é bug — é a decisão documentada. Mas custa tempo
sempre que alguém tenta testar IA de professor e leva um 402.

### E-mail do aluno visível pro professor (2026-08-26)

`public.profiles` não tinha `email` — vive em `auth.users`, ilegível pelo client. O professor
cadastrava, avisava "vai chegar um e-mail" e não tinha onde consultar qual. Agora é espelho de
`auth.users.email` com backfill e dois gatilhos (signup e troca). A policy `profiles_select_own`
já libera `coach_id = auth.uid()` — RLS intocada.

Texto `selectable` em vez de botão copiar: `expo-clipboard` é dependência nativa e exigiria APK
novo, o que a regra de pré-lançamento evita.

### UAT completo no emulador (2026-08-26) — leva de 2026-08-25 VERIFICADA

Ambiente: emulador Pixel 8 / **Android 16 (API 36)**, dev build local (`npx expo run:android`),
barra de navegação em **3 botões** (o modo gestos não reproduz o bug de safe area). Usuários do
`seed:test-users`; `coach@` promovido a premium (`source=grandfather`) para liberar a IA.

| O que | Resultado |
|---|---|
| Sanity check — **texto** | 545 kcal com gramas / 578 sem (arroz+feijão+bife). Âncora no cru daria 900+ |
| Sanity check — **foto** | 488 → 417 → **367** no mesmo sanduíche. Os 4 macros fecham com a tabela na casa da unidade |
| Cárdio — form | Troca séries/reps/carga por distância/duração/RPM ao escolher exercício do grupo cardio |
| Cárdio — exibição | `2–5 km` · `1h30` · `6 RPM` na visão do aluno |
| Cárdio — **decisão de design validada** | Rotina de **modalidade Musculação** exibindo métricas de **cárdio** — é o caso que fez rejeitar a modalidade como vetor |
| **Template → aluno** | Métricas atravessaram o `coach-apply-template`. Confirma o fix do defeito achado em review |
| Safe area — paywall e demais | Botão de rodapé alcançável |
| Safe area — **abas** | **Sem espaço duplicado** acima da tab bar: confirma a decisão de NÃO aplicar `bottom` nelas |
| Validações | Máx < mín bloqueia; 9.999.999 m avisa (teto 1.000 km) sem erro genérico |
| Duração | `90` no campo de minutos normaliza para `1h30` |
| Alertas | Card escuro do app, não o Alert branco nativo |

**Bugs achados NO teste e corrigidos na hora:** rodapé do `TemplatePicker` (modal, não passava pelo
`Screen`) cortado pela barra de navegação, e o mesmo no topo; imagem de esteira em
"Caminhada (ao ar livre)"; alerta nativo feio; maionese fora da tabela TACO inflando o total.

**Limite do que foi verificado:** não existe baseline do "antes de tudo". Os 488 do primeiro teste de
foto já eram COM a onda 3+4 no ar, e entre o 1º e o 2º a descrição também mudou — então a comparação
limpa é **417 → 367 (−12%)**, atribuível ao código. É a consequência concreta de a instrumentação
(item #1) ter ficado fora da leva.

**Ainda sem verificação:** modal de release notes (`Updates.isEnabled` é `false` em dev build; só
aparece em build de release, e a partir do 2º OTA publicado).

### Dívida de typecheck do `/paywall` — RESOLVIDA (2026-08-26)

O erro `src/lib/paywall.ts(6,17)` (`"/paywall"` fora das rotas tipadas), registrado nesta STATE
desde 2026-07-21 como "pré-existente e alheio" e presente em toda esta sessão, **desapareceu**:
`npx expo run:android` regenerou `.expo/types/router.d.ts` (que estava de 29/jun, antes de
`app/paywall.tsx` existir). `npm run typecheck` agora passa **sem nenhum erro**.

Confirma o diagnóstico original: era cache stale de typed routes, não código quebrado. Nenhuma
alteração em `paywall.ts` foi necessária. **Consequência prática:** o typecheck volta a ser um gate
útil — antes havia sempre 1 erro esperado, o que obrigava a contar erros em vez de exigir zero.

### cardio-duracao-hm (2026-08-26) — implementado (branch `feature/cardio-duracao-hm`)

**Feedback do dev, no teste do emulador:** registrar duração em minutos inteiros é ruim — para 2h30
o professor tem de calcular 150 de cabeça.

**Correção sem tocar o banco:** `duration_min` continua em MINUTOS (unidade canônica, nenhuma
migration). Só a UI muda: o form ganha **Horas + Minutos** que compõem o valor, e a exibição passa a
mostrar **`2h30`** em vez de `150 min`.

Funções puras novas em `cardioMetrics.ts` (4 testes): `formatDuracao` (45 → "45 min", 60 → "1h",
150 → "2h30", 125 → "2h05"), `minutosParaHoraMin` e `horaMinParaMinutos`.

**Trade-off aceito:** digitar mais de 59 no campo de minutos normaliza sozinho (90 vira 1h30, com o
campo mudando na frente do usuário). É correto e até útil, mas causa um pequeno susto ao digitar. A
alternativa seria estado local desacoplado do draft, o que traria dessincronização.

**Validado:** 185/185, typecheck **zero erros**, lint sem erro novo.

### safe-area-bottom (2026-08-26) — implementado (branch `bugfix/safe-area-bottom`)

**Sintoma (dev):** em algumas telas — paywall/assinatura o exemplo — o conteúdo do rodapé ficava
**embaixo dos botões de navegação do Android**, inalcançável.

**Causa raiz:** `app.config.ts:62` tem `edgeToEdgeEnabled: true` (conteúdo desenha atrás das barras,
por design do Android 15) + `src/components/ui/Screen.tsx` com default `edges = ['top']` (só o topo
protegido) + **aplicação inconsistente**: 6 telas passavam `['top','bottom']`, 13 passavam só
`['top']`. Não era bug de uma tela.

**Correção:** `['top', 'bottom']` nas **12 telas fora das tabs** (paywall, editar-perfil, log,
sanity-check, rotina nova/[id], onboarding/resultado, coach aluno-novo, coach rotina nova/[routineId],
coach templates novo/[id]).

**O que NÃO foi mexido, e por quê:** `(tabs)/chat` fica em `['top']` e as três telas de tabs que usam
`<Screen>` sem `edges` (`index`, `treino`, `perfil`) seguem no default. A tab bar já soma
`insets.bottom` na própria altura (`app/(tabs)/_layout.tsx`), então dar `'bottom'` a elas criaria
espaço vazio duplicado.

**Recomendação inicial descartada por verificação:** a primeira ideia foi inverter o default do
`Screen` para `['top','bottom']`. Não serve, exatamente por causa das 3 telas de tabs que dependem do
default. O default fica `['top']` e a armadilha está **documentada no JSDoc do próprio `Screen.tsx`**
— é o ponto onde alguém decide, e onde a informação evita a repetição.

**Relação com o item #7 do backlog (Play Console / edge-to-edge):** parentes, não iguais. O #7 é sobre
APIs deprecadas de insets e **exige build novo**; este é JS puro e **sai por OTA**.

**Validado:** 181/181, typecheck sem erro novo. Lint: os 2 erros em `onboarding/resultado.tsx:114`
(aspas não escapadas) são pré-existentes — confirmado por stash; só a linha do `<Screen>` foi tocada.

**Pendente:** verificação visual em device — exige OTA. O ajuste é de layout, então só o olho confirma.

### cardio-metricas (2026-08-25) — implementado (branch `feature/cardio-metricas`)

Spec: `.specs/features/2026-08-25-cardio-metricas/spec.md` (CAR-01..CAR-08). Item #4 da leva.
**Baseline Test Gate:** 159/159 GREEN em `develop`.

**Problema:** cárdio usava séries/repetições/carga. "3x12 com 20 kg" não significa nada numa esteira.

**A descoberta que definiu o design:** o vetor NÃO pode ser a modalidade. Os 10 exercícios do grupo
`cardio` (esteira, bike, elíptico, remo, natação, HIIT…) estão todos com `modality='musculacao'` —
a coluna de modalidade nasceu depois deles (20260428120000) e pegaram o default. Além disso a
modalidade pertence à ROTINA inteira no `RoutineEditor` (trocá-la apaga os drafts), e uma rotina de
musculação com 10 min de esteira no fim é caso comum. O vetor certo é o **grupo do exercício**,
gravado como **snapshot** (`metric_type`) — mesmo princípio de `exercise_name`, que o schema já
guarda porque `exercise_id` é `on delete set null`.

**Nomenclatura — cuidado registrado:** `duration_min` significa "duração em MINUTOS", enquanto
`weight_min_kg`/`weight_max_kg` usam `min` como mínimo. Os dois padrões já conviviam. Reusamos
`duration_min` como o tempo e **não** criamos `duration_max_min`: seria erro de leitura garantido.

**`metric_type` obrigatório no tipo TS de propósito:** o typecheck então apontou os 8 lugares que
criam exercícios e forçou cada um a decidir, em vez de herdarem default silencioso. Foi assim que
apareceram o `onboarding.ts` e o import de treino por IA.

**Achados do review que viraram correção:**
- **DEFEITO REAL em produção** (`coach-apply-template`): o insert lista colunas explicitamente e não
  incluía os campos novos. Um template de cárdio aplicado no aluno virava exercício de FORÇA —
  distância e cadência iam a null, só o tempo sobrevivia. Contradizia CAR-08 e **não** estava
  coberto pelas limitações declaradas. Corrigido; **exige `fn:deploy`**.
- **Bug de saída no formatador:** faixa que cruza 1 km (`800m–3000m`) produzia `"800 m–3 km"`,
  misturando unidades, porque cada lado era formatado sozinho e um `.replace(/ km$/,'')` só funcionava
  quando o primeiro já estava em km. A unidade passou a ser escolhida uma vez para a faixa inteira.
  Sem teste antes; agora tem.
- **Zero era ambíguo:** `preenchido()` tratava 0 como "não informado", mas a validação de faixa o
  tratava como valor — digitar 0 em "Dist. máx" acusava "máxima menor que a mínima". Unificado.
- **Sem teto de valor:** número gigante passava a validação e estourava o `int4` no INSERT, virando
  "não consegui salvar" genérico. Tetos plausíveis: 1.000 km, 300 RPM, 1440 min.
- **`toFixed().replace('.',',')` reinventava** o `toLocaleString('pt-BR')` já usado em 5 lugares do
  projeto. Trocado.
- **Altitude:** `src/types/database.ts` era espelho isolado do schema, sem nenhum import, e eu tinha
  feito ele importar de `lib/`. `MetricType` voltou para lá; a lib importa do types (lib → types).
- **Duplicação ampliada:** o mapeamento exercício→insert estava copiado em 5 telas (duplicação
  anterior a esta feature) e eu acrescentei 4 linhas em cada. Extraído `toExerciseInsert`
  (`src/lib/exerciseInsert.ts`, 3 testes) — os 5 viraram `.map(toExerciseInsert)`.
- `CardioFields`/`StrengthFields` extraídos: o ternário inline tinha deixado ~100 linhas de JSX e
  indentação inconsistente no `ExerciseDraftRow`.

**Migration:** auditada antes de aplicar (idempotente pelo padrão de `modality`; backfill com
`update ... from ... join` correto; `add column` com default constante é metadado, não reescreve a
tabela; constraints não podem colidir com dado antigo porque as colunas são novas). **Aplicada em
produção** em 2026-08-25 via `db push` — o dry-run mostrou que só ela estava pendente.

**Limitações declaradas (fora de escopo):** o gerador de plano por IA e a importação de treino por IA
(`coach-save-imported-workout`) não produzem métricas de cárdio — entram como `strength`, e o
professor corrige editando.

**Validado:** vitest **181/181**, typecheck sem erro novo, lint sem erro novo, `deno check` na
function corrigida.

**Pendente:** `fn:deploy` da `coach-apply-template` (senão o defeito segue em produção) e **OTA**
para a UI chegar ao app — o form de cárdio e a exibição são código do cliente. Nada disso foi visto
rodando em device.

### sanity-check-itemizado (2026-08-25) — onda 3 implementada (branch `feature/sanity-itemizado`)

Spec: `.specs/features/2026-08-25-sanity-check-itemizado/spec.md` (SAN-01..SAN-11).
Origem: item #2 da leva do `BACKLOG.md`. **Baseline Test Gate:** 110/110 GREEN em `develop`.

**Problema:** sanity check devolvia calorias infladas. Três causas: o modelo estimava o total num
único salto (`items` era só `string[]`); ninguém conferia a conta (o servidor repassava o texto cru
e o total do modelo era aceito como verdade); e não existia referência nutricional real — as
menções a "TACO/USDA" no prompt eram instrução de texto, não dados.

**Onda 3 (esta):** `items` virou lista de objetos com gramagem e macros por item, e o **servidor
soma em código** (`chat-ai/sanityMath.ts`, TS puro, 26 testes) ignorando o total do modelo. Fallback
para o total dele quando os itens vêm sem número, registrado em `ai_usage_log.error_code`.

**Decisão de rollout (SAN-11), importante:** a function e o app publicam por caminhos independentes
(`fn:deploy` vs. OTA/store). O campo `text` continua trazendo `items` como **array de strings** e os
macros **já reconciliados** — então o app hoje em closed testing passa a receber o total corrigido
**sem precisar de update e sem crashar**. Os objetos ricos vão num campo novo do envelope (`sanity`),
que só o app atualizado lê. Sem isso, subir a function primeiro quebraria `app/sanity-check.tsx:463`
(objeto como filho de `<Text>`).

**Achados do review que viraram correção (4 agentes: reuso, simplificação, corretude, prompt):**
- **Regressão da regex de fallback** (achada por 2 agentes independentes): `extractMacrosFromRaw`
  buscava `"kcal"` sem flag global; com `items` vindo antes de `macros` e cada item tendo `kcal`
  próprio, capturava o primeiro item (195, o arroz) como se fosse o total (507). Corrigido buscando
  a partir do bloco `"macros"`, agora com teste do cenário exato.
- **Contradição entre camadas do prompt:** o user message passou a dizer "o total é somado pelo app",
  mas o `SANITY_PERSONA_PROMPT` (system) continuava mandando "SEMPRE preencha macros, NUNCA omita" e
  nem mencionava `items` como objeto. As duas camadas foram alinhadas.
- **Bug latente de coerção:** havia duas funções de coerção numérica no MESMO bundle (`coerceNumber`
  no service e `coerceNumero` na lib nova), divergindo em negativos. Como `food_logs` tem
  `check (calories >= 0)`, um "-50 kcal" alucinado estouraria no INSERT na cara do usuário.
  Unificado em `src/lib/sanityParse.ts`, preservando os aliases (`calorias`, `proteina_g`…).
- Removido o campo `reason` de `Reconciliado` (documentado como telemetria, mas o caller nunca lia);
  extraído `resolveSanityOutput` (matou 3 `let` no meio do `serve()`); chip só mostra gramagem `> 0`.

**Pulados de propósito:** extrair o parser de JSON para `_shared/` (mexeria na geração de plano do
onboarding, fora do diff); tornar `sumItems` interna (exigiria apagar 5 testes da operação central);
`reasoning_effort:'low'` no caminho de foto (hipótese sem medição — o `'none'` está lá por
truncamento real já observado).

**Validado:** vitest **149/149**, `deno check` da function OK, lint 0 erros, typecheck sem erro novo.

**Expectativa honesta:** a onda 3 sozinha corrige o "chute do total num salto", mas **não** deve
fazer o sintoma desaparecer em pratos com arroz e feijão — a âncora em valor de alimento **cru**
(3-5x o cozido) só é atacada na onda 4.

**Ofertas em aberto (escopo que o dev delimitou, não aplicadas):** usar `scaleWeightG` como restrição
real no prompt (soma dos `qty_g` ≈ peso da balança) — é o item #1 da lista, fora desta leva.

**Onda 4 (implementada):** referência TACO no prompt, rota A (constante em
`_shared/tacoReference.ts`, sem tabela no banco e sem matching fuzzy — a rota B, com 587 itens e
busca fuzzy no Postgres, segue disponível se a medição pedir). Licença liberada pelo dev
("dado público"); fonte creditada no arquivo.

**57 alimentos**, ~900 tokens de prompt. Fonte: planilha oficial do NEPA (TACO 3), parseada por
referência de célula. O PDF da 4ª edição foi abandonado como fonte primária por **corrupção de
layout** (linhas com dois alimentos colados, números certos ligados ao nome errado) — mas serviu de
**fonte independente para validação cruzada**.

**Auditoria cruzada (agente, 2026-08-25):** os 52 itens originais conferem com o PDF da 4ª edição
**sem nenhuma divergência**; Atwater (`kcal ≈ 4p+4c+9g`) passa em todos, pior caso real −19,4%
(folhas, onde fibra pesa mais num kcal absoluto pequeno); zero violações da regra de curadoria.
A tolerância do teste de Atwater (25%) foi calibrada por essa medição, não escolhida no chute.

**Correção de um dado da auditoria:** o agente afirmou que `Presunto, com capa de gordura` tem
"377 kcal e 34,5 g de gordura, 4x mais". O valor real na TACO é **128 kcal / 6,8 g** (1,4x). O item
foi renomeado para deixar a forma explícita, mas o risco era muito menor que o descrito.

**Lacunas fechadas após a auditoria (+5 itens):** Batata-doce cozida (77 · crua é 118, armadilha de
1,5x), Lentilha cozida (93 · crua 339, 3,6x), Macarrão ao molho bolonhesa (120), Porco lombo assado
(210 · cru 176), Abacate cru (96 — a fruta mais densa; sem ela o modelo generalizava por analogia
com frutas de 14-98 kcal).

**Macarrão puro cozido não existe na TACO** (só cru, 371). Em vez de inventar número de outra fonte,
o bloco ganhou a **regra de rendimento**: grão e massa rendem 2,5-3x o peso seco ao cozinhar, então
divida o valor do seco por esse fator. Resolve genericamente o que falta (macarrão, grão-de-bico).

**Guarda-corpos automatizados na tabela:** teste que falha se alguém adicionar grão/massa/leguminosa
crua; teste de Atwater; teste que exige que todos os itens apareçam no bloco formatado (um `.slice()`
futuro não passa); teste de duplicidade de nome.

**Validado:** vitest **159/159**, `deno check` OK, typecheck sem erro novo. Lint das edge functions
acusa `import/no-unresolved` em `std/http/server.ts` — **pré-existente e sistêmico** (o mesmo erro
aparece em `onboarding-plan` e `revenuecat-webhook`, não tocadas): o eslint do projeto não resolve
import maps do Deno.

**Verificação real (2026-08-25, após `supabase functions deploy chat-ai` — chat-ai v66):**
prato de arroz branco + feijão carioca + bife grelhado, no caminho de TEXTO (`MealForm` sem foto →
`llama-3.3-70b`):

| Teste | Porções | Total devolvido |
|---|---|---|
| Com gramas explícitas (150/80/120 g) | dadas no texto | **545 kcal** |
| Sem gramas (modelo estimou a porção) | escolhidas por ele | **578 kcal** |

Referência calculada com os próprios valores que subiram no prompt: 192 (arroz) + 61 (feijão) +
263 (patinho) = **516 kcal**. O resultado com gramas ficou 5,6% acima — dentro do arredondamento e
da escolha de corte da carne.

**A evidência mais forte é negativa:** se a âncora no alimento CRU ainda estivesse atuando, só o
arroz daria 537 kcal (358/100 g × 150 g) e o total passaria de 900. Vir 545 mostra que o modelo
aplicou os valores da forma cozida — que é exatamente o que a onda 4 corrigiu.

**Os dois testes juntos** também mostram que estimar a porção sozinho (578) não degradou o resultado
frente a receber as gramas prontas (545) — 6% de diferença. No caminho de texto, porção não é o
gargalo que se temia.

**Limites do que foi verificado (não inflar a conclusão):** duas amostras, do mesmo prato, e **sem o
"antes" medido** — consequência direta de a instrumentação (item #1) ter ficado fora da leva. É
evidência de que o mecanismo funciona, não prova de que o sintoma relatado acabou. E o caminho de
**FOTO** (`/sanity-check` → `llama-4-scout-17b`) segue **sem teste**: estimar gramagem de foto 2D
sem referência de escala é o pedaço mais frágil, e nada nesta feature o atacou.

### ota-release-notes (2026-08-25) — implementado (branch `feature/ota-release-notes`)

Spec: `.specs/features/2026-08-25-ota-release-notes/spec.md` (OTA-01…OTA-07). Origem: item #3 da
leva priorizada no `BACKLOG.md` (leva = #2, #3, #4, #5).

**Baseline Test Gate:** vitest 93/93 GREEN em `develop`. O `typecheck` segue com o **mesmo 1 erro
pré-existente** já registrado nesta STATE (`src/lib/paywall.ts(6,17)`, `.expo/types` stale) — não é
override novo, é a condição já acordada. Confirmado que `.expo/types/router.d.ts` é de 29/jun e
`app/paywall.tsx` de 23/jul, o que explica o erro. Não tocamos em `paywall.ts`.

**Entrega:** o modal de OTA passa a mostrar "o que há de novo" em 3 categorias (🚀 novidades →
✨ melhorias → 🔧 ajustes), lidas de `extra.releaseNotes` do manifest do **update disponível**.
Sem notas válidas, cai no texto genérico de antes — silenciosamente.

**Decisões (e o porquê):**
- **`Updates.updateMessage` NÃO EXISTE** no expo-updates 29.0.17 (a ideia original no backlog
  apostava nisso). Conferido na API pública do pacote: o `--message` do `eas update` não é exposto
  ao cliente. A fonte real é `check.manifest` do `checkForUpdateAsync()`.
- **`ConfirmModal` ganhou `content?: ReactNode`, prop nova e opcional** — os 15 callers seguem
  intactos. Trocar `message: string` por `ReactNode` foi rejeitado (superfície ampla, risco sem
  ganho); e `message` vive dentro de um `<Text>`, onde uma `<View>` não pode entrar, então dois
  slots com semânticas diferentes é o desenho certo, não overengineering.
- **O parser declara o shape do manifest localmente em vez de importar os tipos do expo.** Assim o
  parsing não ganha dependência de compilação no SDK: se o expo mudar o formato, nada quebra no
  build — passa a devolver `null` e o modal usa o texto genérico.
- **`getOtaModalMessage` e `seccoesVisiveis` moram na lib pura**, não no componente/layout. Motivo
  concreto: o projeto **não tem teste de componente** (`vitest.config.ts` coleta só
  `src/lib/**/*.test.ts` e `supabase/functions/**/*.test.ts`; não existe nenhum `*.test.tsx`). Pondo
  a ordem das seções e a omissão de seção vazia na lib, esses comportamentos ficam cobertos por
  vitest e o JSX vira um `.map` burro.

**Achados do review que viraram correção:**
- **CTA inalcançável (severidade média, introduzido por esta feature):** `ConfirmModal` não tem
  `maxHeight` nem `ScrollView`, e `content` é o primeiro conteúdo de tamanho variável que ele
  recebe. Um changelog longo (20-30 itens) empurraria "Atualizar agora" fora da tela. Resolvido com
  `maxHeight: 260` + `ScrollView` **dentro do `OtaReleaseNotes`**, sem alterar o layout do modal
  compartilhado — coerente com o JSDoc do slot ("quem passa `content` cuida do próprio layout").
- **`trim()` não remove zero-width** (U+200B/U+200D/BOM não são `White_Space`): item colado de
  Notion/Docs viraria um bullet invisível. Passou a limpar invisíveis antes de aparar.
- **`Object.values(notas).every(...)` era frágil de forma prospectiva** — se `ReleaseNotes` ganhasse
  um campo `string`, `.length` continuaria compilando e o "está tudo vazio" ficaria errado em
  silêncio. Trocado por lista explícita dos 3 arrays.
- **Rotulagem de teste corrigida:** dois testes alegavam cobrir OTA-01 (a garantia de que o manifest
  lido é o do update disponível) mas testavam parsing sobre manifest montado à mão. Foram
  re-rotulados e a spec ganhou OTA-06/OTA-07 para o que de fato existia só como decisão de código.

**Cobertura — o que NÃO tem rede de proteção (aceito consciente, não "passou porque está verde"):**
- **OTA-01 não tem teste.** Trocar `parseReleaseNotes(check.manifest)` por `Updates.manifest` em
  `useOtaUpdate.ts` não quebraria nenhum teste. Só revisão de código e verificação manual pegam.
- **OTA-04** é garantido apenas por `tsc --noEmit` — "compila", não "comportamento verificado".
- **OTA-05** (preencher as notas antes de publicar) falha em silêncio por design.

**Validado:** vitest **110/110** (15 arquivos; +17 testes nesta feature), lint **0 problemas** nos
arquivos tocados, typecheck sem erro novo.

**Pendências:**
1. **Comportamento na 1ª publicação:** o modal é renderizado pelo bundle **em execução** e as notas
   vêm do manifest do update **que chega**. Logo o primeiro OTA com esta feature ainda será
   anunciado pelo texto genérico; as notas aparecem a partir do publish seguinte. Está comentado no
   hook pra não ser confundido com bug.
2. **`app.config.ts` tem `releaseNotes` com 3 arrays vazios** e só um comentário como guardrail.
   Recomendação **não aplicada** (decisão do dev): um script amarrado a `update:preview` /
   `update:production` (`package.json:21`) que avise quando as 3 listas estiverem vazias — o
   esquecimento é silencioso, então nada no fluxo de release denuncia que a feature virou no-op
   naquele update.
3. **Verificação manual pendente** (exige build de preview: `Updates.isEnabled === false` em Expo
   Go/dev, o hook é no-op): (a) 3 categorias preenchidas → ordem e bullets; (b) só uma categoria →
   as outras omitidas sem cabeçalho órfão; (c) tudo vazio → texto genérico sem bloco fantasma;
   (d) chave grafada errada → fallback silencioso; (e) 1ª execução após instalação limpa → modal
   suprimido por `shouldPromptForUpdate`; (f) changelog longo → lista rola e os botões continuam
   alcançáveis.

### consentimento-dados-saude (2026-07-21) — em andamento (branch `feature/assinatura`)

**Baseline Test Gate — OVERRIDE [2] (2026-07-21):** vitest 41/41 GREEN, mas `typecheck` tem 1 erro
**pré-existente e alheio** à task: `src/lib/paywall.ts(6,17)` — `"/paywall"` não bate com as rotas
tipadas do expo-router (provável `.expo/types` stale, regenera no `expo start`/prebuild). Dev autorizou
seguir com a feature de consentimento e investigar o `/paywall` à parte depois. Não tocar em paywall.ts nesta task.

**Feature:** adicionar consentimento específico e destacado p/ tratamento de dado de saúde (LGPD art. 11, I)
no cadastro comum (`login.tsx`, cobre e-mail + Google) e professor (`signup-professor.tsx`). Storage: reusa
infra de auditoria (`legal_documents` novo `doc_type='consentimento_saude'` requires_acceptance=true →
`recordLegalAcceptance` grava automático). Grandfather por ausência (existentes não recadastram), igual spec #4.

## Billing (iniciativa de assinatura)

### billing-core (spec #1) — implementado em 2026-06-22 (branch `feature/implementacao-assinatura-paginas-auxiliares`)

**Decisões (D1–D5):** ver `.specs/features/2026-06-22-billing-core/spec.md`.

**CONCERN — ordem de deploy (bloqueante para prod):**
- O gating server-side (`402 needs_upgrade`) e a migration `20260622000000_billing_core.sql`
  **só podem ir pra produção junto do build do app que trata o 402** (spec #2 `paywall-ui`).
- Grandfather cobre todos os usuários atuais, então o risco é só pra **novos cadastros**
  pós-deploy sem UI de upsell. **Não fazer `db:push`/`fn:deploy` isolado em prod antes da #2.**

**Validação pendente (não bloqueia fechar a branch):**
- **Runtime das 5 edge functions Deno** (import do helper, formato do `rpc`, 402 chegando no app) —
  sem Deno local e `tsconfig` exclui `supabase/`; validar via `functions serve`/deploy + e2e.
- **RLS direta**: a policy de select existe, mas o acesso real é via RPC `resolve_entitlement`
  (SECURITY DEFINER) — não há grant de select direto a `authenticated`, então leitura direta da
  tabela já fica bloqueada por grant (defesa em profundidade). Sem teste direto necessário.
- Guia de verificação: `.specs/features/2026-06-22-billing-core/VERIFY.md`.

**Já validado (evidência fresca, 2026-06-22):**
- `resolve_entitlement` (lógica): **ALL PASS nos 14 casos contra o SCHEMA REAL local** (supabase start
  via `npx supabase@latest` — o CLI pinado 2.92.1 falha no sync de vector buckets) + também no container stub.
- Migration aplica limpa (DDL/RLS/backfill/funções/grants) no schema real; backfill = 1 grandfather/profile.
- `typecheck` do app: passa. Nenhum lint/type issue introduzido pelo billing-core.

**Nota de tooling:** `supabase start`/`db reset` com o CLI pinado (`supabase@^2.92.1`) aborta no
`Updating vector buckets` (409 FeatureNotEnabled) — incompatibilidade do CLI no local. Workaround:
`npx supabase@latest start`. Considerar bumpar o pin do CLI (afeta `npm run db:push`/`fn:deploy`).

### paywall-ui (spec #2) — implementado em 2026-06-22 (mesma branch)

**Decisões (C1–C7):** ver `.specs/features/2026-06-22-paywall-ui/context.md`.

- **Entrega:** leitura de entitlement (`useEntitlement` + hooks derivados `useAiPersonalLocked`/
  `useAiCoachLocked`), detecção tipada do `402 needs_upgrade` (`NeedsUpgradeError` em **4** call
  sites — incluindo `sanityCheck.ts`, achado no execute), rota modal `app/paywall.tsx` por
  `feature`, helper `handleNeedsUpgrade`, e gating proativo híbrido (componente `PaywallNotice`)
  nas 5 superfícies (chat, sanity, gerar plano, import treino, limite de alunos).
- **CTA "Assinar" = placeholder "em breve" (C1):** compra real (RevenueCat/IAP) é a spec #5.
  Aluno não vê CTA (C4): IA herdada do coach.
- **CONCERN de deploy do billing-core RESOLVIDO:** esta é a UI que trata o `402`. Agora o
  deploy conjunto pode acontecer (`db:push` + `fn:deploy`, ver billing-core VERIFY.md §4) ao
  fechar a branch. **Ainda não deployado** — fazer no fechamento da branch.

**Tooling:** introduzido **vitest** (`npm test`, `vitest.config.ts`) escopado a `src/lib/**`
(lógica pura, sem JSX/RN) — primeira base de testes unitários JS do projeto. 19 testes GREEN
(needsUpgrade, paywall, paywallContent, studentLimit).

**Validado (evidência fresca, 2026-06-22):** `typecheck` verde; `npm test` 19/19; lint dos
arquivos tocados sem warning/erro **novo**. **Pendente (UAT manual):** runtime das 5 superfícies
com usuário sem/com direito (guia em `.specs/features/2026-06-22-paywall-ui/VERIFY.md`).

### trial-e-migração (spec #3) — implementado em 2026-06-22 (branch `feature/billing-trial-e-migracao`)

**Decisões (T1–T7):** ver `.specs/features/2026-06-22-trial-e-migracao/context.md`.

- **Entrega:** `grant_server_trial(uuid)` (concessão única, grandfather-safe + anti-abuso) +
  **trigger** que concede ao **comum** que conclui/pula onboarding (keyed no onboarding, não no
  insert — exclui alunos criados pelo coach, T1b) + `coach-unlink-student` concede ao **ex-aluno**
  (best-effort) e o push `coach_unlinked` menciona o trial. Cliente: `trialDaysLeft` (puro) +
  `useTrialStatus` + `TrialBanner` discreto no dashboard.
- **ADIADO pro #5 (T2):** "escolhe quem fica" / downgrade de professor — gatilho real
  (cancelamento via webhook) mora no #5. **Sem cron de expiração (T5):** `resolve_entitlement`
  já trata `trial_end<now` ao vivo.
- **Validado (evidência fresca):** `grant_server_trial.test.sql` → **ALL PASS** (6 casos, schema
  real local via `npx supabase@latest`); migration limpa/idempotente; `npm test` 23/23; typecheck ok.
- **Pendente (UAT/deploy):** runtime do trigger + do unlink (precisa `auth.users` real / deploy).

**Estado da iniciativa:** specs #1 (billing-core) e #2 (paywall-ui) em `develop`; #3 nesta branch.
Próxima: **#4 legal-docs** e **#5 revenuecat-integration** (deploy conjunto + loja).

**Pendência cross-spec registrada (pedido do dev):** manual de configuração da loja respondendo
(a) se precisa publicar na Play pra assinar, (b) valor mínimo de assinatura, (c) cupom p/ assinar
no valor mínimo. É território do #5; entregar como adendo (pesquisa web + `manual-2-billing-play-store.md`).

### legal-docs (spec #4) — implementado em 2026-06-22 (branch `feature/billing-legal-docs`)

**Decisões (L1–L7):** ver `.specs/features/2026-06-22-legal-docs/context.md`.

- **Entrega:** `legal_documents` (catálogo versionado, 3 docs, URLs placeholder) + `legal_acceptances`
  (PK `user_id,doc_type,version` + RLS own) + service/hook (`recordLegalAcceptance` idempotente) +
  componentes `Checkbox`/`TermsAcceptance` + aceite inline no cadastro de **usuário normal** e
  **professor** + trava no **"Continuar com Google"** + URL de privacidade no `app.config.ts`.
- **L1:** só infra (texto jurídico = advogado, fora do repo). **L2/L7:** só novos cadastros;
  **sem backfill/gate** — existentes não recadastram, logo nunca são re-perguntados. **L5:** login
  por email não exige aceite.
- **Validado:** migration aplica (3 docs seedados, RLS habilitada, idempotente; schema real local);
  vitest 26/26; typecheck verde.
- **Pendente (UAT/deploy):** runtime do aceite + enforcement RLS (auth real).
- **TODO publicação:** trocar URLs placeholder (`personafit.app/legal/*`) pelas reais do hotsite —
  em `legal_documents` (sem release) e `app.config.ts` (release). Texto jurídico + hospedagem do
  hotsite são deliverables externos (advogado/site separado).

**Estado da iniciativa:** #1 billing-core · #2 paywall-ui · #3 trial-e-migração em `develop`;
#4 legal-docs nesta branch. **Falta: #5 revenuecat-integration** (loja + compra + cupons + downgrade
"escolhe quem fica" + manual-4 já escrito orientando a config).

### revenuecat-integration #5a (server-first) — implementado em 2026-06-22 (branch `feature/billing-revenuecat-webhook`)

**Decisões (R1–R6):** ver `.specs/features/2026-06-22-revenuecat-integration/context.md`.

- **Entrega:** edge `revenuecat-webhook` (auth por header secreto, `--no-verify-jwt`, upsert em
  `subscriptions` via service_role; mapa de evento puro `mapEvent.ts` testável) + downgrade
  "escolhe quem fica" (o adiado do #3): `needsStudentChoice` (puro; dispara só pra professor
  over-limit não-grandfather — D5) + banner no coach index + tela `escolher-alunos` (marca quem
  fica ≤ limite, desvincula o resto via `coach-unlink-student` em `Promise.allSettled`).
- **R1:** #5b (SDK `react-native-purchases` + compra real + ligar a CTA do paywall + `appUserID`)
  ADIADO pra quando houver Play Console + RevenueCat + dev build. Guiado por manual-2/3/4.
- **Validado:** `mapEvent` 10 + `downgrade` 5 testes vitest (41/41 total); typecheck verde.
- **Pendente (UAT/deploy):** webhook por simulação curl + tela de downgrade (auth real);
  `supabase secrets set RC_WEBHOOK_SECRET` + URL no RevenueCat (operacional).

**Iniciativa de billing:** specs #1–#4 + #5a em develop após merge; **#5b é o que falta** (depende
do setup operacional da loja — fora de código). `manual-4` orienta a config + responde as dúvidas
do dev (publicação/valor mínimo/cupom). **Dinheiro:** Google é merchant of record (taxa ~10-15%
assinatura + impostos), payout automático mensal (~dia 15) na conta bancária do perfil de pagamentos.

### UAT de integração server-side (2026-06-22) — billing #1–#5a

Validado localmente (`npx supabase@latest`, schema real):
- **`supabase db reset`**: TODAS as migrations (incl. billing_core, server_trial, legal_docs)
  aplicam **limpas do zero, em ordem, sem conflito** (integração #1–#5).
- **`resolve_entitlement.test.sql` → ALL PASS** · **`grant_server_trial.test.sql` → ALL PASS**.
- **legal_documents** seedado (3 docs) · objetos presentes (subscriptions, grant_server_trial,
  trigger de onboarding, legal_acceptances).
- **Webhook (`revenuecat-webhook`) ciclo completo por simulação (curl):** sem header→401;
  INITIAL_PURCHASE(premium)→`premium/active` + entitlement `ai_personal=true`; CANCELLATION→
  `canceled` mas acesso mantido (§3.6, ai_personal segue true até period_end); EXPIRATION→
  `free/expired`+ai_personal=false. Mapeamento, colunas e onConflict corretos.

> **⚠️ CAVEAT pro deploy (webhook):** no stack LOCAL, `service_role` não tem grant DML em tabelas
> public (vale pra `subscriptions` E `profiles`/`coaches`) — quirk do `db reset` (o Supabase
> hospedado concede via bootstrap; por isso os edges atuais escrevem `profiles` em prod sem
> problema). O webhook foi validado concedendo o grant localmente. **Como o webhook dá ack 200 em
> erro de upsert (pra não disparar retries do RevenueCat), uma eventual falha de grant em prod
> seria SILENCIOSA** → **smoke-test obrigatório do webhook logo após o 1º deploy** (simular evento
> e conferir que `subscriptions` atualizou). Se falhar, adicionar `grant insert,update,select on
> public.subscriptions to service_role` numa migration.

### #5b (SDK / compra real) — planejado, NÃO implementado

Plano execução-ready em `.specs/features/2026-06-22-revenuecat-integration/plan-5b-sdk.md`.
Bloqueado por setup operacional (Play Console + RevenueCat + dev build EAS). **Gotcha:**
entitlements no RevenueCat devem se chamar `pro`/`premium` (o `mapEvent.ts` decide o tier por isso).

## Dívida técnica conhecida (pré-existente, fora do escopo billing-core)

- **Lint do app:** `npm run lint` acusa **6 erros + 34 warnings** em arquivos `app/`/`src/`
  (ex: `app/(coach)/index.tsx`, `app/onboarding/resultado.tsx`, `src/services/auth.ts`),
  pré-existentes na develop. Decidido não tratar junto do billing-core (evitar scope creep).
  Candidato a um `chore(lint)` dedicado.

## Publicação iOS (2026-11-09)

- **Reset de senha para conta só-Google (IOS-03): funciona.** Testado no Supabase local: usuário criado via admin API com `app_metadata.provider = google` e sem senha; `resetPasswordForEmail` + `verifyOtp(recovery)` + `updateUser({ password })` + `signInWithPassword` entrou com o mesmo `user.id`. Dica de senha no login do iOS habilitada (`IOS_PASSWORD_HINT_ENABLED = true`). Limite do teste: sem linha em `auth.identities` com provider google (usuário simulado pela admin API).
- Consentimento de saúde (`HealthDataConsent`) agora cita provedor de IA de terceiros; versão do documento legal não mudou (só o texto do componente).

### Decisões (spec `2026-11-03-publicacao-ios`, branch `feature/publicacao-ios`)
- **Sem login social no iOS na 1ª versão (opção B).** Google escondido no iPhone, sem Sign in with Apple. [IOS]-04 e [IOS]-11 adiados (item em `melhorias.md`). Android não muda.
- Bundle `br.com.personafit`, só iPhone (`supportsTablet: false`), retrato só no iOS (`infoPlist`), ícone `icon-ios.png` sem alfa.
- 5 produtos em 2 grupos na App Store: Professor (`nutrion_prof_pro` R$ 15,90, `nutrion_prof_premium` R$ 29,90, `nutrion_prof_elite` R$ 49,90) e Pessoal (`nutrion_comum_pro` R$ 15,90, `nutrion_comum_premium` R$ 29,90), todos mensais.
- Podfile ajustado por plugin (`plugins/withIosPodfileFixes.js`: modular headers e alvo mínimo 15.1).
- Webhook grava `store_apple` para compra iOS. Paywall com texto de renovação por loja e links de Termos e Privacidade (3.1.2). Gerenciar assinatura e textos seguem a loja da plataforma.
- `npm run update:preview` e `update:production` passam `--environment`. `releaseNotes` do `app.config.ts` fica para o próximo OTA.

### Verificação (2026-11-09)
- Build Release para o Simulador iOS passou (`xcodebuild`), com prebuild e `pod install` ok. `expo run:ios` não reconhece o Simulador do Xcode 27: usar `xcodebuild` + `xcrun simctl install`.
- Conferência visual no iPhone 17 Pro Max: login iOS sem Google e com dica de senha; consentimento citando IA de terceiros; paywall com texto de renovação Apple, Termos, Privacidade e Restaurar (botões desativados sem `EXPO_PUBLIC_RC_API_KEY_IOS`, esperado); `SubscriptionCard` e `UpdateGate` dizendo App Store.
- `/paywall` por deep link sem sessão gira para sempre: comportamento antigo, registrado em `backlog/ajustes.md`.
- Capturas da App Store (6,9" e 6,3") prontas em `../nutrion-brand/capturas/app-store-2026-11/`.

### ORDEM DE DEPLOY obrigatória (publicação iOS)
1. Migration `20261109120000_app_config_ios_store_url` em produção, **antes** de qualquer OTA com o `select` novo de `app_config`. Sem a coluna o PostgREST dá erro, o `useAppUpdate` cai em `'none'` e o aviso de atualização some em silêncio.
2. `supabase functions deploy revenuecat-webhook --no-verify-jwt`, antes do primeiro build iOS.
3. OTA para o Android (só depois da migration).
4. Variável `EXPO_PUBLIC_RC_API_KEY_IOS` no EAS (environment production), antes do build.
5. Primeiro build iOS (`eas build -p ios`, nativo, não é OTA), depois de M5 a M7.
6. `ascAppId` no `eas.json` (`submit.production.ios`) só quando o app existir no App Store Connect. Nunca placeholder: ID errado = envio "ERRORED".

### Pendências manuais (publicação iOS)
- **M5:** RevenueCat iOS (app, In-App Purchase Key, produtos, entitlements) e `EXPO_PUBLIC_RC_API_KEY_IOS` na EAS production.
- **M6:** criar os 5 produtos nos 2 grupos de assinatura no App Store Connect (preços acima). Professor pro, premium e elite no mesmo grupo, para a troca de plano não cobrar em dobro.
- **M7:** chave APNs na EAS e `ascAppId` no `eas.json`, depois de criar o app.
- **M8:** preencher `app_config.ios_store_url` depois que o app estiver na loja.
- Painel admin sem campo `ios_store_url` e política do hotsite sem citar Apple: ver `backlog/melhorias.md`.

### Limitações conhecidas (publicação iOS)
- Troca de plano entre lojas diferentes (comprou na Play, quer mudar no iPhone, ou o inverso) não é tratada: cada loja só gerencia a própria assinatura.
- "Gerenciar assinatura" abre a loja da plataforma atual, não a loja de origem da compra.
- Teste do reset de senha usou usuário simulado pela admin API (sem identity Google real).

## Instagram automático (2026-11-28)

Spec `2026-11-28-instagram-autopost`, branch `feature/instagram-autopost`. Publica no @personafitapp 1 post no
feed (12:30) e 2 stories (12:35 "post novo no feed" e 19:00 dica, Brasília) a partir da fila `instagram_posts`.

### Como funciona
- **Fila:** tabela `instagram_posts` (RLS sem policies, só service role). Um por dia BRT + slot
  (`feed`, `story-1`, `story-2`). CHECKs barram carrossel fora de 2–10, story com legenda e legenda > 2.200.
- **Disparo:** job `nutrion-instagram-publish` a cada 5 min, que só chama a edge function
  `cron-instagram-publish` quando há linha pendente vencida. Linha vencida há mais de 6h vira `skipped`;
  erro da Meta vira `failed`. Admins recebem um e-mail + push por execução com os problemas.
- **Carga:** `npm run instagram:fila -- <manifesto.json> [--dry-run]`. O manifesto e as artes ficam no repo
  `nutrion-brand/instagram/<período>/` (feed exportado do Figma pela API REST; stories gerados por
  `nutrion-brand/instagram/ferramentas/render-story.swift`). Idempotente: só reescreve linha `pending`.

### Credenciais (fora do git)
- **Meta:** app "PersonaFit Publisher" na conta pessoal do dev (sem portfólio da Nano), Página do Facebook
  PersonaFit ligada ao @personafitapp. Token **de Página, sem expiração** em `.env.local`
  (`INSTAGRAM_ACCESS_TOKEN`, `INSTAGRAM_USER_ID`, `FACEBOOK_PAGE_ID`, `META_APP_ID`, `META_APP_SECRET`) e nos
  secrets do Supabase (`INSTAGRAM_ACCESS_TOKEN`, `INSTAGRAM_USER_ID`).
- **Figma:** `FIGMA_TOKEN` (só `file_content:read`) da conta pessoal, **vence por volta de 26/02/2027**. Só a
  carga da fila usa; a publicação diária não depende dele. Arquivo: `XjSn4KQQQlzkOTy1gE3SrC` (Drafts pessoais).

### Lições
- A API do Instagram não coloca figurinha (enquete, link) em story nem mexe em destaques: isso é manual.
- O MCP do Figma em assento View tem cota mensal pequena (estourou em 28/11 no plano da Nano). Exportar
  artes sempre pela API REST com token pessoal, não pelo MCP.
- Bucket público `instagram` (só JPEG): a Meta baixa a imagem pela URL na hora de criar o container.

### Pendências
- Semana 2 da fila precisa entrar antes de sáb 05/12.
- Gravar os avisos do Instagram em `push_history` e unificar o envio de Gmail com o `coach-send-credentials`
  ficaram fora do escopo (achados do /simplify).

## Gerar novo treino (2026-12-19)

Spec `2026-12-18-gerar-novo-treino`, branch `feature/gerar-novo-treino`. Usuário comum gera pela aba Treinos
um plano completo (arquiva os atuais) ou 1 rotina de alvo específico (12 alvos). Cota: free/trial/pro 1/dia,
premium/elite 2/dia (`dailyAiQuota().workout`), feature `workout_generate`, conta `status = 'success'`
(o plano reserva entregue também é success, com `error_code` `<motivo>_fallback`). Aluno e professor: 403.

### Publicado em produção (19/12)
- Migration `20261218120000_ai_usage_workout_generate` (dry-run mostrou só ela pendente).
- Edge `generate-workout`. Falta só o OTA (notas já no `app.config.ts`).
- As mudanças em `_shared` (esqueleto explícito em `generatePlan`/`buildFallbackPlan`) **não** foram
  publicadas em `onboarding-plan`/`coach-generate-plan`: comportamento idêntico, sem pressa de redeploy.

### Verificação
- Simulador iOS 26.5 (dev client de 3/12, sem dependência nativa nova) com `comum@` e `aluno1@`: alvo Peito
  (IA real, 6 exercícios, abre a rotina), aviso de limite no app, 429/403/400/422 direto na função, completo
  com confirmação (arquivou 2, criou 3, "Por que esse plano" atualizado), excluir segurando, aluno sem botão.
- `comum@` restaurada no fim (só "Cardio", sem logs, `plan_rationale` null).

### Lições
- No iOS os modais viram um elemento só de acessibilidade: no Maestro, tocar por coordenada.
- Prettier sem config no repo troca aspas para duplas: rodar com `--single-quote` (ou não rodar).

## Cárdio: manual, GPS e compartilhar (2026-12-19)

Spec `2026-12-19-cardio` (fases 1 a 3 de `.specs/research/cardio-gps.md`), branch `feature/cardio`, implementada com a
Maestro em 12 ondas / 27 tarefas (~7 M tokens no total, ~100 agentes). Grátis para todos; comum e aluno gravam; professor
lê (rota e números). Auto-pausa desligada por padrão. Versão **1.6.0** (módulos nativos novos: expo-location,
expo-task-manager, react-native-maps, expo-sqlite, react-native-view-shot, expo-sharing, expo-sensors) → **não sai por OTA**.

### Ordem de deploy
1. Migrations do cárdio em ordem: `20261219120000_cardio_activities`, `20261219130000_cardio_gps`,
   `20261219140000_cardio_cadencia` (`supabase db push`, depois de um `--dry-run` mostrando só elas).
2. Build de loja 1.6.0 (iOS e Android). OTA para 1.5.0 não recebe nada disto.

### Pendências manuais do dev
- `GOOGLE_MAPS_ANDROID_KEY` no EAS (chave restrita por pacote e SHA-1); sem ela o mapa do Android fica em branco e o
  snapshot do card sai cinza.
- Play Console: declaração de foreground service de localização (com vídeo) e Data Safety (localização, atividade física).
- App Store: rótulo de privacidade (localização, movimento).
- Política de privacidade citando localização, rota e passos.
- Teste em aparelho físico: cadência real (o Simulador não tem pedômetro), tela bloqueada, Android que mata o app.

### Liberação gradual (2026-12-20)
- Flag: `app_config.cardio_liberado` (false) + tabela `cardio_liberados` (sem policies; hoje: dev, revisão Apple,
  revisão Google). Liberar para todos: `update app_config set cardio_liberado = true` (sem build/OTA) + anunciar.
- Corrigido antes da loja: GPS ficava impossível de salvar quando um salto de pontos passava do teto da modalidade
  (RPC recusava); agora GPS só tem limite de sanidade de 50 m/s (migration 20261220130000).
- Vídeo da declaração de FGS da Play: https://youtube.com/shorts/8Daqm6q8yck (não listado); o arquivo local foi apagado em 21/12.

### Envio às lojas (2026-12-20)
- **Play:** 1.6.0 (versionCode 11) enviada em produção, rollout 100%, junto com Data safety (+ localização precisa;
  condicionamento físico já estava), declaração Health apps (Activity and fitness + Nutrition; texto do
  ACTIVITY_RECOGNITION = pedômetro do cárdio) e declaração de FGS (location, vídeo do YouTube). Managed publishing
  desligado: **publica sozinha ao aprovar**. Backup do Data safety: `.specs/features/2026-12-20-desafios/assets/data-safety/data_safety_export.csv`.
- **Apple:** 1.6.0 (build 7) enviada à revisão; Privacidade do app publicada com Localização precisa (funcionalidade,
  vinculada, sem rastreamento); notas para o revisor reescritas (inclui o "Em breve" da liberação gradual).
  Lançamento **manual**: depois de aprovada, o dev clica em lançar.
- **Aprovadas:** Play publicou em 2026-12-20 16:58 (9 min após o envio); Apple aprovou e o dev lançou em 2026-12-21.
  `recommended_version = '1.6.0'` aplicado em 2026-12-21, por decisão do dev, logo após o lançamento na Apple (a página
  pública da App Store ainda mostrava 1.5.0 por algumas horas de propagação). `min_version` segue nulo.
- **Liberado para todos em 2026-12-21** (`cardio_liberado = true`, a pedido do dev, depois do 2º teste na rua). A tabela
  `cardio_liberados` segue com as 3 contas, sem efeito agora. Anúncio: 2 linhas em `announcements` (comum e aluno, CTA `/treino`, até 20/01/2027), rodadas pelo dev em 21/12.

### OTA da 1.6.0: rota do GPS (2026-12-21)
- Teste do dev na rua (caminhada até a academia): rota em zigue-zague "entrando nas casas" e linha verde borrada no card.
  Causa: precisão média de 15 m com uma leitura a cada ~5 s (passo ~7 m, menor que o erro) e todos os pontos desenhados
  crus. Correção: `src/lib/cardioRotaSuave.ts` (Kalman de velocidade constante + RTS, espetos perdem peso, aceleração
  conforme a velocidade) em `finalizarRota`, `segmentosParaDesenho` e no desenho ao vivo. Traço: contorno escuro no
  lugar do brilho verde, e no card de mapa a rota passou para cima do véu escuro (o véu apagava o verde em 35–80%).
- Conferido no emulador (Pixel 8, APK preview 9 + OTA preview) com caminhada simulada: linha reta, esquina preservada,
  verde cheio no card. Rotas salvas antes do OTA continuam como estavam (a polyline salva não tem horário/precisão).
- OTA de produção publicado em 2026-12-21 ("Melhorias de desempenho e correções", commit 1b57658), junto com a
  permissão de notificação no GPS e o plural da visão do professor.
- **Fora do escopo, anotado:** a distância soma o tremido do GPS quando o ruído é maior que o passo (no emulador, 270 m
  viraram 440 m; nas duas caminhadas reais do dev, ida 0,31 km e volta 0,37 km). Candidato: medir a distância sobre a
  rota suavizada, com teste da fixture do Ibirapuera para não piorar o caso bom.
- **2º teste na rua (corrida, 21/12, precisão média 9,7 m):** sem zigue-zague; restaram (1) espora de 7 m voltando a
  128° no fim, corrigida em `aparaEsporas` (perna de ponta < 15 m com curva > 100° sai, depois do Douglas-Peucker;
  `segmentosFinais` = rota salva e resumo) e publicada no OTA de 21/12 (commit 85d8265); (2) gancho perto do início,
  provavelmente a travessia da rua (real); (3) trecho deslocado 10–15 m da R. Albuquerque Lins: desvio constante por
  reflexo nos prédios, que suavização não corrige.
- **Decisão do dev (21/12):** encaixar a rota na rua ("snap to road", ex.: Google Roads API) fica para o futuro, com
  recurso pago. Antes de ligar: atualizar a política de privacidade e a Segurança dos dados (a rota passaria a ir a
  terceiro) e levantar o custo por atividade salva.
- **Armadilha:** publicar OTA sempre com `npm run update:production -- "<mensagem>"` (ou `update:preview`). Esses scripts
  passam `--environment`, que injeta as `EXPO_PUBLIC_*` do EAS. `eas update` direto sai sem elas: o app cai ao abrir
  ("EXPO_PUBLIC_SUPABASE_URL ... precisam estar definidos") e o expo-updates volta sozinho para o update anterior.
- Pendente (não urgente): classificação etária da Apple (localização e encontros), obrigatória a partir de 15/01/2027.

### Na develop, esperando o primeiro OTA da 1.6.0 (só JS)
- **Permissão de notificação no GPS (20/12):** `comecar` (`app/cardio/ativo.tsx`) pede `POST_NOTIFICATIONS` antes do
  `iniciar`, aguardado e antes do pedido de movimento (dois diálogos de permissão ao mesmo tempo no Android é arriscado).
  Só Android, só se ainda pode perguntar; negar não bloqueia. Fica na tela, não no store: a recuperação de gravação
  nunca abre diálogo. Regra em `src/lib/cardioNotificacaoRegra.ts`. **Conferido no emulador (Pixel 8, Android 16, 20/12):**
  o diálogo só aparece no "Iniciar" (nem no login nem na tela do GPS); negar → grava normal; permitir → notificação
  fixa "Corrida em andamento". Quem nega uma vez é perguntado de novo na próxima gravação; depois da 2ª, nunca mais.
- **Plural na visão do aluno pelo professor (20/12):** "refeiçãoões" e "anotaçãoões" corrigidos.
- Dev client local: `expo prebuild` precisa de `GOOGLE_MAPS_ANDROID_KEY` (pegar com `eas env:get preview
  --variable-name GOOGLE_MAPS_ANDROID_KEY`), senão o app quebra ao abrir o mapa. O mapa fica em branco no build local
  (a chave só aceita os SHA-1 dos builds oficiais). O emulador não tem sensor de passos: a cadência não pede permissão.
- OTA só depois das duas lojas aprovarem: o da `develop` só chega a quem já tem a 1.6.0.

### GPS cortado pelo celular no Android (2026-12-29)
- Corrida na orla (24/12, Samsung M53, economia de bateria ligada, tela bloqueada no bolso): 69 leituras em 29 min
  (2,4/min, 75% descartadas por precisão) → rota de 6 pontos com retas "dentro do mar" e 412 m. iPhone no mesmo
  período: 32,5 leituras/min. Causa: o Android corta o GPS do app em segundo plano mesmo com o FGS e a notificação.
- Entregue (OTA 29/12): `ehLacuna` (> 20 s com deslocamento > 60 m) mede buracos (`gps_quality.max_gap_s`/`gap_s`) e
  quebra a linha; quebras salvas em `cardio_activities.route_breaks` (migration 20261229120000, rodada pelo dev em
  29/12) e respeitadas no detalhe, histórico, miniatura, professor e card; aviso ao vivo após 30 s sem leitura; aviso
  no resumo; dica única de bateria no Android (botão abre os ajustes do app → Bateria → Sem restrições). `LinhaRota`
  com zIndex (o Android desenhava o contorno por cima ao recriar as linhas). Conferido no emulador ponta a ponta.
- O que resolve de fato é o usuário tirar o app da economia de bateria; o app agora orienta e avisa.

### Lições
- Maestro neste app: o tester é Playwright e o app não roda na web → marcar tudo `visual=false` e dizer no contexto que o
  implementador termina "finalizado"; o teste de tela é do chat principal (Simulador + Maestro). A T05 ficou "bloqueada"
  à toa antes dessa instrução.
- `commitar-onda.py` às vezes deixa de fora os `arquivos_fora_das_tarefas` (refactors do /simplify): conferir
  `git status` e commitar à mão.
- `ios/` e `android/` são ignorados pelo git: dá para rodar prebuild + xcodebuild em paralelo com uma onda.

## Desafios — Fase 1 (MVP sem fotos) implementada (2026-12-20)

Spec `.specs/features/2026-12-20-desafios/` (spec.md, tasks.md, assets/poc.html), branch `feature/desafios`.
Maestro: 4 ondas, 14 tarefas (T01–T14). Custo: onda 1 0,83 M / 10 agentes / 11 min; onda 2 0,77 M / 9 / 8 min;
onda 3 0,95 M / 10 / 6 min; onda 4 0,83 M / 9 / 6 min (+ planejamento 0,65 M). Suíte 1268 testes.
SQL validado num Supabase local (`npx supabase@latest`): migrations aplicam e os 22 testes SQL dão ALL PASS.

### Em produção (2026-12-22)
- Migrations `20261220140000_desafios_fase1`, `20261220150000_desafios_tentativas_codigo` e
  `20261221120000_desafios_ajustes_teste` aplicadas (dry-run mostrou só elas). `desafios_liberado = false`.
- `desafios_liberados`: dev, revisão Apple, revisão Google e a esposa do dev (`mah.rferreiira@hotmail.com`).
- Edge `send-push-notification` publicada (pedido e aprovação de entrada).
- App: `feature/desafios` mergeada na develop (f2ca9b0). OTA preview 0798ed31 conferido no emulador (sem ErrorRecovery,
  aba escondida para não liberado) e OTA de **produção 6ce59abc** publicado em 22/12 (runtime 1.6.0).
- Próximo: o dev e a esposa testam no celular; depois Fase 2 (fotos e moderação, pré-requisito para liberar a todos).

### Ordem de deploy (planejada)
1. Migrations `20261220140000_desafios_fase1.sql` e `20261220150000_desafios_tentativas_codigo.sql` (`db push --dry-run`
   mostrando só elas). Flag `app_config.desafios_liberado = false`; lista `desafios_liberados` com dev + revisões.
2. Deploy da edge `send-push-notification` (eventos de pedido e aprovação).
3. App: sai por OTA na 1.6.0 (sem módulo nativo novo) — só depois da Apple aprovar a 1.6.0.
4. Painel: branch `feature/desafios-lista` (repo painel) → merge + deploy depois da migration (deploy da Vercel bloqueado
   por `TEAM_ACCESS_REQUIRED` até o dev verificar o e-mail do autor na conta Vercel).

### Pendências
- Teste de tela no Simulador/emulador dos fluxos da Fase 1 (nenhuma tela foi vista ainda).
- Botão do lançamento diz "Lançar N pts" (spec: "Lançar" + prévia "Você ganha N pts") — conferir no teste de tela.
- Fora do escopo: `20261220120000_cardio_liberacao.sql` quebra `db reset` local (insere 3 ids que só existem em produção);
  trocar por `select … join auth.users` como a dos Desafios.
- Free que pede de novo o mesmo desafio recebe paywall (gate do plano vem antes), a prévia já mostra "Pedido já enviado".

## Desafios — capa por foto e lançamento com foto e várias atividades (2026-12-22)

Pedidos do dono ao usar a Fase 1 no celular. Specs: `tasks-capa-foto.md` (T19–T23) e `tasks-lancamento-v2.md` (T24–T31),
spec "Fase 1.5" (DS-60..68). Maestro: 5 ondas (~5 M tokens). Teste completo no emulador com Supabase local: fluxos a–h e os 6
testes SQL dos Desafios ALL PASS; a migração preservou lançamentos antigos (1 atividade, mesmos pontos).

### Em produção (22/12)
- Migrations 20261222120000 (capa/bucket challenge-media/limpeza), 130000 (fila da limpeza), 140000 (lançamento v2 +
  migração: 1 lançamento/10 pts → 1 atividade/10 pts, conferido), 150000 (compatibilidade do app antigo, feed_v2, storage).
- Edge: challenge-photo-check (filtro de nudez; IA falha → publica), challenge-delete, cron-challenge-media-cleanup,
  delete-my-account (agora apaga as fotos da pessoa). Job `nutrion-challenge-media-cleanup` às 03:15 UTC.
- OTA preview c1d3c8c3 conferido no emulador; **OTA de produção 602f42b2** ("Melhorias de performance e aprimoramento da
  nossa IA"), develop 8f776a3.

### Pendências
- Filtro de fotos sem chamada real ainda: conferir no log da challenge-photo-check se o modelo aceita WebP (se não,
  FORMATO_FILTRO = 'jpeg').
- Arrastar o modal (iOS) / voltar (Android) no lançamento descarta sem perguntar (o X pergunta); voltar durante
  "Verificando foto…" da capa descarta a troca sem aviso; atividade que termina no futuro é aceita.
- Duplicações a limpar: preparo de foto capa × lançamento, hooks useFotoCapa/useFotoLancamento, apagarArquivoMidia.
- DS-30 (treino/cárdio lança sozinho) x foto obrigatória: decidir na Fase 3 (proposta: só pré-preencher).
- Antes de liberar a todos: resto da Fase 2 (denúncia, ocultação, moderação, bloqueio, fila no painel) + classificação
  etária Apple, conteúdo e Data safety da Play, política de privacidade.

## Desafios — Fase 1.6: lista compacta, detalhe do lançamento e data da foto (2026-12-23)

Pedido do dono (estilo GymRats; fiscalizar fotos tiradas em outro dia). Plano `tasks-detalhe-lancamento.md` (T32–T39),
3 ondas (~2,6 M tokens) + polimento. Teste no emulador com Supabase local: 9 testes SQL ALL PASS, nenhuma RPC antiga
mudou de assinatura, fluxos a–e OK. Merge na develop. Migrations 20261223120000 e 20261223130000 aplicadas em 23/12; OTA preview 02dd180c conferido e **OTA de produção e81b21fa**.
Limitação: no Android o "Arquivo" mostra o nome que o sistema devolve (ex.: 34.jpg), não o nome original (exigiria
módulo nativo); a data/hora da foto (EXIF) funciona.

## Importação de treino — Fase A em produção (2026-12-30)

Spec `.specs/features/2026-12-29-importar-treino-pdf/` (Fase A = T01–T14, 6 ondas ~4,5 M tokens, + duas etapas e polimento).
- Exercício público vira pedido pendente (também no formulário manual); admin aprova/recusa/junta (funções admin_*);
  fila no painel na branch `feature/exercicios-aprovacao` (deploy bloqueado pela Vercel: verificar e-mail do autor).
- Importação por foto em DUAS ETAPAS: o modelo de visão (qwen3.8-27b, plano grátis do Groq com OTPM 1.000) só transcreve;
  o de texto (gpt-oss-120b) estrutura. Ficha grande → 413 `ficha_muito_grande` (não conta cota) com "Importar os 5
  primeiros treinos"/"Enviar os treinos separados". Verificação real: transcrição 254 tokens; montagem ~8,1k tokens no
  total (perto do limite por minuto do plano grátis do texto).
- Cota por plano do professor (_shared/aiQuota.ts): Free 0, Pro 1, Premium 5, Elite 10 importações/dia.
- Teste no emulador com Supabase local: fluxos a–f OK, 1 importação real (2 chamadas).
- Produção 30/12: migrations 20261229120000_cardio_route_breaks (reaplicada; já estava valendo sem registro),
  20261229160000/170000 (renumeradas — duplicavam a versão do cárdio); recriado 20261229150000_instagram_reels.sql a
  partir do histórico (aplicada por outra sessão sem arquivo). Edges coach-import-workout-ai e coach-save-imported-workout.
  OTA preview 5737a5b6 conferido; **OTA de produção 940f7066**.
- Lição: outras sessões aplicam SQL sem registrar/commitar a migration. Antes de push, `db push --dry-run` e conferir
  `schema_migrations`; nunca `migration repair` sem entender a origem.
- Pendente: Fase B (PDF, módulo nativo, versão de loja); voltar do Android com teclado aberto sai da importação;
  edges que usam _shared/groqRetry.ts/plan-generator.ts seguem com a versão antiga até o próximo deploy delas.

## Importação de treino — Fase B (PDF, versão 1.7.0) pronta na branch (2026-12-30)

Branch `feature/importar-treino-pdf-fase-b` (não mergeada: a develop segue em 1.6.0 para OTAs até as lojas aprovarem a 1.7.0).
Plano `tasks-fase-b.md` (T15a–T25, 5 ondas ~5,5 M tokens). Spike: unpdf 1.8.1 (fixo) na edge, modo base64 aprovado (PDF até
10 MB), expo-document-picker; renderizador = **módulo Expo próprio** `modules/pdf-pages` (PDFKit/PdfRenderer, respeita
rotação) por decisão do dono (D6) no lugar do react-native-pdf-to-image. Verificação real: PDF com texto (sem erros vs
esperado) e página escaneada (92 tokens). Máscara agora tira o nome do aluno das linhas "Aluno:/Nome:" (CA-17).
Teste ponta a ponta no emulador (3 chamadas): PDF com texto, escaneado, limites (12 páginas, 10 MB, senha, corrompido) e
privacidade OK. Casamento de nomes passou a preferir a variação padrão (supino reto → barra).
Pendente: política de privacidade (PDF enviado à IA e não guardado); prebuild para o binário virar 1.7.0; builds e envio às
lojas com o roteiro `lancamento-1.7.0.md`; deploy da edge coach-import-workout-ai (aceita o app 1.6.0); escaneado de 3+
páginas tende a "Ficha muito grande" no plano grátis do Groq (avaliar Dev Tier).
- **30/12:** feature mergeada; release `1.37.0` (app **1.7.0**) na main com tag. Builds de produção no EAS: Android
  versionCode 12 (0ebb153c-d829-41e0-8e2c-d5e9145427a4) e iOS (7a437510-10e2-41cf-a7b3-3f3c7c72faa3). Edge
  coach-import-workout-ai publicada (aceita o app 1.6.0; casamento de nomes melhor já vale para a foto). Envio às lojas
  só depois da política de privacidade. ATENÇÃO: a develop agora está em 1.7.0 — OTA para quem está na 1.6.0 só a partir
  de um commit com version 1.6.0 (ex.: branch a partir de f2ca9b0..antes do merge da Fase B).

## Desafios — moderação (resto da Fase 2) pronta na develop (2026-12-31)

Plano `tasks-moderacao.md` (T40–T47, 3 ondas ~2,8 M tokens + polimento). Denunciar com motivo (some para quem denunciou),
ocultação com 2 denunciantes distintos (pontos contam), tela "Denúncias" do organizador (manter/remover foto/remover
participante/banir; remover/banir = "Removido pela moderação" definitivo), bloquear usuário no app (lançamento e ranking),
denúncia de capa (trava a troca), selo/chip "N para revisar" por item, push ao organizador, fila do admin e bloqueio só nos
Desafios (`desafios_bloqueados`). Teste no emulador com Supabase local: 12 testes SQL ALL PASS, fluxos a–g OK.
Painel: fila de moderação na branch `feature/desafios-moderacao` do repo painel (mais `feature/desafios-lista` e
`feature/exercicios-aprovacao`) — deploy bloqueado pela Vercel (e-mail do autor).

### Para liberar os Desafios a todos (ordem)
1. Lojas aprovarem a 1.7.0 (a develop está em 1.7.0; a moderação sai por OTA para a 1.7.0).
2. Migrations 20261231120000/130000/140000 + deploy de send-push-notification; OTA 1.7.0 com a moderação.
3. Dev: política de privacidade/termos (fotos, conteúdo de usuários, PDF), classificação etária Apple, questionário de
   conteúdo e Data safety da Play; painel publicado (fila de moderação) após verificar o e-mail na Vercel.
4. `update app_config set desafios_liberado = true` + anúncio.
- **31/12:** builds 1.7.0 enviados: Android (vc 12) como RASCUNHO na faixa de produção da Play; iOS (build 8) no App Store
  Connect (processando). Política de privacidade atualizada (2.7 Desafios, 2.8 Importação de treino, máscara inclui o nome)
  e commitada no hotsite (ada5c83), mas o DEPLOY FOI BLOQUEADO pela Vercel: "Git author RobsonSolano must have access to the
  project" (projeto do hotsite na conta pessoal robsonsolano06-5523). Mesmo problema do painel. Revisão das lojas só depois
  da política no ar.
