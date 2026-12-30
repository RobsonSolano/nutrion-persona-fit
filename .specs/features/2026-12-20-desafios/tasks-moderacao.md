# Tarefas — Desafios, Fase 2 (resto): moderação

- **Spec de origem:** `.specs/features/2026-12-20-desafios/spec.md`, seção "Fase 2 — Fotos e moderação (pré-requisito para liberar a todos)" (linhas 493–565: DS-23 a DS-28), mais "Decisões do dono (2026-12-19)" (moderação, linhas 25–29), "Modelo de dados" (linhas 88–90: `challenge_reports`, `user_blocks`, `desafios_bloqueados`), "RPCs" (linhas 101–103), DS-03 (selo), DS-18 (exclusão de conta) e "Testes esperados" (linhas 640–645).
- **Escopo deste plano:** DS-23 (denunciar com motivo; some na hora para quem denunciou), DS-24 (ocultação automática com 2 denúncias de pessoas diferentes até a revisão; pontos continuam), DS-25 (revisão pelo organizador: manter, remover foto, remover participante, banir; push ao organizador), DS-26 (bloquear usuário no app), DS-27 (o que o **banco** precisa dar ao painel: fila de moderação e ações `admin_*`, bloqueio só nos Desafios em `desafios_bloqueados`), DS-28 (selo da aba soma as denúncias), e a parte da Fase 2 do DS-18 (denúncias feitas e bloqueios saem com a conta).
- **Fora deste plano:** a tela do painel (repo separado `painel/`, feita à parte: aqui só as funções SQL `admin_*` e a policy de storage que ela usa); capa por foto, foto no lançamento, WebP, filtro de nudez e limpeza do fim (DS-20/21/22/29: já em produção); ligar a chave geral `desafios_liberado` (decisão manual do dev depois desta fase testada); fim da transição do DS-68; pendências de loja (App Store e Play: "conteúdo gerado pelo usuário", notas do revisor).
- **Data:** 2026-12-30
- **Branch:** `feature/desafios-moderacao`. Tudo até a Fase 1.6 está em **produção** atrás da flag (`desafios_liberado = false`, só a lista de liberados). Migrations aplicadas até `20261229170000` **não podem ser editadas**. O SQL deste plano vai em **três migrations novas**, uma por onda: `20261231120000_desafios_moderacao.sql` (T40), `20261231130000_desafios_moderacao_organizador.sql` (T44) e `20261231140000_desafios_moderacao_admin.sql` (T47). Nenhum agente aplica migration nem faz deploy de edge function.
- **App:** develop no app **1.7.0**; sai por OTA para essa versão depois que as lojas aprovarem. Nada de dependência nova nem módulo nativo novo.
- **Referência visual:** POC em `.specs/features/2026-12-20-desafios/assets/poc.html` (estilo e cores); prints do GymRats em `.specs/features/2026-12-20-desafios/assets/prints_gym_rats/`. Não há print específico de moderação: siga o estilo das telas vizinhas (detalhe do lançamento, Ajustes, Pedidos).
- Ids continuam a numeração dos planos anteriores (`tasks.md`: T01–T18; `tasks-capa-foto.md`: T19–T23; `tasks-lancamento-v2.md`: T24–T31; `tasks-detalhe-lancamento.md`: T32–T39).

## Ondas

| Onda | Tarefas |
|---|---|
| 1 | T40 — Banco: denúncia, ocultação automática, bloqueio no app e leituras que respeitam os dois · T41 — App: base da moderação (tipos, regras puras, erros, serviços, hooks, folha de denúncia e confirmação de bloqueio) · T42 — Push `challenge_content_reported` (edge function + app) |
| 2 | T43 — App: Denunciar e Bloquear no lançamento, conteúdo mascarado na lista e no detalhe · T44 — Banco: revisão pelo organizador, selo com denúncias e apagar foto removida · T45 — App: Bloquear no ranking, Denunciar capa e lista de pessoas bloqueadas |
| 3 | T46 — App: tela "Denúncias" do organizador · T47 — Banco: fila de moderação do painel e bloqueio só nos Desafios (`desafios_bloqueados`) |

## Cobertura dos critérios

| Critério | Tarefas |
|---|---|
| DS-23 Denunciar (lançamento de outra pessoa pelo menu "…" e capa; motivo obrigatório; outro com texto ≤ 200; foto e textos livres somem na hora para quem denunciou, "Você denunciou este conteúdo"; mesma pessoa não denuncia 2×) | T40 (`report_content`, máscara para quem denunciou, duplicada recusada), T41 (motivos, validação, folha "Denunciar"), T43 (menu do lançamento, máscara na lista e no detalhe), T45 (capa) |
| DS-24 Ocultação automática (2 pessoas diferentes; oculto para todos, "Conteúdo em revisão"; o autor vê aviso de revisão; pontos continuam; capa volta para a capa pronta) | T40 (contagem de denunciantes distintos, `hidden_at`/`cover_hidden_at`, leituras, storage, pontos intactos; lançamento em moderação não é editado nem apagado; capa com denúncia aberta ou oculta não é trocada nem removida pelo dono, para não destruir o que foi denunciado), T43 (textos e aviso do autor), T45 (capa em revisão; troca de capa travada nos Ajustes), T42 (push na ocultação) |
| DS-25 Revisão pelo organizador (push `challenge_content_reported` na ocultação; "Denúncias" no desafio com conteúdo, motivos e ações Manter / Remover foto / Remover participante / Banir; capa e denúncias contra o organizador só no painel) | T42 (push), T44 (`list_challenge_reports`, `resolve_report`, exclusões), T46 (tela e atalho) |
| DS-26 Bloquear usuário (menu do lançamento e linha do ranking; lançamentos somem das Atividades em todos os desafios; no ranking só nome e pontos, sem foto; lista com "Desbloquear") | T40 (`user_blocks`, RPCs, feed, detalhe, ranking, "Meus desafios"), T41 (serviço, hooks, confirmação), T43 (no lançamento), T45 (no ranking e lista de bloqueados) |
| DS-27 Painel: fila de moderação (itens com denúncia aberta, mais antigos primeiro; Restaurar, Remover foto, Banir do desafio, Bloquear usuário só de Desafios em `desafios_bloqueados`; bloqueado não cria nem entra, sai como `banned`; desbloquear; quem resolveu e quando; fotos por URL assinada; só admin) — **só o banco** | T47 (funções `admin_*`, tabela, gate de criar/entrar), T44 (policy de storage que deixa o admin apagar a foto), T40 (leitura de foto oculta pelo admin) |
| DS-28 Selo com denúncias (soma as denúncias aguardando revisão nos desafios que a pessoa organiza; pela letra da spec conta **denúncias**, não lançamentos) | T44 (`challenge_pending_badge`, `reports_open`), T41 (hook que atualiza o selo depois de resolver), T46 (atalho com contagem) |
| DS-18 (parte da Fase 2) Exclusão de conta leva as denúncias feitas e os bloqueios | T40 (`challenge_reports` e `user_blocks` em cascata), T47 (`desafios_bloqueados` em cascata) |
| Testes esperados (SQL): "2 denúncias de pessoas diferentes ocultam (mesma pessoa 2× não)"; "`desafios_bloqueados` impede criar/entrar" | T40, T47 |

## Regras que valem para todas as tarefas

- App Expo SDK 54 / RN 0.81 + expo-router 6 (typed routes: rota nova vai com `as Href`) + NativeWind + TanStack Query + Supabase (cliente **sem** tipos gerados de RPC: `supabase.rpc('nome', {...})` e cast do retorno). **O app não roda no navegador**: todas as tarefas têm Visual = não; o implementador termina como `finalizado` e o teste de tela é feito depois pelo chat principal no Simulador iOS com 3 contas. Mantenha os textos de tela exatamente como estão aqui e ponha os `testID` sugeridos.
- **Sai por OTA na 1.7.0:** nenhuma dependência npm nova, nenhum módulo nativo, nada em `app.config.ts`, `package.json` ou `app/_layout.tsx` (rotas novas entram sozinhas no Stack). Ícones: `lucide-react-native` (já instalado).
- **Regra de negócio em função pura com teste vitest, TDD (teste vermelho primeiro).** O vitest só pega `src/lib/**/*.test.ts` e `supabase/functions/**/*.test.ts`. Suíte: `npm test`. Qualidade: `npx tsc --noEmit` e `npx eslint <arquivos da tarefa>`.
- **Banco:** Supabase remoto e único (produção). Só as três migrations **novas** deste plano, idempotentes (`create or replace`, `add column if not exists`, `create table if not exists`, `drop policy if exists` + `create policy`, `create unique index if not exists`). **Nunca** rodar `supabase db push`, `supabase start`, `db reset`, `functions deploy`, nem mexer em dados ou storage de produção. Função que muda de corpo é **copiada inteira** da última migration que a definiu (cite no comentário: "corpo copiado da <migration>; só acrescenta …"). Testes SQL em `supabase/tests/*.test.sql` no padrão dos `desafios_*` (transação + `rollback`, `set local session_replication_role = replica`, helpers `_t_*`, `NOTICE '<NOME>: ALL PASS'`), rodados depois pelo chat principal com `docker exec -i supabase_db_nutrion psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/<arquivo>.test.sql`.
- **Compatibilidade com o app em produção (OTA da 1.6, sem esta fase):** nenhuma RPC existente muda de assinatura nem de colunas. `challenge_feed`, `challenge_feed_v2`, `challenge_leaderboard` e `my_challenges` mantêm as colunas (o teste `supabase/tests/desafios_detalhe_compat.test.sql` confere a assinatura exata); `challenge_detail` e `challenge_entry_detail` (jsonb) só **ganham** chaves. O feed com o campo de moderação é uma RPC **nova**, `challenge_feed_v3`.
- Tudo em pt-BR com acentuação (textos, comentários, mensagens de commit).
- Falha mostrada ao usuário passa por `alert.showError(err)` (`useAlert` de `src/components/GlobalAlertProvider.tsx`); aviso que não é erro usa `alert.showAlert({ title, message, type })`. Códigos de erro dos Desafios são traduzidos em `src/lib/desafiosErro.ts`.
- `Button` é `fullWidth` por padrão: em linha com dois botões, `fullWidth={false}`.
- Telas novas chamam `useGuardaDesafios()` (volta para a Home quando os Desafios não estão liberados), como as vizinhas.

## Contrato (fixo para as 8 tarefas)

### Modelo de dados

**T40 (`20261231120000_desafios_moderacao.sql`):**

- `alter type public.push_type add value if not exists 'challenge_content_reported';` (nenhum SQL desta migration usa o valor).
- `push_history_skip_reason_check` recriado (`drop constraint if exists` + `add constraint`) com **a lista inteira** da última versão (`20260524000000_push_v3_new_types.sql`, linhas 69–91: `no_token`, `opted_out`, `cooldown`, `rate_limit`, `quiet_hours`, `ai_failed`, `expo_failed`, `no_goal`, `goal_met`, `rest_day`, `not_enough_history`, `already_trained`, `streak_too_short`, `active_today`) **mais `'duplicate'`**, que a T42 grava quando o push de denúncia daquele lançamento já foi mandado. Antes de recriar, confira com `grep -rn skip_reason_check supabase/migrations` que nenhuma migration mais nova mudou a lista.
- `challenge_entries.hidden_at timestamptz` (nula = visível; preenchida na ocultação automática). Índice parcial `challenge_entries_hidden_idx on (challenge_id) where hidden_at is not null`. `challenges.cover_hidden_at` **já existe** (Fase 1, sem uso até aqui) e passa a valer para a capa.
- `photo_status` (já existe: `none`, `visible`, `hidden`, `removed`): esta fase usa só `removed` (foto removida pela moderação). A ocultação é por `hidden_at`, porque vale também para os textos e para lançamento sem foto. `hidden` fica sem uso.
- `challenge_reports`:

```sql
create table if not exists public.challenge_reports (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  target text not null check (target in ('entry', 'cover')),
  entry_id uuid references public.challenge_entries(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (reason in ('nudez', 'violencia', 'odio_assedio', 'spam', 'nao_e_atividade', 'outro')),
  details text check (details is null or char_length(details) between 1 and 200),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles(id) on delete set null,
  resolution text check (resolution is null or resolution in
    ('manter', 'remover_foto', 'remover_participante', 'banir', 'restaurar', 'bloquear')),
  check ((target = 'entry') = (entry_id is not null))
);
-- únicos: (entry_id, reporter_id) where target = 'entry'; (challenge_id, reporter_id) where target = 'cover'
-- índice: (challenge_id) where resolved_at is null
```
  RLS ligada e **nenhuma policy** (só RPC security definer lê e grava).
- `user_blocks (blocker_id uuid references profiles on delete cascade, blocked_id uuid references profiles on delete cascade, created_at timestamptz not null default now(), primary key (blocker_id, blocked_id), check (blocker_id <> blocked_id))`; índice em `blocked_id`. RLS ligada com policies de select, insert e delete só onde `blocker_id = auth.uid()` (como diz a spec); o app usa as RPCs.

**T47 (`20261231140000_desafios_moderacao_admin.sql`):** `desafios_bloqueados (user_id uuid primary key references profiles on delete cascade, motivo text check (motivo is null or char_length(motivo) <= 200), blocked_by uuid references profiles on delete set null, created_at timestamptz not null default now())`, RLS ligada e **nenhuma policy**.

### Quem vê o quê (regra única das leituras, T40)

`moderacao` de um lançamento para quem está olhando (`auth.uid()`), nesta ordem:
1. quem olha é o **autor** → `'em_revisao'` se `hidden_at is not null`, senão `null`;
2. quem olha **denunciou** esse lançamento (denúncia aberta ou já resolvida) → `'denunciado'` (some para sempre para essa pessoa, mesmo depois de "Manter");
3. `hidden_at is not null` → `'oculto'`;
4. senão `null`.

Com `moderacao` em `'denunciado'` ou `'oculto'` o conteúdo vai **mascarado**: `title = ''`, `photo_path = null`, `label` das atividades Outro = rótulo do catálogo (`'Outro'`) e, no detalhe, `photo_original_name = null`. Autor, atividades (sem o nome livre), tempos e **pontos continuam**. Lançamento cujo autor **eu bloqueei** some do feed e do detalhe (`desafio_nao_encontrado`); no ranking e no topo de "Meus desafios" a pessoa bloqueada aparece com `avatar_url = null`.

Capa: `cover_path` vem `null` (o app mostra a capa pronta de `cover_preset`) quando `cover_hidden_at is not null` **ou** quem olha denunciou a capa.

### Funções (SQL)

| Função | Tarefa | Quem chama | Contrato |
|---|---|---|---|
| `_challenge_moderacao(p_hidden_at timestamptz, p_author uuid, p_viewer uuid, p_denunciei boolean) returns text` | T40 | interna | A regra "Quem vê o quê". `immutable`. `revoke all` de `public, anon, authenticated` |
| `_challenge_bloqueei(p_user uuid) returns boolean` | T40 | interna | `exists (select 1 from user_blocks where blocker_id = auth.uid() and blocked_id = p_user)`. `revoke all` |
| `_challenge_denunciantes_abertos(p_target text, p_id uuid) returns int` | T40 | interna | `count(distinct reporter_id)` das denúncias com `resolved_at is null` do item (`p_id` = `entry_id` ou, na capa, `challenge_id`). `revoke all` |
| `_challenge_capa_em_moderacao(p_challenge_id uuid) returns boolean` | T40 | interna | `cover_hidden_at is not null` **ou** existe denúncia `target = 'cover'` aberta desse desafio. `revoke all` |
| `set_challenge_cover(p_challenge_id uuid, p_tem_foto boolean)` | T40 | app (Ajustes) | Igual (corpo copiado de `20261222120000`, linhas 126–160); logo depois da checagem de `desafio_encerrado`, `_challenge_capa_em_moderacao` → `capa_em_moderacao` (vale para trocar e para remover a foto) |
| `_challenge_media_pode_gravar_capa(p_name text)` | T40 | policies `challenge_media_insert_capa`, `_update_capa`, `_delete_capa` | Igual (corpo copiado de `20261222120000`, linhas 64–88) + `and not public._challenge_capa_em_moderacao(c.id)`: com denúncia aberta ou capa oculta, o dono não sobe, não sobrescreve e não apaga `{id}/cover.webp` (é a prova do que foi denunciado). As policies não mudam |
| `delete_challenge_entry(p_entry_id uuid)` | T40 | app | Igual (corpo copiado de `20261220140000_desafios_fase1.sql`, linhas 1641–1661); logo depois da checagem de prazo (`lancamento_prazo_apagar`), `hidden_at is not null or photo_status = 'removed'` → `lancamento_em_moderacao` (mesma condição do `pode_editar` e do `update_challenge_checkin`) |
| `report_content(p_target text, p_id uuid, p_reason text, p_details text default null) returns jsonb` | T40 | app (T41) | Regras abaixo; devolve `{ "ocultou": bool, "avisar_organizador": bool }` |
| `block_user(p_user_id uuid) returns void` | T40 | app | `null`, a própria pessoa ou perfil inexistente → `bloqueio_invalido`; já bloqueado = nada muda |
| `unblock_user(p_user_id uuid) returns void` | T40 | app | Idempotente |
| `list_blocked_users() returns table (user_id uuid, full_name text, avatar_url text, created_at timestamptz)` | T40 | app (T45) | Os que eu bloqueei, mais recentes primeiro |
| `challenge_feed_v3(p_challenge_id uuid, p_before timestamptz default null, p_before_id uuid default null, p_limit int default 30)` | T40 | app (T43) | **Novo.** Mesmas colunas, paginação e ordem do `challenge_feed_v2` + `moderacao text` no fim; sem os lançamentos de quem eu bloqueei; conteúdo mascarado pela regra |
| `challenge_feed_v2`, `challenge_feed` | T40 | app em produção | **Mesma assinatura e colunas.** Passam a **excluir** os lançamentos de quem eu bloqueei e os com `moderacao` em `'denunciado'`/`'oculto'` (o app antigo não sabe mostrar a máscara) |
| `challenge_entry_detail(p_entry_id uuid)` | T40 | app (T43) | Igual + chaves `moderacao`, `pode_denunciar` (`not is_mine` e eu ainda não denunciei), `foto_removida` (`photo_status = 'removed'`); conteúdo mascarado pela regra; autor bloqueado por mim → `desafio_nao_encontrado`; `pode_editar` passa a exigir também `hidden_at is null and photo_status <> 'removed'` |
| `challenge_leaderboard` | T40 | app | Mesma assinatura; `avatar_url = null` para quem eu bloqueei |
| `challenge_detail(p_challenge_id uuid)` | T40, depois T44 | app | T40: `cover_path` mascarado + chaves `capa_em_revisao` (`cover_hidden_at is not null`), `capa_denunciada_por_mim`, `pode_denunciar_capa` (`cover_path` gravado não nulo e `cover_hidden_at is null` e não sou o dono e não denunciei), `capa_em_moderacao` (só para o dono: `_challenge_capa_em_moderacao`; `false` para os demais). T44: + `reports_open` (abaixo) |
| `my_challenges()` | T40 | app | Mesmas colunas; `cover_path` mascarado; `top_members[].avatar_url = null` para quem eu bloqueei |
| `_challenge_media_pode_ler(p_name text)` | T40 | policy `challenge_media_select` | Admin lê tudo. Capa `{c}/cover.webp` com `cover_hidden_at` preenchido: só o dono do desafio (e o admin). Foto de lançamento cujo `photo_path = p_name` está com `hidden_at is not null` ou `photo_status = 'removed'`: só o autor e o dono do desafio (e o admin). O resto, como hoje |
| `update_challenge_checkin(p_entry_id uuid, p jsonb)` | T40 | app | Igual; logo depois da checagem de prazo (`lancamento_prazo_editar`), `hidden_at is not null or photo_status = 'removed'` → `lancamento_em_moderacao` |
| `_challenge_resolver_denuncias(p_target text, p_id uuid, p_resolution text) returns int` | T44 | interna (T44, T47) | Fecha as denúncias abertas do item: `resolved_at = now()`, `resolved_by = auth.uid()`, `resolution`. Devolve quantas fechou. `revoke all` |
| `list_challenge_reports(p_challenge_id uuid)` | T44 | app (T46) | Só o dono (`_desafio_dono`). Retorno abaixo |
| `resolve_report(p_entry_id uuid, p_action text) returns jsonb` | T44 | app (T46) | Regras abaixo; devolve `{ "acao": text, "foto_para_apagar": text | null }` |
| `challenge_pending_badge()` | T44 | app | Pedidos pendentes (como hoje) **+** denúncias abertas (`target = 'entry'`) nos desafios não encerrados que eu organizo, em lançamento de autor `active` que não sou eu. Conta **denúncias**, não lançamentos (letra do DS-28: "soma as denúncias aguardando revisão"): 1 lançamento com 3 denúncias abertas soma 3 |
| `_challenge_media_pode_apagar_moderacao(p_name text)` + policy `challenge_media_delete_moderacao` | T44 | storage (app T46, painel) | `delete` liberado para: admin (qualquer objeto do bucket com o formato de caminho válido); dono do desafio do 1º segmento quando existe lançamento desse desafio com `photo_path = p_name` e `photo_status = 'removed'` |
| `admin_moderation_queue()` | T47 | painel | Retorno abaixo; `_admin_assert()` |
| `admin_resolve_report(p_target text, p_id uuid, p_action text, p_motivo text default null) returns jsonb` | T47 | painel | Regras abaixo; devolve `{ "acao", "foto_para_apagar", "desafios_banidos" }` |
| `admin_block_user(p_user_id uuid, p_motivo text default null) returns jsonb` | T47 | painel | Grava em `desafios_bloqueados` e bane de todos os desafios em que é membro; devolve `{ "desafios_banidos": n }` |
| `admin_unblock_user(p_user_id uuid) returns void` | T47 | painel | Apaga a linha; os banimentos ficam (só o organizador desbane) |
| `admin_list_desafios_bloqueados()` | T47 | painel | `table (user_id, full_name, motivo, blocked_by, blocked_by_name, created_at)`, mais recentes primeiro |
| `_desafio_recusar_bloqueado(p_uid uuid)` + `_desafio_gate_entrada` e `request_join_challenge` | T47 | `create_challenge`, `request_join_challenge` | Quem está em `desafios_bloqueados` recebe `desafios_bloqueado`, logo depois da checagem de professor |

Todas as RPCs públicas: `security definer`, `set search_path = public`, `revoke all … from public, anon` e `grant execute … to authenticated` (as `admin_*` também, protegidas por `_admin_assert()`).

**`report_content` (T40), ordem das checagens:**
1. `p_target` fora de `('entry', 'cover')` → `denuncia_invalida`.
2. `p_reason` fora da lista → `denuncia_motivo_invalido`. `p_details`: `btrim`; vazio = `null`; mais de 200 → `denuncia_detalhe_invalido`; `p_reason = 'outro'` sem detalhe → `denuncia_detalhe_invalido`.
3. Item: `entry` → o lançamento existe, quem chama é membro `active` do desafio dele e o autor também está `active` (senão `desafio_nao_encontrado`), com a linha do lançamento travada (`for update`); `cover` → o desafio existe e quem chama é membro `active` (senão `desafio_nao_encontrado`), linha do desafio travada.
4. Autor do lançamento = quem chama, ou capa sem `cover_path` gravado, ou capa denunciada pelo próprio dono → `denuncia_invalida`.
5. Já existe denúncia dessa pessoa nesse item (aberta ou resolvida) → `denuncia_duplicada`.
6. Grava a denúncia. Se `_challenge_denunciantes_abertos(...) >= 2` e o item ainda não está oculto: `hidden_at = now()` (lançamento) ou `cover_hidden_at = now()` (capa) e `ocultou = true`.
7. `avisar_organizador = ocultou and target = 'entry' and autor <> dono do desafio` (capa e conteúdo do próprio organizador vão só para o painel).

**`list_challenge_reports` (T44), retorno** (`returns table`, mais antigos primeiro por `primeira_denuncia_at`): lançamentos do desafio com pelo menos 1 denúncia aberta, autor `active` e autor ≠ dono:

```
entry_id uuid, user_id uuid, full_name text, avatar_url text, title text, started_at timestamptz,
local_day date, total_minutes int, points_raw int,
photo_path text,            -- sem máscara; null quando photo_status <> 'visible'
oculto boolean,             -- hidden_at is not null
denunciantes int,           -- pessoas distintas com denúncia aberta
motivos jsonb,              -- [{"reason":"nudez","count":2}, ...] por count desc
detalhes jsonb,             -- ["texto", ...] dos details não nulos das abertas, mais novos primeiro, até 10
primeira_denuncia_at timestamptz,
activities jsonb            -- mesmo formato do challenge_feed_v2, sem máscara
```

**`resolve_report` (T44), ordem:**
1. `p_action` fora de `('manter', 'remover_foto', 'remover_participante', 'banir')` → `denuncia_acao_invalida`.
2. Lançamento inexistente → `desafio_nao_encontrado`; `_desafio_dono(challenge_id)` (membro que não é dono → `desafio_sem_permissao`; de fora → `desafio_nao_encontrado`). Linha travada.
3. Sem denúncia aberta, autor = dono ou autor não `active` → `denuncia_nao_encontrada`.
4. Efeito: **manter** → `hidden_at = null`; **remover_foto** → exige `photo_status = 'visible'` com `photo_path` (senão `denuncia_acao_invalida`), grava `photo_status = 'removed'` (o `photo_path` fica, para o app apagar o arquivo), `hidden_at = null`, e devolve `foto_para_apagar = photo_path`; **remover_participante** → autor vira `removed` (`decided_at`, `decided_by`), `hidden_at` fica; **banir** → autor vira `banned`, `hidden_at` fica.
5. `_challenge_resolver_denuncias('entry', p_entry_id, p_action)`.

**`admin_moderation_queue` (T47), retorno** (`returns table`, um item por lançamento ou capa com denúncia aberta, de qualquer desafio, mais antigos primeiro):

```
target text, item_id uuid (entry_id ou challenge_id), challenge_id uuid, challenge_name text, owner_id uuid,
author_id uuid, author_name text, author_avatar_url text,
photo_path text,   -- lançamento: photo_path se photo_status = 'visible'; capa: cover_path gravado
title text,        -- lançamento: title; capa: null
oculto boolean, denunciantes int, motivos jsonb, detalhes jsonb,
primeira_denuncia_at timestamptz, ultima_denuncia_at timestamptz,
autor_status text, -- status do autor em challenge_members daquele desafio
autor_bloqueado boolean  -- autor em desafios_bloqueados
```

**`admin_resolve_report` (T47):** `_admin_assert()` → `p_target` fora de `('entry','cover')` ou `p_action` fora de `('restaurar', 'remover_foto', 'banir', 'bloquear')` → `denuncia_acao_invalida` → item sem denúncia aberta → `denuncia_nao_encontrada`. Lançamento: **restaurar** → `hidden_at = null`; **remover_foto** → como no organizador (`photo_status = 'removed'`, `hidden_at = null`, devolve o caminho); **banir** → autor `banned` no desafio (autor dono → `denuncia_acao_invalida`); **bloquear** → `admin_block_user(autor, p_motivo)`, `hidden_at` fica. Capa: **restaurar** → `cover_hidden_at = null`; **remover_foto** → `cover_path = null`, `cover_hidden_at = null`, devolve `'{challenge_id}/cover.webp'`; **banir** → `denuncia_acao_invalida`; **bloquear** → bloqueia o dono, a capa segue oculta. Sempre fecha as denúncias abertas do item com `resolution = p_action` (quem resolveu e quando). O painel apaga o arquivo de `foto_para_apagar` pelo storage com a sessão do admin (policy da T44).

**`admin_block_user` (T47):** perfil inexistente → `bloqueio_invalido`; `insert … on conflict (user_id) do update set motivo, blocked_by, created_at`; motivo com `btrim`, vazio = `null`, cortado em 200; toda participação `role = 'member'` com `status in ('active', 'pending')` vira `banned` (`decided_at = now()`, `decided_by = auth.uid()`). Desafios que a pessoa **organiza** continuam (o dono não é banido); o resto do app segue normal.

### Códigos de erro novos (texto exato no SQL; mensagem na T41, em `src/lib/desafiosErro.ts`)

| Código | Título | Mensagem | Tarefa SQL |
|---|---|---|---|
| `denuncia_invalida` | Denúncia | Não é possível denunciar este conteúdo. | T40 |
| `denuncia_duplicada` | Denúncia | Você já denunciou este conteúdo. | T40 |
| `denuncia_motivo_invalido` | Denúncia | Escolha um motivo para a denúncia. | T40 |
| `denuncia_detalhe_invalido` | Denúncia | Conte o que aconteceu em até 200 caracteres. | T40 |
| `bloqueio_invalido` | Bloquear | Não é possível bloquear esta pessoa. | T40, T47 |
| `lancamento_em_moderacao` | Moderação | Este lançamento está em moderação e não pode ser editado nem removido. | T40 |
| `capa_em_moderacao` | Capa | A capa recebeu denúncias e não pode ser trocada até a revisão. | T40 |
| `denuncia_nao_encontrada` | Denúncias | Esta denúncia já foi resolvida. | T44, T47 |
| `denuncia_acao_invalida` | Denúncias | Essa ação não vale para este conteúdo. | T44, T47 |
| `desafios_bloqueado` | Desafios | Sua conta não pode criar nem entrar em desafios. | T47 |

### App (o que uma tarefa entrega e outra usa)

- **T41, `src/types/desafios.ts`:** `ModeracaoItem = 'em_revisao' | 'denunciado' | 'oculto'`; `MotivoDenuncia = 'nudez' | 'violencia' | 'odio_assedio' | 'spam' | 'nao_e_atividade' | 'outro'`; `AlvoDenuncia = 'entry' | 'cover'`; `ResultadoDenuncia = { ocultou: boolean; avisar_organizador: boolean }`; `UsuarioBloqueado = { user_id: string; full_name: string | null; avatar_url: string | null; created_at: string }`; `AcaoOrganizador = 'manter' | 'remover_foto' | 'remover_participante' | 'banir'`; `ResultadoResolucao = { acao: AcaoOrganizador; foto_para_apagar: string | null }`; `ContagemMotivo = { reason: MotivoDenuncia; count: number }`; `DenunciaOrganizador` (linha de `list_challenge_reports`, com `activities: AtividadeDoLancamento[]`, `motivos: ContagemMotivo[]`, `detalhes: string[]` e `photo_url?: string | null` preenchida no app). Campos novos opcionais: `LancamentoFeedV2.moderacao?: ModeracaoItem | null`; `DetalheLancamento.moderacao?`, `pode_denunciar?: boolean`, `foto_removida?: boolean`; `DesafioDetalhe.capa_em_revisao?`, `capa_denunciada_por_mim?`, `pode_denunciar_capa?`, `capa_em_moderacao?: boolean`, `reports_open?: number` (número de **denúncias** abertas, não de lançamentos).
- **T41, `src/lib/desafioModeracao.ts`:** `MOTIVOS_DENUNCIA` (`{ valor, rotulo }[]` na ordem: nudez "Nudez ou conteúdo sexual", violencia "Violência", odio_assedio "Ódio ou assédio", spam "Spam ou propaganda", nao_e_atividade "Foto que não é da atividade", outro "Outro"); `DETALHE_DENUNCIA_MAX = 200`; `validarDenuncia(motivo, detalhe)`; `rotuloMotivo(reason)`; `TEXTO_DENUNCIADO`, `TEXTO_OCULTO`, `TEXTO_EM_REVISAO_AUTOR`, `TEXTO_FOTO_REMOVIDA`; `textoModeracao(m)`; `conteudoMascarado(m)`; `opcoesMenuLancamento(d)`; `resumoMotivos(motivos)`; `textoDenunciantes(n)`; `ACOES_ORGANIZADOR`; `confirmacaoAcao(acao, nome)`.
- **T41, `src/lib/queryKeys.ts`:** `desafiosBloqueados: (userId: string) => ['desafios-bloqueados', userId] as const`, `desafioDenuncias: (id: string) => ['desafio-denuncias', id] as const`.
- **T41, `src/services/desafioModeracao.ts`:** `denunciar(alvo, id, motivo, detalhe): Promise<ResultadoDenuncia>`, `bloquearUsuario(userId)`, `desbloquearUsuario(userId)`, `listarBloqueados(): Promise<UsuarioBloqueado[]>`, `listarDenuncias(challengeId): Promise<DenunciaOrganizador[]>` (fotos assinadas), `resolverDenuncia(entryId, acao): Promise<ResultadoResolucao>` (já apaga do storage a foto de `foto_para_apagar`, em melhor esforço).
- **T41, `src/hooks/useModeracaoDesafio.ts`:** `useDenunciar(challengeId)`, `useBloquear()`, `useDesbloquear()`, `useBloqueados()`, `useDenunciasDesafio(challengeId)` (consulta sempre que há `challengeId`, com `retry: false`, como `usePedidosDesafio`: quem não é dono recebe o erro do servidor), `useResolverDenuncia(challengeId)`.
- **T41, componentes:** `src/components/desafios/moderacao/DenunciarModal.tsx` (`<DenunciarModal visible onClose alvo id challengeId photoPath? onDenunciado={(r) => …} />`) e `src/components/desafios/moderacao/ConfirmarBloqueio.tsx` (`<ConfirmarBloqueio visible onClose userId nome onBloqueado />`).
- **T42, `src/services/desafioPush.ts`:** `notificarConteudoDenunciado(challengeId: string, entryId: string): void` (dispara e esquece).
- **T43, `src/services/desafioDetalhe.ts`:** `listarFeedV2` passa a chamar `challenge_feed_v3` (mesmo nome de função no app).
- **T46, rota:** `app/desafio/[id]/denuncias.tsx` → `/desafio/${id}/denuncias` (o push da T42 já abre essa rota). **T45, rota:** `app/desafio/bloqueados.tsx` → `/desafio/bloqueados`.

---

### T40 — Banco: denúncia, ocultação automática, bloqueio no app e leituras que respeitam os dois
**Onda:** 1 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** Migration nova com as tabelas de denúncia e de bloqueio, a coluna de ocultação do lançamento, a RPC de denunciar (lançamento ou capa) com a ocultação automática na 2ª pessoa diferente, as RPCs de bloquear/desbloquear/listar, e todas as leituras dos Desafios (feed novo e antigos, detalhe do lançamento, ranking, detalhe do desafio, "Meus desafios" e a leitura de fotos no storage) respeitando denúncia, ocultação e bloqueio. Editar ou apagar o próprio lançamento passa a ser recusado enquanto ele está em moderação, e o dono não troca nem remove a foto da capa enquanto ela tem denúncia aberta ou está oculta (a foto denunciada é a prova que o painel revisa). O check de `push_history.skip_reason` ganha `'duplicate'` para a T42. Com teste SQL.
**Arquivos:** `supabase/migrations/20261231120000_desafios_moderacao.sql`, `supabase/tests/desafios_moderacao.test.sql`
**Da spec:**
- DS-23: "Em cada lançamento de outra pessoa (menu '…') e na capa: **Denunciar**, com motivo obrigatório (nudez ou conteúdo sexual, violência, ódio ou assédio, spam ou propaganda, foto que não é da atividade, outro com texto ≤ 200)." "QUANDO denuncia, ENTÃO a foto e os textos livres (título e nomes de Outro das atividades) daquele lançamento **somem na hora para quem denunciou** (vira 'Você denunciou este conteúdo'); a mesma pessoa não denuncia o mesmo item duas vezes."
- DS-24: "QUANDO um lançamento recebe denúncias de **2 pessoas diferentes**, ENTÃO a foto e os textos livres ficam ocultos para **todos** ('Conteúdo em revisão'), menos para o autor, que vê o aviso de que está em revisão. **Os pontos continuam contando.**" "Capa com 2 denúncias volta para a capa pronta padrão até a revisão."
- DS-26: "QUANDO bloqueia, ENTÃO os lançamentos da pessoa bloqueada somem das Atividades de quem bloqueou, em todos os desafios; no ranking ela continua aparecendo só com nome e pontos (sem foto)."
- Modelo de dados: "`challenge_reports` | 2 | `id`, `challenge_id`, `target` (`entry`, `cover`), `entry_id`, `reporter_id`, `reason` (enum), `details` (≤ 200), `created_at`, `resolved_at`, `resolved_by`, `resolution`; único (`entry_id`/`challenge_id`+`target`, `reporter_id`) | sem select direto; o denunciante vê as suas pela RPC; organizador e admin por RPC". "`user_blocks` | 2 | PK (`blocker_id`, `blocked_id`), `created_at` | select/insert/delete só do próprio `blocker_id`". "Tudo com RLS ligada; **escrita só por RPC security definer com `search_path` fixo**". "Tudo apaga em cascata a partir de `profiles`".
- DS-18: "Na Fase 2, também as fotos dela no bucket e as capas dos desafios dela, as denúncias feitas e os bloqueios."
- Decisões (2026-12-19): "denúncia com motivo (some na hora para quem denunciou); **2 denúncias de pessoas diferentes** ocultam para todos até revisão (os pontos continuam)".
- Testes esperados (SQL): "2 denúncias de pessoas diferentes ocultam (mesma pessoa 2× não)".
- DS-25: "**Remover foto** (apaga o arquivo; o lançamento e os pontos ficam)". DS-27: "Toda ação grava quem resolveu e quando; o item sai da fila."
- Contrato deste arquivo: "Modelo de dados" (T40, inclusive o check de `skip_reason`), "Quem vê o quê", as funções da T40 na tabela (inclusive `_challenge_capa_em_moderacao`, `set_challenge_cover`, `_challenge_media_pode_gravar_capa` e `delete_challenge_entry`), "`report_content` (T40), ordem das checagens" e os códigos de erro da T40 (`lancamento_em_moderacao` e `capa_em_moderacao` inclusive).
**Ler antes:**
- `supabase/migrations/20261222150000_desafios_lancamento_v2_compat.sql`: `challenge_feed` (linhas 74–114) e `challenge_feed_v2` (119–169) — copiar os dois corpos, e o `challenge_feed_v2` é a base do `challenge_feed_v3`; `_challenge_ranking` (199–265, não muda: a máscara de avatar fica no `challenge_leaderboard`).
- `supabase/migrations/20261223120000_desafios_detalhe_lancamento.sql`: `challenge_entry_detail` (170–250) — corpo a copiar; `_challenge_lancamento_editavel` (40).
- `supabase/migrations/20261223130000_desafios_editar_lancamento.sql`: `update_challenge_checkin` (321–439) — corpo a copiar; a checagem nova entra logo depois do `if not public._challenge_lancamento_editavel(...)`; grants em 444–452.
- `supabase/migrations/20261222120000_desafios_capa_foto.sql`: `_challenge_media_pode_ler` (35–62, a trocar), `_challenge_media_pode_gravar_capa` (64–88, corpo a copiar + a condição de moderação) e seus grants (90–97), policies de capa (102–124: usam `_challenge_media_pode_gravar_capa` para insert, update e delete; não mudam), `set_challenge_cover` (126–163, corpo a copiar + `capa_em_moderacao`), `challenge_detail` (169–228) e `my_challenges` (233–295) — corpos a copiar; `challenge_media_marcar_limpo` (316–331: a limpeza do fim zera `photo_status` para `none`, inclusive o `removed`; está certo).
- `supabase/migrations/20261220140000_desafios_fase1.sql`: `cover_hidden_at` (linha 140), `photo_status` (202), `is_challenge_member` (250), `_desafio_uid` (317), `_desafio_exigir_membro` (412), `delete_challenge_entry` (1641–1661, corpo a copiar: a checagem nova entra logo depois do `lancamento_prazo_apagar`; nenhuma migration posterior redefiniu essa função), `challenge_leaderboard` (1799–1812, a copiar), padrão de grants (1406–1446 e 1825–1833); linhas 10 e 66–67 (como o `push_type` ganha valor).
- `supabase/migrations/20260524000000_push_v3_new_types.sql` (linhas 60–91): a última versão de `push_history_skip_reason_check`, a recriar com a lista inteira + `'duplicate'`; `supabase/migrations/20260521000000_push_preferences.sql` (linha 62 em diante: colunas de `push_history`, para o teste inserir uma linha `skipped`/`duplicate`).
- `src/services/desafioCapa.ts` (linhas 100–126, só leitura): `enviarCapa` sobe o arquivo **antes** de chamar `set_challenge_cover`, e `removerFotoCapa` chama a RPC e depois apaga o arquivo; por isso a trava fica nas duas pontas (policy de storage e RPC).
- `supabase/tests/desafios_detalhe_lancamento.test.sql` (helpers 24–70: `_t_u`, `_t_c`, `_t_e`, `_t_path`, `_t_as`, `_t_hora`, `_t_rls`, `_t_apaga`, e o `set local storage.allow_delete_query`) e `supabase/tests/desafios_editar_lancamento.test.sql` (helpers 24–190: `_t_err`, `_t_add`, `_t_mk`, `_t_upderr`) — copiar o padrão de criar desafio, membros e lançamentos com prefixo de id próprio (ex.: `de5af40e-…`).
- `supabase/tests/desafios_detalhe_compat.test.sql` (linhas 160–205): a checagem de assinatura exata que **tem de continuar passando**.
**Pronto quando:**
- Denúncia: 1 denúncia de A num lançamento de C → `{ocultou: false, avisar_organizador: false}`; no `challenge_feed_v3` de A o item vem com `moderacao = 'denunciado'`, `title = ''`, `photo_path = null` e o Outro com `label = 'Outro'`; para B (não denunciou) vem normal; A denunciar de novo → `denuncia_duplicada` (mesma pessoa 2× não oculta).
- 2ª denúncia, de B → `{ocultou: true, avisar_organizador: true}` (autor ≠ dono); `hidden_at` preenchido; para D (terceiro membro) `moderacao = 'oculto'` mascarado; para o autor C `moderacao = 'em_revisao'` com título e foto; **`points_raw`, o ranking (`challenge_leaderboard`) e o `points_counted` do dia não mudam**. Lançamento do próprio dono com 2 denúncias → oculta, mas `avisar_organizador = false`.
- Recusas na ordem do contrato: alvo inválido, motivo inválido, `outro` sem texto, texto com 201 caracteres, não membro/pendente/removido (`desafio_nao_encontrado`), denunciar o próprio lançamento e a capa sendo o dono (`denuncia_invalida`); nada é gravado nesses casos.
- Capa: 2 denúncias de membros diferentes → `cover_hidden_at` preenchido; `challenge_detail` e `my_challenges` devolvem `cover_path = null` para todos (inclusive o dono) e `capa_em_revisao = true`; quem denunciou a capa vê `cover_path = null` já com 1 denúncia e `capa_denunciada_por_mim = true`, `pode_denunciar_capa = false`; capa sem foto → `denuncia_invalida`.
- `challenge_entry_detail`: mesmas máscaras e `moderacao` do feed; `pode_denunciar` = `true` para outro membro que não denunciou, `false` para o autor e para quem já denunciou; `foto_removida` reflete `photo_status = 'removed'`; `pode_editar = false` com `hidden_at` preenchido ou foto removida; autor bloqueado por quem chama → `desafio_nao_encontrado`.
- `challenge_feed_v2` e `challenge_feed` (app antigo): mesmas colunas de antes (o teste `desafios_detalhe_compat.test.sql` segue passando), sem os itens denunciados por quem chama, sem os ocultos (para quem não é o autor) e sem os de quem chama bloqueou.
- Bloqueio: `block_user` em si mesmo, em `null` ou em id inexistente → `bloqueio_invalido`; repetir não falha; depois do bloqueio, os lançamentos do bloqueado somem dos três feeds de quem bloqueou em **todos** os desafios, e só dele; no `challenge_leaderboard` e no `top_members` de `my_challenges` o bloqueado aparece com nome, pontos e `avatar_url = null`; `unblock_user` volta tudo; `list_blocked_users` lista só os meus. Via RLS (`_t_rls`), insert direto em `user_blocks` com `blocker_id` de outra pessoa é recusado e em `challenge_reports` qualquer select/insert direto é recusado.
- Storage (`_t_rls` com `select` em `storage.objects`): foto de lançamento oculto lida pelo autor e pelo dono, não por outro membro; foto com `photo_status = 'removed'` idem; capa com `cover_hidden_at` lida só pelo dono; admin lê tudo; foto normal continua lida por qualquer membro ativo.
- `update_challenge_checkin` em lançamento oculto ou com foto removida → `lancamento_em_moderacao` sem alterar nada; sem moderação, continua editando como antes.
- `delete_challenge_entry` pelo autor, dentro das 24 h, em lançamento oculto ou com foto removida → `lancamento_em_moderacao`; o lançamento e as denúncias dele continuam no banco; sem moderação, apaga como antes (e o prazo de 24 h continua valendo primeiro).
- Capa travada: com 1 denúncia de capa aberta (ainda não oculta) e com a capa oculta, o dono recebe `capa_em_moderacao` em `set_challenge_cover(id, true)` e em `set_challenge_cover(id, false)`, e o `insert`, o `update` e o `delete` de `{id}/cover.webp` em `storage.objects` são recusados pela RLS (`_t_rls`); `challenge_detail.capa_em_moderacao` = `true` para o dono e `false` para os membros; depois que as denúncias são fechadas e `cover_hidden_at` volta a `null` (simule com `update` direto no teste), trocar e remover voltam a funcionar. Sem denúncia, o fluxo da capa segue igual (`desafios_capa_foto.test.sql` passa).
- `push_history` aceita `skip_reason = 'duplicate'` (insert de uma linha `status = 'skipped'` no teste) e continua aceitando os motivos antigos (ex.: `opted_out`); motivo desconhecido continua recusado.
- Exclusão de conta: apagar o `profiles` de quem denunciou e de quem bloqueou leva as linhas de `challenge_reports` e `user_blocks` (cascata).
- `enum push_type` tem `challenge_content_reported`. Migration idempotente (rodar duas vezes não falha); `NOTICE 'DESAFIOS_MODERACAO: ALL PASS'`.
**Verificar:** chat principal, depois de aplicar as migrations no banco local: `docker exec -i supabase_db_nutrion psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/desafios_moderacao.test.sql`; e os antigos `desafios_detalhe_compat.test.sql`, `desafios_detalhe_lancamento.test.sql`, `desafios_editar_lancamento.test.sql`, `desafios_capa_foto.test.sql` e `desafios_lancamento_v2_compat.test.sql` continuam passando.
**Notas:**
- **Não mude assinatura nem colunas** de `challenge_feed`, `challenge_feed_v2`, `challenge_leaderboard` e `my_challenges` (o app em produção depende delas; `create or replace` com o mesmo `returns table`). O campo `moderacao` só existe no `challenge_feed_v3` (função nova, sem sobrecarga de nome).
- `alter type … add value` não pode ser usado na mesma transação em que é criado: nenhum SQL desta migration usa `'challenge_content_reported'`.
- Contagem de denunciantes com o item travado (`select … for update` no lançamento ou no desafio) para duas denúncias simultâneas não deixarem de ocultar.
- A máscara usa as funções internas para não repetir a regra em cinco lugares; o `exists` de "denunciei" por lançamento entra num `left join lateral` ou subconsulta correlata com o índice único `(entry_id, reporter_id)`.
- A leitura de foto oculta continua para o **dono do desafio** porque é ele quem revisa (T46); quem denunciou ainda poderia abrir uma URL assinada em cache: o app esquece a URL (T41), o servidor não precisa tratar.
- O índice `challenge_entries_photo_path_idx` (migration 20261223120000) já serve à busca por `photo_path` na policy.
- **Decidido neste plano (apagar lançamento):** `delete_challenge_entry` recusa com a **mesma condição** do `pode_editar` (`hidden_at` preenchido ou `photo_status = 'removed'`). Motivo: o app já esconde Editar e Remover juntos quando `pode_editar = false`; apagar um lançamento oculto levaria as denúncias em cascata e tiraria o item da fila sem revisão; e foto removida é resultado de moderação ("o lançamento e os pontos ficam"). O arquivo da foto de um lançamento oculto já não pode ser apagado direto pelo autor: `_challenge_media_pode_apagar_lancamento` (versão atual em `20261223120000`, linha 255) recusa qualquer arquivo que um lançamento usa — não mexa nela.
- **Decidido neste plano (capa):** a trava vale com **qualquer** denúncia de capa aberta, não só depois da ocultação, porque com 1 denúncia o painel já mostra a capa na fila e a troca sobrescreveria `{id}/cover.webp` (caminho fixo). Ela termina quando o admin resolve (T47: `restaurar` e `remover_foto` fecham as denúncias e zeram `cover_hidden_at`). A `challenge_media_marcar_limpo` e a limpeza do fim usam `service_role` e não passam pela policy.

### T41 — App: base da moderação (tipos, regras puras, erros, serviços, hooks, folha de denúncia e confirmação de bloqueio)
**Onda:** 1 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** Tudo que as telas de moderação compartilham: os tipos, as regras puras com TDD (motivos, validação da denúncia, textos de máscara, opções do menu, resumo dos motivos, textos das ações do organizador), as mensagens dos códigos de erro novos, as chaves de cache, o serviço que chama as RPCs, os hooks com as invalidações certas, a folha "Denunciar" (motivo + texto do Outro) e a confirmação "Bloquear". As telas que usam isso vêm nas tarefas T43, T45 e T46.
**Arquivos:** `src/types/desafios.ts`, `src/lib/desafioModeracao.ts`, `src/lib/desafioModeracao.test.ts`, `src/lib/desafiosErro.ts`, `src/lib/desafiosErro.test.ts`, `src/lib/queryKeys.ts`, `src/services/desafioModeracao.ts`, `src/hooks/useModeracaoDesafio.ts`, `src/components/desafios/moderacao/DenunciarModal.tsx`, `src/components/desafios/moderacao/ConfirmarBloqueio.tsx`
**Da spec:**
- DS-23: "**Denunciar**, com motivo obrigatório (nudez ou conteúdo sexual, violência, ódio ou assédio, spam ou propaganda, foto que não é da atividade, outro com texto ≤ 200)." "somem na hora para quem denunciou (vira 'Você denunciou este conteúdo'); a mesma pessoa não denuncia o mesmo item duas vezes."
- DS-24: "ficam ocultos para **todos** ('Conteúdo em revisão'), menos para o autor, que vê o aviso de que está em revisão. **Os pontos continuam contando.**"
- DS-25: "ações: **Manter** (restaura), **Remover foto** (apaga o arquivo; o lançamento e os pontos ficam), **Remover participante** e **Banir** (DS-11)."
- DS-11: "Organizador pode **Remover** (`removed`: pode voltar com novo pedido) ou **Banir** (`banned`: sai, e qualquer novo pedido dele é recusado automaticamente, mesmo com código novo)."
- DS-26: "**Bloquear**. QUANDO bloqueia, ENTÃO os lançamentos da pessoa bloqueada somem das Atividades de quem bloqueou, em todos os desafios; no ranking ela continua aparecendo só com nome e pontos (sem foto). Lista de bloqueados com 'Desbloquear'".
- DS-28: "O selo da aba (DS-03) soma as denúncias aguardando revisão nos desafios que a pessoa organiza." DS-03: "O selo atualiza ao abrir o app, ao voltar para a aba e logo depois de aprovar/recusar." (O número vem pronto do servidor, T44: conta denúncias abertas, não lançamentos.)
- Contrato deste arquivo: "Quem vê o quê", "Códigos de erro novos" e "App" (itens da T41); os retornos de `report_content`, `list_challenge_reports` e `resolve_report`.
**Ler antes:**
- `src/types/desafios.ts` (linhas 19–98: `DesafioResumo`, `DesafioDetalhe`; 194–268: `AtividadeDoLancamento`, `LancamentoFeedV2`, `DetalheLancamento`) — onde entram os campos novos, todos opcionais (o app pode receber resposta do servidor antigo).
- `src/lib/desafiosErro.ts` e `src/lib/desafiosErro.test.ts` (como cada código entra em `MENSAGENS`, a ordem "mais longos primeiro" e o teste por código).
- `src/lib/desafioTextos.ts` e `src/lib/desafioTextos.test.ts` (estilo de função de texto com singular/plural, ex. `pendentesAcessivel`).
- `src/services/desafioAjustes.ts` (padrão de serviço: `supabase.rpc` + `if (error) throw error`) e `src/services/desafioDetalhe.ts` (`listarFeedV2`: como assina as fotos com `urlsAssinadas` sem derrubar a lista quando falha).
- `src/services/desafioMidia.ts` (`urlsAssinadas`, `esquecerUrlAssinada`) e `src/lib/desafioMidia.ts` (`BUCKET_MIDIA`).
- `src/hooks/usePedidosDesafio.ts` (linhas 9–17: `useQuery` com `enabled: !!challengeId` e `retry: false`, o modelo exato do `useDenunciasDesafio`; 19–40: mutação que invalida lista, participantes e selo).
- `src/hooks/useAjustesDesafio.ts` (padrão de `useMutation` + invalidação) e `src/hooks/desafioCache.ts` (`invalidarChaves`, `invalidarLancamentos`, `invalidarParticipantes`); `src/hooks/useMeusDesafios.ts` (`invalidarMeusDesafios`, que já inclui o selo `desafiosBadge`).
- `src/lib/queryKeys.ts` (linhas 49–65, chaves dos Desafios).
- `src/components/ui/FolhaInferior.tsx` (folha inferior), `src/components/ui/ConfirmModal.tsx` (`actions` com `variant` e `loading`), `src/components/ui/Input.tsx`, `src/components/desafios/lancamento/AcoesDoLancamento.tsx` (exemplo de `ConfirmModal` com mutação).
**Pronto quando:**
- `validarDenuncia` (vitest): sem motivo → `{ ok: false, erro: 'Escolha um motivo.' }`; `outro` com texto vazio ou só espaços → `'Conte o que aconteceu.'`; qualquer motivo com mais de 200 caracteres (após `trim`) → `'Use até 200 caracteres.'`; motivo válido sem texto → `{ ok: true, detalhe: null }`; texto com espaços nas pontas é aparado.
- `textoModeracao`: `'denunciado'` → `'Você denunciou este conteúdo'`; `'oculto'` → `'Conteúdo em revisão'`; `'em_revisao'` → `TEXTO_EM_REVISAO_AUTOR` = `'Seu lançamento recebeu denúncias e está em revisão. Só você vê a foto e o título até o organizador revisar. Os pontos continuam contando.'`; `null`/`undefined` → `null`. `conteudoMascarado` = `true` só para `'denunciado'` e `'oculto'`. `TEXTO_FOTO_REMOVIDA = 'Foto removida pela moderação.'`.
- `opcoesMenuLancamento({ is_mine, pode_denunciar })`: próprio → `[]`; de outra pessoa → `['denunciar', 'bloquear']`, sem `'denunciar'` quando `pode_denunciar` é falso (ou ausente).
- `rotuloMotivo` dá o rótulo de cada motivo da lista (desconhecido → `'Outro'`); `resumoMotivos([{reason:'nudez',count:2},{reason:'spam',count:1}])` = `'Nudez ou conteúdo sexual (2) · Spam ou propaganda'`; `textoDenunciantes(1)` = `'1 pessoa denunciou'`, `textoDenunciantes(3)` = `'3 pessoas denunciaram'`.
- `ACOES_ORGANIZADOR` / `confirmacaoAcao(acao, nome)`: manter → rótulo `'Manter'`, título `'Manter o lançamento?'`, mensagem `'A foto e o título voltam a aparecer para todos e as denúncias são encerradas.'`; remover_foto → `'Remover foto'`, `'Remover a foto?'`, `'A foto é apagada. O lançamento e os pontos continuam.'`; remover_participante → `'Remover participante'`, `` `Remover ${nome}?` ``, `` `${nome} sai do desafio e pode pedir para entrar de novo.` ``; banir → `'Banir'`, `` `Banir ${nome}?` ``, `` `${nome} sai do desafio e não consegue pedir para entrar de novo.` `` (mesmos textos dos Ajustes; nome vazio = `'A pessoa'`).
- `mensagemDesafio(<código>)` devolve o título e a mensagem da tabela para os 10 códigos novos (inclusive `capa_em_moderacao` e o texto novo de `lancamento_em_moderacao`, "…não pode ser editado nem removido."), com teste.
- `denunciar` chama `report_content` com `{ p_target, p_id, p_reason, p_details }` e devolve o JSON; `resolverDenuncia` chama `resolve_report`; `listarDenuncias` chama `list_challenge_reports` e preenche `photo_url` (falha ao assinar → sem foto, com `captureError`); `resolverDenuncia`, se vier `foto_para_apagar`, chama `apagarFotoLancamento` (não lança; a falha só vai para o `captureError` e a limpeza do fim do desafio tira o resto) e `esquecerUrlAssinada`.
- Hooks: `useDenunciar(challengeId)` → mutação `{ alvo, id, motivo, detalhe, photoPath? }`; no sucesso esquece a URL de `photoPath` e invalida o feed, o ranking, o detalhe do desafio, o detalhe do lançamento (`desafioLancamento(id)` quando alvo é `entry`) e "Meus desafios". `useBloquear()` / `useDesbloquear()` → no sucesso invalidam **todas** as chaves de feed, ranking, detalhe de lançamento e detalhe de desafio (prefixos `['desafio-feed']`, `['desafio-ranking']`, `['desafio-lancamento']`, `['desafio-detalhe']`), "Meus desafios" e `desafiosBloqueados`. `useBloqueados()` só consulta com usuário logado e Desafios liberado. `useDenunciasDesafio(challengeId)` consulta **sempre** que há `challengeId` (sem depender de quem é dono), com `retry: false`, igual a `usePedidosDesafio`: para quem não é dono o servidor devolve `desafio_sem_permissao`/`desafio_nao_encontrado` e a T46 mostra o erro e volta; sem isso a tela ficaria presa carregando. `useResolverDenuncia(challengeId)` → mutação `{ entryId, acao }`: chama `resolverDenuncia`; depois invalida `desafioDenuncias`, `invalidarParticipantes` (detalhe, membros, banidos, feed, ranking, "Meus desafios" e o selo) e o detalhe do lançamento.
- `DenunciarModal`: `FolhaInferior` com título `'Denunciar'` e subtítulo `'Por que você está denunciando?'`; os 6 motivos como opções de escolha única (`testID` `denunciar-motivo-<valor>`); com `outro`, um `Input` multilinha `'Conte o que aconteceu'` (máx. 200, contador `n/200`, `testID` `denunciar-detalhe`); botão `'Enviar denúncia'` (`testID` `denunciar-enviar`) desabilitado enquanto `validarDenuncia` não passa e com `loading` durante o envio. No sucesso: fecha, mostra `alert.showAlert({ title: 'Denúncia enviada', message: 'Obrigado. Esse conteúdo não aparece mais para você e vai ser revisado.', type: 'success' })` e chama `onDenunciado(resultado)`. Erro → `alert.showError`. Ao reabrir, começa limpo.
- `ConfirmarBloqueio`: `ConfirmModal` com título `` `Bloquear ${nome}?` `` e mensagem `'Você deixa de ver os lançamentos dessa pessoa em todos os desafios. No ranking, ela aparece só com nome e pontos. Para desfazer, vá em Ajustes do desafio > Pessoas bloqueadas.'`; ações `'Bloquear'` (`variant: 'danger'`, `loading`) e `'Cancelar'`; no sucesso fecha e chama `onBloqueado()`; erro → `alert.showError`.
- `npm test`, `npx tsc --noEmit` e `npx eslint` dos arquivos sem erro.
**Verificar:** `npm test -- src/lib/desafioModeracao.test.ts src/lib/desafiosErro.test.ts`; `npx tsc --noEmit`; `npx eslint src/lib/desafioModeracao.ts src/services/desafioModeracao.ts src/hooks/useModeracaoDesafio.ts src/components/desafios/moderacao`.
**Notas:**
- As RPCs ainda não estão no banco local até a T40/T44 serem aplicadas: o serviço segue o contrato à risca; nada de teste que chame o Supabase.
- Os campos novos dos tipos são opcionais (`?`): o app atualizado pode falar com o banco antes da migration (OTA antes) sem quebrar.
- O push ao organizador é disparado pelo `useDenunciar` (`notificarConteudoDenunciado` quando `avisar_organizador`): quem usa a folha não dispara nada. Capa nunca avisa.
- Não mexa no `challenge_feed_v3` nem nas telas: a troca do feed é da T43.

### T42 — Push `challenge_content_reported` (edge function + app)
**Onda:** 1 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** Quando um lançamento é ocultado pela 2ª denúncia, quem fez a denúncia que ocultou dispara o push ao organizador. A edge function `send-push-notification` passa a aceitar o evento `challenge_content_reported`, confere no servidor que ele é legítimo, manda uma vez só por lançamento e respeita o interruptor "Desafios". No app: a função que dispara, o tipo novo no interruptor "Desafios" de Notificações e o toque no push abrindo a tela "Denúncias" do desafio.
**Arquivos:** `supabase/functions/_shared/pushDesafios.ts`, `supabase/functions/_shared/pushDesafios.test.ts`, `supabase/functions/send-push-notification/index.ts`, `src/services/desafioPush.ts`, `src/hooks/useNotificationRouter.ts`, `app/notificacoes.tsx`, `src/types/database.ts`
**Da spec:**
- DS-25: "O organizador recebe o push `challenge_content_reported` (na ocultação automática) e vê 'Denúncias' no desafio". "Denúncias da capa e denúncias contra o próprio organizador vão só para a fila do painel."
- DS-16: "Novo interruptor **'Desafios'** em Notificações (`push_preferences`). Esses pushes são transacionais: não entram no teto de 3 pushes de IA por 24 h e não usam IA para o texto."
- Fatos: "`push_type` é enum (`push_preferences`, `push_history`); `send-push-notification` atende eventos transacionais."
**Ler antes:**
- `supabase/functions/send-push-notification/index.ts` (linhas 155–282: `handleDesafio` — validação do chamador, opt-out em `push_preferences`, registro em `push_history`, janela de 30 min; o evento novo segue o mesmo esqueleto).
- `supabase/functions/_shared/pushDesafios.ts` e `supabase/functions/_shared/pushDesafios.test.ts` (tipos, `nomeCurto`, textos fixos, testes).
- `src/services/desafioPush.ts` (`disparar`, "dispara e esquece").
- `src/hooks/useNotificationRouter.ts` (linhas 55–80: roteamento por `payload.event`).
- `app/notificacoes.tsx` (linha 95: `TIPOS_DESAFIOS`, o interruptor único que liga/desliga os tipos de Desafios).
- `src/types/database.ts` (linhas 505–523: `PushType`).
- `supabase/migrations/20260524000000_push_v3_new_types.sql` (linhas 69–91): lista de `skip_reason` aceitos hoje; `'duplicate'` **não** está nela e entra pela migration da T40 (que recria o check com a lista inteira + `'duplicate'`).
- Contrato: "`report_content`" (o `avisar_organizador`) e "Modelo de dados" (`challenge_reports`, `hidden_at`, o check de `skip_reason`).
**Pronto quando:**
- `pushDesafios.ts`: `TIPOS_PUSH_DESAFIOS` inclui `'challenge_content_reported'`; `textoConteudoDenunciado(nomeDesafio)` = `{ title: 'Denúncia no desafio', body: 'Um lançamento no <nome> foi ocultado por denúncias. Toque para revisar.' }` (nome encurtado como nos outros), com vitest.
- Edge function, evento `challenge_content_reported` com `{ challenge_id, entry_id }` (os dois UUID; senão `invalid_body` 400): o lançamento existe nesse desafio, tem `hidden_at` preenchido, o autor **não** é o dono do desafio e o chamador tem denúncia (`target = 'entry'`) nesse lançamento — senão `forbidden` 403. Destinatário = dono do desafio. Se já existe `push_history` do dono com esse tipo e `data->>entry_id` igual (qualquer status) → `{ ok: true, status: 'skipped', reason: 'duplicate' }` e registra `skipped`/`duplicate` (motivo aceito pelo check depois da migration da T40). Nos inserts em `push_history` deste evento, confira o `error` devolvido e registre com `console.error` (hoje a função ignora o erro do insert e uma recusa do check passaria em silêncio); o insert falhar não muda a resposta. Opt-out (`push_preferences.enabled = false` para o tipo) → `skipped`/`opted_out`. `data` do push = `{ event, challenge_id, entry_id }`. Sem IA e fora do teto de IA, como os outros de Desafios.
- App: `notificarConteudoDenunciado(challengeId, entryId)` em `desafioPush.ts` (o tipo `CorpoPush` ganha `entry_id?`); `PushType` ganha `'challenge_content_reported'`; `TIPOS_DESAFIOS` em Notificações inclui o tipo novo (o interruptor "Desafios" liga/desliga os três); tocar no push com `event = 'challenge_content_reported'` e `challenge_id` abre `` `/desafio/${challenge_id}/denuncias` `` (`as Href`).
- `npm test`, `npx tsc --noEmit` e `npx eslint` dos arquivos do app sem erro.
**Verificar:** `npm test -- supabase/functions/_shared/pushDesafios.test.ts`; `npx tsc --noEmit`; `npx eslint src/services/desafioPush.ts src/hooks/useNotificationRouter.ts app/notificacoes.tsx`. O envio real é testado pelo chat principal depois do deploy da função (feito pelo dev) e da migration da T40.
**Notas:**
- **Não faça deploy** da edge function. O valor `challenge_content_reported` do enum e o `skip_reason = 'duplicate'` vêm da migration da T40; antes dela aplicada, o insert em `push_history` falharia — por isso o deploy da função só depois da migration (anote no relatório). Não use outro motivo no lugar de `'duplicate'` nem mexa no check aqui: o check é da T40.
- A leitura de `challenge_reports` é com o cliente `service_role` (a tabela não tem policy).
- A tela `/desafio/[id]/denuncias` é criada na T46; a rota pode ser referenciada antes (cast `as Href`).
- Não mude o comportamento dos dois eventos existentes.

### T43 — App: Denunciar e Bloquear no lançamento, conteúdo mascarado na lista e no detalhe
**Onda:** 2 · **Visual:** não · **Depende de:** T40, T41, T42 · **Status:** finalizado
**O quê:** No detalhe de um lançamento de outra pessoa, um botão "…" abre o menu com **Denunciar** e **Bloquear**. Denunciar abre a folha da T41; se a denúncia ocultou o lançamento, dispara o push ao organizador. Bloquear confirma, bloqueia e volta para o desafio. A lista de Atividades passa a usar o feed novo (`challenge_feed_v3`) e mostra a máscara: "Você denunciou este conteúdo" para quem denunciou, "Conteúdo em revisão" para os demais, e um selo "Em revisão" para o autor. O detalhe mostra o mesmo, o aviso de revisão para o autor e "Foto removida pela moderação." quando for o caso; os pontos continuam aparecendo.
**Arquivos:** `app/desafio/[id]/lancamento/[entryId].tsx`, `src/components/desafios/lancamento/MenuLancamento.tsx`, `src/components/desafios/moderacao/AvisoModeracao.tsx`, `src/components/desafios/detalhe/ItemAtividade.tsx`, `src/services/desafioDetalhe.ts`
**Da spec:**
- DS-23: "Em cada lançamento de outra pessoa (menu '…') e na capa: **Denunciar**, com motivo obrigatório". "QUANDO denuncia, ENTÃO a foto e os textos livres (título e nomes de Outro das atividades) daquele lançamento **somem na hora para quem denunciou** (vira 'Você denunciou este conteúdo'); a mesma pessoa não denuncia o mesmo item duas vezes."
- DS-24: "a foto e os textos livres ficam ocultos para **todos** ('Conteúdo em revisão'), menos para o autor, que vê o aviso de que está em revisão. **Os pontos continuam contando.**"
- DS-25: "O organizador recebe o push `challenge_content_reported` (na ocultação automática)".
- DS-26: "No menu de um lançamento ou da linha do ranking: **Bloquear**. QUANDO bloqueia, ENTÃO os lançamentos da pessoa bloqueada somem das Atividades de quem bloqueou, em todos os desafios".
- DS-70 (lista compacta, já pronta): "Lançamento sem foto (antigo ou com a foto apagada no fim do desafio): a miniatura mostra o ícone da primeira atividade."
- Contrato deste arquivo: "Quem vê o quê", `challenge_feed_v3` e `challenge_entry_detail` na tabela de funções, e "App" (T41, T42, T43).
**Ler antes:**

**Nota da onda 1 (T41/T42) para esta tarefa:** depois de `report_content`, quando a resposta trouxer `avisar_organizador = true`, chamar `notificarConteudoDenunciado` (T42). Formatos da T41: `confirmacaoAcao` devolve `{ rotulo, titulo, mensagem }`; `ConfirmarBloqueio` usa "essa pessoa" com nome vazio. A T40 também apertou as policies diretas de `challenge_entries`/`challenge_entry_activities` (texto oculto não sai por select direto).
- `app/desafio/[id]/lancamento/[entryId].tsx` (tela inteira: `Foto`, `Conteudo`, o efeito `falhou` que volta com erro quando o lançamento some — use o mesmo `saindo.current` ao bloquear para não mostrar erro depois de voltar; `AcoesDoLancamento` só com `pode_editar`).
- `src/components/desafios/detalhe/ItemAtividade.tsx` (linha compacta e `Miniatura`) e `src/components/desafios/detalhe/AbaAtividades.tsx` (não muda: só consome `useFeedDesafio`).
- `src/services/desafioDetalhe.ts` (`listarFeedV2`: trocar a RPC para `challenge_feed_v3`, mesmos parâmetros).
- `src/components/desafios/lancamento/SobreAFoto.tsx` e `src/components/desafios/lancamento/AcoesDoLancamento.tsx` (vizinhos do menu).
- `src/components/desafios/moderacao/DenunciarModal.tsx`, `src/components/desafios/moderacao/ConfirmarBloqueio.tsx`, `src/lib/desafioModeracao.ts` (T41: `opcoesMenuLancamento`, `textoModeracao`, `conteudoMascarado`, `TEXTO_FOTO_REMOVIDA`) e `src/services/desafioPush.ts` (T42: `notificarConteudoDenunciado`).
- `src/components/ui/FolhaInferior.tsx` (menu "…") e o selo `lancamento-selo-data-foto` no detalhe (estilo de selo discreto a imitar no "Em revisão").
**Pronto quando:**
- Detalhe de lançamento de **outra pessoa**: botão "…" (`testID` `lancamento-menu`, `accessibilityLabel` `'Mais opções'`) na linha do autor; abre `FolhaInferior` com título = nome do autor e as opções de `opcoesMenuLancamento` como linhas tocáveis: `'Denunciar'` (`lancamento-menu-denunciar`) e `'Bloquear'` (`lancamento-menu-bloquear`). Próprio lançamento: sem "…".
- Denunciar → `DenunciarModal` (alvo `entry`, id do lançamento, `photoPath`); no `onDenunciado` (o push ao organizador já sai do `useDenunciar`), a tela recarrega e mostra a máscara.
- Bloquear → `ConfirmarBloqueio`; no `onBloqueado`, `alert.showAlert({ title: 'Pessoa bloqueada', message: 'Você não vai mais ver os lançamentos dessa pessoa.', type: 'success' })` e volta para o desafio sem o alerta de "não encontrado".
- `moderacao = 'denunciado'` ou `'oculto'` no detalhe: no lugar da foto e do título, `AvisoModeracao` com o texto de `textoModeracao` (`testID` `lancamento-mascarado`); autor, dia, início, total, atividades e a composição dos pontos continuam; "Sobre a foto" some; sem "…" de denunciar de novo (o servidor manda `pode_denunciar = false`), mas "Bloquear" continua.
- Autor com `moderacao = 'em_revisao'`: aviso no topo com `TEXTO_EM_REVISAO_AUTOR` (`testID` `lancamento-em-revisao`, cor de aviso como o selo de data) e o conteúdo normal; Editar/Remover somem porque o servidor manda `pode_editar = false` (o servidor também recusa editar e apagar com `lancamento_em_moderacao`, T40).
- `foto_removida = true`: no lugar da foto, o texto `'Foto removida pela moderação.'` (`testID` `lancamento-foto-removida`).
- Lista de Atividades (via `challenge_feed_v3`): item com `moderacao` `'denunciado'`/`'oculto'` mostra na miniatura um ícone neutro (`EyeOff`, `testID` `atividade-mascarada-<entry_id>`), no lugar do título o texto de `textoModeracao` em itálico/apagado, o resumo das atividades e os pontos; item do próprio autor em revisão mostra o selo `'Em revisão'` (`testID` `atividade-em-revisao-<entry_id>`) com o conteúdo normal. Itens de quem eu bloqueei não vêm do servidor.
- `npx tsc --noEmit` e `npx eslint` dos arquivos sem erro; `npm test` segue verde.
**Verificar:** `npx tsc --noEmit`; `npx eslint "app/desafio/[id]/lancamento/[entryId].tsx" src/components/desafios/lancamento/MenuLancamento.tsx src/components/desafios/moderacao/AvisoModeracao.tsx src/components/desafios/detalhe/ItemAtividade.tsx src/services/desafioDetalhe.ts`. Tela (chat principal, Simulador, 3 contas A, B e C no mesmo desafio, C com um lançamento com foto e um Outro com nome): A abre o lançamento de C → "…" → Denunciar → "Spam ou propaganda" → Enviar; A vê "Você denunciou este conteúdo" no detalhe e na lista, B e C veem normal. B denuncia ("Outro" + texto) → C (autor) vê o aviso "em revisão" e o selo na lista; A vê "Você denunciou…", o organizador vê "Conteúdo em revisão"; o ranking não muda; o organizador recebe o push (se não for o autor). A bloqueia C pelo "…" → volta ao desafio e os lançamentos de C somem da lista de A.
**Notas:**
- Não crie "…" na linha da lista: o menu fica no detalhe (a linha já abre o detalhe ao tocar).
- Não mude `CardioTelaHeader` (compartilhado com o cárdio): o "…" fica no conteúdo.
- O lançamento mascarado não deve mostrar a foto nem por cache: com `photo_path = null` do servidor, a miniatura e a `Foto` já não renderizam; não guarde URL antiga em estado.
- `listarFeedV2` mantém o nome; só a RPC muda para `challenge_feed_v3` (o tipo `LancamentoFeedV2` já tem `moderacao?` pela T41).

### T44 — Banco: revisão pelo organizador, selo com denúncias e apagar foto removida
**Onda:** 2 · **Visual:** não · **Depende de:** T40 · **Status:** finalizado
**O quê:** Migration nova com a lista de denúncias do desafio para o organizador (conteúdo sem máscara, motivos, quantas pessoas, se está oculto) e a ação de revisar (Manter, Remover foto, Remover participante, Banir), fechando as denúncias com quem resolveu e quando. O selo da aba e o detalhe do desafio passam a somar as denúncias abertas. Uma policy de storage deixa o organizador apagar a foto que ele removeu (e o admin apagar qualquer foto do bucket, para o painel). Com teste SQL.
**Arquivos:** `supabase/migrations/20261231130000_desafios_moderacao_organizador.sql`, `supabase/tests/desafios_moderacao_organizador.test.sql`
**Da spec:**
- DS-25: "O organizador recebe o push `challenge_content_reported` (na ocultação automática) e vê 'Denúncias' no desafio, com o conteúdo, os motivos e as ações: **Manter** (restaura), **Remover foto** (apaga o arquivo; o lançamento e os pontos ficam), **Remover participante** e **Banir** (DS-11)." "Denúncias da capa e denúncias contra o próprio organizador vão só para a fila do painel."
- DS-11: "Organizador pode **Remover** (`removed`: pode voltar com novo pedido) ou **Banir** (`banned`: sai, e qualquer novo pedido dele é recusado automaticamente, mesmo com código novo)."
- DS-28: "O selo da aba (DS-03) soma as denúncias aguardando revisão nos desafios que a pessoa organiza." DS-03: "QUANDO a pessoa organiza desafios com pedidos pendentes, ENTÃO a aba mostra o número total de pedidos (mesmo estilo do selo de Perfil). Na Fase 2 o número soma as denúncias a revisar".
- **Escolha registrada (letra da spec; o dev não decidiu outra coisa):** o selo e o `reports_open` contam **denúncias** abertas, não lançamentos. 1 lançamento com 3 denúncias abertas soma 3. Se o dev preferir contar lançamentos, muda só o `count(*)` para `count(distinct entry_id)` nas duas funções.
- DS-27: "Toda ação grava quem resolveu e quando; o item sai da fila." "Fotos abertas por URL assinada; só admin (`is_admin`)."
- DS-67 (padrão já em produção): "o app apaga o arquivo depois da RPC; o que sobrar por falha sai no DS-29".
- Contrato deste arquivo: as funções da T44 na tabela, "`list_challenge_reports` (T44), retorno", "`resolve_report` (T44), ordem" e os códigos `denuncia_nao_encontrada` e `denuncia_acao_invalida`.
**Ler antes:**
- `supabase/migrations/20261231120000_desafios_moderacao.sql` (T40): tabelas `challenge_reports` e `hidden_at`, `_challenge_denunciantes_abertos`, e o `challenge_detail` da T40 — **corpo a copiar** para acrescentar `reports_open`.
- `supabase/migrations/20261220140000_desafios_fase1.sql`: `_desafio_dono` (385–410), `remove_member` (1154–1169) e `ban_member` (1171–1186) (o que a ação faz em `challenge_members`), `challenge_pending_badge` (1354–1367, a trocar), `_challenge_estado` (304).
- `supabase/migrations/20261222150000_desafios_lancamento_v2_compat.sql`: `challenge_feed_v2` (119–169: o `jsonb_agg` das atividades a repetir na lista).
- `supabase/migrations/20261223120000_desafios_detalhe_lancamento.sql`: `_challenge_media_pode_apagar_lancamento` (linhas 255–273, a **versão atual**: formato de helper de policy de delete; as versões em `20261222140000` e `20261222150000` estão superadas, não copie delas) e os grants dela (276–297).
- `supabase/migrations/20261222140000_desafios_lancamento_v2.sql`: policies de storage do lançamento (506–513) e `_challenge_media_desafio_do_meu_lancamento` (437–452: validação do formato do caminho antes do cast).
- `supabase/tests/desafios_moderacao.test.sql` (T40: helpers e o cenário de 3 contas a reaproveitar) e `supabase/tests/desafios_detalhe_lancamento.test.sql` (`_t_apaga` e `set local storage.allow_delete_query = 'true'`).
**Pronto quando:**
- `list_challenge_reports`: o dono vê o lançamento denunciado de um membro com `photo_path` e `title` **sem máscara**, `oculto`, `denunciantes` (pessoas distintas), `motivos` agregados por contagem, `detalhes` e `activities`; ordem pela 1ª denúncia; **não** aparecem: lançamento do próprio dono, capa, lançamento de autor que saiu/foi removido, denúncia já resolvida. Membro que não é dono → `desafio_sem_permissao`; de fora → `desafio_nao_encontrado`.
- `resolve_report`: **manter** → `hidden_at = null`, o conteúdo volta para todos menos para quem denunciou (continua `'denunciado'` para essas pessoas); **remover_foto** → `photo_status = 'removed'`, `hidden_at = null`, `points_raw` igual, devolve `foto_para_apagar = photo_path`; lançamento sem foto visível → `denuncia_acao_invalida`; **remover_participante** → autor `removed` (pode pedir de novo com código); **banir** → autor `banned` (novo pedido recusado); as denúncias abertas daquele lançamento ficam com `resolved_at`, `resolved_by` = dono e `resolution` = ação; resolver de novo → `denuncia_nao_encontrada`; ação inválida → `denuncia_acao_invalida`; lançamento do dono → `denuncia_nao_encontrada`.
- `challenge_pending_badge`: com 1 pedido pendente e 2 lançamentos denunciados (um com 3 denúncias abertas, outro com 1) num desafio em andamento que organizo → `5` (1 pedido + 4 denúncias); denúncia contra o meu próprio lançamento, denúncia de capa e denúncia já resolvida não contam; desafio encerrado não conta; depois de resolver o lançamento com 3, cai para `2`.
- `challenge_detail.reports_open`: o mesmo número de denúncias abertas, só daquele desafio, para o dono (no cenário acima, `4`); `0` para os demais; o resto do JSON da T40 igual (inclusive `capa_em_moderacao`).
- Storage (`_t_apaga`): o dono apaga a foto de lançamento com `photo_status = 'removed'` do próprio desafio; **não** apaga foto `visible` nem foto removida de outro desafio; outro membro não apaga; admin (linha em `admin_users`) apaga qualquer objeto do bucket; as policies antigas (autor, capa) seguem valendo.
- Migration idempotente; `NOTICE 'DESAFIOS_MODERACAO_ORGANIZADOR: ALL PASS'`.
**Verificar:** chat principal, depois de aplicar as migrations até esta no banco local: `docker exec -i supabase_db_nutrion psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/desafios_moderacao_organizador.test.sql`; e `desafios_moderacao.test.sql`, `desafios_fase1.test.sql` e `desafios_capa_foto.test.sql` continuam passando.
**Notas:**
- `challenge_pending_badge` mantém a assinatura (`returns int`). `challenge_detail` é cópia do corpo da T40 + `reports_open`.
- "Denúncias aguardando revisão" = **denúncias** abertas (`target = 'entry'`, `resolved_at is null`) em lançamento de autor `active` que não é o dono, seguindo a letra do DS-28: 1 lançamento com 3 denúncias soma 3 no selo e no `reports_open`. A lista (`list_challenge_reports`) continua com um item por lançamento. O organizador pode revisar já na 1ª denúncia; o push só vem na ocultação (T42).
- Remover participante e banir **mantêm** `hidden_at`: o conteúdo segue oculto se a pessoa voltar.
- O SQL **não** apaga de `storage.objects`: o app apaga com a policy nova depois da RPC (T41/T46); o que sobrar sai na limpeza do fim do desafio (DS-29, que zera `photo_status` para `none`).
- `_challenge_resolver_denuncias` é usada de novo pela T47 (painel): mantenha a assinatura do contrato.

### T45 — App: Bloquear no ranking, Denunciar capa e lista de pessoas bloqueadas
**Onda:** 2 · **Visual:** não · **Depende de:** T40, T41 · **Status:** finalizado
**O quê:** Tocar na linha de outra pessoa no ranking (ou no card do líder) abre a folha com **Bloquear**. Na tela do desafio, quem não é o organizador tem um botão "…" sobre a capa com **Denunciar capa** (quando há capa por foto e ainda não denunciou). O organizador vê o aviso "Capa em revisão" quando a capa dele foi ocultada, e nos Ajustes não consegue trocar a capa enquanto ela tem denúncia aberta ou está oculta. Nova tela **Pessoas bloqueadas** com "Desbloquear", aberta por Ajustes do desafio > Privacidade (para o dono **e** para quem não é dono).
**Arquivos:** `src/components/desafios/detalhe/AbaRanking.tsx`, `app/desafio/[id]/index.tsx`, `app/desafio/[id]/ajustes.tsx`, `app/desafio/bloqueados.tsx`
**Da spec:**
- DS-26: "No menu de um lançamento ou da linha do ranking: **Bloquear**. QUANDO bloqueia, ENTÃO os lançamentos da pessoa bloqueada somem das Atividades de quem bloqueou, em todos os desafios; no ranking ela continua aparecendo só com nome e pontos (sem foto). Lista de bloqueados com 'Desbloquear' em Perfil > Privacidade (ou nos ajustes de Desafios)."
- DS-23: "Em cada lançamento de outra pessoa (menu '…') e na capa: **Denunciar**, com motivo obrigatório". "a mesma pessoa não denuncia o mesmo item duas vezes."
- DS-24: "Capa com 2 denúncias volta para a capa pronta padrão até a revisão."
- DS-25: "Denúncias da capa e denúncias contra o próprio organizador vão só para a fila do painel."
- Regra deste plano (T40): com denúncia de capa aberta ou capa oculta, o servidor recusa trocar e remover a foto da capa (`set_challenge_cover` → `capa_em_moderacao`, "A capa recebeu denúncias e não pode ser trocada até a revisão.") e a policy de storage recusa subir/sobrescrever `{id}/cover.webp`. O `challenge_detail` manda `capa_em_moderacao = true` (só para o dono) nesses casos; com a capa oculta, `cover_path` vem `null` também para o dono.
- Contrato deste arquivo: `challenge_detail` (chaves `capa_em_revisao`, `capa_denunciada_por_mim`, `pode_denunciar_capa`, `capa_em_moderacao`), `challenge_leaderboard`, `list_blocked_users`, e "App" (T41, rota da T45).
**Ler antes:**
- `src/components/desafios/detalhe/AbaRanking.tsx` (`LinhaItem` e o card do líder: onde entra o toque; `meu` não abre nada).
- `app/desafio/[id]/index.tsx` (capa com `CapaDesafioRemota` e o lápis do dono no canto, linhas 190–215: o "…" de quem não é dono vai no mesmo lugar; atalhos `Atalho` 230–258, que a T46 vai mexer depois — não mude).
- `app/desafio/[id]/ajustes.tsx`, que tem **dois trechos** de conteúdo: `Secao` (linhas 63–70); o trecho de **quem não é dono** (linhas 330–345: `!a.souDono ?` → `ScrollView` só com o card "Se sair…" e o botão "Sair do desafio", `ajustes-sair`); e o trecho do **dono** (linhas 346–494: seções "Desafio" 352, "Pontuação e ranking" 430, "Participantes" 455, "Banidos" 471, e o card "Zona de risco" 476–493 com "Excluir desafio"). A seção "Privacidade" entra **nos dois trechos**: no de quem não é dono, antes do card "Se sair…"; no do dono, depois de "Banidos" e antes do card "Zona de risco". Faça um componente local (ex.: `SecaoPrivacidade`) usado nos dois para não repetir. Também no trecho do dono: a capa (linhas 352–391: `CapaDesafioRemota`, `SeletorCapa` com `desabilitado={processando}`) e o `edicaoCapa` (linhas 194–199: `tinhaFoto: !!d?.cover_path`); o card de erro (linhas 318–329, "Não deu para carregar" + "Tentar de novo"), modelo do erro da tela de bloqueados.
- `src/components/desafios/SeletorCapa.tsx` (props `desabilitado` e `ocupado`: `desabilitado` trava as capas prontas e a foto) e `src/lib/desafioCapaEdicao.ts` (`acaoCapaAoSalvar`: com `tinhaFoto = false` só uma foto nova gera ação).
- `src/components/desafios/ajustes/ListaMembros.tsx` (`ListaBanidos`: linha com avatar, nome e botão `fullWidth={false}` a imitar na lista de bloqueados).
- `app/desafio/[id]/pedidos.tsx` (tela-lista simples com cabeçalho, carregando e vazio: base da tela de bloqueados; lá o erro mostra alerta e volta, aqui não, porque `list_blocked_users` não recusa ninguém) e `src/components/cardio/CardioTelaHeader.tsx` (cabeçalho com voltar).
- `src/components/desafios/moderacao/DenunciarModal.tsx`, `src/components/desafios/moderacao/ConfirmarBloqueio.tsx` e `src/hooks/useModeracaoDesafio.ts` (T41: `useBloqueados`, `useDesbloquear`).
- `src/components/ui/FolhaInferior.tsx`.
**Pronto quando:**
- Ranking: tocar na linha de outra pessoa (`desafio-ranking-linha-<posição>`) ou no card do líder (quando não sou eu) abre `FolhaInferior` com título = nome e a opção `'Bloquear'` (`ranking-menu-bloquear`); a própria linha não abre nada; Bloquear → `ConfirmarBloqueio`; no sucesso, `alert.showAlert({ title: 'Pessoa bloqueada', message: 'Você não vai mais ver os lançamentos dessa pessoa.', type: 'success' })` e o ranking recarrega com a pessoa sem foto.
- Capa: para quem não é o dono e com `pode_denunciar_capa`, botão "…" no canto da capa (`desafio-capa-menu`, `accessibilityLabel` `'Mais opções da capa'`) → folha com `'Denunciar capa'` (`desafio-capa-denunciar`) → `DenunciarModal` com alvo `cover` e id do desafio; depois, a capa volta para a pronta (o servidor manda `cover_path = null`) e o "…" some. Sem capa por foto ou já denunciada: sem "…".
- Dono com `capa_em_revisao`: aviso `'Sua capa recebeu denúncias e está em revisão. Enquanto isso, o grupo vê a capa pronta.'` (`desafio-capa-em-revisao`, estilo do aviso "Começa em…").
- Ajustes do desafio: nova seção `'Privacidade'` (`ajustes-secao-privacidade`) com a linha tocável `'Pessoas bloqueadas'` (`ajustes-bloqueados`, ícone e chevron) que abre `/desafio/bloqueados`, aparecendo **nos dois trechos da tela**: para quem não é dono (antes do card "Se sair…", junto de "Sair do desafio") e para o dono (depois de "Banidos", antes de "Zona de risco"). Inclusive em desafio encerrado.
- Ajustes, capa travada: dono com `d.capa_em_moderacao` → `SeletorCapa` com `desabilitado` (somado ao `processando`) e, logo abaixo da prévia da capa, o texto `'A capa recebeu denúncias e não pode ser trocada até a revisão.'` (`ajustes-capa-em-moderacao`, `text-text-dim text-[13px]`). Sem a chave (servidor antigo) ou `false`, tudo como hoje. Se ainda assim o servidor recusar ao salvar, o erro `capa_em_moderacao` aparece pelo `alert.showError` que já existe no `salvar()`.
- Tela `app/desafio/bloqueados.tsx`: cabeçalho `'Pessoas bloqueadas'`, texto `'Quem você bloqueia não aparece nas suas Atividades, em nenhum desafio. No ranking, aparece só com nome e pontos.'`; lista com avatar, nome e botão `'Desbloquear'` (`bloqueados-desbloquear-<user_id>`, `size="sm"`, `fullWidth={false}`); vazio: `'Você não bloqueou ninguém.'` (`bloqueados-vazio`); carregando com `ActivityIndicator` como em Pedidos; erro com o card "Não deu para carregar" + "Tentar de novo" (`bloqueados-erro`) como em Ajustes (linhas 318–329); desbloquear tira a pessoa da lista na hora (invalidação da T41); `useGuardaDesafios()`.
- `npx tsc --noEmit` e `npx eslint` dos arquivos sem erro; `npm test` segue verde.
**Verificar:** `npx tsc --noEmit`; `npx eslint src/components/desafios/detalhe/AbaRanking.tsx "app/desafio/[id]/index.tsx" "app/desafio/[id]/ajustes.tsx" app/desafio/bloqueados.tsx`. Tela (chat principal, Simulador, contas A e B no desafio de C, que tem capa por foto): A toca na linha de B no Ranking → Bloquear → B aparece sem foto no ranking e some das Atividades de A; Ajustes > Pessoas bloqueadas lista B → Desbloquear → B volta. A e B denunciam a capa pelo "…" → a capa vira a pronta para todos e C vê o aviso "Sua capa recebeu denúncias…"; em Ajustes, C vê "A capa recebeu denúncias e não pode ser trocada até a revisão." e as opções de capa travadas. A (não dono) abre Ajustes e vê "Privacidade > Pessoas bloqueadas" acima de "Sair do desafio"; C (dono) vê a mesma seção antes de "Zona de risco".
**Notas:**
- Rota estática `app/desafio/bloqueados.tsx` convive com `app/desafio/[id]/` como `novo.tsx` e `entrar.tsx` já convivem (estática tem prioridade). Não registre nada em `app/_layout.tsx`.
- O bloqueio é global (vale para todos os desafios); a lista fica nos Ajustes de qualquer desafio porque não há "Perfil > Privacidade" no app hoje (decisão: "ou nos ajustes de Desafios").
- Não mexa nos atalhos (Convidar, Pedidos, Ajustes): a T46 acrescenta "Denúncias" ali na onda seguinte.
- Não mexa em `src/services/desafioCapa.ts` nem em `src/lib/desafioCapaEdicao.ts`: a trava é no servidor (T40) e, na tela, só o `desabilitado` + o aviso.

### T46 — App: tela "Denúncias" do organizador
**Onda:** 3 · **Visual:** não · **Depende de:** T41, T44, T45 · **Status:** finalizado
**O quê:** O organizador ganha a tela **Denúncias** do desafio: cada lançamento denunciado aparece com a foto, o título, o autor, quantas pessoas denunciaram, os motivos, os textos do "Outro" e se está oculto, e as ações **Manter**, **Remover foto**, **Remover participante** e **Banir**, cada uma com confirmação. Remover foto apaga o arquivo do storage. A tela do desafio mostra o atalho "Denúncias" com a contagem quando há algo a revisar; resolver atualiza o atalho e o selo da aba. O push da T42 abre esta tela.
**Arquivos:** `app/desafio/[id]/denuncias.tsx`, `src/components/desafios/moderacao/CardDenuncia.tsx`, `app/desafio/[id]/index.tsx`
**Da spec:**
- DS-25: "O organizador recebe o push `challenge_content_reported` (na ocultação automática) e vê 'Denúncias' no desafio, com o conteúdo, os motivos e as ações: **Manter** (restaura), **Remover foto** (apaga o arquivo; o lançamento e os pontos ficam), **Remover participante** e **Banir** (DS-11)." "Denúncias da capa e denúncias contra o próprio organizador vão só para a fila do painel."
- DS-28: "O selo da aba (DS-03) soma as denúncias aguardando revisão nos desafios que a pessoa organiza." DS-03: "O selo atualiza ao abrir o app, ao voltar para a aba e logo depois de aprovar/recusar."
- **Escolha registrada (letra da spec; o dev não decidiu outra coisa):** o selo e o `reports_open` contam **denúncias** abertas, não lançamentos (T44). Por isso o número do atalho pode ser maior que o número de cards (1 lançamento com 3 denúncias = 1 card, contagem 3). O app só mostra o número que vem do servidor.
- DS-10 (padrão da tela de Pedidos): "O organizador vê 'Pedidos' (nome, foto, quando pediu) com **Aprovar** e **Recusar**, a partir da tela do desafio e da notificação."
- Contrato deste arquivo: "`list_challenge_reports` (T44), retorno", "`resolve_report` (T44), ordem", `challenge_detail.reports_open` e "App" (T41).
**Ler antes:**

**Nota da onda 2:** usar `FolhaAcoes` (`src/components/desafios/moderacao/FolhaAcoes.tsx`, espera de 350 ms entre fechar a folha e abrir o modal no iOS) para as ações do organizador; remover a prop sem uso `onDenunciado` de `DenunciarModal`, se ainda estiver sem uso.
- `app/desafio/[id]/pedidos.tsx` (tela inteira; a tela de Denúncias segue o mesmo esqueleto): linhas 26–36 (o `useEffect` que, com `pedidosQ.error`, faz `captureError`, `alert.showError(erro)` e `voltar()` — é assim que quem não é dono sai da tela), linha 70 (`isLoading || erro` mostra o carregando, então a tela nunca fica parada no erro), ações por item com `emAcao`/`ocupado`. E `src/hooks/usePedidosDesafio.ts` (linhas 9–17: `retry: false`, o mesmo que o `useDenunciasDesafio` da T41 usa).
- `app/desafio/[id]/index.tsx` (`Atalho` com `contagem`, linhas 41–76; atalhos do dono 230–258: "Denúncias" entra ao lado de "Pedidos" só quando `reports_open > 0`).
- `src/components/desafios/detalhe/ItemAtividade.tsx` (miniatura quadrada e resumo das atividades: base do card) e `src/lib/desafioFeed.ts` (`resumoAtividades`, `horaDeInicio`).
- `src/components/desafios/detalhe/FotoTelaCheia.tsx` (tocar na foto abre em tela cheia).
- `src/hooks/useModeracaoDesafio.ts` (T41: `useDenunciasDesafio`, `useResolverDenuncia`) e `src/lib/desafioModeracao.ts` (T41: `resumoMotivos`, `textoDenunciantes`, `ACOES_ORGANIZADOR`, `confirmacaoAcao`).
- `app/desafio/[id]/ajustes.tsx` (linhas 510–558: como monta o `ConfirmModal` por tipo de confirmação).
**Pronto quando:**
- Tela `app/desafio/[id]/denuncias.tsx` (`useGuardaDesafios()`, cabeçalho `'Denúncias'` com subtítulo = nome do desafio): só para o dono: `useDenunciasDesafio(id)` consulta sempre (T41, `retry: false`), e quem não é dono recebe `desafio_sem_permissao` (ou `desafio_nao_encontrado`, se não é membro); a tela mostra o erro com `alert.showError` e volta, com o mesmo `useEffect` de Pedidos (linhas 26–36); enquanto carrega ou com erro, mostra o carregando (nunca fica presa). Lista de `CardDenuncia` (`denuncia-<entry_id>`) mais antigos primeiro; vazio: `'Nenhuma denúncia para revisar.'` (`denuncias-vazio`).
- `CardDenuncia`: miniatura da foto (tocar abre `FotoTelaCheia`; sem foto, ícone da 1ª atividade), título, avatar + nome do autor, dia/hora e resumo das atividades, selo `'Oculto'` quando `oculto`, `textoDenunciantes(denunciantes)`, `resumoMotivos(motivos)` e cada texto de `detalhes` entre aspas; botões `'Manter'`, `'Remover foto'` (só com foto), `'Remover participante'` e `'Banir'` (`denuncia-<acao>-<entry_id>`, `size="sm"`, dois por linha com `fullWidth` dentro de `flex-1`, como em `ListaMembros`).
- Cada ação abre `ConfirmModal` com o título e a mensagem de `confirmacaoAcao(acao, nome)`; confirmar chama `useResolverDenuncia`; no sucesso o card some, e para remover foto o arquivo é apagado (o hook da T41 cuida); erro → `alert.showError` (ex.: `denuncia_nao_encontrada` quando outra pessoa já resolveu, e a lista recarrega).
- Tela do desafio: para o dono com `reports_open > 0`, atalho `'Denúncias'` (`desafio-atalho-denuncias`, ícone `ShieldAlert`, `contagem = reports_open`) que abre `/desafio/${id}/denuncias`; com 0, o atalho não aparece. Depois de resolver, ao voltar, o atalho e o selo da aba refletem o número novo.
- `npx tsc --noEmit` e `npx eslint` dos arquivos sem erro; `npm test` segue verde.
**Verificar:** `npx tsc --noEmit`; `npx eslint "app/desafio/[id]/denuncias.tsx" src/components/desafios/moderacao/CardDenuncia.tsx "app/desafio/[id]/index.tsx"`. Tela (chat principal, Simulador, organizador O e membros A, B e C; C com 2 lançamentos com foto): A e B denunciam o 1º lançamento de C → O recebe o push, toca e cai em Denúncias; o selo da aba e o atalho mostram 2 (duas denúncias abertas, um card). Uma conta que não é dona abrindo `/desafio/<id>/denuncias` vê o alerta de permissão e volta. "Remover foto" → confirma → o card some, o lançamento de C fica sem foto e com os mesmos pontos, o arquivo some do bucket. A denuncia o 2º → aparece com "1 pessoa denunciou"; "Manter" → some da fila e volta a aparecer para B (A continua vendo "Você denunciou…"). Repetir com "Banir" → C sai e não consegue pedir de novo.
**Notas:**
- A lista não inclui capa nem lançamento do próprio organizador (vão só para o painel): é o servidor que filtra.
- `index.tsx` foi mexido pela T45 na onda anterior (botão "…" e aviso da capa): preserve.
- A rota `/desafio/[id]/denuncias` é a que o push da T42 abre; não registre nada em `app/_layout.tsx`.

### T47 — Banco: fila de moderação do painel e bloqueio só nos Desafios (`desafios_bloqueados`)
**Onda:** 3 · **Visual:** não · **Depende de:** T44 · **Status:** finalizado
**O quê:** Migration nova com tudo que o painel admin precisa do banco: a fila de moderação (lançamentos e capas com denúncia aberta, de todos os desafios, mais antigos primeiro), as ações do admin (Restaurar, Remover foto, Banir do desafio, Bloquear usuário), a tabela `desafios_bloqueados` com bloquear/desbloquear/listar, e o bloqueio valendo no servidor: quem está bloqueado não cria nem pede entrada em desafios e sai, como banido, dos desafios em que participa. Com teste SQL. A tela do painel fica fora (repo `painel/`).
**Arquivos:** `supabase/migrations/20261231140000_desafios_moderacao_admin.sql`, `supabase/tests/desafios_moderacao_admin.test.sql`
**Da spec:**
- DS-27: "Nova página **Moderação**: itens com denúncia aberta (foto/capa, autor, desafio, motivos, nº de denúncias, se está oculto), mais antigos primeiro." "Ações: **Restaurar**, **Remover foto**, **Banir do desafio** e **Bloquear usuário** (decidido 2026-12-20: só de Desafios, em `desafios_bloqueados`; não usa `access_blocks`). Bloqueado não cria nem pede entrada em desafios (`desafios_bloqueados` → erro `desafios_bloqueado`) e sai, como `banned`, dos desafios em que está; o resto do app segue normal. Desbloquear pelo painel. Toda ação grava quem resolveu e quando; o item sai da fila." "Fotos abertas por URL assinada; só admin (`is_admin`)."
- Modelo de dados: "`desafios_bloqueados` | 2 | `user_id` PK, `motivo`, `blocked_by`, `created_at` — **decidido (2026-12-20):** bloqueio do painel vale só para Desafios; não usa `access_blocks` | sem policies; só admin por RPC". "O painel usa RPCs `admin_*` que checam `is_admin(auth.uid())`."
- DS-25: "Denúncias da capa e denúncias contra o próprio organizador vão só para a fila do painel."
- DS-24: "Capa com 2 denúncias volta para a capa pronta padrão até a revisão."
- DS-18: "Na Fase 2, também … as denúncias feitas e os bloqueios."
- Testes esperados (SQL): "`desafios_bloqueados` impede criar/entrar".
- Decisão F: "**Bloquear usuário (painel):** só de Desafios, tabela própria `desafios_bloqueados`; não usa `access_blocks`."
- Contrato deste arquivo: "Modelo de dados" (T47), as funções da T47 na tabela, "`admin_moderation_queue` (T47), retorno", "`admin_resolve_report` (T47)", "`admin_block_user` (T47)" e os códigos `denuncia_nao_encontrada`, `denuncia_acao_invalida`, `bloqueio_invalido`, `desafios_bloqueado`.
**Ler antes:**

**Ajuste da onda 2 (T44) — faz parte desta tarefa:** quando o organizador remove ou bane alguém, só as denúncias do lançamento revisado são fechadas; as de outros lançamentos dessa pessoa saem da lista e do selo, mas continuam abertas na fila do painel. Fechar também essas (como "resolvidas por remoção/banimento") ao remover/banir, ou não listá-las na fila do admin — com teste SQL. Migration NOVA depois de 20261231130000.
- `supabase/migrations/20261231130000_desafios_moderacao_organizador.sql` (T44): `_challenge_resolver_denuncias` (a reutilizar), `resolve_report` (mesma lógica de efeito no lançamento) e a agregação de `motivos`/`detalhes` do `list_challenge_reports` (a repetir na fila).
- `supabase/migrations/20261231120000_desafios_moderacao.sql` (T40): `challenge_reports`, `hidden_at`, `_challenge_denunciantes_abertos`, `_challenge_capa_em_moderacao` (a trava da capa que as ações do admin destravam).
- `supabase/migrations/20261220140000_desafios_fase1.sql`: `_desafio_recusar_professor` (334–347), `_desafio_gate_entrada` (351–383, **corpo a copiar**: a checagem nova entra logo depois do professor), `create_challenge` (775–823, para ver que chama o gate), `admin_list_challenges` (1372–1397: padrão de RPC admin com `_admin_assert()`).
- `supabase/migrations/20261221120000_desafios_ajustes_teste.sql`: `request_join_challenge` (45–112, **corpo a copiar**: a checagem nova entra logo depois de `_desafio_recusar_professor`).
- `supabase/migrations/20261014120000_painel_admin.sql`: `_admin_assert` (209–220: o que levanta para não admin) e como os testes do painel criam um admin (tabela `admin_users`).
- `supabase/tests/desafios_fase1.test.sql` (como testa `create_challenge`/`request_join_challenge` com termos aceitos e a flag) e `supabase/tests/desafios_moderacao_organizador.test.sql` (T44: helpers e cenário).
**Pronto quando:**
- `admin_moderation_queue`: não admin → erro do `_admin_assert`; admin vê, mais antigos primeiro, um item por lançamento e por capa com denúncia aberta, **inclusive** os do próprio organizador e as capas, com os campos do contrato (`oculto`, `denunciantes`, `motivos`, `detalhes`, `autor_status`, `autor_bloqueado`); item resolvido sai.
- `admin_resolve_report`: **restaurar** lançamento → `hidden_at = null`; capa → `cover_hidden_at = null` e o `challenge_detail` volta a devolver `cover_path`; **remover_foto** lançamento → `photo_status = 'removed'`, devolve o caminho; capa → `cover_path = null`, devolve `'{challenge_id}/cover.webp'`; **banir** → autor `banned` naquele desafio (autor dono ou capa → `denuncia_acao_invalida`); **bloquear** → autor em `desafios_bloqueados` e banido de todos os desafios em que é membro; toda ação fecha as denúncias abertas do item com `resolved_by` = admin, `resolved_at` e `resolution`; sem denúncia aberta → `denuncia_nao_encontrada`; alvo ou ação inválidos → `denuncia_acao_invalida`. Depois de **restaurar** ou **remover_foto** da capa, `challenge_detail.capa_em_moderacao` volta a `false` para o dono e `set_challenge_cover` volta a funcionar (a trava da T40 acaba).
- `admin_block_user`: grava a linha (motivo aparado e cortado em 200), bane as participações `active` e `pending` como membro e devolve `desafios_banidos`; o desafio que a pessoa organiza continua com ela como dona; id inexistente → `bloqueio_invalido`; repetir atualiza o motivo sem erro. `admin_unblock_user` apaga a linha e os banimentos ficam. `admin_list_desafios_bloqueados` lista com nome de quem bloqueou.
- Gate: bloqueado chamando `create_challenge` ou `request_join_challenge` (com termos aceitos e liberado) → `desafios_bloqueado`; depois de desbloqueado, cria normalmente; professor continua recebendo `desafios_indisponivel`; o resto do comportamento das duas RPCs igual (o teste antigo `desafios_fase1.test.sql` segue passando).
- RLS: `desafios_bloqueados` sem select/insert direto para `authenticated` (`_t_rls` recusa); todas as `admin_*` com `grant execute` a `authenticated` e recusando quem não é admin.
- Exclusão de conta: apagar o `profiles` bloqueado leva a linha de `desafios_bloqueados`; apagar o admin que bloqueou deixa `blocked_by = null`.
- Migration idempotente; `NOTICE 'DESAFIOS_MODERACAO_ADMIN: ALL PASS'`.
**Verificar:** chat principal, depois de aplicar as três migrations no banco local: `docker exec -i supabase_db_nutrion psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/desafios_moderacao_admin.test.sql`; e `desafios_moderacao.test.sql`, `desafios_moderacao_organizador.test.sql` e `desafios_fase1.test.sql` continuam passando.
**Notas:**
- `request_join_challenge` não usa `_desafio_gate_entrada` (tem checagens próprias): as duas funções são copiadas e ganham a chamada a `_desafio_recusar_bloqueado`. Mantenha assinatura e retorno (`jsonb` com `{erro}` para código inválido e muitas tentativas).
- `access_blocks` (bloqueio do app inteiro) **não** é usado aqui.
- A T40 trava a troca da capa enquanto `_challenge_capa_em_moderacao` é verdadeira (denúncia de capa aberta ou `cover_hidden_at` preenchido). Por isso `restaurar` e `remover_foto` da capa precisam zerar `cover_hidden_at` **e** fechar as denúncias; `bloquear` na capa mantém `cover_hidden_at` (a capa segue oculta e travada para o dono bloqueado — é de propósito).
- O painel apaga o arquivo de `foto_para_apagar` com a própria sessão de admin (policy `challenge_media_delete_moderacao` da T44) e abre as fotos por URL assinada (o admin já lê tudo pelo `_challenge_media_pode_ler`).
- Para o painel: deixe no topo da migration um comentário curto listando as funções `admin_*` e o que cada uma devolve (a tela do painel será feita à parte, a partir dele).

## Ajustes do teste (2026-12-30)

Feitos nas próprias migrations da fase (ainda não aplicadas em produção):

- **Remover participante e banir** (organizador e painel) deixam o lançamento **"Removido pela moderação"** de vez: `challenge_entries.removed_at` + `hidden_at` preenchidos, foto visível vira `removed` e volta em `foto_para_apagar`. `_challenge_moderacao` ganha `p_removido` e devolve `'removido'` para todos, inclusive o autor se voltar; não recebe denúncia nova.
- **Selo, `reports_open` e o chip do card** contam **itens** (lançamentos distintos), não denúncias (decisão do dono, no lugar da letra do DS-28): 1 lançamento com 2 denúncias = "1 para revisar".
- `my_challenges` ganha `reports_open` no fim (drop + create, na 20261231130000) e o topo do card não inclui quem eu bloqueei.
- Texto do "Manter": volta para todos, **menos para quem denunciou**.
