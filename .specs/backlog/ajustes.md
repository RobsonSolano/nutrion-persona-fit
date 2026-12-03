# Backlog — ajustes

> Coisas erradas encontradas fora do escopo da tarefa em andamento. Ver skill fora-do-escopo.

## Lembrete de inatividade sai dia sim, dia não; dois jobs de inatividade às 12:00
**Origem:** agente do push, 2026-12-03. **O que é:** o cron roda a cada 24h e o cooldown do tipo também é 24h, então o
envio do dia seguinte é bloqueado por segundos (reduzir o cooldown para ~20h). Há dois jobs chamando a mesma function
às 12:00 (um dá 403) — conferir `cron.job` no SQL Editor e remover o duplicado. Conferir também se o `CRON_SECRET` do
Vault bate com o das functions (`net._http_response`). **Esforço:** minutos.

## "NutriOn" ainda aparece para o usuário: templates de e-mail do Auth e prompt do chat
**Origem:** lote de ajustes de 2026-12-03.
**Onde:** `supabase/email-templates/` (confirmar cadastro, convite, troca de e-mail — conferir também a versão no
Dashboard do Supabase) e o prompt do `chat-ai` ("Você é o NutriOn IA") + `_shared/pushPrompts.ts`.
**O que é:** o usuário vê o nome antigo nos e-mails do Auth e a IA pode se apresentar como NutriOn.
**Esforço:** minutos + deploy do chat-ai e das crons de push + atualizar templates no Dashboard.

## [FEITO 2026-12-03] Professor consegue gravar a classificação do próprio exercício pela API
**Origem:** agente do banco na gestão de exercícios (2026-12-03).
**Onde:** policy de update de `public.exercises` (não restringe colunas).
**O que é:** pela REST, o professor dono do exercício pode gravar `classified_manually`, `muscle_focus`, `needs_gym`,
`finisher_ok`, `priority` e `movement_pattern`, que deveriam ser só do admin/trigger. Efeito: pode enganar o gerador
com o próprio exercício. Corrigir com trigger que ignora essas colunas quando quem atualiza não é admin/service_role
(padrão do `guard_role_changes`).
**Gravidade:** dívida técnica (baixo risco hoje). **Esforço:** minutos + migration.

## [FEITO 2026-12-03] Padrão de movimento automático pobre em alguns nomes
**Origem:** paridade SQL × TS na gestão de exercícios (2026-12-03).
**O que é:** `movement_pattern` herda a regra `familia()` (primeira palavra): "Leg press 45°" → `leg`, "Pular corda"
→ `pular`, "Elevação de quadril" → `elevação de`. Corrigir à mão no painel ou melhorar a regra.
**Esforço:** minutos (regra) ou curadoria no painel.

## [FEITO 2026-12-03] Plano reserva busca o catálogo de novo quando a IA falha
**Origem:** /simplify do gerador de treino coerente (2026-12-03). Combinado para o mutirão de backlog (domingo).
**Onde:** `supabase/functions/_shared/fallbackPlan.ts` ← `onboarding-plan/index.ts` e `coach-generate-plan/index.ts`
**O que é:** quando a Groq devolve rate_limit/erro, `buildFallbackPlan` refaz esqueleto + `fetchCatalog` (2 consultas)
que `generatePlan` já tinha feito. Passar `{ skeleton, catalog, restrictions }` no erro e aceitar como contexto opcional.
**Gravidade:** dívida técnica (latência no caminho do reserva). **Esforço:** minutos + deploy das 2 functions.

## Build com o SDK do iOS 27 (Xcode 27) fecha ao abrir: falta adotar UIScene
**Origem:** visto em 2026-11-25, no hotfix 1.29.1 (build de Simulador feito localmente com Xcode 27).
**Onde:** app iOS nativo (AppDelegate do Expo/React Native).
**O que é:** no iOS 27 o app quebra na abertura com `EXC_BREAKPOINT` em
`_UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption`: apps linkados no SDK 27 precisam adotar o ciclo de
vida UIScene. O build do EAS (SDK anterior) não é afetado hoje; quando o EAS passar para o Xcode 27 (ou a Apple exigir
o SDK novo), o app deixa de abrir no iOS 27. Caminho provável: subir Expo SDK/React Native para a versão com suporte a
UIScene, ou config plugin com `UIApplicationSceneManifest`.
**Gravidade:** alta (quebra no próximo build nativo com Xcode 27). **Esforço:** horas, talvez spec.

## [FEITO 2026-12-03] pushAi.ts usa modelo Groq descontinuado como fallback
**Origem:** encontrado em 2026-09-15, durante a feature de exercícios em conjunto.
**Onde:** `supabase/functions/_shared/pushAi.ts:19`
**O que é:** `Deno.env.get('GROQ_MODEL') ?? 'llama-3.3-70b-versatile'`. O modelo foi
descontinuado pela Groq e responde 404 — confirmado ao vivo em `/v1/models` com a chave do
projeto. O projeto já resolveu isso em `_shared/groqRetry.ts`
(`DEFAULT_TEXT_MODEL = 'openai/gpt-oss-120b'`, com comentário explícito dizendo pra não usar
mais o llama); `pushAi.ts` é o único dos 5 arquivos que não importa a constante.
**Impacto:** só morde se o secret `GROQ_MODEL` for removido do Supabase — aí os push com IA
caem no template silenciosamente (o código tem fallback, então não quebra visivelmente).
**Esforço:** minutos — importar `DEFAULT_TEXT_MODEL` como os outros fazem.

## Baseline de lint desatualizada no STATE.md
**Origem:** encontrado em 2026-09-15, na mesma feature. **Já corrigido** na entrada de
2026-09-15 do STATE.md, mas fica o registro: o número antigo ("6 erros + 34 warnings") vinha
da era do billing e a medição real da develop hoje é 6 erros + 41 warnings. Baseline errada
acusa regressão falsa em gate de lint.
**Esforço:** feito.

## 27 cópias idênticas de `deno.json`, uma por edge function
**Origem:** encontrado em 2026-10-13, ao retomar a feature aluno-contrata-professor.
**Onde:** `supabase/functions/*/deno.json`
**O que é:** cada function tem seu próprio import map (`std/` + `@supabase/supabase-js`), todos
byte-idênticos. A function nova `coach-respond-enrollment` nasceu sem o arquivo e não subia
(nem local, e provavelmente nem no deploy) — passou 6 semanas com o diagnóstico errado de que o
problema era o `_shared/`.
**Impacto:** toda function nova precisa lembrar de copiar o arquivo; subir a versão do
supabase-js exige editar 27 arquivos.
**Esforço:** médio — import map compartilhado (`supabase/functions/import_map.json` ou
`import_map` no `config.toml`) mexe no deploy das 27 functions e exige redeploy de todas.

## `setupCoachAndStudent` duplicado nas suítes e2e
**Origem:** encontrado em 2026-10-13, no /simplify da mesma retomada.
**Onde:** `scripts/e2e/suites/notes.mjs` e `scripts/e2e/suites/requests.mjs`
**O que é:** o mesmo helper (cria professor + aluno via edge function + login do aluno) nas duas
suítes, mudando só o prefixo e o `full_name`.
**Esforço:** minutos — mover para `scripts/e2e/lib/clients.mjs` com `(ctx, prefix, fullName)`.

## [FEITO 2026-12-03] Telefone do professor (aba Perfil) sem máscara e em outro formato
**Origem:** encontrado em 2026-10-13, ao pôr máscara no telefone da solicitação do aluno.
**Onde:** `app/(coach)/(painel)/perfil.tsx` (campo "Telefone (DDI + DDD + número, só dígitos)")
**O que é:** o campo pede `5511999999999` cru, sem máscara, enquanto o do aluno agora usa
`maskPhoneBR` com `(11) 99999-9999`. Dois formatos pro mesmo dado no app.
**Esforço:** minutos — trocar pelo `maskPhoneBR`. O `whatsappUrl` já põe o 55 em número de
10–11 dígitos, então salvar sem DDI não quebra o botão de WhatsApp do aluno.

## Push de desvínculo conta "dias com o professor" desde a criação da conta
**Origem:** encontrado em 2026-10-13, ao adicionar o aviso de desvínculo.
**Onde:** `supabase/functions/coach-unlink-student/index.ts` (`daysWithCoach`, a partir de `student.created_at`)
**O que é:** quem virou aluno pela contratação tem a conta bem mais antiga que o vínculo, então o
push exagera o tempo de acompanhamento. Agora existe `profiles.coach_linked_at` (o "aluno desde"),
que é a data certa.
**Esforço:** minutos — trocar `created_at` por `coach_linked_at` no select e no cálculo; exige `fn:deploy`.

## [FEITO 2026-12-03] Card "Seu professor" fica abaixo do "Sair da conta" no Perfil do aluno
**Origem:** visto em 2026-10-13, na conferência em tela do "Encerrar acompanhamento".
**Onde:** `app/(tabs)/perfil.tsx` (render do `<CoachCard>`, depois do bloco da conta)
**O que é:** o card do professor — e agora o link de encerrar o acompanhamento — é o último item
da tela, abaixo do botão de sair. O dev chegou a achar que "não tinha nada" no Perfil. Professor é
informação de topo pro aluno; o card pertence logo depois do cabeçalho.
**Esforço:** minutos — mover o bloco; conferir em tela.

## RLS do professor depende de `coach_id` copiado, não do vínculo vivo
**Origem:** /simplify de 2026-10-13 (revisor de altitude), depois do bug das revisões de plano.
**Onde:** políticas de `student_plan_revisions` (e provavelmente `coach_notes`)
**O que é:** o acesso do professor vem de um `coach_id` gravado na linha, que o desvínculo precisa
"limpar". Se a limpeza falhar, vaza — foi o que aconteceu até 2026-10-13. Mais robusto: a política
checar o vínculo atual (`exists (select 1 from profiles p where p.id = student_id and p.coach_id = auth.uid())`).
**Esforço:** médio — reescrever as políticas e medir o custo das consultas.

## `daysSince` ainda duplicado no delete-my-account
**Origem:** /simplify de 2026-10-13.
**Onde:** `supabase/functions/delete-my-account/index.ts` (2 cálculos de dias à mão)
**O que é:** `_shared/desvinculo.ts` exporta `daysSince`; o delete-my-account não foi tocado nesta leva.
**Esforço:** minutos + `fn:deploy`.

## `announcement_views` tem policy de leitura que o app não usa
**Origem:** /simplify de 2026-10-13 (avisos remotos).
**Onde:** migration `20261013160000_avisos_remotos.sql` (`announcement_views_select_own`) e as RPCs
`my_pending_announcements`/`mark_announcement_seen` (usam `auth.uid()` em vez de `(select auth.uid())`).
**O que é:** o app só acessa por RPC; a policy é inofensiva mas sobra. Já está em produção — não valeu
uma migration só pra isso. Junta com a próxima migration que tocar essas tabelas.
**Esforço:** minutos.

## [FEITO 2026-12-03] pushAi grava colunas que não existem em ai_usage_log
**Origem:** painel admin v2 (2026-10-14), montando os contadores de uso da IA.
**Onde:** `supabase/functions/_shared/pushAi.ts` (insert após `callGroq`)
**O que é:** grava `model`, `input_tokens`, `output_tokens` — colunas que a tabela não tem. O insert
falha calado (não checa o erro), então push escrito pela IA nunca entra em `ai_usage_log`, e falha da
IA no push também não é registrada. O painel conta pushes por `push_history` (que está certo).
**Esforço:** minutos no código (`tokens`, `status: 'success'|'error'`, `error_code`) + `fn:deploy` das 11
functions que importam o pushAi.

## [FEITO 2026-12-03] E-mail de credenciais do aluno ainda sai como "NutriOn"
**Origem:** revisão do backlog (2026-10-14), conferindo o SMTP.
**Onde:** `supabase/functions/coach-send-credentials/index.ts` (remetente, assunto, corpo, assinatura)
**O que é:** remetente `NutriOn <gmail>`, assunto "Seu acesso ao NutriOn", assinatura "Equipe NutriOn".
O aluno recebe e-mail de uma marca que não reconhece.
**Esforço:** minutos + `fn:deploy coach-send-credentials`.

## [FEITO 2026-12-03] Webhook do RevenueCat pode sobrescrever plano manual ativo
**Origem:** /simplify do "pago por fora" (2026-10-14).
**Onde:** `supabase/functions/revenuecat-webhook/index.ts` (upsert em `subscriptions`)
**O que é:** o upsert grava `source: 'store_play'` sem checar o que já existe. Um evento atrasado da
Play (ex.: EXPIRATION de uma assinatura antiga) troca uma parceria ou um "pago por fora" vigente por
uma loja expirada — a pessoa perde o plano. O painel já protege o outro sentido (não dá plano manual
pra quem paga pela loja).
**Esforço:** médio — uma função SQL de upsert com regra de precedência (estado inativo da loja não
substitui plano manual ativo), chamada pelo webhook + `fn:deploy`.

## App não sabe que o plano é manual (parceria / pago por fora)
**Origem:** /simplify do "pago por fora" (2026-10-14).
**Onde:** `src/components/SubscriptionCard.tsx` (`hasStoreSub`, `isTrial` derivados de `source`)
**O que é:** professor com plano manual Pro ainda vê "Fazer upgrade" e textos da Play. O
`resolve_entitlement` já devolve `via`, `store_active` e `manual`; o tipo `Entitlement` do app não
declara esses campos. Bônus: assinatura da loja já vencida ainda mostra "Gerenciar assinatura".
**Esforço:** baixo-médio — tipo + lógica do card; exige OTA.

## [FEITO 2026-12-03] Home do professor mostra "Falta preencher: carregando."
**Origem:** teste no emulador do Plano Elite (2026-11-04).
**Onde:** Home do professor (card "Você não aparece na busca"), visto com professor Premium e Elite.
**O que é:** o card lista o que falta no perfil público, mas mostra o texto de carregamento como se
fosse um item pendente ("Falta preencher: carregando."). Provável estado de loading tratado como dado.
**Gravidade:** atrapalha o usuário (cosmético, mas confunde quem quer aparecer na busca).
**Esforço:** baixo — tratar o estado de carregamento no card; exige OTA.

## [FEITO 2026-12-03] /paywall aberto por deep link sem sessão fica girando para sempre
**Origem:** encontrado em 2026-11-09, na conferência visual da spec `2026-11-03-publicacao-ios`.
**O que é:** abrir `/paywall` por deep link sem usuário logado deixa a tela em carregamento sem fim, em
vez de redirecionar para o login. Comportamento antigo, não é regressão da feature iOS.
**Impacto:** baixo (só via link direto, sem sessão).
**Esforço:** minutos, redirecionar para o login quando não há sessão.

## Notas de "O que há de novo" do OTA 1.28.0 saíram desatualizadas
**Origem:** visto em 2026-11-09, ao preparar os prints da App Store.
**Onde:** `app.config.ts` → `extra.releaseNotes`
**O que é:** o OTA do Plano Elite (1.28.0) foi publicado com a novidade antiga "Suporte e sugestões no Perfil".
Quem atualizou viu no aviso uma novidade de uma versão anterior.
**Gravidade:** cosmético. **Esforço:** minutos. Atualizar o texto **antes** do próximo `npm run update:production`
(por exemplo, para falar do Plano Elite e do Pessoal Premium).

## `expo run:ios` não encontra o Simulator do Xcode 27
**Origem:** primeiro build iOS para o simulador (2026-11-09).
**Onde:** CLI do Expo ("Can't determine id of Simulator app"; `open -a Simulator` também falha).
**O que é:** no Xcode 27 o Simulator não é achado pelo nome. Contorno usado: `xcodebuild -workspace ios/PersonaFit.xcworkspace
-scheme PersonaFit -configuration Release -sdk iphonesimulator` + `xcrun simctl install`. Pode sumir com um upgrade do
`expo`/`@expo/cli`.
**Gravidade:** atrapalha o dev. **Esforço:** minutos para testar o upgrade.

## Capacidade da IA: plano gratuito do Groq aguenta ~1 análise por minuto por modelo
**Origem:** medido em 2026-11-10, no hotfix 1.28.1 (erro "Failed to validate JSON" na análise de refeição).
**Onde:** conta Groq (service tier `on_demand`), usada por `chat-ai`, `coach-generate-plan`, `onboarding-plan` e `pushAi`.
**O que é:** limite de 8000 tokens/min no `gpt-oss-120b` e no `gpt-oss-20b`; o `qwen/qwen3.8-27b` tem 7000 de entrada e
1000 de saída por minuto. Cada análise de refeição reserva ~5000 (prompt ~3000 + `max_tokens` 2000). O hotfix passou o
texto por 120b → 20b, o que dá ~2 análises por minuto **no app inteiro**; foto só tem o qwen. Com mais usuários ativos
ao mesmo tempo, o 429 volta, agora com a mensagem "Muitas requisições, aguarde ~Ns".
**Gravidade:** alta assim que houver uso simultâneo. **Esforço:** minutos para subir de plano (Dev Tier, pago por uso)
no console do Groq; ou horas para enxugar a referência TACO do prompt (é a maior parte dos ~3000 tokens).

## plan-generator tem a própria cópia do retry e o mesmo risco de JSON truncado
**Origem:** revisão do hotfix 1.28.1 (2026-11-10).
**Onde:** `supabase/functions/_shared/plan-generator.ts` (`fetchWithRetry` + `fetchGroqPlan`, ~linha 641).
**O que é:** chama `gpt-oss-120b` em JSON mode com `max_tokens: 3500` e sem `reasoning_effort`, a mesma combinação
que truncava a análise de refeição. O loop dele não repete `json_validate_failed` e repete 429 no mesmo modelo. A troca
é usar `groqFetchWithFailover(GROQ_URL, key, textModelChain(model), payload)` de `_shared/groqRetry.ts` e apagar a cópia.
Ficou fora do hotfix porque muda o raciocínio da geração de plano sem medição (1 erro `coach_plan` em 30 dias).
Antes: medir o uso de tokens de raciocínio com um plano real.
**Gravidade:** média. **Esforço:** horas (medir + trocar + testar).

## Erros das edge functions viajam como texto, e o app adivinha se é técnico
**Origem:** revisão do hotfix 1.28.1 (2026-11-10).
**Onde:** `chat-ai` devolve o texto do Groq em `detail`; `src/services/{sanityCheck,onboarding,coach,students}.ts` montam
`` `${status} · ${detail}` ``; `src/lib/friendlyError.ts` decide por regex (`TECHNICAL_MARKERS`).
**O que é:** a correção de fundo é a edge logar o detalhe e devolver só um código estável, e os services lançarem um
`ApiError { status, code }` tipado (como já fazem `DailyLimitError`/`NeedsUpgradeError`), com o `parseError` decidindo
pelo código. Uma regra de lint contra `err.message` dentro de `Alert.alert`/`showAlert` evita a próxima tela vazar.
**Gravidade:** baixa (o hotfix já cobre as telas). **Esforço:** horas.

## [FEITO 2026-12-03] Lembretes de push (água, proteína, sequência, treino) não chegam: gateway responde 401
**Origem:** visto em 2026-11-10, no hotfix 1.28.3 (investigando por que o alerta de IA nunca rodou).
**Onde:** `supabase/config.toml` + jobs `nutrion-*` de `20261001000000_agenda_crons_de_push.sql`.
**O que é:** os `nutrion-*` mandam só o `X-Cron-Secret` (do Vault), sem `Authorization`. As functions
`cron-water-reminder`, `cron-protein-reminder`, `cron-streak-warning`, `cron-streak-celebrations` e
`cron-daily-workout-check` não têm `verify_jwt = false` no `config.toml` (só a de inatividade tem), então o gateway
responde `401 UNAUTHORIZED_NO_AUTH_HEADER` antes da function. Prova: o mesmo formato chamando o `cron-ai-quota-alert`
deu 401, e o `push_history` dos últimos 7 dias só tem `inactivity_reminder`. O pg_cron marca "succeeded" porque só
enfileira a requisição. Os `cron-*` manuais (que tinham Authorization) estavam com JSON quebrado e foram removidos no
1.28.3. **Correção:** `verify_jwt = false` nas 5 no `config.toml` + redeploy delas. **Decisão de produto antes:**
liga lembretes que os usuários nunca receberam (teto de 3 pushes/dia do `pushAi` continua valendo).
Também: `cron-inactivity-reminders` e `inactivity-reminders-daily` chamam a mesma function às 12:00; uma das chamadas
deu 403 em 2026-11-10 — conferir e deixar uma só.
**Gravidade:** alta (feature de engajamento parada). **Esforço:** minutos + teste.

## [FEITO 2026-12-03] Envio de e-mail por Gmail SMTP duplicado em duas functions
**Origem:** hotfix 1.28.2 (2026-11-10).
**Onde:** `supabase/functions/coach-send-credentials/index.ts` e `supabase/functions/cron-ai-quota-alert/index.ts`.
**O que é:** as duas montam o `SMTPClient` do denomailer com a mesma conexão e o mesmo cuidado com `close()`. Extrair
um `_shared/mailer.ts` (`sendGmail({ to, subject, content, html? })`) e usar nas duas; exige redeploy das duas.
**Gravidade:** baixa. **Esforço:** minutos.
