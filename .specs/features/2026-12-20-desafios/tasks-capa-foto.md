# Tarefas — Desafios, Fase 2 (recorte): capa por foto

- **Spec de origem:** `.specs/features/2026-12-20-desafios/spec.md`
- **Escopo deste plano:** só a capa por foto. DS-21 (capa por foto na criação e nos Ajustes); a compressão WebP no aparelho no que vale para a capa (DS-20/DS-21: 1280 × 720, qualidade 0,75, segunda tentativa com 0,55 acima de 300 KB, bucket só `image/webp` até 500 KB); DS-22 (pré-filtro de nudez com IA antes de publicar a capa; se a IA falhar, publica); DS-29 (job diário que apaga do storage o prefixo do desafio encerrado e volta a capa para uma pronta; excluir desafio apaga na hora).
- **Fora deste plano:** foto no lançamento (DS-20 do lado do lançamento, "Foto obrigatória"), denúncia (DS-23), ocultação (DS-24, inclusive `cover_hidden_at`), revisão (DS-25), bloqueio (DS-26), fila do painel (DS-27), selo de denúncias (DS-28).
- **Data:** 2026-12-22
- **Branch:** `feature/desafios-capa-foto` (a Fase 1 inteira já está em produção: migrations `20261220140000`, `20261220150000` e `20261221120000` aplicadas, OTA publicado).
- **Referência visual:** `.specs/features/2026-12-20-desafios/assets/poc.html`, seção 2 ("Criar: capa"): linha com as 3 capas prontas e o chip **"Foto"** (ícone de imagem); o texto da seção diz "Capa (3 prontas ou foto da galeria, que passa pelo filtro de IA)". O selo **"Verificando foto…"** com spinner aparece na seção 7a e vale para a capa.
- Ids continuam a numeração do `tasks.md` da Fase 1 (T01–T18), para não confundir.

## Ondas

| Onda | Tarefas |
|---|---|
| 1 | T19 — Banco: bucket `challenge-media`, capa por foto e RPCs da limpeza · T20 — Edge function do pré-filtro de nudez (`challenge-photo-check`) · T21 — App: regras da imagem da capa e exibição da capa por foto |
| 2 | T22 — Limpeza das fotos: job diário, excluir desafio e exclusão de conta · T23 — Capa por foto na criação e nos Ajustes |

## Cobertura dos critérios (recorte)

| Critério | Tarefas |
|---|---|
| DS-21 Capa por foto (criação e Ajustes, 16:9, 1280 × 720, capas prontas continuam) | T19 (bucket, policies, `set_challenge_cover`, `cover_path` nas RPCs), T21 (regras puras, exibição por URL assinada), T23 (escolher, recortar, comprimir, enviar) |
| Compressão WebP (qualidade 0,75; 0,55 acima de 300 KB; bucket só `image/webp` até 500 KB; sem EXIF) | T19 (limites do bucket), T21 (parâmetros em função pura com teste), T23 (aplica com `expo-image-manipulator`) |
| DS-22 Pré-filtro de nudez (1 chamada por foto; reprovada não publica; falha da IA publica) | T20 (edge function + regra pura), T21 (`deveBloquearFoto`), T23 (fluxo "Verificando foto…" e mensagem) |
| DS-29 Limpeza no fim do desafio (03:15 UTC, API do Storage, lotes, idempotente) | T19 (coluna `media_purged_at`, RPCs só do service_role, agendamento pg_cron), T22 (rotina de apagar prefixo, edge `cron-challenge-media-cleanup`) |
| DS-11 Excluir desafio apaga as fotos do storage na hora | T22 (edge `challenge-delete` + serviço do app) |
| DS-18 Exclusão de conta apaga as capas dos desafios dela | T22 (`delete-my-account` usa a mesma rotina) |

## Regras que valem para todas as tarefas

- App Expo SDK 54 / RN 0.81 + expo-router 6 + NativeWind + TanStack Query + Supabase. **O app não roda no navegador**: todas as tarefas têm Visual = não; o implementador termina como `finalizado` e o teste de tela é feito depois pelo chat principal no Simulador iOS / emulador Android. Mantenha os textos de tela exatamente como estão aqui e ponha `testID` nos elementos-chave.
- **Sai por OTA para quem tem a 1.6.0:** nenhuma dependência npm nova, nenhum módulo nativo, nada de `app.config.ts`. Já instalados e usáveis: `expo-image-picker` (~17.0.11), `expo-image-manipulator` (~14.0.8, salva `SaveFormat.WEBP` no iOS e no Android), `expo-file-system` (`expo-file-system/legacy`), `expo-linear-gradient`, `react-native-svg`, `lucide-react-native`. Não há `expo-image`: imagem remota com o `Image` do React Native.
- **Regra de negócio em função pura com teste vitest, TDD (teste vermelho primeiro).** O vitest só pega `src/lib/**/*.test.ts`, `supabase/functions/**/*.test.ts` e `scripts/lib`. Edge function: lógica pura em módulo `.ts` **sem import Deno/URL** (padrão `supabase/functions/cron-ai-quota-alert/alertRule.ts` + `alertRule.test.ts`), e o `index.ts` só orquestra.
- Suíte: `npm test`. Qualidade: `npx tsc --noEmit` e `npx eslint <arquivos da tarefa>` (o warning `import/first` em teste com `vi.mock` é aceito).
- **Banco:** Supabase remoto e único (produção). Só migration **nova** (`20261222xxxxxx`), idempotente; **não editar** migrations já aplicadas. **Nunca** rodar `supabase db push`, `functions deploy`, nem alterar dados ou storage. Aplicar, fazer deploy e as chamadas reais à IA são do chat principal, com aprovação do dev. Testes SQL em `supabase/tests/*.test.sql` no padrão do projeto, rodados depois pelo chat principal.
- **IA:** no máximo ~2 chamadas reais à Groq no teste inteiro, feitas pelo chat principal depois do deploy. Os implementadores testam com mocks e lógica pura.
- Tudo em pt-BR com acentuação (textos, comentários, mensagens). Commits Conventional Commits em pt-BR com scope `desafios` (ex.: `feat(desafios): capa por foto`).
- Falha mostrada ao usuário passa por `alert.showError(err)` (`useAlert` de `src/components/GlobalAlertProvider.tsx`); aviso que não é erro usa `alert.showAlert({ title, message })`. Códigos de erro dos Desafios são traduzidos em `src/lib/desafiosErro.ts` (o `friendlyError` chama `mensagemDesafio`).
- `Button` é `fullWidth` por padrão: em linha com dois botões, `fullWidth={false}`.

## Contrato (fixo para as 5 tarefas)

**Storage:** bucket `challenge-media`, **privado**, `file_size_limit = 512000` (500 KB), `allowed_mime_types = ['image/webp']`. Capa em `{challenge_id}/cover.webp` (caminho fixo; reenviar sobrescreve com `upsert: true`). Fotos de lançamento (`{challenge_id}/{user_id}/{entry_id}.webp`) são de outro plano, mas a limpeza (T22) já apaga o prefixo inteiro, com subpastas.

**Policies em `storage.objects` (T19):**
- `select`: membro `active` do desafio da pasta; capa (`{id}/cover.webp`) também para quem está `pending`; admin (`is_admin(auth.uid())`).
- `insert` / `update` / `delete`: só o organizador, só no nome exato `{id}/cover.webp`, só com o desafio não encerrado e `media_purged_at` nulo.

**Coluna nova:** `challenges.media_purged_at timestamptz` (nula até a limpeza).

**RPCs (T19):**

| RPC | Quem chama | Parâmetros | Devolve / efeito |
|---|---|---|---|
| `set_challenge_cover(p_challenge_id uuid, p_tem_foto boolean)` | app (organizador) | `true` depois do upload; `false` para voltar à capa pronta | `text`: o `cover_path` gravado (`'{id}/cover.webp'`) ou `null`. Erros: `desafio_nao_encontrado`, `desafio_sem_permissao` (via `_desafio_dono`), `desafio_encerrado` (encerrado ou `media_purged_at` preenchido), `desafio_capa_sem_arquivo` (`p_tem_foto = true` sem o objeto em `storage.objects`) |
| `challenge_detail(p_challenge_id)` | app | igual à Fase 1 | mesmo `jsonb` + **`cover_path`** (`text` ou `null`) |
| `my_challenges()` | app | igual à Fase 1 | mesmas colunas + **`cover_path text`** |
| `challenge_preview(p_code)` | app | — | **sem mudança** (quem ainda não pediu entrada vê só a capa pronta) |
| `challenge_media_pendentes(p_limit int default 20)` | só `service_role` | — | `table(challenge_id uuid)`: desafios com `ends_on < (now() at time zone timezone)::date` e `media_purged_at is null`, mais antigos primeiro |
| `challenge_media_marcar_limpo(p_challenge_id uuid)` | só `service_role` | — | `void`: lançamentos do desafio com `photo_path` não nulo → `photo_path = null`, `photo_status = 'none'`; `challenges.cover_path = null`; `media_purged_at = now()`. Idempotente |

**Edge functions:**

| Função | Tarefa | Chamada | Corpo | Resposta |
|---|---|---|---|---|
| `challenge-photo-check` | T20 | app, `supabase.functions.invoke` (JWT do usuário) | `{ image_base64: string, mime: 'image/webp' \| 'image/jpeg' }` | 200 `{ veredito: 'aprovada' \| 'reprovada' \| 'indefinido', motivo?: string }`; 401 sem login; 403 `desafios_indisponivel` se `desafios_liberado()` for falso; 400 `imagem_invalida` (sem imagem, mime fora da lista ou base64 > 1.000.000 caracteres). Falha, recusa ou tempo esgotado da IA **sempre** volta 200 com `indefinido` |
| `cron-challenge-media-cleanup` | T22 | pg_cron 03:15 UTC (job `nutrion-challenge-media-cleanup`, criado pela T19), header `X-Cron-Secret` | `{}` | 200 `{ ok: true, processados, limpos, falhas }`; 403 sem segredo |
| `challenge-delete` | T22 | app (JWT do organizador) | `{ challenge_id: string }` | 200 `{ ok: true }`; erro com corpo `{ error: '<código>' }`: `desafio_nao_encontrado` (404), `desafio_sem_permissao` (403), `desafio_midia_falhou` (500, as fotos não saíram e o desafio **não** é excluído) |

**Regra do app para o filtro (DS-22):** só `veredito === 'reprovada'` bloqueia. `aprovada`, `indefinido`, erro de rede, resposta fora do formato ou mais de 15 s sem resposta → publica.

**Formato enviado ao filtro:** constante `FORMATO_FILTRO` em `src/lib/desafioMidia.ts` (T21), padrão `'webp'` (manda a própria capa WebP já reduzida). Se o teste real do chat principal mostrar que o modelo de visão não aceita WebP, ele troca para `'jpeg'` e o app passa a mandar uma cópia JPEG gerada na mesma passada do manipulator (só para o filtro; o que sobe ao storage continua WebP). A T23 implementa os dois caminhos.

**Códigos de erro novos (texto exato):** `desafio_capa_sem_arquivo`, `desafio_midia_falhou`.

---

### T19 — Banco: bucket `challenge-media`, capa por foto e RPCs da limpeza
**Onda:** 1 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** Migration nova que cria o bucket privado de mídia dos desafios com as policies (organizador grava a capa, membros leem), a coluna `media_purged_at`, a RPC `set_challenge_cover`, devolve `cover_path` em `challenge_detail` e `my_challenges`, cria as duas RPCs da limpeza (só `service_role`) e agenda o job diário no pg_cron. Com teste SQL.
**Arquivos:** `supabase/migrations/20261222120000_desafios_capa_foto.sql`, `supabase/tests/desafios_capa_foto.test.sql`
**Da spec:**
- Modelo de dados, linha do Storage: "Storage `challenge-media` (privado) | 2 | `{challenge_id}/{user_id}/{entry_id}.webp`, `{challenge_id}/cover.webp`; bucket com `allowed_mime_types = ['image/webp']` e `file_size_limit` de 500 KB. Coluna `challenges.media_purged_at` (F2) marca a limpeza do fim (DS-29) | leitura por URL assinada para membro ativo (capa também para pendente) e admin; upload só no caminho do próprio usuário".
- "Tudo com RLS ligada; **escrita só por RPC security definer com `search_path` fixo**; leitura de quem não é membro ativo só pelo que as RPCs devolvem (nome, capa, organizador)."
- DS-21: "No passo 1 da criação e nos ajustes, a capa pode ser uma foto da galeria [...]. As capas prontas continuam disponíveis."
- DS-29: "Job diário (pg_cron 03:15 UTC → edge function `cron-challenge-media-cleanup` com `X-Cron-Secret`, padrão dos crons do projeto) pega os desafios com `ends_on` anterior a hoje (fuso do desafio) e `media_purged_at` nulo, apaga **pela API do Storage** (não por `delete` em `storage.objects`) todos os objetos do prefixo `{challenge_id}/` — fotos de lançamento e capa enviada —, zera `photo_path` (`photo_status = 'none'`) dos lançamentos e `cover_path` do desafio (volta para a capa pronta em `cover_preset`) e só então grava `media_purged_at`." "Idempotente: rodar de novo não faz nada; falha no meio deixa `media_purged_at` nulo e o próximo dia tira o resto. Processa em lotes para caber no tempo da edge function."
- Contrato deste arquivo: seções "Storage", "Policies", "Coluna nova" e "RPCs".
**Ler antes:**
- `supabase/migrations/20260523000000_profile_avatars.sql` (padrão de bucket com `insert ... on conflict (id) do update` e policies `drop policy if exists` + `create policy` em `storage.objects` com `storage.foldername(name)`).
- `supabase/migrations/20261220140000_desafios_fase1.sql`: tabela `challenges` (linhas ~125–160, `cover_path` e `cover_hidden_at` já existem), `challenge_entries` (linhas ~185–210, `photo_path` e `photo_status` já existem), `_challenge_estado` (~304), `_desafio_dono` (~385–410: dá `desafio_nao_encontrado`/`desafio_sem_permissao` e devolve a linha), `challenge_detail` (~1293–1351, versão atual: copiar inteira e acrescentar `'cover_path', v_c.cover_path`), e os `grant`/`revoke` do fim do arquivo (padrão de permissões).
- `supabase/migrations/20261221120000_desafios_ajustes_teste.sql` linhas ~185–256: versão **atual** de `my_challenges` (com `drop function if exists` antes, porque muda a tabela de retorno) e o `revoke ... from public, anon` / `grant ... to authenticated` logo depois. Acrescentar a coluna `cover_path text` sem mudar nada do resto.
- `supabase/migrations/20261108120000_agenda_alerta_ia.sql` (agendamento pg_cron com `X-Cron-Secret` lido do Vault, guarda `if not exists pg_cron/pg_net ... return`, `cron.unschedule` pelo nome antes de recriar, URL `https://lqmxspapqkwmvwsxkkeh.supabase.co/functions/v1/...`).
- `supabase/tests/desafios_fase1.test.sql` (cabeçalho e helpers `_t_u`, `_t_as`, `_t_set`/`_t_get`, `begin` + `rollback`, `NOTICE ... ALL PASS`): imitar a estrutura.
**Pronto quando:**
- Migration idempotente com: `alter table public.challenges add column if not exists media_purged_at timestamptz`; bucket `challenge-media` (`public = false`, `file_size_limit = 512000`, `allowed_mime_types = array['image/webp']`, com `on conflict do update`).
- Helpers `security definer`, `stable`, `set search_path = public`: `_challenge_media_pode_ler(p_name text) returns boolean` e `_challenge_media_pode_gravar_capa(p_name text) returns boolean`. Conferem com regex que a primeira pasta é um uuid antes de converter (nome malformado = `false`, nunca erro). Ler: membro `active` do desafio, ou `pending` quando `p_name = '{id}/cover.webp'`, ou `is_admin(auth.uid())`. Gravar: `p_name = '{id}/cover.webp'` exato, `owner_id = auth.uid()`, estado diferente de `encerrado` e `media_purged_at is null`.
- Policies `challenge_media_select`, `challenge_media_insert_capa`, `challenge_media_update_capa`, `challenge_media_delete_capa` em `storage.objects` (`to authenticated`, `bucket_id = 'challenge-media' and <helper>(name)`).
- `set_challenge_cover(p_challenge_id uuid, p_tem_foto boolean) returns text` conforme o contrato (usa `_desafio_dono`; recusa `desafio_encerrado` também quando `media_purged_at` não é nulo; com `true` exige o objeto `'{id}/cover.webp'` em `storage.objects` (só leitura) senão `desafio_capa_sem_arquivo`; grava e devolve o `cover_path`).
- `challenge_detail` (com `create or replace`) e `my_challenges` (com `drop function if exists` + `create` + os mesmos grants) devolvendo `cover_path`.
- `challenge_media_pendentes(p_limit int default 20)` e `challenge_media_marcar_limpo(p_challenge_id uuid)` conforme o contrato, com `revoke all ... from public, anon, authenticated` e `grant execute ... to service_role`.
- Agendamento `nutrion-challenge-media-cleanup` em `'15 3 * * *'` chamando `.../functions/v1/cron-challenge-media-cleanup` com `X-Cron-Secret` do Vault, `timeout_milliseconds := 60000`, no padrão do `20261108120000`.
- Grants de `set_challenge_cover` para `authenticated` (revoke de `public, anon`).
- `supabase/tests/desafios_capa_foto.test.sql` cobre: dono grava capa / membro não grava / pendente lê a capa e não lê outra pasta / não membro não lê nada / nome malformado não quebra a policy; `set_challenge_cover` (sem arquivo → `desafio_capa_sem_arquivo`; membro comum → `desafio_sem_permissao`; encerrado → `desafio_encerrado`; `false` zera); `challenge_detail` e `my_challenges` trazem `cover_path`; `challenge_media_pendentes` traz o encerrado e não traz o em andamento nem o já limpo; `challenge_media_marcar_limpo` zera `cover_path`, `photo_path`/`photo_status` e grava `media_purged_at`, e rodar de novo não muda nada; `authenticated` não consegue executar as duas RPCs da limpeza. Para simular o objeto, `insert` direto em `storage.objects` dentro da transação do teste (é teste com rollback; na produção nada apaga por SQL).
**Verificar:** `npm test` e `npx tsc --noEmit` continuam verdes (a tarefa não mexe em TS). O chat principal roda depois: `docker exec -i supabase_db_nutrion psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/desafios_capa_foto.test.sql` (saída `DESAFIOS_CAPA_FOTO: ALL PASS`).
**Notas:** não aplique a migration em nenhum banco. `update_challenge` **não muda**: a capa por foto vai só por `set_challenge_cover` (trocar `cover_preset` continua no `update_challenge`). Nada de `delete from storage.objects` na migration (a limpeza é pela API do Storage, na T22). `cover_hidden_at` e as policies de foto de lançamento ficam para outro plano. Se precisar mudar algo do contrato, atualize a seção "Contrato" deste arquivo e avise no relatório.

---

### T20 — Edge function do pré-filtro de nudez (`challenge-photo-check`)
**Onda:** 1 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** Edge function nova que recebe a capa já reduzida, faz **1** chamada ao modelo de visão do Groq (o mesmo do sanity check) perguntando se há nudez ou conteúdo sexual e devolve o veredito. Qualquer falha da IA vira `indefinido` (o app publica). Regra pura testada com vitest e mocks.
**Arquivos:** `supabase/functions/challenge-photo-check/index.ts`, `supabase/functions/challenge-photo-check/deno.json`, `supabase/functions/_shared/filtroNudez.ts`, `supabase/functions/_shared/filtroNudez.test.ts`, `supabase/config.toml`
**Da spec:**
- DS-22: "Antes de publicar uma foto (lançamento ou capa), uma edge function manda a imagem **já reduzida em WebP** (DS-20) à IA de visão já usada no sanity check (1 chamada por foto). Se o teste mostrar que a API de visão não aceita WebP, o app manda à função uma cópia JPEG reduzida gerada na mesma passada do manipulator (só para o filtro; o que sobe ao storage continua WebP). Reprovada → não publica e mostra 'Essa foto não pode ser publicada'. Falha/tempo esgotado da IA → publica (as denúncias cobrem). Teste com no máximo ~2 chamadas reais."
- Decisão D: "IA de visão em toda foto (lançamento e capa); se a IA falhar, publica mesmo assim."
- Fatos do código: "Visão: `chat-ai` já chama o Groq com [modelo de visão] (imagem por `image_url`) no sanity check."
- Contrato deste arquivo: linha `challenge-photo-check` e "Regra do app para o filtro".
**Ler antes:**
- `supabase/functions/chat-ai/index.ts`: linhas ~40–48 (`GROQ_API_KEY`, `VISION_MODEL = Deno.env.get('GROQ_VISION_MODEL') ?? 'qwen/qwen3.8-27b'`, `GROQ_URL`), ~165–185 (validação do token com `createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { headers: { Authorization } } })` + `auth.getUser()`), ~425–440 (formato `image_url` com `data:<mime>;base64,...`), ~491 (`response_format: { type: 'json_object' }`).
- `supabase/functions/_shared/groqRetry.ts`: `groqBody(payload, model)` (põe `reasoning_effort: 'none'` no qwen; use sempre) e `isModelGone`. **Não** use `groqFetchWithFailover` aqui: com modelo único ele tenta 3 vezes com backoff e estoura o tempo; faça um `fetch` só, com `AbortSignal.timeout(12000)`.
- `supabase/functions/cron-ai-quota-alert/alertRule.ts` + `alertRule.test.ts` (módulo puro sem import Deno testado no vitest) e `deno.json` (imports `std/` e `@supabase/supabase-js`).
- `supabase/config.toml` linhas ~34–60 (blocos `[functions.chat-ai] verify_jwt = false` com o comentário do ES256).
**Pronto quando:**
- `_shared/filtroNudez.ts` (puro, sem import Deno), com testes vermelhos primeiro: `MIMES_FILTRO = ['image/webp', 'image/jpeg']`; `MAX_BASE64 = 1_000_000`; `validarEntrada(body)` → `{ ok: true, base64, mime }` ou `{ ok: false }` (sem imagem, mime fora da lista, base64 grande demais); `montarMensagensFiltro(base64, mime)` (system curto + user com o texto e o `image_url`); `interpretarVeredito(conteudo: string | null)` → `'aprovada'` quando o JSON traz `nudez: false`, `'reprovada'` com `nudez: true`, `'indefinido'` para vazio, JSON inválido ou campo ausente (aceita resposta com cercas ```json ou texto antes do JSON); `vereditoDaResposta(status, corpoTexto)` → `indefinido` para qualquer status diferente de 200, com `motivo: 'formato_recusado'` quando o erro 400 do Groq fala de imagem/formato inválido, `'ia_falhou'` nos demais.
- `index.ts`: OPTIONS/POST e CORS como o `chat-ai`; 401 sem Bearer ou token inválido; chama `supabase.rpc('desafios_liberado')` com o cliente do usuário e devolve 403 `{ error: 'desafios_indisponivel' }` se for falso; 400 `{ error: 'imagem_invalida' }` quando `validarEntrada` recusa; 1 `fetch` ao Groq (`temperature: 0`, `max_tokens` pequeno, ~100, `response_format: json_object`, `groqBody`) com tempo limite de 12 s; sem `GROQ_API_KEY`, erro de rede, tempo esgotado ou status ≠ 200 → 200 `{ veredito: 'indefinido', motivo }`. Loga (`console.log`) veredito, modelo, tamanho da imagem e tempo, **nunca** a imagem.
- Comentário no topo do `index.ts` com um campo "WebP aceito pelo modelo de visão: a confirmar no teste real (chat principal)", para o chat principal preencher depois.
- `supabase/config.toml` ganha `[functions.challenge-photo-check]` com `verify_jwt = false` e o comentário (mesmo motivo do `chat-ai`: o token é validado na função).
- `npm test -- filtroNudez` verde; `npx tsc --noEmit` verde.
**Verificar:** `npm test -- filtroNudez`, `npx tsc --noEmit`. Depois do deploy, o chat principal faz no máximo 2 chamadas reais: (1) uma foto comum de treino em WebP (confere se o modelo aceita WebP e se o veredito é `aprovada`); (2) só se a 1ª der `formato_recusado`, a mesma foto em JPEG. Os casos 401/403/400 são testados chamando a função sem chegar à IA.
**Notas:**
- O prompt precisa deixar claro que **app de academia**: pessoa sem camisa, de top, sutiã esportivo, legging, sunga ou maiô em contexto de treino **não** é nudez. Reprovar só nudez explícita (genitais, seios femininos com mamilo à mostra, nádegas nuas) ou ato/conteúdo sexual. Resposta só JSON: `{"nudez": true|false}`.
- Não grave em `ai_usage_log` (a coluna `feature` tem check constraint e mudar exigiria migration desta onda, que é da T19).
- Não use cota de IA do usuário nem `getEntitlement`: o filtro vale para qualquer plano.
- Não faça deploy nem chamada real ao Groq.

---

### T21 — App: regras da imagem da capa e exibição da capa por foto
**Onda:** 1 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** Regras puras da capa (parâmetros de recorte 16:9 e compressão WebP, segunda tentativa, caminho no storage, decisão do filtro) com TDD, e a exibição da capa por foto: a `CapaDesafio` passa a aceitar uma foto, e a lista "Meus desafios" e a tela do desafio mostram a foto por URL assinada quando o desafio tem `cover_path`, caindo na capa pronta enquanto carrega ou se falhar.
**Arquivos:** `src/lib/desafioMidia.ts`, `src/lib/desafioMidia.test.ts`, `src/lib/desafiosErro.ts`, `src/lib/desafiosErro.test.ts`, `src/services/desafioMidia.ts`, `src/hooks/useCapaUrl.ts`, `src/components/desafios/CapaDesafio.tsx`, `src/components/desafios/CapaDesafioRemota.tsx`, `src/components/desafios/CardDesafio.tsx`, `app/desafio/[id]/index.tsx`, `src/types/desafios.ts`, `src/lib/queryKeys.ts`
**Da spec:**
- DS-21: "No passo 1 da criação e nos ajustes, a capa pode ser uma foto da galeria, recortada em 16:9 e convertida para WebP no aparelho em **1280 × 720 px**, qualidade 0,75 (mesma regra de 300 KB do DS-20). As capas prontas continuam disponíveis."
- DS-20 (regra que vale para a capa): "toda imagem é reduzida e convertida para WebP no aparelho antes do upload, com `expo-image-manipulator` (`SaveFormat.WEBP`) [...]; se passar de 300 KB, refaz com 0,55. Função pura de parâmetros em `src/lib/` (ao lado de `imageCompress.ts`, que segue igual para as outras telas). Metadados (EXIF/GPS) não sobem: a reexportação já os descarta." "o bucket recusa qualquer outro formato ou arquivo acima de 500 KB."
- Storage: "leitura por URL assinada para membro ativo (capa também para pendente) e admin".
- DS-22: "Reprovada → não publica [...]. Falha/tempo esgotado da IA → publica."
- Testes esperados: "Imagem: função de parâmetros (lado maior 1080 px / capa 1280 × 720, qualidade, segunda tentativa acima de 300 KB) com vitest".
- Contrato deste arquivo: "Storage", "Regra do app para o filtro", "Formato enviado ao filtro", "Códigos de erro novos", e `cover_path` em `challenge_detail`/`my_challenges`.
**Ler antes:**
- `src/lib/imageCompress.ts` (padrão de cascata de compressão com `manipulateAsync`; **não alterar**) e `src/lib/desafioCapas.ts` (`CAPAS`, `capaValida`, `rotuloCapa`).
- `src/components/desafios/CapaDesafio.tsx` (props `preset`, `nome`, `altura`, `raio`, `mostrarIcone`; fundo em SVG; nome com sombra; `memo`).
- `src/components/desafios/CardDesafio.tsx` linha ~77 e `app/desafio/[id]/index.tsx` linha ~191 (onde a capa é desenhada hoje).
- `src/types/desafios.ts` (`DesafioResumo`, `DesafioDetalhe`) e `src/lib/queryKeys.ts` linhas ~49–63 (chaves `desafio*`).
- `src/services/avatar.ts` (uso de `supabase.storage.from(...)`) e `src/hooks/useDesafioDetalhe.ts` (padrão de `useQuery` com `useAuth` e `queryKeys`).
- `src/lib/desafiosErro.ts` + `src/lib/desafiosErro.test.ts` (tabela `MENSAGENS` e como o teste confere os códigos).
**Pronto quando:**
- `src/lib/desafioMidia.ts` (puro, testes vermelhos primeiro): `BUCKET_MIDIA = 'challenge-media'`; `CAPA_LARGURA = 1280`, `CAPA_ALTURA = 720`, `CAPA_QUALIDADE = 0.75`, `QUALIDADE_SEGUNDA_TENTATIVA = 0.55`, `LIMITE_ALVO_BYTES = 300 * 1024`, `LIMITE_BUCKET_BYTES = 500 * 1024`; `caminhoCapa(challengeId)` → `'{id}/cover.webp'`; `recorte16x9(largura, altura)` → `{ originX, originY, width, height }` inteiros, centralizado, nunca maior que a imagem (foto em pé corta em cima e embaixo; panorâmica corta nas laterais; já 16:9 devolve a imagem inteira); `acoesCapa(largura, altura)` → a lista de ações do manipulator (`crop` do `recorte16x9` + `resize` para 1280 × 720; sem ampliar quando o recorte é menor que 1280 de largura: aí só o `crop`); `qualidadeDaTentativa(bytesDaPrimeira: number | null)` → `0.75` na primeira (`null`), `0.55` quando a primeira passou de 300 KB, `null` (não refazer) quando coube; `cabeNoBucket(bytes)`; `FORMATO_FILTRO: 'webp' | 'jpeg' = 'webp'`; `deveBloquearFoto(resposta: unknown)` → `true` só para `{ veredito: 'reprovada' }`.
- `desafiosErro.ts`: `desafio_capa_sem_arquivo` ("Capa" / "Não encontramos a foto enviada. Tente de novo.") e `desafio_midia_falhou` ("Fotos do desafio" / "Não deu para apagar as fotos do desafio agora. Tente de novo."), com o teste atualizado.
- `src/services/desafioMidia.ts`: `urlAssinada(path, segundos = 3600)` com `createSignedUrl` no bucket `challenge-media`. `src/hooks/useCapaUrl.ts`: `useCapaUrl(coverPath)` com `useQuery` em `queryKeys.desafioCapaUrl(path)` (chave nova), `enabled` só com caminho, `staleTime` de 50 min, sem retry agressivo.
- `CapaDesafio` ganha a prop opcional `fotoUri?: string | null`: com foto, desenha o `Image` (`resizeMode="cover"`, `absoluteFill`) por cima do fundo da capa pronta, esconde o troféu e põe um degradê escuro embaixo para o nome ficar legível; `onError` volta para a capa pronta. Sem foto, nada muda.
- `CapaDesafioRemota` (`coverPath` + mesmas props da `CapaDesafio`): usa `useCapaUrl` e passa `fotoUri`; sem caminho ou com erro, mostra a capa pronta.
- `src/types/desafios.ts`: `cover_path?: string | null` em `DesafioResumo` e `DesafioDetalhe`.
- `CardDesafio` e `app/desafio/[id]/index.tsx` usam `CapaDesafioRemota` com o `cover_path`. A tela "Entrar com código" (`app/desafio/entrar.tsx`) **não muda** (a prévia só tem a capa pronta).
- `npm test`, `npx tsc --noEmit` e `npx eslint` nos arquivos da tarefa limpos.
**Verificar:** `npm test -- desafioMidia desafiosErro`, `npx tsc --noEmit`, `npx eslint <arquivos da tarefa>`. Roteiro do chat principal (depois da T19 aplicada e da T23): desafio com foto na capa mostra a foto no card da lista e no topo do desafio; desafio sem foto continua igual; sem rede, a capa pronta aparece no lugar.
**Notas:** não mexa em `src/components/desafios/criar/PassoCapa.tsx`, `app/desafio/novo.tsx` nem `app/desafio/[id]/ajustes.tsx` (são da T23). `queryKeys.ts` e `src/types/desafios.ts` são só desta tarefa na onda 1. Não chame o manipulator aqui: o efeito colateral fica na T23; aqui só as regras e a exibição.

---

### T22 — Limpeza das fotos: job diário, excluir desafio e exclusão de conta
**Onda:** 2 · **Visual:** não · **Depende de:** T19 · **Status:** finalizado
**O quê:** Rotina única "apagar o prefixo do desafio" pela API do Storage (com subpastas, em lotes), usada por: (1) edge function `cron-challenge-media-cleanup`, chamada pelo pg_cron todo dia às 03:15 UTC, que limpa os desafios encerrados e marca `media_purged_at`; (2) edge function nova `challenge-delete`, que o app passa a chamar em "Excluir desafio" para apagar as fotos na hora e só depois excluir o desafio; (3) `delete-my-account`, que apaga os prefixos dos desafios que a pessoa organiza antes de excluir a conta.
**Arquivos:** `supabase/functions/_shared/challengeMedia.ts`, `supabase/functions/_shared/challengeMedia.test.ts`, `supabase/functions/cron-challenge-media-cleanup/index.ts`, `supabase/functions/cron-challenge-media-cleanup/deno.json`, `supabase/functions/challenge-delete/index.ts`, `supabase/functions/challenge-delete/deno.json`, `supabase/functions/delete-my-account/index.ts`, `supabase/config.toml`, `src/services/desafioAjustes.ts`
**Da spec:**
- DS-29: "Job diário (pg_cron 03:15 UTC → edge function `cron-challenge-media-cleanup` com `X-Cron-Secret`, padrão dos crons do projeto) pega os desafios com `ends_on` anterior a hoje (fuso do desafio) e `media_purged_at` nulo, apaga **pela API do Storage** (não por `delete` em `storage.objects`) todos os objetos do prefixo `{challenge_id}/` — fotos de lançamento e capa enviada —, zera `photo_path` (`photo_status = 'none'`) dos lançamentos e `cover_path` do desafio (volta para a capa pronta em `cover_preset`) e só então grava `media_purged_at`."
- "Idempotente: rodar de novo não faz nada; falha no meio deixa `media_purged_at` nulo e o próximo dia tira o resto. Processa em lotes para caber no tempo da edge function."
- "Excluir desafio (DS-11) e exclusão de conta (DS-18) usam a mesma rotina de apagar prefixo, na hora."
- "Verificável: depois do job, um desafio encerrado não tem nenhum objeto em `challenge-media/{challenge_id}/`, abre no histórico com capa pronta e lançamentos sem foto, com os mesmos pontos e ranking de antes."
- DS-11: "O organizador não sai do próprio desafio: pode **Excluir desafio** (confirmação dupla; apaga tudo, inclusive as fotos do storage a partir da Fase 2)."
- DS-18: "Na Fase 2, também as fotos dela no bucket e as capas dos desafios dela".
- Testes esperados: "Limpeza (DS-29): teste da edge function com desafio de `ends_on` no passado e fotos de teste — prefixo vazio, colunas zeradas, `media_purged_at` gravado; segunda execução não faz nada; desafio em andamento não é tocado."
- Contrato deste arquivo: linhas `cron-challenge-media-cleanup` e `challenge-delete`, RPCs `challenge_media_pendentes` e `challenge_media_marcar_limpo`, código `desafio_midia_falhou`.
**Ler antes:**

**Ajuste da onda 1 (achado da T19) — faz parte desta tarefa:** `challenge_media_pendentes` devolve os mais antigos primeiro; um desafio que falha sempre fica no topo do lote e, passando de 20, trava a fila. O job deve registrar a falha e seguir (ex.: contador/`media_purge_attempted_at` e ordenar por última tentativa, ou pular os que falharam nas últimas 24 h) — se precisar de SQL, numa migration NOVA 20261222130000+ (a 20261222120000 ainda não foi aplicada, mas é da T19: não edite). Teste da regra em função pura.
- `supabase/migrations/20261222120000_desafios_capa_foto.sql` (T19): assinatura e retorno de `challenge_media_pendentes` e `challenge_media_marcar_limpo`, nome do job do pg_cron e URL chamada.
- `supabase/functions/cron-ai-quota-alert/index.ts` (cron com `X-Cron-Secret`, CORS, `createClient` com service role e `persistSession: false`, helper `json`) e `alertRule.ts`/`alertRule.test.ts` (lógica pura sem import Deno testada no vitest).
- `supabase/functions/delete-my-account/index.ts` (validação do JWT com `supaAuth`, `supaService`, ordem dos passos antes do `auth.admin.deleteUser`).
- `supabase/migrations/20261220140000_desafios_fase1.sql` linhas ~923–933 (`delete_challenge` só checa o dono e apaga em cascata) e ~385–410 (`_desafio_dono`).
- `src/services/desafioAjustes.ts` (`excluirDesafio` hoje chama a RPC direto) e `src/services/workoutImport.ts` linhas ~40–58 (padrão de `supabase.functions.invoke` e de ler o corpo do erro via `error.context`).
- `src/lib/desafiosErro.ts` (o código `desafio_midia_falhou` já entra pela T21).
- `supabase/config.toml` linhas ~47–78 (blocos dos crons com `verify_jwt = false`).
**Pronto quando:**
- `_shared/challengeMedia.ts` (sem import Deno; recebe um "storage" mínimo por parâmetro, `{ list(prefixo, opcoes), remove(caminhos) }`, para testar com fake no vitest), testes vermelhos primeiro: `separarItens(prefixo, itens)` (item com `id` nulo é pasta; devolve caminhos completos de arquivos e de pastas); `emLotes(lista, 100)`; `apagarPrefixoDesafio(storage, challengeId)` que lista `{id}` recursivamente (paginando a `list` de 1000 em 1000), remove em lotes de 100 e devolve `{ apagados, erro? }` (erro de `list`/`remove` vira `erro`, sem lançar); `limparEncerrados({ listarPendentes, apagarPrefixo, marcarLimpo, limite, prazoMs })` que processa os pendentes um a um, só chama `marcarLimpo` quando o prefixo saiu sem erro, para quando o prazo acaba e devolve `{ processados, limpos, falhas }`. Testes cobrem: prefixo com capa e subpasta de usuário fica vazio; falha no `remove` não marca como limpo; segunda execução (nenhum pendente) não faz nada; desafio que não está na lista de pendentes (em andamento) nunca é tocado.
- `cron-challenge-media-cleanup/index.ts`: 403 sem `X-Cron-Secret` correto; usa `rpc('challenge_media_pendentes', { p_limit: 20 })`, `apagarPrefixoDesafio` com `storage.from('challenge-media')` e `rpc('challenge_media_marcar_limpo', ...)`; prazo de ~40 s; devolve o resumo.
- `challenge-delete/index.ts`: valida o JWT (como o `delete-my-account`); com o service role lê `owner_id` do desafio (inexistente → 404 `desafio_nao_encontrado`; não é o dono → 403 `desafio_sem_permissao`) **antes** de apagar qualquer coisa; apaga o prefixo; se der erro → 500 `desafio_midia_falhou` e não exclui; senão chama `rpc('delete_challenge', { p_challenge_id })` **com o cliente do usuário** (mantém as checagens do SQL) e devolve `{ ok: true }`.
- `delete-my-account/index.ts`: antes do `deleteUser`, para cada desafio com `owner_id` = a pessoa, chama `apagarPrefixoDesafio` (melhor esforço: erro só vai para o log e não impede excluir a conta).
- `supabase/config.toml`: `[functions.cron-challenge-media-cleanup]` e `[functions.challenge-delete]` com `verify_jwt = false` e comentário (cron sem usuário; `challenge-delete` pelo mesmo motivo do `chat-ai`, valida o token na função).
- `src/services/desafioAjustes.ts`: `excluirDesafio(id)` passa a chamar `supabase.functions.invoke('challenge-delete', { body: { challenge_id: id } })`; em erro, lê o `{ error }` do corpo e lança `new Error(codigo)` para o `desafiosErro` traduzir (sem código, lança o erro original). A assinatura não muda (o hook `useAjustesDesafio` e a tela continuam iguais).
- `npm test -- challengeMedia` verde; `npx tsc --noEmit` verde; `npx eslint src/services/desafioAjustes.ts` limpo.
**Verificar:** `npm test -- challengeMedia`, `npx tsc --noEmit`, `npx eslint src/services/desafioAjustes.ts`. Depois do deploy, o chat principal: com um desafio de teste encerrado e uma capa enviada, chama a função do cron com o `X-Cron-Secret` → `challenge-media/{id}/` vazio, `cover_path` nulo, `media_purged_at` gravado, mesmo ranking; chama de novo → `processados: 0`; desafio em andamento continua com a capa. No app (Ajustes, organizador): "Excluir desafio" com as 2 confirmações → o desafio some e a pasta dele no bucket fica vazia.
**Notas:** nunca `delete` em `storage.objects` (a spec exige a API do Storage, que apaga o arquivo de verdade). `media_purged_at` só é gravado depois de o prefixo sair inteiro. Fotos da pessoa em desafios de outros (`{cid}/{uid}/`) entram com a foto no lançamento, em outro plano: aqui só os desafios que ela organiza. Não mexa em `app/desafio/[id]/ajustes.tsx` nem em `src/hooks/useAjustesDesafio.ts` (a T23 está na mesma onda).

---

### T23 — Capa por foto na criação e nos Ajustes
**Onda:** 2 · **Visual:** não · **Depende de:** T19, T20, T21 · **Status:** finalizado
**O quê:** No passo 1 de "Novo desafio" e na seção "Desafio" dos Ajustes (organizador), além das 3 capas prontas, o chip **"Foto"** abre a galeria; a foto é recortada em 16:9, reduzida para 1280 × 720 em WebP (0,75; refaz com 0,55 acima de 300 KB), passa pelo pré-filtro ("Verificando foto…") e, se não for reprovada, vira a capa: na criação, sobe logo depois de criar o desafio; nos Ajustes, ao salvar. Escolher uma capa pronta depois de ter foto volta para a capa pronta e apaga a foto.
**Arquivos:** `src/services/desafioCapa.ts`, `src/hooks/useFotoCapa.ts`, `src/lib/desafioCapaEdicao.ts`, `src/lib/desafioCapaEdicao.test.ts`, `src/components/desafios/criar/PassoCapa.tsx`, `src/components/desafios/SeletorCapa.tsx`, `app/desafio/novo.tsx`, `app/desafio/[id]/ajustes.tsx`
**Da spec:**
- DS-21: "No passo 1 da criação e nos ajustes, a capa pode ser uma foto da galeria, recortada em 16:9 e convertida para WebP no aparelho em **1280 × 720 px**, qualidade 0,75 (mesma regra de 300 KB do DS-20). As capas prontas continuam disponíveis."
- DS-20 (vale para a capa): "toda imagem é reduzida e convertida para WebP no aparelho antes do upload, com `expo-image-manipulator` (`SaveFormat.WEBP`) [...] se passar de 300 KB, refaz com 0,55. [...] Metadados (EXIF/GPS) não sobem: a reexportação já os descarta." "Verificável: o objeto no storage tem `Content-Type image/webp` e, para uma foto típica de celular (12 MP), fica **≤ 300 KB**; o bucket recusa qualquer outro formato ou arquivo acima de 500 KB."
- DS-22: "Reprovada → não publica e mostra 'Essa foto não pode ser publicada'. Falha/tempo esgotado da IA → publica (as denúncias cobrem)." "Se o teste mostrar que a API de visão não aceita WebP, o app manda à função uma cópia JPEG reduzida gerada na mesma passada do manipulator (só para o filtro; o que sobe ao storage continua WebP)."
- DS-06, passo 1: "capa (3 capas prontas do app na Fase 1; foto na Fase 2), nome (3–40), descrição [...]".
- Regras: depois do início, ainda dá para mudar "nome, descrição, capa e estender o fim".
- POC: `assets/poc.html` seção 2 (chip "Foto" com ícone de imagem ao lado das 3 capas) e seção 7a (selo "Verificando foto…" com spinner).
- Contrato deste arquivo: "Storage", `set_challenge_cover`, `challenge-photo-check`, "Regra do app para o filtro", "Formato enviado ao filtro".
**Ler antes:**
- `src/lib/desafioMidia.ts` (T21): `caminhoCapa`, `acoesCapa`, `recorte16x9`, `qualidadeDaTentativa`, `cabeNoBucket`, `FORMATO_FILTRO`, `deveBloquearFoto`, `BUCKET_MIDIA`; `src/components/desafios/CapaDesafio.tsx` (prop `fotoUri`) e `CapaDesafioRemota.tsx` (`coverPath`); `src/hooks/useCapaUrl.ts` e a chave `queryKeys.desafioCapaUrl` (T21).
- `supabase/functions/challenge-photo-check/index.ts` (T20): corpo `{ image_base64, mime }`, resposta `{ veredito }` e o comentário do topo sobre WebP.
- `supabase/migrations/20261222120000_desafios_capa_foto.sql` (T19): `set_challenge_cover` e as policies (upload só em `{id}/cover.webp`, só do organizador, com `upsert`).
- `src/services/avatar.ts` (`manipulateAsync` + `readFileAsArrayBuffer` de `src/lib/uploadFile.ts` + `storage.upload(path, buffer, { contentType, upsert: true })`) e `src/lib/imageCompress.ts` (`MAX_INPUT_BYTES`, `ImageTooLargeError`, `FileSystem.getInfoAsync` para o tamanho; reaproveitar, sem alterar).
- `src/hooks/useImagePicker.ts` (permissão da galeria com alerta, `setPreparing(true)` antes de abrir o seletor, `exif: false`) e `src/components/AvatarPicker.tsx` linhas ~40–55 (`allowsEditing` + `aspect`).
- `src/components/desafios/criar/PassoCapa.tsx` (prévia grande de 124 px + linha das 3 miniaturas com borda `colors.accent` na escolhida; testIDs `desafio-capa-<preset>`) e `app/desafio/novo.tsx` (`enviar()` cria e faz `router.replace('/desafio/{id}/convite')`; `useCriarDesafio`).
- `app/desafio/[id]/ajustes.tsx` linhas ~315–350 (seção "Desafio" do organizador: prévia + miniaturas `ajustes-capa-<preset>`, mesma marcação do `PassoCapa`) e o fluxo de "Salvar" (`montarPayloadEdicao`, `a.salvar`); `src/lib/desafioAjustes.ts` (`montarPayloadEdicao`).
- `src/services/desafioPush.ts` (padrão de `supabase.functions.invoke`) e `src/components/GlobalAlertProvider.tsx` (`showAlert`, `showError`).
**Pronto quando:**
- `src/lib/desafioCapaEdicao.ts` (puro, testes vermelhos primeiro): `acaoCapaAoSalvar({ tinhaFoto, fotoNova, presetEscolhido })` → `'enviar'` (há foto nova), `'remover'` (tinha foto e escolheu uma capa pronta), `'nada'`; `temMudancaDeCapa(...)` para habilitar "Salvar" quando só a capa mudou.
- `src/services/desafioCapa.ts`: `prepararFotoCapa(uri, largura, altura)` → recusa original acima de `MAX_INPUT_BYTES` com `ImageTooLargeError`; aplica `acoesCapa` e salva WebP com 0,75; mede o tamanho (`getInfoAsync`); se `qualidadeDaTentativa` pedir, refaz com 0,55; se ainda não `cabeNoBucket`, lança erro com a mensagem "A foto ficou pesada demais. Tente outra."; devolve `{ uri, bytes, base64Filtro, mimeFiltro }` (com `FORMATO_FILTRO = 'webp'`, o base64 da própria WebP; com `'jpeg'`, uma cópia JPEG 0,7 do mesmo recorte); `verificarFoto(base64, mime)` → chama `challenge-photo-check` com limite de 15 s e devolve a resposta ou `null` em qualquer falha (nunca lança); `enviarCapa(challengeId, uri)` → upload em `caminhoCapa(id)` com `contentType: 'image/webp'` e `upsert: true`, depois `rpc('set_challenge_cover', { p_challenge_id, p_tem_foto: true })`; `removerFotoCapa(challengeId)` → `rpc('set_challenge_cover', { ..., p_tem_foto: false })` e depois `storage.remove([caminho])` (melhor esforço).
- `src/hooks/useFotoCapa.ts`: `escolher()` pede permissão da galeria (alerta "Precisamos da permissão de galeria pra usar a foto na capa." se negar), abre `launchImageLibraryAsync` com `exif: false` e `allowsEditing` só no Android com `aspect: [16, 9]` (no iOS o recorte é sempre quadrado; o recorte 16:9 centralizado vem do `acoesCapa`); prepara; com `verificando = true` chama `verificarFoto`; se `deveBloquearFoto` → descarta e mostra `showAlert({ title: 'Foto não publicada', message: 'Essa foto não pode ser publicada' })`; senão guarda `{ uri }`. Expõe `{ foto, verificando, preparando, escolher, limpar }`.
- `src/components/desafios/SeletorCapa.tsx`: linha com as 3 miniaturas prontas + chip **"Foto"** (ícone `ImageIcon`/`Image` do lucide, testID `<prefixo>-capa-foto`), marcado quando a capa efetiva é foto; recebe valor + callbacks (controlado) e um prefixo de testID (`desafio` ou `ajustes`) para manter os testIDs atuais.
- `PassoCapa` usa o `SeletorCapa`; a prévia grande mostra a foto escolhida (`CapaDesafio` com `fotoUri`); enquanto verifica, selo "Verificando foto…" com `ActivityIndicator` sobre a prévia (testID `desafio-capa-verificando`); com foto, link "Remover foto" (`desafio-capa-remover-foto`) que volta para a capa pronta escolhida antes. Props novas opcionais, sem quebrar o uso atual.
- `app/desafio/novo.tsx`: usa `useFotoCapa`; "Continuar"/"Criar" ficam desabilitados enquanto verifica; depois de `create_challenge` com sucesso, se há foto, chama `enviarCapa(id, foto.uri)`; se falhar, mostra `showAlert({ title: 'Capa', message: 'Não deu para enviar a foto da capa. Você pode trocar nos Ajustes.' })` e segue para o convite mesmo assim (o desafio já existe com a capa pronta); invalida `meusDesafios`.
- `app/desafio/[id]/ajustes.tsx` (organizador, desafio não encerrado): troca a linha de miniaturas pelo `SeletorCapa`; a prévia usa `CapaDesafioRemota` com `d.cover_path` (ou a foto nova local); ao "Salvar", aplica `acaoCapaAoSalvar` (`'enviar'` → `enviarCapa`; `'remover'` → `removerFotoCapa`) junto com o `update_challenge` de sempre; só a capa mudou também habilita "Salvar"; sucesso invalida `desafioDetalhe(id)`, `meusDesafios` e `desafioCapaUrl`; erro vai para `alert.showError`.
- `npm test`, `npx tsc --noEmit` e `npx eslint` nos arquivos da tarefa limpos.
**Verificar:** `npm test -- desafioCapaEdicao desafioMidia`, `npx tsc --noEmit`, `npx eslint <arquivos da tarefa>`. Roteiro do chat principal (Simulador iOS e um Android, depois de T19/T20/T22 aplicadas e publicadas, conta liberada): (1) Novo desafio → chip "Foto" → foto de 12 MP da galeria → aparece "Verificando foto…" → prévia com a foto em 16:9 → criar → convite; no Storage, `challenge-media/{id}/cover.webp` com `Content-Type image/webp` e ≤ 300 KB; o card da lista e o topo do desafio mostram a foto. (2) Ajustes → escolher a capa "violeta" → Salvar → volta para a capa pronta e o arquivo some do bucket. (3) Ajustes → "Foto" → outra foto → Salvar → a capa nova aparece. (4) Uma conta membro vê a foto; a conta com pedido pendente vê a foto no card "Aguardando aprovação". (5) Sem rede no momento de verificar: a foto é aceita (publica). Comparar com `assets/poc.html` seções 2 e 7a. A chamada real ao filtro conta no limite de ~2 do teste inteiro.
**Notas:** galeria só (sem câmera), como diz a DS-21. Não altere `src/lib/imageCompress.ts`, `src/lib/desafioMidia.ts` (T21, já pronto: só importe), `src/services/desafioAjustes.ts` nem `src/hooks/useAjustesDesafio.ts` (a T22, na mesma onda, mexe no serviço de excluir). O filtro roda na hora em que a foto é escolhida (antes de existir o desafio, na criação); o upload só acontece depois de criar/salvar. Se `FORMATO_FILTRO` estiver `'webp'` e o filtro voltar `indefinido` com `motivo: 'formato_recusado'`, a foto é publicada mesmo assim (regra da spec) e o chat principal troca a constante para `'jpeg'`.
