# Tarefas — Importar treino: Fase A (exercício público com aprovação + extração mais robusta)

- **Spec de origem:** `.specs/features/2026-12-29-importar-treino-pdf/spec.md`
- **Escopo deste plano:** Fase A, que sai por OTA na 1.6.0. Exercício público/privado com pedido pendente e aprovação do admin (CA-01 a CA-07; do CA-04 só o que o banco fornece: funções `admin_*`, extensões, contador e lista); robustez da extração que já vale para a importação por imagens e texto (CA-10 a CA-17, incluindo a cota por plano do D2 e o modelo de visão padrão novo); e os testes da Fase A (fixtures 3 e 6 do CA-40, a parte do CA-41 sem PDF e as 2 chamadas reais da Fase A do CA-42).
- **Fora deste plano:** a tela da fila no painel (repo separado `../painel`, CA-04 do lado da interface); toda a Fase B (CA-20 a CA-27: PDF, `expo-document-picker`, módulo nativo, `pdfLayout`, `mergeBatches`, detecção de página sem texto, build 1.7.0); fixtures de PDF 1, 2, 4, 5, 7, 8 e 9.
- **Data:** 2026-12-29
- **Branch:** `feature/importar-treino-pdf`
- Ids T01–T14. Nenhum `tasks*.md` existia antes desta pasta.

## Ondas

| Onda | Tarefas |
|---|---|
| 1 | T01 — Banco: pedido de inclusão no catálogo (colunas, trigger, trava) · T02 — Parser de prescrição e composição das notas · T03 — Casamento de nomes com a base (normalização, sinônimos, similaridade) |
| 2 | T04 — Banco: funções do admin para aprovar, recusar e juntar · T05 — Schema estrito da IA e validador da saída · T06 — Prompt versionado com exemplos (few-shot) |
| 3 | T07 — Cota diária de importação por plano (servidor + tela) · T08 — Funções puras: nome em capitalização de frase, máscara de dados pessoais, pareamento bi/tri-set |
| 4 | T09 — Edge `coach-import-workout-ai`: extração estruturada, resiliente e casada · T10 — Salvar importação: Privado/Público na prévia, pedido, nome e par no save |
| 5 | T11 — Formulário manual e seletor com a regra do pedido · T12 — Prévia: o que a IA entendeu, Confira/Revise, Trocar e Parecidos |
| 6 | T13 — Prévia: observações, trechos não entendidos, prévia vazia e bi-set · T14 — Verificação final com IA real (2 chamadas) e fixtures 3 e 6 |

## Cobertura dos critérios (Fase A)

| Critério | Tarefas |
|---|---|
| CA-01 Escolha Privado/Público na prévia, atalho "Marcar todos", nome em capitalização de frase | T08 (função pura do nome), T10 (escolha, atalho, save grava pedido e nome) |
| CA-02 Pedido de inclusão no banco (colunas, trigger, cliente antigo cai na fila, pedir de novo) | T01 |
| CA-03 Formulário manual com a mesma regra, selos "Em análise"/"Recusado"/"Aprovado" | T11 (usa T01) |
| CA-04 Painel: fila (só banco: lista, contador, parecidos por `pg_trgm`+`unaccent`, filtro de legado) | T04 |
| CA-05 Aprovar (mesmo id, duplicado global falha, `requires_lower_limbs` null bloqueia) | T04 |
| CA-06 Recusar (motivo obrigatório até 200) | T04 |
| CA-07 Juntar (repontar as 3 tabelas, apagar pedido, destino global e visível, teste das FKs) | T04 |
| CA-10 Saída estruturada `json_schema` strict, validador, fallback `json_object`, compatibilidade | T05 (schema + validador), T09 (chamada, fallback, resposta compatível) |
| CA-11 Prompt few-shot versionado + `parsePrescription` | T02 (parser), T06 (prompt), T09 (exemplos passam pelo validador) |
| CA-12 Bi-set/tri-set viram par; prévia mostra e desfaz; save aceita par opcional | T08 (regra pura), T09 (saída pareada), T10 (save aceita par), T13 (prévia mostra, desfaz e envia) |
| CA-13 Casamento de nomes (`exerciseMatch.ts`, sinônimos, escopo sem ocultos, empate prefere o do professor, novo repetido vira um) | T03 (módulo + testes), T09 (escopo da consulta, deduplicação na saída), T10 (chave normalizada no save) |
| CA-14 Prévia mostra o que a IA entendeu e deixa corrigir | T12 (casado, "na ficha", Confira, Revise, Trocar, Parecidos), T13 (observações, quadro de observações gerais, trechos não entendidos) |
| CA-15 Quando a IA não entende quase nada | T13 |
| CA-16 `groqRetry`, visão `qwen/qwen3.8-27b`, `max_tokens`, cota por plano, logs sem conteúdo | T07 (cota no servidor e na tela), T09 (modelo, retry/failover, `max_tokens`, logs), T14 (mede `max_tokens` com resposta real) |
| CA-17 Dados pessoais (prompt ignora; texto mascarado antes da chamada) | T06 (regra no prompt), T08 (máscara pura), T09 (aplica no caminho de texto) |
| CA-40 Fixtures (só a parte da Fase A: estilos 3 e 6, sem PDF) | T14 |
| CA-41 Lógica pura no vitest (sem IA) — parte da Fase A | T02, T03, T05, T06, T07, T08, T09, T10, T12, T13 (vitest); T01, T04 (testes SQL, inclusive o das FKs) |
| CA-42 IA real: 1 chamada com imagem (fixture 3) e 1 com texto (fixture 6), respostas salvas | T14 |

## Regras que valem para todas as tarefas

- App Expo SDK 54 / React Native 0.81 + expo-router 6 + NativeWind + TanStack Query + Supabase. **O app não roda no navegador:** todas as tarefas têm Visual = não. O implementador termina como `finalizado`; o teste de tela é do chat principal (Simulador iOS / emulador Android). Mantenha os textos de tela exatamente como estão aqui e ponha `testID` nos elementos novos.
- **Sai por OTA na 1.6.0:** nenhuma dependência npm nova, nenhum módulo nativo, nada de `app.config.ts`, `package.json` ou lockfile. Sem `zod` (não está instalado).
- **Regra de negócio em função pura com teste vitest, TDD (teste vermelho primeiro).** O vitest só pega `src/lib/**/*.test.ts`, `supabase/functions/**/*.test.ts` e `scripts/lib/**/*.test.mjs`. Edge function: lógica pura em módulo `.ts` em `supabase/functions/_shared/` **sem import Deno nem URL** (padrão `supabase/functions/_shared/groqRetry.ts` + `groqRetry.test.ts`); o `index.ts` só orquestra. Entre módulos de `_shared`, importar com extensão `.ts` (ex.: `import { tierAtLeast } from './tier.ts'`), que funciona no Deno e no vitest. Dados (sinônimos, siglas) ficam em `.ts`, não em `.json`, para o Deno importar sem `assert`.
- Suíte: `npm test`. Qualidade do app: `npx tsc --noEmit` e `npx eslint <arquivos da tarefa>`. O `tsconfig.json` **exclui `supabase/`** e não há `deno` instalado: código de edge function não tem typecheck local — por isso a lógica vai para módulos puros testados, e o `index.ts` fica fino.
- **Banco:** Supabase remoto e único (produção). Só migration **nova** (`20261229xxxxxx`), idempotente; **não editar** migrations já aplicadas. **Nunca** rodar `supabase db push`, `supabase start`, `supabase db reset`, `supabase functions deploy`, nem alterar dados ou storage. Testes SQL em `supabase/tests/*.test.sql` no padrão do projeto (transação + `ROLLBACK`, `NOTICE "...: ALL PASS"` no fim), rodados depois pelo chat principal no banco local.
- **IA:** nenhuma chamada real à Groq, exceto a T14 (no máximo 2, uma vez). O resto com fixtures e `vi.stubGlobal('fetch', ...)`.
- Tudo em pt-BR com acentuação (textos, comentários, mensagens). Commits Conventional Commits em pt-BR com scope `import` (ex.: `feat(import): pedido de inclusão no catálogo`).
- Erro mostrado ao usuário: `alert.showError(err)`; aviso que não é erro: `alert.showAlert({ title, message, type, confirmLabel?, onConfirm? })` (`useAlert` de `src/components/GlobalAlertProvider.tsx`).
- `Button` é `fullWidth` por padrão: em linha com dois botões, `fullWidth={false}`.

## Contrato (fixo para as 14 tarefas)

**Banco — colunas novas em `public.exercises` (T01):**

| Coluna | Tipo | Regra |
|---|---|---|
| `public_request_status` | `text null` | `check (public_request_status in ('pendente','aprovado','recusado'))`; null = nunca pediu |
| `public_requested_at` | `timestamptz null` | quando o pedido (atual) foi feito |
| `public_reviewed_at` | `timestamptz null` | quando o admin aprovou/recusou |
| `public_review_note` | `text null` | motivo da recusa; `check (char_length(public_review_note) <= 200)` |
| `created_by` | `uuid null references public.profiles(id) on delete set null` | professor que criou; sobrevive à aprovação (`owner_id` vira null) |

Tipo do app (`src/types/database.ts`, T01): `export type ExercisePublicRequestStatus = 'pendente' | 'aprovado' | 'recusado';` e, em `Exercise`, `public_request_status: ExercisePublicRequestStatus | null; public_requested_at: string | null; public_reviewed_at: string | null; public_review_note: string | null; created_by: string | null;`.

**Banco — funções do admin (T04),** todas `security definer`, `set search_path = public`, `perform public._admin_assert();` no começo, `revoke all ... from public, anon` + `grant execute ... to authenticated`:

| Função | Devolve / efeito | Erros (mensagem exata) |
|---|---|---|
| `admin_list_exercise_requests(p_kind text default 'pendentes', p_limit int default 50, p_offset int default 0)` | `table(id, name, group_slug, group_name, modality, equipment, image_urls, requires_lower_limbs, owner_id, owner_name, created_by, public_request_status, public_requested_at, created_at, usage_routines int, usage_templates int, similar jsonb, total_count int)`. `p_kind = 'pendentes'`: `public_request_status = 'pendente'`, mais antigo primeiro (`public_requested_at asc`). `p_kind = 'legado'`: `visibility = 'publico' and owner_id is not null`, `created_at asc`. `similar` = até 3 `{id, name, group_slug, similarity}` do catálogo global (`owner_id is null`, `archived_at is null`), por `extensions.similarity(extensions.unaccent(lower(...)), ...)` | `invalid_kind` (22023) |
| `admin_count_exercise_requests()` | `jsonb {pendentes int, legado int}` | — |
| `admin_approve_exercise_request(p_id uuid)` | na mesma linha: `owner_id = null`, `visibility = 'publico'`, `created_by = coalesce(created_by, owner_id antigo)`, `public_request_status = 'aprovado'`, `public_reviewed_at = now()`, `public_review_note = null`. Vale para pendente e para legado | `exercise_not_found` (P0002); `Já existe no catálogo — use Juntar` (23505); `classifique 'exige membros inferiores' antes de aprovar` (22023); `not_a_request` (22023) se não for pendente nem legado |
| `admin_reject_exercise_request(p_id uuid, p_note text)` | `public_request_status = 'recusado'`, `public_reviewed_at = now()`, `public_review_note = btrim(p_note)`; segue `exclusivo` do professor | `exercise_not_found`; `Informe o motivo da recusa (até 200 caracteres)` (22023) se vazio ou > 200; `not_a_request` se não estiver pendente |
| `admin_merge_exercise_request(p_id uuid, p_target_id uuid)` | numa transação: `exercise_id = p_target_id` onde era `p_id` em cada tabela de `_exercise_ref_tables()`; `delete` do pedido. `exercise_name` não muda | `exercise_not_found`; `O destino precisa ser do catálogo global e não pode estar oculto` (22023); `not_a_request` se `p_id` não tiver `owner_id` |
| `_exercise_ref_tables()` | `text[]` fixo: `{'workout_routine_exercises','workout_template_exercises','workout_logs'}` (sem `grant`, uso interno) | — |

**Edge `coach-import-workout-ai` — resposta 200 (T09; app lê em T12/T13).** Todos os campos atuais continuam; os novos são opcionais para o app:

```ts
{
  workouts: Array<{
    name: string; modality: Modality; group_slug: string | null;          // atuais
    day_label?: string | null; notes?: string | null; source_pages?: number[];
    exercises: Array<{
      name: string; equipment: string | null; sets: number | null;          // atuais
      reps_min: number | null; reps_max: number | null; duration_min: number | null;
      notes: string | null;            // composeNotes (descanso, cadência, técnica, carga, obs.)
      suggested_group_slug: string; matched_exercise_id: string | null;
      match_confidence: 'high' | 'medium' | 'low';
      name_raw?: string; matched_name?: string | null;
      match_candidates?: Array<{ id: string; name: string }>;               // até 3
      reps_text?: string | null; duration_sec?: number | null; rest_sec?: number | null;
      load_text?: string | null; technique?: Technique; superset_group?: string | null;
      cadence?: string | null; is_warmup?: boolean; is_cardio?: boolean;
      confidence?: 'alta' | 'media' | 'baixa'; source_text?: string | null;
      pair_key?: string | null; pair_role?: 'principal' | 'conjunto' | null;
    }>;
  }>;
  general_notes?: string | null;
  unparsed_segments?: Array<{ text: string; page: number | null; reason: string }>;
}
```

`Technique = 'normal' | 'bi_set' | 'tri_set' | 'circuito' | 'drop_set' | 'rest_pause' | 'piramide' | 'isometria' | 'falha' | 'outro'`. Erros: 402 `{ error: 'needs_upgrade', feature: 'coach_import_workout' }`; 429 `{ error: 'daily_limit', limit, tier }`; 429 `rate_limit` (como hoje); 502 `{ error: 'parse_failed', detail: 'IA devolveu formato inválido.' }`.

**Schema da IA (T05)** = o do CA-10 **mais `group_slug` em cada exercício** (decisão deste plano: a resposta compatível precisa de `suggested_group_slug` por exercício, e o grupo do treino não serve — "Peito/Tríceps" tem exercício de tríceps; o grupo também é desempate no casamento).

**Edge `coach-save-imported-workout` — corpo (T10).** Campos novos opcionais; cliente antigo segue igual:
- `ref` `kind: 'new'` ganha `public_request?: boolean` (true = escolheu Público → pedido `pendente`).
- cada exercício ganha `pair_key?: string | null` e `pair_role?: 'principal' | 'conjunto' | null`.
- resposta ganha `requested_public_count: number`.

**Cota (T07):** `coachImport` por tier em `supabase/functions/_shared/aiQuota.ts`: `free 0, pro 1, premium 5, elite 10`; tier desconhecido = free. Espelho no app em `src/lib/aiQuota.ts`.

---

### T01 — Banco: pedido de inclusão no catálogo (colunas, trigger, trava)
**Onda:** 1 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** Migration nova que cria as colunas do pedido de inclusão em `exercises`, um trigger que transforma "público" de professor em pedido pendente (inclusive para a 1.6.0 sem OTA e qualquer cliente antigo), uma trava que impede o professor de se autoaprovar, o backfill de `created_by`, os tipos no app e o teste SQL.
**Arquivos:** `supabase/migrations/20261229160000_exercicio_pedido_publico.sql`, `supabase/tests/exercicio_pedido_publico.test.sql`, `src/types/database.ts`, `src/lib/exercisePayload.test.ts`
**Da spec:**
- CA-02: "Colunas novas em `exercises`: `public_request_status` (`null` | `pendente` | `aprovado` | `recusado`), `public_requested_at`, `public_reviewed_at`, `public_review_note` (motivo da recusa) e `created_by` (professor que criou; `on delete set null` — guarda o crédito depois que `owner_id` vira null na aprovação)."
- "Regra no banco (trigger `before insert or update`): QUANDO quem grava não é admin E a linha tem `owner_id` E pede `visibility = 'publico'`, ENTÃO grava `visibility = 'exclusivo'` e `public_request_status = 'pendente'`. Assim a 1.6.0 sem OTA e qualquer cliente antigo também caem na fila, sem erro."
- "Exercício pendente ou recusado continua exclusivo: o seletor de outros professores nunca o vê."
- "Professor pode pedir de novo um recusado (volta a `pendente`), depois de editar ou não."
- Decisão 1: "Público = pedido de inclusão, não publicação direta. Vale para a importação e para o formulário manual (uma regra só). O banco garante isso (trigger)."
- CA-04: "A migration **não** mexe nos [públicos de professor antigos]."
- Estado atual: RLS de `exercises` lê público, o próprio e o do seu professor; insert só professor premium; update/delete só o dono. `visibility` tem default `'publico'`.
**Ler antes:**
- `supabase/migrations/20261203190000_exercicios_classificacao_ajustes.sql` (o padrão a imitar: `_is_admin_caller()`, a trava `_exercises_classification_guard_trg` que devolve colunas ao valor antigo para usuário comum, o nome do trigger `exercises_a_...` para ordenar, `revoke all on function`).
- `supabase/migrations/20260826050000_coach_custom_exercises.sql` (colunas `owner_id` → `profiles(id) on delete cascade`, `visibility` default `'publico'`, check `exercises_visibility_check`, índices únicos parciais, policies `exercises_select_visible`/`exercises_insert_premium_coach`/`exercises_update_own`).
- `supabase/tests/exercicios_classificacao.test.sql` (como monta o teste: `begin`, `session_replication_role`, helpers `_t_err` e `_t_as(uid)` que setam `request.jwt.claims`, usuários `auth.users` + `admin_users` + `profiles`, `assert ... , 'mensagem'`, `ROLLBACK`).
- `src/types/database.ts` linhas 175–212 (tipo `Exercise` e `ExerciseVisibility`, estilo dos comentários JSDoc).
- `src/lib/exercisePayload.test.ts` linhas ~22–45 (helper `exercise(over)`: o único literal de `Exercise` completo do projeto; quebra o `tsc` se os campos novos obrigatórios não estiverem nele).
**Pronto quando:**
- Colunas, checks, comentários e índice parcial `exercises_public_request_pending_idx on (public_requested_at) where public_request_status = 'pendente'` criados de forma idempotente (`add column if not exists`, `do $$ if not exists (select 1 from pg_constraint ...)`).
- Backfill: `created_by = owner_id` onde `owner_id is not null and created_by is null` (não mexe em `visibility` nem em status), escrito na migration **antes** do `create trigger exercises_b_public_request` (ver Notas). O teste SQL abre, antes de inserir qualquer dado, com o assert `(select count(*) from exercises where owner_id is not null and created_by is null) = 0` (as linhas antigas de professor já no banco local ficaram com `created_by` preenchido pelo backfill) e tem outro de que um update posterior pelo professor numa dessas linhas mantém o `created_by`.
- Trigger `exercises_b_public_request` (`before insert or update`, função `_exercises_public_request_trg`, `set search_path = public`, `revoke all ... from public`) cumpre o teste SQL nos casos: (a) professor insere com `publico` → fica `exclusivo` + `pendente` + `public_requested_at` preenchido + `created_by` = professor; (b) professor insere `exclusivo` → status null; (c) professor edita um recusado pedindo `publico` → `pendente`, `public_reviewed_at` e `public_review_note` limpos; (d) professor tenta gravar `public_request_status = 'aprovado'`/`'recusado'`, `public_reviewed_at`, `public_review_note` ou trocar `created_by` → valores antigos (insert: null/autor); (e) professor manda `exclusivo` + `public_request_status = null` num pendente → cancela (status null); (f) admin (via `_t_as(admin)`) grava livre; (g) linha sem `owner_id` não é tocada; (h) outro professor não lê (RLS) o pendente nem o recusado; (i) linha legada `publico` de professor editada mantendo `publico` **continua `publico`** (ver Notas); (j) pendente editado mantendo Público não reinicia `public_requested_at`.
- Tipos novos em `src/types/database.ts` conforme o Contrato; o helper `exercise()` de `src/lib/exercisePayload.test.ts` ganha os 5 campos novos com `null` (`public_request_status`, `public_requested_at`, `public_reviewed_at`, `public_review_note`, `created_by`), sem mudar nenhum teste; `npx tsc --noEmit` sem erro novo e `npx vitest run src/lib/exercisePayload.test.ts` verde.
**Verificar:** `npx tsc --noEmit` · `npx vitest run src/lib/exercisePayload.test.ts`. Teste SQL (chat principal, depois de aplicar no banco local): `docker exec -i supabase_db_nutrion psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/exercicio_pedido_publico.test.sql` → `NOTICE "EXERCICIO_PEDIDO_PUBLICO: ALL PASS"`.
**Notas:**
- "Quem grava não é admin" = `not public._is_admin_caller()`. Vale para **qualquer** papel não admin, inclusive `service_role` (a edge de save roda com service role e `auth.uid()` null): diferente da trava de classificação, aqui não há exceção para service role. Linhas sem `owner_id` (catálogo global, migrations) nunca são tocadas, então o admin e as migrations não são afetados.
- Transições que o não admin pode fazer em `public_request_status`: manter; `null`/`recusado` → `pendente` (por `visibility = 'publico'` ou mandando `'pendente'` direto, que é o que a edge de save faz); `pendente` → `null` (cancelar). Qualquer outro valor volta ao antigo (update) ou vira null (insert). Ao virar `pendente`, o servidor grava `public_requested_at = now()`; se já era pendente, mantém.
- Decisão deste plano sobre o legado (casa com "a migration não mexe neles"): converter só quando é `INSERT` ou quando `OLD.visibility <> 'publico'`. Sem isso, o dono de um exercício legado público que só corrigisse o nome o tiraria do catálogo de outros professores que já o usam (a RLS esconderia imagem e vídeo dos treinos deles). Esses legados ficam para o admin aprovar ou juntar (T04).
- `created_by` no insert por não admin: `coalesce(auth.uid(), new.owner_id)`; no update por não admin: sempre o antigo.
- **Ordem na migration: colunas → backfill → função → trigger.** A migration roda como `postgres` sem JWT, então `_is_admin_caller()` é false nela; se o `update ... set created_by = owner_id` rodasse depois do `create trigger`, a regra acima ("no update por não admin, `created_by` é sempre o antigo") o desfaria em silêncio e o backfill não teria efeito. O mesmo vale para o teste SQL: dados legados se montam com `set local session_replication_role = replica` (como em `exercicios_classificacao.test.sql`) ou como admin (`_t_as(admin)`).
- `src/lib/exercisePayload.test.ts` é tocado só no helper; a T11 (onda 5) volta nele para os testes novos.
- A trava de classificação (`exercises_a_classification_guard`) continua; nome `exercises_b_...` roda depois dela e antes de `exercises_classify`.

### T02 — Parser de prescrição e composição das notas
**Onda:** 1 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** Módulo puro que lê o texto de prescrição de uma ficha ("4x10-8", "12-10-8", "3xF", "1'30\"", "cadência 3010", "20 min esteira"...) e devolve séries, faixa de reps, duração, descanso, cadência, técnica e cárdio; e a função que compõe as notas do exercício a partir de descanso, cadência, técnica e carga.
**Arquivos:** `supabase/functions/_shared/prescription.ts`, `supabase/functions/_shared/prescription.test.ts`
**Da spec:**
- CA-11, tabela de regras que o prompt e o parser seguem ("o parser puro `parsePrescription` implementa as mesmas, testado"):

  | Na ficha | Resultado |
  |---|---|
  | `3x12` | 3 séries, 12–12 |
  | `4x10-8` / `4x8 a 10` | 4 séries, 8–10 |
  | `12-10-8` / `12/10/8` | 3 séries, 8–12, técnica pirâmide, nota "12-10-8" |
  | `3x até a falha` / `3xF` | 3 séries, reps null, técnica falha |
  | `isometria 30s` / `prancha 3x30"` | `duration_sec` 30 (3 séries), técnica isometria |
  | `descanso 60s` / `1'30"` / `1min30` | `rest_sec` 60 / 90 / 90 |
  | `cadência 3010` / `3-0-1-0` | `cadence` "3010" |
  | `drop set`, `rest-pause`, `bi-set com…`, `tri-set`, `conjugado`, `circuito` | técnica correspondente + `superset_group` |
  | `20 min esteira` / `bike 15'` | `is_cardio`, `duration_sec` |
- Decisão 5: "Descanso, cadência, técnica e carga vão para `notes`, compostos por função pura. Sem coluna nova em rotina."
- CA-41: "`parsePrescription` (todas as linhas da tabela do CA-11 e variações), `composeNotes`".
**Ler antes:** `supabase/functions/_shared/groqRetry.ts` + `groqRetry.test.ts` (estilo de módulo puro sem import externo e de teste `describe/it` em pt-BR com o motivo no comentário); `src/lib/text.ts` (`foldText`: tirar acento e caixa — copie a ideia, não importe de `src/`).
**Pronto quando:**
- `parsePrescription(texto: string): Prescription` com `Prescription = { sets: number | null; reps_min: number | null; reps_max: number | null; duration_sec: number | null; rest_sec: number | null; cadence: string | null; technique: Technique | null; is_cardio: boolean; superset_label: string | null; pyramid_text: string | null }` (exporte também o tipo `Technique` com os 10 valores do Contrato). Campo não identificado = null; nunca lança.
- Cada linha da tabela vira pelo menos um teste, mais variações: maiúsculas, espaços (`4 x 10`), `x`/`X`/`×`, `reps`/`rep`, `seg`/`s`/`"`, `min`/`'`, `"descanso: 1 min"`, faixa invertida `4x8-10` = `4x10-8`, `3 séries de 12`, texto sem prescrição → tudo null.
- `bi-set com …`/`conjugado` → `bi_set`; `tri-set` → `tri_set`; `circuito` → `circuito`; `drop set`/`drop-set` → `drop_set`; `rest-pause`/`rest pause` → `rest_pause`; `superset_label` traz o texto depois de "com" quando houver.
- `composeNotes({ technique, pyramid_text, rest_sec, cadence, load_text, notes }): string | null` com formato fixo: partes na ordem técnica → descanso → cadência → carga → observação, separadas por `" · "`. Técnica `normal`/null não entra; rótulos: `Bi-set`, `Tri-set`, `Circuito`, `Drop set`, `Rest-pause`, `Pirâmide 12-10-8` (com `pyramid_text`), `Isometria`, `Até a falha`, `Outro` não entra. Descanso: `Descanso 45s`, `Descanso 1min`, `Descanso 1min30`. Cadência: `Cadência 3010`. Carga: `Carga: <load_text>`. Sem nenhuma parte → null. Testes cobrem o formato.
**Verificar:** `npx vitest run supabase/functions/_shared/prescription.test.ts`
**Notas:** O parser é chamado pelo validador (T05) para preencher o que a IA deixou vazio a partir de `reps_text`; ele não precisa entender nome de exercício. Cuidado para "12-10-8" (pirâmide, 3 séries) não ser lido como faixa e para "3010" só valer como cadência quando vier com a palavra cadência ou no formato `3-0-1-0`. `sets` válido 1–20, reps 1–100: fora disso, null (o validador faz o mesmo).

### T03 — Casamento de nomes com a base (normalização, sinônimos, similaridade)
**Onda:** 1 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** Módulo puro que casa o nome que a IA leu da ficha com o catálogo de exercícios visível ao professor (normalização com abreviações, lista curada de sinônimos, Jaccard de tokens + Dice de bigramas, desempate por equipamento e grupo, preferência pelo exercício do próprio professor), com catálogo-amostra em fixture e limiares ajustados pelos testes. Substitui o `findBestMatch` da edge (a troca no `index.ts` é da T09).
**Arquivos:** `supabase/functions/_shared/exerciseMatch.ts`, `supabase/functions/_shared/exerciseMatch.test.ts`, `supabase/functions/_shared/exerciseSynonyms.ts`, `supabase/functions/_shared/fixtures/catalogo-amostra.json`
**Da spec:**
- CA-13: "Módulo puro `supabase/functions/_shared/exerciseMatch.ts` (testável no vitest) substitui o `findBestMatch` atual:
  1. **Normalização:** caixa, acentos, pontuação, plural simples, stopwords, e abreviações comuns (`c/`→com, `hal`/`HBC`→halter, `BB`/`barra`, `maq`/`máq`→máquina, `uni`→unilateral, `pron.`→pronada, `sup.`→supinada, `alt.`→alternado, `inc.`→inclinado, `dec.`→declinado, `cav.`→cavalinho, `pol.`→polia).
  2. **Sinônimos** (lista curada, um arquivo de dados): pulldown/pulley frente → puxada alta; leg 45/leg press 45°; extensora → cadeira extensora; flexora/mesa → mesa flexora; peck deck/voador → crucifixo máquina; hip thrust → elevação pélvica; gêmeos → panturrilha; remada T → remada cavalinho; stiff; terra; supino com barra → supino reto (barra); crunch → abdominal supra; etc. Revisável sem mexer no algoritmo.
  3. **Similaridade:** igual normalizado ou via sinônimo = alta; senão combinação de Jaccard de tokens e Dice de bigramas de caracteres, com o equipamento e o grupo como desempate (grupo divergente rebaixa a nota).
  4. Escopo: só exercícios visíveis ao professor (público + os dele), **sem os ocultos** (`archived_at`); empate prefere o do próprio professor."
- "Saída por exercício: `matched_exercise_id`, `match_confidence` (`high` ≥ 0,85 / `medium` 0,6–0,85 / `low`) e até 3 `match_candidates` (`id`, `name`). Limiares ajustados pelos testes (CA-41), não por palpite."
- "Mesmo exercício novo repetido em vários treinos da importação vira **um** exercício novo (chave normalizada)."
- CA-41: "`exerciseMatch` (catálogo-amostra exportado do banco como fixture; casos de sinônimo, abreviação, falso positivo que **não** pode casar, ex.: 'rosca direta' × 'rosca martelo')".
- Decisão 4: "Nada de catálogo no prompt. A IA extrai o nome como está escrito e um nome normalizado; o casamento com a base é feito no código (determinístico, testável, sem a IA 'forçar' correspondência)."
**Ler antes:**
- `supabase/functions/coach-import-workout-ai/index.ts`, funções `findBestMatch`, `normalize`, `jaccardTokens` e `STOPWORDS` no fim do arquivo (o que está sendo substituído e o limiar 0,6 de hoje).
- `scripts/data/descricoes-exercicios.json` (521 exercícios do catálogo, chave `grupo::nome`, campos `grupo`, `nome`, `equipamento`): fonte da fixture.
- `.specs/project/STATE.md` seção "Poluição do catálogo global por import de IA" (linhas ~858–875: as 13 linhas em CAIXA ALTA, ex.: `PULLEY FRENTE`, `EXTENSÃO`, `FLEXÃO MESA`, `REMADA CURVADA PRON.` — bons casos de teste).
**Pronto quando:**
- `catalogo-amostra.json` gerado uma vez a partir do `descricoes-exercicios.json` (array de `{ id, name, group_slug, equipment, owner_id }`, ids estáveis `cat-0001`…, `owner_id` null), mais as 13 linhas em CAIXA ALTA do STATE (globais) e 3 a 5 exercícios fictícios de professor (`owner_id: 'prof-1'`) para testar a preferência no empate.
- API: `normalizeExerciseName(nome: string): string` (chave normalizada, usada também para deduplicar novos), `buildMatcher(catalogo: CatalogItem[], opts: { coachId: string })` que pré-calcula as normalizações e devolve `match(entrada: { name: string; name_raw?: string | null; equipment?: string | null; group_slug?: string | null }): MatchResult`, com `CatalogItem = { id; name; group_slug: string | null; equipment: string | null; owner_id: string | null }` e `MatchResult = { matched_exercise_id: string | null; match_confidence: 'high' | 'medium' | 'low'; matched_name: string | null; match_candidates: Array<{ id: string; name: string }>; score: number }`. `low` → `matched_exercise_id` null e candidatos preenchidos (até 3, melhores notas acima de um piso).
- `exerciseSynonyms.ts` exporta a lista curada (e as abreviações), só dados; os destinos apontam para nomes/termos que existem na fixture (confira os nomes reais do catálogo, ex.: "Puxada frontal (pulley)", "Leg press 45°").
- Testes cobrem: cada sinônimo e abreviação da spec; as 13 linhas em CAIXA ALTA casando com o exercício bom equivalente quando ele existe; falsos positivos que **não** casam como `high`/`medium` ("rosca direta" × "rosca martelo", "supino reto" × "supino inclinado", "cadeira extensora" × "cadeira flexora", "leg press" × "leg press horizontal" se existir); grupo divergente rebaixa; empate prefere `owner_id === coachId`; nome vazio → `low` sem candidatos; `normalizeExerciseName("SUPINO  RETO c/ HBC")` = `normalizeExerciseName("supino reto com halter")`.
- Os limiares finais (0,85/0,6 ou ajustados) ficam em constantes exportadas, com comentário dizendo qual teste os sustenta.
- 521 itens × 30 exercícios casam em < 200 ms no teste (CPU da edge é 2 s).
**Verificar:** `npx vitest run supabase/functions/_shared/exerciseMatch.test.ts`
**Notas:** Não filtrar ocultos/visibilidade aqui: o escopo (público + do professor, `archived_at is null`) é a consulta da edge (T09); o módulo recebe o catálogo já filtrado. Sinônimo resolve para o termo canônico **antes** da similaridade. "Plural simples": tirar `s` final de tokens com mais de 3 letras (cuidado com "biceps", "triceps": normalize os dois lados igual).

### T04 — Banco: funções do admin para aprovar, recusar e juntar
**Onda:** 2 · **Visual:** não · **Depende de:** T01 · **Status:** finalizado
**O quê:** Migration nova com as extensões `pg_trgm` e `unaccent` e as funções `admin_*` que o painel vai usar: listar pedidos (e os públicos legados) com uso e parecidos do catálogo global, contar, aprovar mantendo o mesmo id, recusar com motivo e juntar com um global repontando as referências. Com teste SQL, incluindo o que compara a lista de tabelas repontadas com as FKs reais para `exercises(id)`.
**Arquivos:** `supabase/migrations/20261229170000_exercicio_pedido_admin.sql`, `supabase/tests/exercicio_pedido_admin.test.sql`
**Da spec:**
- CA-04: "listando os pendentes do mais antigo para o mais novo: miniatura, nome, grupo, modalidade, equipamento, professor, data do pedido, uso (rotinas + modelos) e até 3 **parecidos do catálogo global** (similaridade de nome por `pg_trgm` + `unaccent`, extensões habilitadas na migration)." "Cada linha tem **Aprovar**, **Recusar** e **Juntar com…**. Todas as funções novas são `security definer`, com o mesmo check de admin das `admin_*` existentes e `search_path` fixo." "O filtro 'Públicos de professor (antigos)' lista os que já estão `publico` com `owner_id` de professor (legado, publicados direto antes desta spec) para o admin poder aprovar ou juntar também. A migration **não** mexe neles." Aba com **contador**.
- CA-05: "QUANDO o admin aprova (podendo antes corrigir nome, grupo, modalidade, equipamento e classificação no formulário que já existe), ENTÃO na mesma linha: `owner_id = null`, `visibility = 'publico'`, `created_by` preservado, `public_request_status = 'aprovado'`, `public_reviewed_at = now()`. O `id` não muda." "QUANDO já existe global com o mesmo `(grupo, nome)`, ENTÃO a aprovação falha com 'Já existe no catálogo — use Juntar' (o índice único `exercises_seed_group_name_uk` impediria de qualquer forma)." "`requires_lower_limbs` null bloqueia a aprovação ('classifique 'exige membros inferiores' antes de aprovar')."
- CA-06: "Motivo obrigatório (até 200 caracteres). O exercício segue privado do professor, `public_request_status = 'recusado'`."
- CA-07: "numa transação: `exercise_id` do pedido é trocado pelo destino em `workout_routine_exercises`, `workout_template_exercises` e `workout_logs`; o exercício do pedido é apagado. `exercise_name` (snapshot) não muda." "A função recusa destino que não seja global (`owner_id is null`) ou que esteja oculto (`archived_at`)." "Teste de banco garante que a lista de tabelas repontadas é **igual** à lista de FKs para `exercises(id)` no catálogo do Postgres." "Imagens do pedido no bucket `exercise-photos` ficam."
- Decisão 2: "Aprovar mantém o mesmo `id`." Decisão 3 / D4: no juntar, o aluno continua vendo o nome que o professor escreveu.
- Assinaturas, retornos e mensagens exatas: ver **Contrato → Banco — funções do admin**.
**Ler antes:**
- `supabase/migrations/20261203180000_exercicios_classificacao.sql`, seção 5 (linhas ~252–545): `admin_list_exercises` (colunas de retorno, `#variable_conflict use_column`, `usage_count`, `total_count`, `owner_name`), `admin_upsert_exercise` (erros com `errcode`), o bloco `do $$ foreach f ... revoke/grant`.
- `supabase/migrations/20261014120000_painel_admin.sql` linhas ~209–222 (`_admin_assert()`).
- `supabase/migrations/20261229160000_exercicio_pedido_publico.sql` (T01: colunas e a trigger — o admin passa por `_is_admin_caller()`).
- `supabase/tests/exercicios_classificacao.test.sql` (padrão do teste e `_t_as` para virar admin/professor).
**Pronto quando:**
- `create extension if not exists pg_trgm with schema extensions;` e `create extension if not exists unaccent with schema extensions;`; dentro das funções (com `search_path = public`), chamar `extensions.similarity(...)` e `extensions.unaccent(...)` qualificados.
- As 6 funções do Contrato existem com `revoke`/`grant` corretos (`_exercise_ref_tables` sem grant a `authenticated`); `admin_merge_exercise_request` percorre `_exercise_ref_tables()` (SQL dinâmico com `format('%I')`) em vez de listar tabelas soltas.
- Teste SQL cobre: não admin recebe `forbidden` em todas; lista de pendentes em ordem de pedido, com `usage_routines`/`usage_templates` e `similar` trazendo o global parecido (ex.: pedido "Cadeira extensora uni" acha "Cadeira extensora"); filtro `legado`; contador; aprovar mantém o `id`, zera `owner_id`, preserva `created_by` e a rotina do aluno continua apontando para ele; aprovar com global de mesmo `(grupo, nome)` → mensagem exata; aprovar com `requires_lower_limbs` null → mensagem exata; recusar sem motivo / com 201 caracteres → erro, com motivo → `recusado` e continua `exclusivo`; juntar reponta as 3 tabelas, mantém `exercise_name`, apaga o pedido; juntar com destino de professor ou oculto → erro; **teste das FKs**: `array(select conrelid::regclass::text from pg_constraint where contype = 'f' and confrelid = 'public.exercises'::regclass order by 1)` igual a `_exercise_ref_tables()` ordenado.
**Verificar:** Teste SQL (chat principal, depois de aplicar T01 e T04 no banco local): `docker exec -i supabase_db_nutrion psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/exercicio_pedido_admin.test.sql` → `NOTICE "EXERCICIO_PEDIDO_ADMIN: ALL PASS"`.
**Notas:**
- **Montagem dos dados do teste:** a trigger da T01 converte todo insert de linha com `owner_id` e `visibility = 'publico'` em `exclusivo` + `pendente` quando quem grava não é admin, e o `psql` como `postgres` sem JWT conta como não admin. Para criar as linhas legadas (`publico` com `owner_id` de professor) e qualquer estado que não seja o natural (ex.: um `recusado` pronto), use `set local session_replication_role = replica` durante os inserts e volte para `origin` antes dos asserts (como em `supabase/tests/exercicios_classificacao.test.sql`), ou faça os inserts como admin com `_t_as(admin)`. Sem isso o teste do filtro `legado` acha zero linhas.
- A edição antes de aprovar usa o `admin_upsert_exercise` que já existe; não duplicar.
- `owner_name` = `profiles.full_name` do `owner_id` (pendente) — para legado também.
- `usage_routines` = linhas de `workout_routine_exercises` com o `exercise_id`; `usage_templates` = de `workout_template_exercises`.
- Juntar: `update ... set exercise_id = p_target_id where exercise_id = p_id` por tabela, depois `delete from exercises where id = p_id`; tudo na mesma função (uma transação). Não mexer em `exercise_name`. Não limpar storage.
- A UI do painel é outro repo e fica fora: só entregue as funções.

### T05 — Schema estrito da IA e validador da saída
**Onda:** 2 · **Visual:** não · **Depende de:** T02 · **Status:** finalizado
**O quê:** Módulo puro com o JSON Schema que vai em `response_format: json_schema` (strict) e o validador que corrige a saída da IA (descarta exercício sem nome, limita faixas, inverte reps, troca grupo/modalidade inválidos, preenche faltantes com o parser de prescrição e rebaixa a confiança quando discordam).
**Arquivos:** `supabase/functions/_shared/importSchema.ts`, `supabase/functions/_shared/importSchema.test.ts`
**Da spec:**
- CA-10: "A IA responde com `response_format: json_schema` em modo `strict`. Schema (todos os campos obrigatórios; opcionais como `tipo | null`):
  - `workouts[]`: `name`, `day_label` (ex.: 'Segunda', 'A'), `modality`, `group_slug`, `notes` (observações do treino), `source_pages[]`, `exercises[]`.
  - `exercises[]`: `name_raw` (como está na ficha), `name` (nome normalizado em português), `equipment`, `sets`, `reps_min`, `reps_max`, `reps_text` (o texto original da prescrição, ex.: '4x10-8'), `duration_sec`, `rest_sec`, `load_text`, `technique` (`normal` | `bi_set` | `tri_set` | `circuito` | `drop_set` | `rest_pause` | `piramide` | `isometria` | `falha` | `outro`), `superset_group` (rótulo comum dos exercícios do mesmo bi/tri-set), `cadence`, `is_warmup`, `is_cardio`, `notes`, `confidence` (`alta` | `media` | `baixa`), `source_text` (trecho cru que originou o exercício).
  - `general_notes` (observações gerais da ficha) e `unparsed_segments[]` (`text`, `page`, `reason`): tudo que a IA viu e não conseguiu transformar em treino/exercício."
- "O código valida e corrige a saída com função pura (sem zod — não está instalado): descarta exercício sem nome, limita faixas (séries 1–20, reps 1–100, duração ≤ 180 min, descanso ≤ 15 min), inverte `reps_min > reps_max`, troca `group_slug`/`modality` inválidos por `null`/`generico`, e preenche campos faltantes a partir de `reps_text` com o parser do CA-11 (não sobrescreve o que a IA preencheu; quando discordam, rebaixa `confidence`)."
- Estado atual: Structured Outputs com `strict: true` funciona em `openai/gpt-oss-120b`, `openai/gpt-oss-20b` e `qwen/qwen3.8-27b` (sem streaming e sem tool use).
- Acréscimo deste plano (ver Contrato): `group_slug` também em cada exercício.
**Ler antes:** `supabase/functions/_shared/prescription.ts` (T02: `parsePrescription`, tipo `Technique`); `supabase/functions/_shared/planValidation.ts` + `planValidation.test.ts` (como o projeto valida/corrige saída de IA em função pura); `supabase/functions/coach-import-workout-ai/index.ts` (tipos `Modality`, `WorkoutOut`, `ExerciseOut` e os slugs de grupo no `SYSTEM_PROMPT`).

**Notas da onda 1 (T02) para esta tarefa:** o parser não limita `duration_sec` nem `rest_sec` — o validador aplica os tetos (10800 e 900). Tempo solto depois de séries×reps ("3x12 60s") é descanso; série×tempo ("3x30s") é duração. `technique` sem técnica citada vem `null` (nunca "normal"/"outro"). Limite conhecido: "3x12 + 10' esteira" na mesma linha preenche duração no exercício de força.
**Pronto quando:**
- Exporta `GROUP_SLUGS` (`chest, back, legs, shoulders, biceps, triceps, core, full_body, cardio`), `MODALITIES` (`musculacao, calistenia, crossfit, corrida, generico`), `TECHNIQUES`, `CONFIDENCES`, os tipos `ImportOutput`/`ImportWorkout`/`ImportExercise`/`UnparsedSegment`, e `IMPORT_RESPONSE_FORMAT = { type: 'json_schema', json_schema: { name: 'treinos_importados', strict: true, schema } }`.
- O schema obedece o modo strict: todo objeto com `additionalProperties: false` e **todas** as propriedades em `required`; opcional = `type: ['string', 'null']` (ou `['integer','null']`, `['number','null']`); enums com `enum`. Teste percorre o schema e falha se algum objeto violar isso.
- `validateImportOutput(raw: unknown): ImportOutput` nunca lança: entrada que não é objeto → `{ workouts: [], general_notes: null, unparsed_segments: [] }`; descarta exercício sem `name` (usa `name_raw` se só ele vier); séries fora de 1–20, reps fora de 1–100, `duration_sec` > 10800 e `rest_sec` > 900 viram null e rebaixam `confidence`; `reps_min > reps_max` inverte; `group_slug` inválido → null (treino e exercício); `modality` inválida → `generico`; `technique` inválida → `outro`; `confidence` ausente → `media`; treino sem exercícios e sem nome é descartado; `unparsed_segments` sem `text` descartados; `page` não inteiro → null.
- Preenchimento por `reps_text`: chama `parsePrescription`; só preenche campos null; se um campo preenchido pela IA diverge do parser, rebaixa um nível (`alta`→`media`→`baixa`) e mantém o valor da IA. Testes cobrem os dois lados.
- **Campos comparados com o parser (lista fechada):** `sets`, `reps_min`, `reps_max`, `duration_sec`, `rest_sec`, `cadence`, `technique`, `is_cardio`. Só conta divergência quando os **dois** lados têm valor (IA não null e parser não null; em `is_cardio`, só quando o parser diz `true` e a IA `false`); `technique` da IA `normal` com parser null não diverge. Nenhum outro campo é comparado nem preenchido pelo parser: `superset_label` e `pyramid_text` do parser **nunca** entram em `superset_group` (o rótulo do grupo é só o que a IA mandou; o parser lê "bi-set com X", que é texto livre e não casa com o rótulo comum dos exercícios do par). Teste explícito: exercício com `superset_group: null` e `reps_text: "3x12 bi-set com rosca"` sai com `superset_group` null e `technique` preenchida.
**Verificar:** `npx vitest run supabase/functions/_shared/importSchema.test.ts`
**Notas:** "Rebaixa" acumula no máximo até `baixa`. Decisão do plano: valor fora da faixa vira null (não arredonda para o limite — séries 50 é quase sempre leitura errada de "5"). O teste "exemplos do prompt passam pelo validador" é da T09 (o prompt nasce em paralelo, na T06).

### T06 — Prompt versionado com exemplos (few-shot)
**Onda:** 2 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** Módulo TS puro com o prompt de sistema da importação (regras para fichas sem padrão, ignorar dados pessoais, não inventar, ordem da ficha, um treino por bloco) e 7 a 10 exemplos curtos de entrada → saída no formato do schema.
**Arquivos:** `supabase/functions/_shared/importPrompt.ts`, `supabase/functions/_shared/importPrompt.test.ts`
**Da spec:**
- CA-11: "O prompt vira módulo versionado em `supabase/functions/_shared/` (TS puro), com regras e **7 a 10 exemplos curtos** de entrada → saída cobrindo: tabela com colunas; texto corrido; lista por dia da semana; divisão A/B/C; um treino por página e vários na mesma página; bi-set/tri-set; drop set; rest-pause; pirâmide; isometria; cadência; aquecimento e cárdio na ficha; observações do professor; cabeçalho com dados do aluno (ignorado)."
- A tabela de regras do CA-11 (copiada na T02) vale para o prompt também.
- "Não inventar exercício; manter a ordem da ficha; um treino por bloco (letra, dia ou título); nomes populares preservados em `name_raw` e normalizados em `name`; trecho ilegível ou ambíguo vai para `unparsed_segments` com o texto literal."
- CA-17: "O prompt manda ignorar dados do aluno (nome, contato, documento, idade, peso, medidas) e não devolvê-los."
- Decisão 4: "Nada de catálogo no prompt."
- Campos da saída (todos presentes em cada exemplo): treino `name, day_label, modality, group_slug, notes, source_pages, exercises`; exercício `name_raw, name, equipment, group_slug, sets, reps_min, reps_max, reps_text, duration_sec, rest_sec, load_text, technique, superset_group, cadence, is_warmup, is_cardio, notes, confidence, source_text`; raiz `workouts, general_notes, unparsed_segments` (`text, page, reason`). Valores válidos: ver Contrato.
**Ler antes:** `supabase/functions/coach-import-workout-ai/index.ts` (o `SYSTEM_PROMPT` atual: regras de modalidade e grupo que continuam valendo); `supabase/functions/_shared/pushPrompts.ts` (como o projeto guarda prompt em módulo TS); `supabase/functions/_shared/prescription.ts` (T02, já pronto: `parsePrescription` e `Technique` — os números de cada `saida` precisam bater com o que o parser lê do `reps_text` do exemplo, senão o validador rebaixa `confidence` e o teste da T09 falha; rode o parser mentalmente ou num teste local em cada `reps_text`).
**Pronto quando:**
- Exporta `IMPORT_PROMPT_VERSION` (ex.: `'2026-12-29.1'`), `IMPORT_FEW_SHOT: FewShotExample[]` com `FewShotExample = { titulo: string; cobre: string[]; entrada: string; saida: Record<string, unknown> }`, e `buildImportSystemPrompt(): string` (regras + exemplos compactos, JSON numa linha por exemplo).
- 7 a 10 exemplos, curtos (entrada ≤ ~12 linhas), em pt-BR, com dados de aluno fictícios; teste garante a contagem e que a união de `cobre` inclui todos os itens da lista do CA-11 (use etiquetas fixas, ex.: `tabela`, `texto_corrido`, `dia_semana`, `abc`, `um_por_pagina`, `varios_na_pagina`, `bi_set`, `tri_set`, `drop_set`, `rest_pause`, `piramide`, `isometria`, `cadencia`, `aquecimento`, `cardio`, `observacoes`, `dados_aluno`).
- Teste garante que cada `saida` tem exatamente as chaves listadas acima (raiz, treino, exercício, trecho), que nenhuma `saida` contém o nome/telefone/e-mail/CPF fictício da `entrada` do exemplo de cabeçalho, e que o prompt tem o texto da regra de dados pessoais.
- O prompt cita a regra do `group_slug` por exercício e as regras da tabela do CA-11 (ex.: "12-10-8 = 3 séries, 8–12, técnica pirâmide").
- Prompt + exemplos ficam abaixo de ~3.500 tokens (estimativa: caracteres/4; teste com teto de 14.000 caracteres) — 3 imagens já custam 6.144 tokens.
**Verificar:** `npx vitest run supabase/functions/_shared/importPrompt.test.ts`
**Notas:** O validador (T05) nasce em paralelo: não importe dele. A T09 adiciona o teste que passa cada `saida` por `validateImportOutput` e exige saída idêntica (prompt e schema não divergem) — escreva os exemplos já válidos pelas regras do Contrato e do CA-10: valores dentro das faixas, `reps_min <= reps_max`, `confidence` sempre preenchida, e `sets`/`reps_min`/`reps_max`/`duration_sec`/`rest_sec`/`cadence`/`technique`/`is_cardio` iguais ao que `parsePrescription(reps_text)` devolve quando ele devolve valor (a T05 compara exatamente esses campos). Se mesmo assim algum exemplo divergir, a T09 corrige o exemplo. O formato de saída é imposto pelo `response_format`; o prompt não precisa repetir o JSON Schema inteiro.

### T07 — Cota diária de importação por plano (servidor + tela)
**Onda:** 3 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** A importação com IA passa a ter cota diária por plano do professor (free 0, pro 1, premium 5, elite 10): checada na edge antes de chamar a IA, com 429 `daily_limit` ao estourar; e a tela de importação mostra "Importações hoje: X de N" e o aviso de limite com "Ver planos".
**Arquivos:** `supabase/functions/_shared/aiQuota.ts`, `supabase/functions/_shared/aiQuota.test.ts`, `supabase/functions/coach-import-workout-ai/index.ts`, `src/lib/aiQuota.ts`, `src/lib/aiQuota.test.ts`, `src/lib/dailyLimit.ts`, `src/lib/dailyLimit.test.ts`, `src/services/aiUsage.ts`, `src/hooks/useAiUsage.ts`, `src/hooks/useWorkoutImport.ts`, `src/services/workoutImport.ts`, `app/(coach)/import-workout.tsx`
**Da spec:**
- Decisão 9 / D2: "Cota diária de importação por plano do professor: free 0, pro 1, premium 5, elite 10. Conta os sucessos em `ai_usage_log` do dia (`day`, feature `coach_import_workout`, `status = 'success'`), como o `generate-workout` já faz."
- CA-16: "Valores num lugar só: `coachImport` em `supabase/functions/_shared/aiQuota.ts`, por tier (`free` 0, `pro` 1, `premium` 5, `elite` 10), resolvido pelo `tier` do entitlement do professor (nomes de `_shared/tier.ts` / `public._tier_rank`: free < pro < premium < elite; tier desconhecido = free). Mudar valor = editar só ali + deploy da function, sem OTA. Teste no `aiQuota.test.ts` cobre os 4 tiers."
- "Free (ou limite 0): continua o 402 `needs_upgrade` de hoje → paywall no app (comportamento atual mantido)."
- "Ao estourar: grava `status = 'quota_exceeded'` e responde 429 `{ error: 'daily_limit', limit, tier }`, no mesmo formato do `generate-workout`. O app mostra 'Você usou as {limit} importações de hoje do seu plano. Amanhã libera de novo.' e, quando há plano acima, o botão 'Ver planos' (paywall). Antes de enviar, a tela de importação mostra 'Importações hoje: X de N'."
- "A checagem acontece antes de chamar a IA." "Sem impacto nas outras cotas de IA."
**Ler antes:**
- `supabase/functions/generate-workout/index.ts` linhas ~160–195 (contagem do dia em `ai_usage_log` com `count: 'exact', head: true`, `day = new Date().toISOString().slice(0,10)`, `logEvent({ status: 'quota_exceeded' })`, `json({ error: 'daily_limit', limit }, 429)`).
- `supabase/functions/_shared/aiQuota.ts` + `aiQuota.test.ts` e `src/lib/aiQuota.ts` + `src/lib/aiQuota.test.ts` (espelho servidor × app; mantenha os dois em sincronia).
- `supabase/functions/_shared/tier.ts` (`Tier`, ordem, desconhecido = free) e `supabase/functions/_shared/entitlement.ts` (`getEntitlement`, `needsUpgrade`, campo `tier`).
- `supabase/functions/coach-import-workout-ai/index.ts` (onde entra a checagem: depois do gating `ai_coach` e da validação do corpo, antes do circuit breaker/IA; `logEvent` aceita só `success | error` hoje).
- `src/lib/dailyLimit.ts` (`DailyLimitError`, `parseDailyLimit`) e `src/lib/needsUpgrade.ts` (`needsUpgradeFromInvokeError`: como ler o body do `FunctionsHttpError.context` do `supabase.functions.invoke`).
- `src/services/aiUsage.ts` (`countTodayAiUsage`, tipo `AiFeature`) e `src/hooks/useAiUsage.ts` (`useDailyWorkoutUsage`: o padrão a imitar), `src/hooks/useEntitlement.ts` (`useEntitlement` → `data.tier`), `src/lib/paywall.ts` (`openPaywall('coach_import_workout')`).
- `app/(coach)/import-workout.tsx` (`handleGenerate`, `handleNeedsUpgrade`, `PaywallNotice`, o botão "Gerar treino com IA").
**Pronto quando:**
- `_shared/aiQuota.ts` exporta `COACH_IMPORT_DAILY: Record<Tier, number>` e `coachImportQuota(tier: string | null | undefined): number`; teste cobre free/pro/premium/elite e desconhecido/null = 0. Espelho idêntico em `src/lib/aiQuota.ts` com teste dos mesmos números.
- Edge: `limit = coachImportQuota(ent.tier)`; `limit === 0` → `needsUpgrade('coach_import_workout', CORS)`; conta sucessos do dia do professor; `count >= limit` → `logEvent` com `status: 'quota_exceeded'` (ampliar o tipo) e `429 { error: 'daily_limit', limit, tier: ent.tier }`. Nada mais muda no fluxo (a T09 reescreve o resto depois e mantém este bloco).
- `src/lib/dailyLimit.ts`: `DailyLimitError` ganha `tier: string | null` opcional (lido de `b.tier`), `dailyLimitFromInvokeError(error)` (mesmo jeito de `needsUpgradeFromInvokeError`) e `coachImportLimitAlert(limit: number, tier: string | null)` que devolve `{ title: 'Importações de hoje concluídas', message: 'Você usou as {limit} importações de hoje do seu plano. Amanhã libera de novo.', type: 'info', confirmLabel?: 'Ver planos' }` — `confirmLabel` só quando `tier` não é `elite`. Testes para os três.
- `AiFeature` inclui `'coach_import_workout'`; hook `useDailyCoachImportUsage(enabled)` (conta só sucesso) devolve `{ used, limit, remaining, limitReached }` com o limite de `coachImportQuota(ent?.tier)`.
- `importWorkoutFromAi` converte o 429 `daily_limit` em `DailyLimitError`; `useImportWorkoutAi` invalida a contagem do dia no `onSuccess`.
- Tela: quando não está bloqueado pelo paywall e o limite é > 0, mostra acima do botão o texto `Importações hoje: {used} de {limit}` (`testID="import-cota-hoje"`); no `catch` de `handleGenerate`, `DailyLimitError` abre `alert.showAlert(coachImportLimitAlert(...))` com `onConfirm: () => openPaywall('coach_import_workout')` quando houver `confirmLabel`. Com `limitReached` proativo, tocar no botão mostra o mesmo aviso sem chamar a edge.
**Verificar:** `npx vitest run supabase/functions/_shared/aiQuota.test.ts src/lib/aiQuota.test.ts src/lib/dailyLimit.test.ts` · `npx tsc --noEmit` · `npx eslint` nos arquivos do app da tarefa. Tela (chat principal): professor pro importa 1 vez → texto "Importações hoje: 1 de 1"; segunda tentativa → aviso com "Ver planos" que abre o paywall.
**Notas:** O tier aqui é o `tier` do entitlement (professor não herda), não o `own_tier` usado nas outras cotas. Professor em teste tem `ai_coach` true e tier de teste (confira em `resolve_entitlement`; se vier `pro`, a cota é 1). `logEvent` grava com `feature: 'coach_import_workout'` (o check do banco já aceita, ver STATE linha ~239). `day` é a data UTC, igual ao `generate-workout` e ao `countTodayAiUsage`.

### T08 — Funções puras: nome em capitalização de frase, máscara de dados pessoais, pareamento bi/tri-set
**Onda:** 3 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** Três módulos puros usados pelas edges: capitalização de frase do nome do exercício novo (preservando siglas), máscara de e-mail/telefone/CPF no texto antes de ir à IA, e o pareamento de bi-set/tri-set em `pair_key`/`pair_role` (mais a higienização de pares recebidos no save).
**Arquivos:** `supabase/functions/_shared/exerciseName.ts`, `supabase/functions/_shared/exerciseName.test.ts`, `supabase/functions/_shared/piiMask.ts`, `supabase/functions/_shared/piiMask.test.ts`, `supabase/functions/_shared/supersetPairs.ts`, `supabase/functions/_shared/supersetPairs.test.ts`
**Da spec:**
- CA-01: "O nome do exercício novo é gravado com capitalização de frase ('Cadeira extensora', não 'CADEIRA EXTENSORA'), preservando siglas conhecidas (RDL, TRX, KB) — função pura."
- CA-17 / Decisão 8: "No caminho de texto (texto digitado agora; texto do PDF na Fase B), função pura mascara e-mail, telefone e CPF antes da chamada. Imagens vão como estão (não há OCR prévio)." "Dados pessoais do aluno (nome, telefone, e-mail, CPF, idade, peso) não entram na saída."
- CA-12: "Exercícios com o mesmo `superset_group` saem pareados: o primeiro `principal`, o segundo `conjunto` (mesmo `pair_key`, gerado como no `RoutineEditor`). Tri-set ou maior: CA-12 segue a decisão 6." Decisão 6: "Bi-set vira par (`pair_key`). Tri-set e circuito maiores: os dois primeiros viram par, os demais ficam soltos, e todos recebem a nota 'tri-set com X e Y'."
- Estado atual: "Bi-set existe como par (`pair_key` + `pair_role` = `principal` | `conjunto`), só **pares** (migration `20260915000000`)."
**Ler antes:** `src/lib/idLocal.ts` (formato da chave `${Date.now()}-${contador}-${random}` — replicar a lógica, não importar de `src/`); `src/lib/conjuntos.ts` (como o app agrupa `pair_key`, e por que par órfão/terceira linha viram card solto); `supabase/migrations/20260915000000_exercicios_conjuntos.sql` linhas ~66–110 (checks: chave e papel juntos ou nenhum; único `(routine_id, pair_key, pair_role)`); `src/components/routine/RoutineEditor.tsx` linhas ~160–185 (principal e conjunto adjacentes).
**Pronto quando:**
- `toSentenceCaseExerciseName(nome: string): string`: espaços colapsados, primeira letra maiúscula, resto minúsculo, preservando em MAIÚSCULAS as siglas da lista exportada `EXERCISE_ACRONYMS` (ao menos `RDL, TRX, KB, HIIT, BB, EMOM, AMRAP, HBC`) e números/símbolos (`45°`). Testes: "CADEIRA EXTENSORA" → "Cadeira extensora"; "rdl com HALTER" → "RDL com halter"; "Supino reto (barra)" igual; "LEG PRESS 45°" → "Leg press 45°"; "remada no TRX" → "Remada no TRX"; string vazia → "".
- `maskPersonalData(texto: string): string` troca e-mail por `[e-mail]`, telefone (com ou sem DDD, parênteses, `+55`, hífen ou espaço; 8 a 13 dígitos) por `[telefone]` e CPF (`000.000.000-00` ou 11 dígitos seguidos) por `[cpf]`. Testes obrigatórios de **não** mascarar prescrição: `3x12`, `4x10-8`, `12-10-8`, `12/10/8`, `cadência 3010`, `3-0-1-0`, `1'30"`, `1min30`, `20 min`, `Leg press 45°`, `2024-01-15`.
- `pairSupersets<T>(exercicios: T[], gerarChave?: () => string)` com `T` tendo `name`, `superset_group: string | null`, `technique`, `notes: string | null`: por `superset_group` (não vazio) dentro do treino, o 1º vira `principal` e o 2º `conjunto` com a mesma `pair_key` (o 2º é movido para logo depois do 1º); grupo com 3 → o 3º fica solto e os três recebem a nota `tri-set com X e Y` (X e Y = os outros dois nomes); grupo com 4+ → idem com `circuito com X, Y e Z` (decisão deste plano para o "circuito maior"); grupo com 1 → solto, sem nota. A nota é acrescentada às `notes` existentes com `" · "`. Devolve novos objetos com `pair_key`/`pair_role` (null nos soltos); a ordem dos demais é a da ficha.
- `sanitizePairs<T>(exercicios: T[])` com `pair_key`/`pair_role` opcionais: mantém só pares completos (exatamente um `principal` e um `conjunto` por chave); qualquer outra coisa (órfão, papel repetido, 3ª linha, chave sem papel) vira solto (`null`/`null`). Testes cobrem cada caso.
**Verificar:** `npx vitest run supabase/functions/_shared/exerciseName.test.ts supabase/functions/_shared/piiMask.test.ts supabase/functions/_shared/supersetPairs.test.ts`
**Notas:** `pairSupersets` é usado na saída da IA (T09); `sanitizePairs` no save (T10), para que payload torto nunca quebre o índice único do banco. Não use `crypto.randomUUID` como padrão (manter o formato do app); aceite gerador injetado para o teste ser determinístico.

### T09 — Edge `coach-import-workout-ai`: extração estruturada, resiliente e casada
**Onda:** 4 · **Visual:** não · **Depende de:** T03, T05, T06, T07, T08 · **Status:** finalizado
**O quê:** Reescreve o miolo da edge de extração: prompt versionado, `json_schema` strict com fallback para `json_object`, `groqFetchWithFailover` (retry, raciocínio por modelo, failover de texto), visão padrão `qwen/qwen3.8-27b`, `max_tokens` maior, máscara de dados pessoais no texto, validação, casamento com a base (sem ocultos, preferindo os do professor), deduplicação de novos, bi-set pareado, notas compostas e resposta compatível com o app antigo. Logs sem conteúdo. A orquestração da saída vira módulo puro testado.
**Arquivos:** `supabase/functions/coach-import-workout-ai/index.ts`, `supabase/functions/_shared/importPipeline.ts`, `supabase/functions/_shared/importPipeline.test.ts`, `supabase/functions/_shared/fixtures/import-resposta-mock.json`, `supabase/functions/_shared/groqRetry.ts`, `supabase/functions/_shared/groqRetry.test.ts`, `supabase/functions/_shared/importPrompt.ts`
**Da spec:**
- CA-10: "QUANDO o modelo recusa o schema (`400 json_validate_failed`), ENTÃO uma nova tentativa em `json_object` + o mesmo validador. Parse impossível → erro 'IA devolveu formato inválido' (como hoje), **sem** logar o conteúdo." "**Compatibilidade:** a resposta ao app mantém todos os campos atuais (`name`, `equipment`, `sets`, `reps_min`, `reps_max`, `duration_min`, `notes`, `suggested_group_slug`, `matched_exercise_id`, `match_confidence`) e acrescenta os novos como opcionais. App sem OTA continua funcionando."
- CA-11/CA-41: "Os exemplos few-shot do prompt passam pelo validador (prompt e schema não divergem)."
- CA-12: exercícios do mesmo `superset_group` saem pareados (regra na T08).
- CA-13: escopo "só exercícios visíveis ao professor (público + os dele), **sem os ocultos** (`archived_at`); empate prefere o do próprio professor"; "Mesmo exercício novo repetido em vários treinos da importação vira **um** exercício novo (chave normalizada)."
- CA-16: "A function passa a usar `_shared/groqRetry.ts` (`groqBody` + `groqFetchWithFailover`): retry em 429/5xx, esforço de raciocínio correto por modelo, failover de texto (gpt-oss-120b → 20b)." "Visão padrão no código: `qwen/qwen3.8-27b` (o padrão atual, llama-4-scout, está fora do ar); o secret continua sobrepondo. `max_tokens` sobe para comportar fichas longas." "`console.error` não imprime texto da ficha nem resposta da IA (só status, código e tamanho)."
- CA-17: no caminho de texto, mascarar e-mail, telefone e CPF antes da chamada; imagens vão como estão.
- Decisão 5: descanso, cadência, técnica e carga vão para `notes`.
- Formato da resposta: ver **Contrato → Edge `coach-import-workout-ai`**.
**Ler antes:**

**Ajustes da onda 3 — fazem parte desta tarefa:** (1) resposta da IA sem nenhum treino NÃO conta na cota (no Pro seria a única do dia): gravar como falha/vazio no ai_usage_log ou não gravar, com teste. (2) `maskPersonalData` (`_shared`): dois telefones unidos por barra ("98765-4321/3265-4321") passam sem máscara — corrigir com teste. (3) `toSentenceCaseExerciseName`: nome que começa por número/símbolo ("45° LEG PRESS") deve capitalizar a primeira LETRA ("45° Leg press") — corrigir com teste. (4) Chamar `pairSupersets` uma vez por treino, depois de `toSentenceCaseExerciseName`.

**Notas da onda 2 para esta tarefa:** usar `buildImportSystemPrompt()` (T06) no lugar do SYSTEM_PROMPT; as imagens vão na ordem da ficha ("imagem N", páginas a partir de 1); o teste que passa cada exemplo do prompt pelo `validateImportOutput` JÁ existe em `supabase/functions/_shared/importPrompt.test.ts` (não recriar). Decidir aqui: treino sem nome → nome de exibição (ex.: "Treino A", "Treino B" pela ordem); limites de tamanho de texto e de quantidade de treinos/exercícios na resposta (cortar com aviso, não quebrar). Trocar `findBestMatch` por `buildMatcher` (T03), passando group_slug, equipment e owner_id no catálogo já filtrado por escopo.
- `supabase/functions/coach-import-workout-ai/index.ts` inteiro (fluxo atual: auth, papel, gating, corpo, aluno, circuit breaker, catálogo, chamada, 429, parse, `enrichWorkout`, `logEvent`; o bloco de cota que a T07 acabou de pôr — **manter**).
- `supabase/functions/_shared/groqRetry.ts` (`groqFetchWithFailover(url, apiKey, models, payload)`, `textModelChain`, `isJsonValidateFailed`, e o `console.warn` que imprime `text.slice(0, 300)` do corpo de erro) + `groqRetry.test.ts` (como mocka `fetch`).
- `supabase/functions/_shared/importSchema.ts` (T05: `IMPORT_RESPONSE_FORMAT`, `validateImportOutput`, tipos), `importPrompt.ts` (T06: `buildImportSystemPrompt`, `IMPORT_FEW_SHOT`), `exerciseMatch.ts` (T03: `buildMatcher`, `normalizeExerciseName`), `prescription.ts` (T02: `composeNotes`), `exerciseName.ts`, `piiMask.ts`, `supersetPairs.ts` (T08).
- `supabase/functions/_shared/fixtures/catalogo-amostra.json` (T03: catálogo para o teste do pipeline).
**Pronto quando:**
- `importPipeline.ts` (puro) exporta: `IMPORT_MAX_TOKENS` (ponto de partida 8192; a T14 mede e ajusta), `DEFAULT_VISION_MODEL = 'qwen/qwen3.8-27b'`, `buildImportPayload({ text, images, responseFormat })` (mensagens com o prompt de sistema, texto **já mascarado**, imagens em `image_url`; `temperature: 0.2`; `max_tokens: IMPORT_MAX_TOKENS`; sem `model`), e `processImportOutput(conteudo: string, catalogo: CatalogItem[], coachId: string): { ok: true; body: RespostaContrato } | { ok: false; reason: 'parse_failed' }` que faz: `JSON.parse` → `validateImportOutput` → `name` em capitalização de frase → casamento (`buildMatcher`) → deduplicação dos novos pela chave `normalizeExerciseName` (repetições recebem o mesmo `name` e `group_slug` da primeira) → `pairSupersets` por treino → `notes = composeNotes(...)` → campos compatíveis (`duration_min = duration_sec != null ? Math.max(1, Math.round(duration_sec / 60)) : null`, `suggested_group_slug = group_slug do exercício ?? do treino ?? 'full_body'`, `matched_name`, `match_candidates`).
- `groqRetry.ts`: `groqFetchWithFailover` ganha a opção `logBody?: boolean` (padrão `true`, ninguém mais muda); com `false`, o `console.warn` imprime só modelo, status, tentativa e tamanho do corpo. Teste novo cobre a opção. (Motivo: o erro `json_validate_failed` do Groq traz o texto gerado em `failed_generation`.)
- `index.ts`: `VISION_MODEL = Deno.env.get('GROQ_VISION_MODEL') ?? DEFAULT_VISION_MODEL`; modelos = `[VISION_MODEL]` com imagem, `textModelChain(TEXT_MODEL)` só texto; texto passa por `maskPersonalData` antes do payload; primeira chamada com `IMPORT_RESPONSE_FORMAT` e `logBody: false`; se a resposta final for `json_validate_failed`, uma nova chamada com `{ type: 'json_object' }` (mesmos modelos); `processImportOutput` com `reason: 'parse_failed'` → `logEvent` error + 502 `{ error: 'parse_failed', detail: 'IA devolveu formato inválido.' }`; catálogo consultado com `.or('visibility.eq.publico,owner_id.eq.<coach>')`, `.is('archived_at', null)` e o slug do grupo (`exercise_groups(slug)`) mapeado para `CatalogItem`; nenhum `console.*` com texto da ficha, conteúdo da IA ou corpo de erro do Groq (só status, código e tamanho); 502 `ai_failed` sem `detail` com o corpo do Groq. Remove `findBestMatch`, `normalize`, `jaccardTokens` e o `SYSTEM_PROMPT` antigos. Mantém auth, papel, gating, cota (T07), aluno, circuit breaker, 429 `rate_limit` e `logEvent` (com `tokens`).
- `importPipeline.test.ts`: (1) cada `IMPORT_FEW_SHOT[i].saida` passa por `validateImportOutput` sem mudar nada (prompt e schema não divergem) — se algum exemplo divergir, **corrija o exemplo** em `importPrompt.ts` (o validador da T05 é a regra; só mexa nele se for bug evidente, e aí avise no relatório), mantendo as chaves, as etiquetas de `cobre` e o teto de caracteres, para o `importPrompt.test.ts` continuar verde; (2) com `import-resposta-mock.json` (saída fictícia com bi-set, tri-set, um exercício repetido em dois treinos, um com sigla em caixa alta, `unparsed_segments` e `general_notes`) e o catálogo-amostra, a resposta tem todos os campos atuais em cada exercício, o repetido não casado vira o mesmo `name`/`group_slug`, o bi-set sai com `pair_key` comum e papéis certos, o tri-set com a nota, `notes` compostas; (3) conteúdo não-JSON → `{ ok: false, reason: 'parse_failed' }`; (4) `buildImportPayload` com texto contendo e-mail/telefone não os carrega no payload e põe `max_tokens`/`response_format`.
**Verificar:** `npx vitest run supabase/functions/_shared/importPipeline.test.ts supabase/functions/_shared/groqRetry.test.ts supabase/functions/_shared/importPrompt.test.ts` · `npm test` (suíte inteira verde, inclusive os testes que já usam `groqRetry`). Deploy e chamada real: T14 / chat principal.
**Notas:** Não há typecheck do `index.ts` localmente: mantenha-o fino e revise imports (`../_shared/x.ts`). A cadeia de visão tem um modelo só, então `groqFetchWithFailover` já repete 3x em `json_validate_failed`; o fallback `json_object` é uma chamada a mais depois disso — não crie laço extra. Não mexer no `coach-save-imported-workout` (T10, mesma onda).

### T10 — Salvar importação: Privado/Público na prévia, pedido, nome e par no save
**Onda:** 4 · **Visual:** não · **Depende de:** T01, T03, T08 · **Status:** finalizado
**O quê:** Na prévia da importação, cada exercício "novo" ganha a escolha Privado (padrão) / Público com o texto da spec, e um atalho "Marcar todos os novos como…" quando houver 2 ou mais novos. A edge de save grava o novo exercício do professor, exclusivo, com pedido `pendente` para os marcados Público, nome em capitalização de frase, `created_by`, deduplicação pela chave normalizada, e aceita o par de bi-set como campo opcional.
**Arquivos:** `supabase/functions/coach-save-imported-workout/index.ts`, `src/services/workoutImport.ts`, `src/components/coach/ImportWorkoutPreview.tsx`, `src/components/coach/ImportNewExerciseVisibility.tsx`, `src/lib/importPreview.ts`, `src/lib/importPreview.test.ts`
**Da spec:**
- CA-01: "QUANDO a prévia mostra um exercício marcado 'novo', ENTÃO ele tem a escolha **Privado** (padrão) / **Público**, com o texto: 'Privado: só você e seus alunos. Público: vai para análise da equipe e, se aprovado, entra no catálogo do app. Até lá, funciona como privado.'" "Há um atalho 'Marcar todos os novos como…' no topo da prévia, quando houver 2 ou mais novos." "QUANDO salva, ENTÃO todo exercício novo nasce do professor (`owner_id`), `visibility = 'exclusivo'`, e os marcados Público ficam com pedido `pendente` (CA-02). O treino funciona na hora, para o professor e o aluno, nos dois casos." "O nome do exercício novo é gravado com capitalização de frase ('Cadeira extensora', não 'CADEIRA EXTENSORA'), preservando siglas conhecidas (RDL, TRX, KB)."
- CA-12: "O save (`coach-save-imported-workout`) aceita o par como campo opcional; cliente antigo que não manda continua salvando exercícios soltos."
- CA-13: "Mesmo exercício novo repetido em vários treinos da importação vira **um** exercício novo (chave normalizada)."
- Corpo novo: ver **Contrato → Edge `coach-save-imported-workout`**.
**Ler antes:**

**Ajuste da onda 3 — faz parte desta tarefa:** o aviso de cota esgotada no plano Pro (limite 1) diz "Você usou as 1 importações de hoje do seu plano": usar o singular ("Você já usou a importação de hoje do seu plano") quando o limite for 1 — texto em função pura com teste, onde o aviso estiver montado (procure "importações de hoje").
- `supabase/functions/coach-save-imported-workout/index.ts` inteiro (chave `group_slug::name.lower` dos novos, insert com `owner_id`/`exclusivo`, busca do existente no escopo visível, `buildChildRow`, rollback).
- `supabase/functions/_shared/exerciseName.ts` (`toSentenceCaseExerciseName`) e `supabase/functions/_shared/supersetPairs.ts` (`sanitizePairs`) da T08; `supabase/functions/_shared/exerciseMatch.ts` (`normalizeExerciseName`, T03) para a chave de deduplicação.
- `supabase/migrations/20261229160000_exercicio_pedido_publico.sql` (T01: colunas e o que a trigger aceita de um não admin — `public_request_status = 'pendente'` direto é permitido).
- `src/services/workoutImport.ts` (tipos `SavedExerciseRef`, `SavedExercise`, `SavedWorkout`, `SaveImportResult`).
- `src/components/coach/ImportWorkoutPreview.tsx` inteiro (estado `LocalWorkout`/`LocalExercise`, `handleConfirm`, `ExerciseBlock` com o selo "novo · grupo", `PillPicker`, cabeçalho com `totalNew`).
- `src/components/routine/ExerciseFormModal.tsx` (componente `Chip` usado no toggle Exclusivo/Público: imite o visual).
**Pronto quando:**
- `src/lib/importPreview.ts` (puro) exporta `buildSavePayload(workouts: LocalWorkoutLike[]): SavedWorkout[]` (lógica que hoje está em `handleConfirm`, agora levando `public_request` nos novos e `pair_key`/`pair_role` quando existirem), `countNewExercises`, `setAllNewVisibility(workouts, 'privado' | 'publico')`; testes cobrem: novo Privado sem `public_request`, novo Público com `public_request: true`, casado ignora a escolha, treino vazio fora, "marcar todos" só mexe nos novos.
- `ImportNewExerciseVisibility.tsx`: chips **Privado** / **Público** (`testID="import-visibilidade-privado"`/`"import-visibilidade-publico"`) + o texto exato do CA-01; aparece só em exercício novo, padrão Privado.
- Prévia: no topo, quando `countNewExercises >= 2`, a linha "Marcar todos os novos como…" com as opções Privado / Público (`testID="import-marcar-todos"`); estado `visibility` por exercício local; `handleConfirm` usa `buildSavePayload`.
- Tipos do serviço com os campos opcionais do Contrato (`public_request`, `pair_key`, `pair_role`, `requested_public_count`).
- Save edge: chave de novos = `group_slug + '::' + normalizeExerciseName(name)`; nome gravado em `exercises.name` e o `exercise_name` dos filhos de exercícios novos com `toSentenceCaseExerciseName`; insert com `owner_id`, `created_by = caller.id`, `visibility: 'exclusivo'` e, se algum exercício daquela chave pediu Público, `public_request_status: 'pendente'`; reaproveitar existente não muda o status dele; antes de montar as linhas de cada treino, `sanitizePairs` e grava `pair_key`/`pair_role` (null quando não vier); resposta com `requested_public_count`. Cliente antigo (sem os campos) salva igual a hoje.
**Verificar:** `npx vitest run src/lib/importPreview.test.ts` · `npx tsc --noEmit` · `npx eslint src/components/coach/ImportWorkoutPreview.tsx src/components/coach/ImportNewExerciseVisibility.tsx src/lib/importPreview.ts src/services/workoutImport.ts`. Tela (chat principal): importar texto com 2 exercícios que não existem → cada um mostra Privado/Público com o texto; "Marcar todos os novos como… Público" marca os dois; salvar → exercícios aparecem no seletor do professor e, no banco, com `public_request_status = 'pendente'`, nome "Cadeira extensora" mesmo se a IA trouxe "CADEIRA EXTENSORA".
**Notas:** Não mexer em `app/(coach)/import-workout.tsx` (fica com a T07 antes e a T13 depois). A T12 e a T13 vão continuar editando `ImportWorkoutPreview.tsx` e `importPreview.ts`: deixe a conversão "resultado da IA → estado local" numa função exportada (`toLocalWorkouts(result)`) em `importPreview.ts`, para eles estenderem. `Button` é `fullWidth` por padrão.

### T11 — Formulário manual e seletor com a regra do pedido
**Onda:** 5 · **Visual:** não · **Depende de:** T01 · **Status:** finalizado
**O quê:** O formulário manual de exercício troca "Exclusivo/Público" por "Privado/Público" com o texto novo; "Público" passa a significar pedido de inclusão; formulário e seletor mostram o selo do pedido ("Em análise", "Recusado" com o motivo) e o exercício aprovado abre só leitura com "Aprovado — agora faz parte do catálogo do app".
**Arquivos:** `src/components/routine/ExerciseFormModal.tsx`, `src/components/routine/ExercisePickerModal.tsx`, `src/components/routine/ExerciseRequestBadge.tsx`, `src/lib/exercisePayload.ts`, `src/lib/exercisePayload.test.ts`
**Da spec:**
- CA-03: "Em `ExerciseFormModal`, o texto vira: 'Privado: só você e seus alunos veem. Público: pede para entrar no catálogo do app; a equipe analisa antes.' A escolha 'Público' grava o pedido (CA-02)." "O formulário e o seletor mostram o estado: selo 'Em análise', 'Recusado' (com o motivo) ou nada. Depois de aprovado, o exercício passa a ser do catálogo: o professor não edita mais (a RLS já impede, porque `owner_id` vira null) e o formulário abre só leitura com 'Aprovado — agora faz parte do catálogo do app'."
- CA-02: "Professor pode pedir de novo um recusado (volta a `pendente`), depois de editar ou não." D1: Público no formulário manual vira pedido pendente. D3: aviso de aprovado/recusado é só o selo na tela, sem push.
**Ler antes:**
- `src/components/routine/ExerciseFormModal.tsx` inteiro (`valoresIniciais`, `persistir`, o card com o toggle Exclusivo/Público nas linhas ~346–363, `Chip`, ações de excluir/duplicar).
- `src/components/routine/ExercisePickerModal.tsx` (lista: `meu = owner_id === user.id`, selo "meu", lápis que abre o formulário, `ExerciseFormModal` no fim).
- `src/lib/exercisePayload.ts` + `exercisePayload.test.ts` (`ExerciseFormValues`, `ExerciseRowInsert`, `buildExerciseRow`, estilo dos testes; o helper `exercise()` já tem os campos novos, da T01).
- `src/services/exercises.ts` `saveExercise` (linhas ~142–186), só leitura: chama `buildExerciseRow({ values: args.values, ownerId: user.id, imageUrls })` e faz `update`/`insert` com a linha; não sabe nada do exercício antigo — por isso o status anterior vai dentro de `values`. **Não editar este arquivo.**
- `src/types/database.ts` (T01: `ExercisePublicRequestStatus`, campos novos de `Exercise`).
- `supabase/migrations/20261229160000_exercicio_pedido_publico.sql` (T01: o que acontece ao mandar `visibility: 'publico'` e ao mandar `public_request_status: null` num pendente).
**Pronto quando:**
- `exercisePayload.ts` (puro, com testes): `exerciseRequestBadge(ex): { label: 'Em análise' } | { label: 'Recusado'; note: string | null } | null` (aprovado não dá selo, porque o formulário mostra a faixa); `initialVisibility(ex)` = `'publico'` quando o exercício está `pendente` (ou já `publico`), senão `'exclusivo'`; `ExerciseFormValues` ganha o campo **opcional** `previousRequestStatus?: ExercisePublicRequestStatus | null` (o status do pedido do exercício em edição; o formulário preenche em `valoresIniciais()` a partir do exercício aberto, e fica ausente/null na criação); `buildExerciseRow` passa a mandar `public_request_status: null` quando `values.visibility === 'exclusivo'` e `values.previousRequestStatus === 'pendente'` (cancela o pedido) e não manda a coluna nos outros casos (tipo `ExerciseRowInsert` ganha `public_request_status?: null`). Assim o status anterior chega por `values` e `saveExercise` em `src/services/exercises.ts` não muda (ele só repassa `values` para `buildExerciseRow({ values, ownerId, imageUrls })`); como o campo é opcional, o objeto `base` do teste e qualquer outro `ExerciseFormValues` continuam compilando; `isReadOnlyForCoach(ex, userId)` = `!!ex && ex.owner_id !== userId`.
- Formulário: chips **Privado** / **Público** com o texto exato do CA-03; selo do pedido abaixo (componente `ExerciseRequestBadge`, `testID="exercicio-selo-pedido"`), com o motivo quando recusado; em modo só leitura, faixa "Aprovado — agora faz parte do catálogo do app" (quando `public_request_status === 'aprovado'`), campos não editáveis, sem salvar e sem excluir.
- Seletor: o selo "Em análise"/"Recusado" aparece ao lado do nome nos exercícios do professor; exercício aprovado que o professor criou (`created_by === user.id && public_request_status === 'aprovado'`) mostra um botão de ver (ícone de olho) que abre o formulário só leitura.
- Mensagem de sucesso ao salvar com Público, se houver: nenhum texto novo obrigatório (o selo "Em análise" já aparece).
**Verificar:** `npx vitest run src/lib/exercisePayload.test.ts` · `npx tsc --noEmit` · `npx eslint` nos 5 arquivos. Tela (chat principal): criar exercício Público → abre de novo com selo "Em análise" e Público marcado; trocar para Privado e salvar → selo some; exercício recusado (ajustar no banco local) mostra "Recusado" + motivo e Público pede de novo; aprovado abre só leitura com a faixa.
**Notas:** O picker é importado (não editado) pela T12 na mesma onda: só mudanças aditivas, sem trocar props existentes. O texto do CA-03 usa "Privado", não "Exclusivo". A 1.6.0 sem OTA continua mandando `visibility: 'publico'` e o banco converte em pedido (T01) — não depende deste app.

### T12 — Prévia: o que a IA entendeu, Confira/Revise, Trocar e Parecidos
**Onda:** 5 · **Visual:** não · **Depende de:** T09, T10 · **Status:** finalizado
**O quê:** A prévia passa a usar os campos novos da edge: exercício casado mostra o nome da base em destaque e "na ficha: {name_raw}" quando diferente, selo "Confira" no casamento médio, destaque "Revise" na confiança baixa, botão "Trocar" que abre o seletor de exercícios da base ou "manter como novo", e o exercício novo mostra "Parecidos: …" (um toque troca).
**Arquivos:** `src/components/coach/ImportWorkoutPreview.tsx`, `src/services/workoutImport.ts`, `src/components/coach/ImportExerciseMatch.tsx`, `src/lib/importPreview.ts`, `src/lib/importPreview.test.ts`
**Da spec:**
- CA-14: "Exercício casado: nome da base em destaque e 'na ficha: {name_raw}' quando diferente. `medium` mostra o selo 'Confira'." "**Trocar:** abre o seletor de exercícios que já existe para escolher outro da base, ou 'manter como novo'. Exercício novo mostra os `match_candidates` como 'Parecidos: …' (um toque troca)." "Exercício com `confidence` baixa aparece destacado ('Revise')."
- Formato da resposta: ver **Contrato → Edge `coach-import-workout-ai`** (todos os campos novos são opcionais: resposta sem eles = prévia de hoje).
**Ler antes:**

**Ajuste da onda 4 (T10) — faz parte desta tarefa:** o topo da prévia diz "N exercícios novos serão adicionados à base" mesmo para Privado. Distinguir: privados = "ficam só com você e seus alunos"; públicos = "vão para análise antes de entrar na base comum" (usar `requested_public_count` devolvido pelo save, se útil). Texto em função pura com teste.
- `src/components/coach/ImportWorkoutPreview.tsx` (estado da T10: `toLocalWorkouts`, escolha Privado/Público, `ExerciseBlock`).
- `src/lib/importPreview.ts` + teste (T10: `toLocalWorkouts`, `buildSavePayload`).
- `src/services/workoutImport.ts` (`ImportedExercise`, `ImportedWorkout`, `ImportResult`).
- `src/components/routine/ExercisePickerModal.tsx` (props `visible, onClose, modality, preferredGroupId, addedExerciseIds, onSelect` — `preferredGroupId` é **id** do grupo, não slug) e `src/hooks/useExercises.ts` (`useExerciseGroups` para mapear slug → id).
- `supabase/functions/_shared/importPipeline.ts` (T09: como `matched_name`, `match_candidates`, `confidence` e `name_raw` são preenchidos).
**Pronto quando:**
- Tipos do serviço ganham todos os campos opcionais do Contrato (inclusive `general_notes`, `unparsed_segments`, `day_label`, `notes` do treino, `source_pages`, `pair_key`, `pair_role` — a T13 usa).
- `importPreview.ts` (puro, com testes): `toLocalWorkouts` carrega `name_raw`, `matched_name`, `match_candidates`, `confidence`, `match_confidence`; `exerciseFlags(ex): { confira: boolean; revise: boolean; naFicha: string | null }` (`confira` = casado e `match_confidence === 'medium'`; `revise` = `confidence === 'baixa'`; `naFicha` = `name_raw` quando difere do nome exibido, comparando sem caixa/acento); `swapToExisting(ex, { id, name })` e `keepAsNew(ex)`; resposta sem campos novos produz o mesmo estado de hoje.
- `ImportExerciseMatch.tsx`: no casado, nome da base em destaque + "na ficha: {name_raw}" + selo "Confira" (`testID="import-selo-confira"`) + botão "Trocar" (`testID="import-trocar"`); no novo, linha "Parecidos: …" com um toque por candidato (`testID="import-parecido-<i>"`). Exercício com `revise` tem destaque visual (borda de alerta) e o rótulo "Revise" (`testID="import-selo-revise"`).
- "Trocar" abre `ExercisePickerModal` (modalidade do treino, grupo do exercício convertido para id, `addedExerciseIds` vazio) e, no mesmo fluxo, a opção "manter como novo"; escolher um da base troca o `matched_exercise_id` e o nome exibido; o nome que vai em `exercise_name` segue a regra de hoje (nome exibido na prévia).
**Verificar:** `npx vitest run src/lib/importPreview.test.ts` · `npx tsc --noEmit` · `npx eslint` nos arquivos da tarefa. Tela (chat principal): importar texto com "pulldown 3x12" e "puxada xyz 3x10" → o primeiro aparece como "Puxada …" da base com "na ficha: pulldown"; o segundo como novo com "Parecidos: …"; tocar num parecido troca; "Trocar" abre o seletor e "manter como novo" volta a novo.
**Notas:** Não mexer no `ExercisePickerModal` (a T11 está editando na mesma onda); se faltar algo nele, resolva no preview (ex.: o botão "manter como novo" fica na prévia, ao lado do "Trocar", ou num pequeno menu). A escolha Privado/Público da T10 só aparece quando o exercício é novo — trocar para existente esconde, "manter como novo" volta com Privado. `Button` é `fullWidth` por padrão.

### T13 — Prévia: observações, trechos não entendidos, prévia vazia e bi-set
**Onda:** 6 · **Visual:** não · **Depende de:** T12 · **Status:** finalizado
**O quê:** Completa a prévia: observações do treino vão para a descrição do treino salvo; quadro no topo com as observações gerais da ficha e a escolha de copiar para a descrição de cada treino; bloco "Trechos que a IA não entendeu" com "Adicionar como exercício" e "Ignorar"; bi-set aparece ligado e pode ser desfeito, e o par vai no save; quando a IA não monta treino mas devolve trechos, abre a prévia vazia com eles; vazio total mantém a mensagem com a dica nova.
**Arquivos:** `src/components/coach/ImportWorkoutPreview.tsx`, `app/(coach)/import-workout.tsx`, `src/components/coach/ImportUnparsedSegments.tsx`, `src/components/coach/ImportGeneralNotes.tsx`, `src/lib/importPreview.ts`, `src/lib/importPreview.test.ts`
**Da spec:**
- CA-14: "Observações do treino (`notes`) entram na descrição do treino salvo; `general_notes` aparecem num quadro no topo e o professor escolhe se copia para a descrição de cada treino." "Bloco **'Trechos que a IA não entendeu'** (quando houver `unparsed_segments`): texto cru, página (quando PDF), e as ações 'Adicionar como exercício' (abre o novo exercício com o texto pré-preenchido no nome/nota) e 'Ignorar'."
- CA-12: "A prévia mostra o par ligado e permite desfazer." Save aceita o par (T10).
- CA-15: "QUANDO `workouts` vem vazio mas há `unparsed_segments`, ENTÃO abre a prévia vazia com os trechos crus (o professor monta à mão a partir deles), em vez do alerta genérico de hoje." "Vazio total → mantém a mensagem atual, com dica: 'Fotos nítidas, uma página por foto' / 'Se for PDF, atualize o app' (a segunda só na Fase B)."
**Ler antes:**

**Nota da onda 5 (T12) para esta tarefa:** em `LocalExercise`, `confidence` agora é a confiança da IA (alta/media/baixa) e a força do casamento com a base é `match_confidence`.
- `src/components/coach/ImportWorkoutPreview.tsx` e `src/lib/importPreview.ts` + teste (estado depois da T10 e da T12: `toLocalWorkouts`, `buildSavePayload`, flags, `ImportExerciseMatch`).
- `src/services/workoutImport.ts` (tipos já com `general_notes`, `unparsed_segments`, `notes`, `pair_key`, `pair_role` — T12; não editar).
- `app/(coach)/import-workout.tsx` (`handleGenerate`: o alerta "Não consegui extrair" quando `workouts` vem vazio; a linha de cota da T07 — manter).
- `src/lib/conjuntos.ts` (`agruparConjuntos`) e `src/components/routine/SerieConjuntaBadge.tsx` (visual do par que o app já usa).
**Pronto quando:**
- `importPreview.ts` (puro, com testes): treino local guarda `description` = `notes` do treino; `applyGeneralNotes(workouts, generalNotes, copiar: boolean)` acrescenta (ou não) as observações gerais à descrição de cada treino, sem duplicar ao alternar; `addSegmentAsExercise(workouts, segment, workoutId?)` cria exercício novo no treino indicado (ou num treino novo "Treino A" quando não há nenhum) com `name` = texto cortado em 80 caracteres e `notes` = texto completo; `ignoreSegment`; `unpairExercise(workouts, pairKey)` solta os dois; `buildSavePayload` leva `description` e `pair_key`/`pair_role` só de pares completos; resultado com `workouts: []` e trechos → estado vazio com os trechos.
- `ImportGeneralNotes.tsx`: quadro no topo com as `general_notes` e a escolha "Copiar para a descrição de cada treino" (`testID="import-copiar-obs-gerais"`).
- `ImportUnparsedSegments.tsx`: título "Trechos que a IA não entendeu", cada item com o texto cru, "página N" quando `page` vier, e as ações "Adicionar como exercício" (`testID="import-trecho-adicionar-<i>"`) e "Ignorar" (`testID="import-trecho-ignorar-<i>"`).
- Na prévia, par mostrado ligado (como o `SerieConjuntaBadge`) com ação "Desfazer par" (`testID="import-desfazer-par"`); a descrição do treino é editável.
- `import-workout.tsx`: `workouts` vazio **e** `unparsed_segments` com itens → abre a prévia; vazio total → mesmo alerta de hoje com a dica "Fotos nítidas, uma página por foto" acrescentada à mensagem.
**Verificar:** `npx vitest run src/lib/importPreview.test.ts` · `npx tsc --noEmit` · `npx eslint` nos arquivos da tarefa. Tela (chat principal): importar o texto da fixture 3 (`tests/fixtures/treino-pdf/03-dias-semana/ficha.txt`, criada na T14 em paralelo — se ainda não existir, um texto com bi-set e uma linha ilegível) → par ligado com "Desfazer par"; observações gerais no quadro; trecho ilegível no bloco com as duas ações; salvar → rotina com o par e a descrição.
**Notas:** A dica de PDF ("Se for PDF, atualize o app") é da Fase B: não incluir. "Adicionar como exercício" cria o exercício direto na prévia (a prévia é a tela de edição da importação), já marcado novo e Privado. Não mexer no `src/services/workoutImport.ts`.

### T14 — Verificação final com IA real (2 chamadas) e fixtures 3 e 6
**Onda:** 6 · **Visual:** não · **Depende de:** T09 · **Status:** bloqueado — 2 chamadas reais à Groq não rodadas
**O quê:** Cria as fixtures da Fase A (estilo 3 como texto + imagem renderizada, estilo 6 como texto, cada uma com `esperado.json`), um teste ao vivo que roda o pipeline da edge contra a Groq de verdade (desligado por padrão, no máximo 2 chamadas) e salva as respostas reais, e um teste offline que roda o pipeline sobre essas respostas salvas e confere com o esperado. Ajusta `IMPORT_MAX_TOKENS` com o consumo medido.
**Arquivos:** `tests/fixtures/treino-pdf/03-dias-semana/ficha.txt`, `tests/fixtures/treino-pdf/03-dias-semana/ficha.png`, `tests/fixtures/treino-pdf/03-dias-semana/esperado.json`, `tests/fixtures/treino-pdf/06-abreviacoes/ficha.txt`, `tests/fixtures/treino-pdf/06-abreviacoes/esperado.json`, `supabase/functions/_shared/importLive.test.ts`, `supabase/functions/_shared/importRespostasReais.test.ts`, `supabase/functions/_shared/fixtures/respostas-reais/03-imagem.json`, `supabase/functions/_shared/fixtures/respostas-reais/06-texto.json`, `supabase/functions/_shared/fixtures/respostas-reais/<caso>.erro.json` (só se a chamada falhar), `supabase/functions/_shared/importPipeline.ts`
**Da spec:**
- CA-40 (estilos da Fase A): "3. Lista por dia da semana com bi-set, tri-set, drop set, rest-pause, cadência e isometria." "6. Abreviações e nomes populares pesados (pulldown, leg 45, extensora, remada cav., HBC, 3xF, 1'30")." "para cada [ficha], um `esperado.json` (treinos, exercícios em ordem, séries/reps, técnica, notas-chave e trechos que devem cair em 'não entendidos')." "Dados de aluno nas fixtures são fictícios." Pasta `tests/fixtures/treino-pdf/`.
- CA-42: "Fase A: 1 chamada com imagem (fixture 3 renderizada) e 1 com texto digitado (fixture 6)." "Respostas reais salvas como fixture para os testes seguintes rodarem sem rede."
- CA-16: "`max_tokens` sobe para comportar fichas longas (valor definido no design, medido com as fixtures)."
**Ler antes:**

**Notas da onda 4 (T09) para esta tarefa:** medir na chamada real se `max_tokens` 8192 + prompt + imagens passa do limite de tokens por minuto do Groq (413/429) e ajustar; confirmar se o modelo de visão configurado aceita `json_schema` strict (há fallback para `json_object`). Limites decididos: 14 treinos e 40 exercícios por treino (excedente vai para `unparsed_segments`); treino sem nome vira "Treino A/B".
- `supabase/functions/_shared/importPipeline.ts` (T09: `buildImportPayload`, `processImportOutput`, `IMPORT_MAX_TOKENS`, `DEFAULT_VISION_MODEL`) e `supabase/functions/_shared/groqRetry.ts` (`groqBody(payload, model)` na linha ~87: põe `model` e o `reasoning_effort` certo e devolve a string do corpo — é o que o teste ao vivo usa; `DEFAULT_TEXT_MODEL` na linha ~16; `groqFetchWithFailover` só para entender por que **não** usar aqui; `fetch` global existe no Node 20).
- `supabase/functions/_shared/importSchema.ts` (`IMPORT_RESPONSE_FORMAT`), `supabase/functions/_shared/fixtures/catalogo-amostra.json` (T03).
- `supabase/functions/_shared/groqRetry.test.ts` (estilo de teste com `fetch`).
**Pronto quando:**
- `ficha.txt` da fixture 3: lista por dia da semana (Segunda/Quarta/Sexta) com bi-set, tri-set, drop set, rest-pause, cadência, isometria, cabeçalho com aluno fictício e uma linha ilegível proposital. `ficha.png`: a mesma ficha renderizada (≤ 1280 px de largura, JPEG/PNG < 1 MB) com ferramenta do macOS, sem dependência npm (ex.: `textutil -convert html` + `cupsfilter` para PDF e `sips -s format png`, ou `qlmanage -t -s 1280` de um HTML) — registrar o comando usado num comentário no topo do `importLive.test.ts`. Fixture 6: texto com pulldown, leg 45, extensora, remada cav., HBC, 3xF, 1'30" e um e-mail/telefone fictício (para provar a máscara).
- `esperado.json` de cada uma: treinos e exercícios em ordem, séries/reps, técnica, notas-chave, os pares esperados e os trechos que devem cair em `unparsed_segments`.
- `importLive.test.ts`: `describe.skipIf(!process.env.IMPORT_LIVE)`; lê `GROQ_API_KEY` do ambiente; caso 1 = imagem da fixture 3 no modelo `DEFAULT_VISION_MODEL`; caso 2 = texto da fixture 6 (mascarado) no modelo `DEFAULT_TEXT_MODEL`; ambos com `IMPORT_RESPONSE_FORMAT`. **Cada caso faz um único `fetch`** para `https://api.groq.com/openai/v1/chat/completions`, com o corpo montado por `groqBody(buildImportPayload(...), modelo)` — **não** usar `groqFetchWithFailover` (ele repete até 3x em 5xx/`json_validate_failed` na cadeia de visão e passa para o `gpt-oss-20b` em 429 no texto, o que estouraria as 2 chamadas). Sem retry, sem failover, sem fallback `json_object`: resposta não-200 grava status + corpo em `fixtures/respostas-reais/<caso>.erro.json` e o teste falha. **Grava a resposta crua (conteúdo + `usage` + modelo) em `fixtures/respostas-reais/` antes de qualquer `expect`**; nunca imprime a chave.
- Rodada única: `set -a; source .env.local; set +a; IMPORT_LIVE=1 npx vitest run supabase/functions/_shared/importLive.test.ts` — exatamente 2 chamadas à Groq. Se falhar por erro de código, corrigir usando a resposta já salva, **sem** nova chamada; segunda rodada só com aprovação do chat principal.
- `importRespostasReais.test.ts` (offline, roda no `npm test`): cada caso usa `describe.skipIf(!existsSync(caminhoDaResposta))` (ou `it.skipIf`), para a suíte não ficar vermelha se a rodada ao vivo não aconteceu ou falhou; se algum arquivo faltar no fim da tarefa, dizer no relatório que o teste offline daquele caso ficou pulado e por quê. Passa cada resposta salva por `processImportOutput` com o catálogo-amostra e confere com o `esperado.json` com tolerância documentada (ex.: ≥ 80% dos exercícios com nome casado ou equivalente, séries/reps exatos onde a ficha é clara, pares e técnicas presentes, nenhum dado pessoal fictício na saída).
- `IMPORT_MAX_TOKENS` ajustado se o `usage.completion_tokens` medido passar de 60% do valor atual (folga para fichas maiores), com comentário citando a medição.
**Verificar:** `npm test` (o teste ao vivo aparece como pulado; o offline roda nos casos com resposta salva e aparece pulado nos que faltarem). Relatório final: se algum caso do offline ficou pulado; tokens de entrada/saída de cada chamada, modelo que respondeu, e quais itens do `esperado.json` a IA errou (para o chat principal decidir ajuste no prompt/limiares).
**Notas:** O pipeline chamado aqui é o mesmo do `index.ts` (sem deploy): é o mais perto do real que dá sem publicar a function. As fixtures de PDF (Fase B) entram depois na mesma pasta `tests/fixtures/treino-pdf/`. Dados do aluno nas fixtures são fictícios. Não mexer no app.
