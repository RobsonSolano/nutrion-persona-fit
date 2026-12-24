# Tarefas — Desafios, Fase 1.6: lista compacta, detalhe do lançamento e data da foto

- **Spec de origem:** `.specs/features/2026-12-20-desafios/spec.md`, seção "Fase 1.6 — Lista compacta, detalhe do lançamento e data da foto (decidido 2026-12-23)" (linhas 403–491), mais "Testes esperados" (Fase 1.6, linhas 646–654) e "Decisões tomadas (dono, 2026-12-23)".
- **Escopo deste plano:** DS-70 a DS-74: lista de Atividades compacta (miniatura quadrada), tela de detalhe do lançamento para qualquer membro ativo (foto com zoom, atividades, composição dos pontos, "Sobre a foto"), editar e remover o próprio lançamento (24 h e desafio em andamento), aviso de data da foto (EXIF lido na escolha), compatibilidade com o app sem o OTA da 1.6 e a **correção da policy de apagar foto publicada** (checar só `photo_path = name`, em qualquer lançamento).
- **Fora deste plano:** denúncia, ocultação e moderação (DS-23 a DS-28); fim da transição do DS-68; qualquer push ao organizador sobre a data da foto (o DS-73 diz "nada automático"); mudar `delete_challenge_entry`, `challenge_feed_v2` ou `challenge_feed` (a spec diz que não mudam).
- **Data:** 2026-12-23
- **Branch:** `feature/desafios-detalhe-lancamento`. Tudo até a Fase 1.5 está em **produção** (migrations até `20261222150000` aplicadas: não podem ser editadas). O SQL deste plano vai em **duas migrations novas**: `20261223120000_desafios_detalhe_lancamento.sql` (T32) e `20261223130000_desafios_editar_lancamento.sql` (T35). Nenhum agente aplica migration.
- **Referência visual:** prints do GymRats (lista compacta e detalhe) em `.specs/features/2026-12-20-desafios/assets/prints_gym_rats/`; POC em `.specs/features/2026-12-20-desafios/assets/poc.html` (seção 6, "Desafio · Atividades"), anterior à Fase 1.5: vale para estilo e cores; o conteúdo segue a spec.
- Ids continuam a numeração dos planos anteriores (`tasks.md`: T01–T18; `tasks-capa-foto.md`: T19–T23; `tasks-lancamento-v2.md`: T24–T31).

## Ondas

| Onda | Tarefas |
|---|---|
| 1 | T32 — Banco: dados da foto, `challenge_entry_detail` e policy de apagar foto publicada · T33 — App: regras puras da data da foto, do EXIF e do detalhe (tipos e erros) · T34 — App: lista de Atividades compacta |
| 2 | T35 — Banco: `update_challenge_checkin` (editar o próprio lançamento) · T36 — App: tela de detalhe do lançamento (foto com zoom, "Sobre a foto", selo, Remover) · T37 — App: data da foto na escolha e aviso no Lançar |
| 3 | T38 — App: editar o próprio lançamento (Lançar em modo edição, trocar foto) · T39 — Banco: compatibilidade com o app sem o OTA da 1.6 e regressão das RPCs antigas |

## Cobertura dos critérios

| Critério | Tarefas |
|---|---|
| DS-70 Lista compacta (miniatura quadrada ~64 px à esquerda; avatar + nome, título, resumo das atividades, hora de início, pontos; agrupada por dia; sem foto = ícone da primeira atividade; 5 lançamentos numa tela) | T34 |
| DS-71 Detalhe (foto grande com zoom em tela cheia, título, autor, dia, início, total, atividades com LIVRE, composição dos pontos; "Sobre a foto"; não membro ativo = não encontrado) | T32 (RPC, recusa), T33 (textos de "Sobre a foto" e composição), T36 (tela, zoom) |
| DS-72 Editar e remover o próprio (só autor, 24 h e em andamento; servidor revalida tudo, máximo do novo dia sem contar o próprio, recalcula `points_raw`, grava `updated_at`; Remover = DS-67) | T32 (`pode_editar`, regra de editável), T35 (RPC e testes de ranking), T36 (botões só no próprio, Remover), T38 (formulário de edição, trocar foto, apagar a antiga) |
| DS-73 Aviso de data da foto (EXIF antes do WebP; aviso sem bloquear, reavalia com dia e foto; selo "Data da foto diferente" no detalhe; nada automático) | T33 (regra pura e leitura do EXIF), T32 (colunas, `add_challenge_checkin` aceita os campos, `data_foto_diferente` no SQL), T37 (lançar), T38 (editar), T36 (selo) |
| DS-74 Compatibilidade (app sem o OTA da 1.6 lança, vê feed e ranking; `photo_taken_at` nulo = "Foto sem data", sem selo; policy nova não muda nada para quem não edita) | T32 (`add_challenge_checkin` sem os campos novos), T33 ("Foto sem data"), T39 (regressão completa com as duas migrations) |
| Correção da policy de apagar foto publicada (só `photo_path = name` em qualquer lançamento) | T32 (troca + teste), T35 (foto antiga liberada depois da troca), T39 (nada muda para quem não edita) |

## Regras que valem para todas as tarefas

- App Expo SDK 54 / RN 0.81 + expo-router 6 (typed routes: rota nova vai com `as Href`) + NativeWind + TanStack Query + Supabase. **O app não roda no navegador**: todas as tarefas têm Visual = não; o implementador termina como `finalizado` e o teste de tela é feito depois pelo chat principal no Simulador iOS. Mantenha os textos de tela exatamente como estão aqui e ponha `testID` nos elementos-chave (os sugeridos em cada tarefa).
- **Sai por OTA na 1.6.0:** nenhuma dependência npm nova, nenhum módulo nativo, nada de `app.config.ts` nem `package.json`. Já instalados e usáveis: `expo-image-picker` ~17.0.11 (aceita `exif: true` e devolve `asset.exif` e `asset.fileName`), `expo-image-manipulator` ~14.0.8, `react-native-gesture-handler` ~2.28, `react-native-reanimated` ~4.1, `lucide-react-native` 1.8. Não há `expo-image` (imagem remota com o `Image` do React Native) nem lib de uuid (use `novoUuidV4()` de `src/lib/cardioActivity.ts`).
- **Regra de negócio em função pura com teste vitest, TDD (teste vermelho primeiro).** O vitest só pega `src/lib/**/*.test.ts` e `supabase/functions/**/*.test.ts`. Suíte: `npm test`. Qualidade: `npx tsc --noEmit` e `npx eslint <arquivos da tarefa>`.
- **Banco:** Supabase remoto e único (produção). Só as duas migrations **novas** deste plano, idempotentes (`create or replace`, `add column if not exists`, `drop policy if exists`); **não editar** nenhuma migration até `20261222150000`. **Nunca** rodar `supabase db push`, `functions deploy`, nem mexer em dados ou storage de produção. Testes SQL em `supabase/tests/*.test.sql` no padrão do projeto (transação + `rollback`, `NOTICE '<NOME>: ALL PASS'`), rodados depois pelo chat principal com `docker exec -i supabase_db_nutrion psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/<arquivo>.test.sql`.
- **As duas migrations deste plano vão para produção juntas**, com o OTA da 1.6. Antes de aplicar: `--dry-run` mostrando só as duas.
- Tudo em pt-BR com acentuação (textos, comentários, mensagens).
- Falha mostrada ao usuário passa por `alert.showError(err)` (`useAlert` de `src/components/GlobalAlertProvider.tsx`); aviso que não é erro usa `alert.showAlert({ title, message })`. Códigos de erro dos Desafios são traduzidos em `src/lib/desafiosErro.ts`.
- `Button` é `fullWidth` por padrão: em linha com dois botões, `fullWidth={false}`.
- **Privacidade do EXIF:** o EXIF traz GPS. Só a data e o nome do arquivo saem do aparelho; nunca mandar o objeto `exif` para o Sentry, log ou servidor.

## Contrato (fixo para as 8 tarefas)

### Banco

**Colunas novas em `challenge_entries` (T32):** `photo_taken_at timestamptz` (nula quando não há data), `photo_original_name text check (photo_original_name is null or char_length(photo_original_name) between 1 and 255)`, `updated_at timestamptz` (nula se nunca editado). Índice parcial `challenge_entries_photo_path_idx on (photo_path) where photo_path is not null` (para a policy de apagar).

**Funções:**

| Função | Tarefa | Quem chama | Contrato |
|---|---|---|---|
| `_challenge_data_foto_diferente(p_taken timestamptz, p_local_day date, p_tz text) returns boolean` | T32 | interna | `p_taken is not null and (p_taken at time zone p_tz)::date <> p_local_day`. Mesma regra de `dataFotoDiferente` no app. `revoke all` de `public, anon, authenticated` |
| `_challenge_lancamento_editavel(p_created_at timestamptz, p_starts date, p_ends date, p_tz text) returns boolean` | T32 | interna (detalhe e update) | `p_created_at >= now() - interval '24 hours' and _challenge_estado(p_starts, p_ends, p_tz) = 'andamento'`. `revoke all` |
| `_challenge_ler_foto_meta(p jsonb) returns jsonb` | T32 | interna (add e update) | Lê `p.photo_taken_at` (string ISO com fuso; cast protegido: inválido, ausente ou não-string = `null`) e `p.photo_original_name` (string; `btrim`; vazio = `null`; acima de 255 = `left(…, 255)`). Devolve `{photo_taken_at, photo_original_name}`. Nunca lança. `revoke all` |
| `add_challenge_checkin(p jsonb)` | T32 | app | **Mesmo retorno e mesmas validações de hoje**; aceita `photo_taken_at` e `photo_original_name` **opcionais** e grava os dois no lançamento. Sem os campos (OTA da 1.5) continua aceito e grava `null` |
| `challenge_entry_detail(p_entry_id uuid) returns jsonb` | T32 | app (T36, T38) | Só membro `active` do desafio do lançamento, e autor também `active` (como no feed); senão `desafio_nao_encontrado`. Retorno abaixo. `grant execute` a `authenticated` |
| `_challenge_media_pode_apagar_lancamento(p_name text)` | T32 | policy `challenge_media_delete_lancamento` | Mesmo formato e pasta de hoje (`_challenge_media_desafio_do_meu_lancamento` + `is_challenge_member`) e `not exists (select 1 from challenge_entries e where e.photo_path = p_name)`: nenhum lançamento aponta para o arquivo, qualquer que seja o nome. A policy em si não muda |
| `update_challenge_checkin(p_entry_id uuid, p jsonb) returns jsonb` | T35 | app (T38) | Payload e regras abaixo; devolve `{entry_id, points_raw, points_counted, local_day}`. `grant execute` a `authenticated` |
| `delete_challenge_entry`, `challenge_feed`, `challenge_feed_v2`, `challenge_leaderboard`, `add_challenge_entry` | — | — | **Não mudam** (nem assinatura nem colunas). Se a T35 refatorar `_challenge_gravar_lancamento`, ele mantém a mesma assinatura e o mesmo comportamento |

**Retorno de `challenge_entry_detail` (T32; tipo `DetalheLancamento` na T33):**

```json
{
  "entry_id": "uuid", "challenge_id": "uuid", "timezone": "America/Sao_Paulo",
  "user_id": "uuid", "full_name": "Ana", "avatar_url": null,
  "title": "Treino de hoje pago", "local_day": "2026-12-22",
  "started_at": "2026-12-23T01:00:00Z", "total_minutes": 90, "points_raw": 44,
  "photo_path": "cid/uid/arquivo.webp ou null (só quando photo_status = 'visible')",
  "photo_taken_at": "2026-12-23T00:58:00Z ou null", "photo_original_name": "IMG_4821.HEIC ou null",
  "created_at": "…", "updated_at": "… ou null",
  "data_foto_diferente": false, "is_mine": true, "pode_editar": true,
  "activities": [
    { "position": 0, "activity_key": "musculacao", "label": "Musculação", "kind": "tempo", "is_outro": false,
      "started_at": "…", "duration_min": 60, "distance_m": null, "calories": null, "points": 15 }
  ],
  "pontos": { "lancamento": 10, "atividades": 25, "tempo": 9, "km": 0, "kcal": 0, "total": 44 }
}
```

- `label` = nome do Outro no Outro, senão o rótulo do catálogo (igual ao `challenge_feed_v2`). `activities` ordenadas por `position`.
- `activities[].points` = pontos da regra da modalidade (`challenge_activity_rules`, sem linha = 0). `pontos` = a mesma fórmula de `_challenge_checkin_points` em parcelas: `lancamento` = `points_per_entry`; `atividades` = soma de `activities[].points`; `tempo` = `floor(total_minutes / time_step_min) × points_per_time` (só com passo > 0); `km` = `floor(Σ floor(distance_m das 'dist') × points_per_km / 1000)`; `kcal` = `floor(Σ calories das 'dist' e 'tempo' / 100) × points_per_100kcal`; `total` = `points_raw` gravado.
- `data_foto_diferente` = `_challenge_data_foto_diferente(photo_taken_at, local_day, timezone)`. `is_mine` = autor é quem chama. `pode_editar` = `is_mine and _challenge_lancamento_editavel(created_at, starts_on, ends_on, timezone)` (vale para **Editar e Remover**).

**Payload de `update_challenge_checkin` (T35, montado pela T38):**

```json
{
  "title": "Treino de hoje pago",
  "started_at": "2026-12-22T22:00:00-03:00",
  "total_minutes": 90,
  "activities": [ { "activity_key": "musculacao", "started_at": "…", "duration_min": 60 } ],
  "photo_file_id": "uuid novo (opcional: só quando trocou a foto)",
  "photo_taken_at": "opcional, só junto com photo_file_id",
  "photo_original_name": "opcional, só junto com photo_file_id"
}
```

- `challenge_id`, `entry_id` e `checkin_id`, se vierem, são ignorados (valem os do lançamento gravado). `activities` tem o mesmo formato do `add_challenge_checkin`.
- **Ordem das checagens:** lançamento existe e é de quem chama, e quem chama é membro `active` (senão `desafio_nao_encontrado` — outro membro e não membro recebem o mesmo) → trava por usuário+desafio (`pg_advisory_xact_lock`, mesma chave do `_challenge_gravar_lancamento`) → `_challenge_lancamento_editavel` falso (`lancamento_prazo_editar`) → **as mesmas validações do `add_challenge_checkin`, na mesma ordem e com os mesmos códigos** (título, 1–5 atividades, cada atividade, total, início: janela retroativa contada a partir de agora, entrada da pessoa, período, futuro, atividades no mesmo dia) → máximo de lançamentos do **novo** dia sem contar o próprio (`lancamento_limite_diario`) → foto: com `photo_file_id`, o objeto `{challenge_id}/{auth.uid()}/{photo_file_id}.webp` tem de existir no bucket `challenge-media` (senão `lancamento_sem_foto`); sem `photo_file_id`, mantém a foto atual (lançamento sem foto e sem `photo_file_id` = `lancamento_sem_foto`).
- **Grava na mesma transação:** `title`, `started_at`, `total_minutes`, `local_day` (dia de `started_at` no fuso do desafio), `points_raw` (recalculado com `_challenge_checkin_points`), `updated_at = now()`; atividades substituídas (apaga as do lançamento e insere as novas com `position` 0..n−1, `source = 'manual'`). Com `photo_file_id`: `photo_path` novo, `photo_status = 'visible'`, `photo_taken_at` e `photo_original_name` lidos por `_challenge_ler_foto_meta` (ausentes = `null`). Sem `photo_file_id`: foto e metadados da foto não mudam. **`created_at` e `checkin_id` não mudam.** Nada em `storage.objects` é gravado ou apagado pelo SQL.
- `points_counted` = o que o lançamento soma no placar do (novo) dia depois do teto: `least(outros + pts, teto) − least(outros, teto)`, com `outros` = soma de `points_raw` dos **outros** lançamentos da pessoa naquele dia; sem teto = `pts`.

**Storage:** foto trocada na edição vai para `{challenge_id}/{user_id}/{uuid novo}.webp` (a policy de insert atual já aceita qualquer uuid na pasta do próprio usuário, desafio em andamento). Depois da RPC, o app apaga o arquivo antigo (a policy corrigida libera porque nenhum lançamento aponta mais para ele; o que sobrar sai no DS-29).

### Código de erro novo (texto exato no SQL; mensagem na T33, em `src/lib/desafiosErro.ts`)

| Código | Título | Mensagem |
|---|---|---|
| `lancamento_prazo_editar` | Prazo | O prazo para editar este lançamento já passou. |

### App (funções que uma tarefa entrega e outra usa)

- **T33, `src/types/desafios.ts`:** `PayloadCheckin` ganha `photo_taken_at?: string` e `photo_original_name?: string`; `AtividadeDetalheLancamento = AtividadeDoLancamento & { points: number }`; `PontosDoLancamento = { lancamento: number; atividades: number; tempo: number; km: number; kcal: number; total: number }`; `DetalheLancamento` (o JSON acima, com `activities: AtividadeDetalheLancamento[]`, `pontos: PontosDoLancamento` e `photo_url?: string | null` preenchida no app); `PayloadEdicaoCheckin = { title: string; started_at: string; total_minutes: number; activities: AtividadeCheckinPayload[]; photo_file_id?: string; photo_taken_at?: string; photo_original_name?: string }`.
- **T33, `src/lib/desafioDataFoto.ts`:** `MSG_AVISO_DATA_FOTO = 'A data da foto e o lançamento não batem. Você pode prosseguir, mas poderá não receber pontuação.'`, `SELO_DATA_FOTO = 'Data da foto diferente'`, `type MetaFoto = { takenAt: string | null; nomeOriginal: string | null }`, `lerDataExif(exif, fuso): string | null`, `nomeOriginalDaFoto(fileName): string | null`, `metaDaFoto(asset: { exif?: Record<string, unknown> | null; fileName?: string | null }, fuso): MetaFoto`, `dataFotoDiferente(takenAt: string | null, diaIso: string, fuso: string): boolean`.
- **T33, `src/lib/desafioDetalheLancamento.ts`:** `dataHoraNoFuso(iso, fuso)` ("22/12 às 21:58"), `horaNoFuso(iso, fuso)` ("21:58"), `linhasSobreAFoto(d)` (array de textos), `textoComposicaoPontos(d)` ("Por lançamento 10 · Musculação 15 · Esteira 10 · Tempo 9 = 44"), `linhaAtividadeDetalhe(a, fuso)` ("22:00 · Musculação · 1 h").
- **T33, `src/lib/challengePeriods.ts`:** `instanteNoFuso(diaIso: string, hora: number, minuto: number, segundo: number, fuso: string): Date` (hora local do fuso do desafio → instante; usa a mesma tabela `DESLOCAMENTO_MIN`).
- **T34, `src/lib/desafioFeed.ts`:** `resumoAtividades(activities)` ("Musculação 1 h · Esteira 30 min"), `type NomeIcone`, `iconeDaAtividade(activityKey: string | undefined): NomeIcone`. **T34, `src/components/desafios/IconeAtividade.tsx`:** `<IconeAtividade activityKey size color />`.
- **T36, `src/lib/queryKeys.ts`:** `desafioLancamento: (entryId: string) => ['desafio-lancamento', entryId] as const`. **T36, `src/services/desafioDetalheLancamento.ts`:** `buscarDetalheLancamento(entryId): Promise<DetalheLancamento>` (com `photo_url` assinada). **T36, `src/hooks/useDetalheLancamento.ts`:** `useDetalheLancamento(entryId: string | undefined)`.
- **T36, rotas:** detalhe em `app/desafio/[id]/lancamento/[entryId].tsx` (`/desafio/${id}/lancamento/${entryId}`); "Editar" abre `/desafio/${id}/lancar?editar=${entryId}` (modo edição feito na T38).
- **T37, `src/hooks/useFotoLancamento.ts`:** `useFotoLancamento(fuso: string)`; `foto` passa a ser `{ uri: string; meta: MetaFoto } | null`. **T37, `src/lib/desafioCheckin.ts`:** `montarPayloadCheckin(f)` aceita `foto?: MetaFoto` e põe `photo_taken_at` / `photo_original_name` só quando não nulos.
- **T38, `src/lib/desafioEdicao.ts`:** `rascunhoDoDetalhe(...)`, `montarPayloadEdicao(...)`, `executarEdicao(...)`. **T38, `src/services/desafioLancamento.ts`:** `editarCheckin(entryId, payload)`, `editarLancamento(pedido)`. **T38, `src/hooks/useLancarDesafio.ts`:** `useEditarCheckin(challengeId)`.

---

### T32 — Banco: dados da foto, `challenge_entry_detail` e policy de apagar foto publicada
**Onda:** 1 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** Migration nova que guarda a data e o nome original da foto no lançamento (opcionais no `add_challenge_checkin`), cria a RPC de detalhe do lançamento (só para membro ativo, com composição dos pontos, "data da foto diferente" e se dá para editar) e corrige a policy de apagar a foto do lançamento para checar só se algum lançamento aponta para o arquivo. Com teste SQL.
**Arquivos:** `supabase/migrations/20261223120000_desafios_detalhe_lancamento.sql`, `supabase/tests/desafios_detalhe_lancamento.test.sql`
**Da spec:**
- Fatos: "`delete_challenge_entry` deixa apagar até **24 h depois de `created_at`** (`lancamento_prazo_apagar`)." "`_challenge_media_pode_apagar_lancamento` (20261222150000) só impede apagar o arquivo cujo **nome é o id do lançamento** e que está em `photo_path`. Com troca de foto (arquivo com outro nome), isso deixaria o autor apagar e reenviar a foto publicada sem passar pelo filtro: a migration nova tem de checar só `photo_path = p_name` em qualquer lançamento."
- Modelo de dados (Fase 1.6): "`challenge_entries` ganha: `photo_taken_at timestamptz` (data/hora da foto pelo EXIF; nula quando não há), `photo_original_name text` (≤ 255, `fileName` do picker; nulo quando não há) e `updated_at timestamptz` (última edição; nulo se nunca editado)." "'Data diferente' é **calculado** (não gravado): `photo_taken_at` não nulo e `(photo_taken_at at time zone c.timezone)::date <> local_day`. Uma função pura igual no app (`src/lib/`) e no SQL."
- RPCs (Fase 1.6): "`add_challenge_checkin(p)` passa a aceitar `photo_taken_at` e `photo_original_name` **opcionais** (o OTA anterior não os manda e continua funcionando)." "Nova `challenge_entry_detail(p_entry_id)`: só membro ativo do desafio do lançamento (senão `desafio_nao_encontrado`); devolve autor, título, dia, início, total, foto (`photo_path` se `visible`), `photo_taken_at`, `photo_original_name`, `created_at`, `updated_at`, `data_foto_diferente`, `is_mine`, `pode_editar`, as atividades e a **composição dos pontos** (por lançamento, cada atividade, tempo, km, kcal, total `points_raw`)." "`challenge_feed_v2` e `challenge_feed` (app antigo) **não mudam**" "`delete_challenge_entry` não muda."
- DS-71: "Quem não é membro ativo (pendente, removido, de fora) recebe 'não encontrado' do servidor."
- DS-72: "Os dois só aparecem (e o servidor só aceita) **até 24 h depois de cadastrado** e com o desafio **em andamento** — o mesmo prazo que já vale para apagar."
- DS-74: "A troca da policy de apagar foto (checar só `photo_path`) não muda nada para quem não edita." "seus lançamentos ficam com `photo_taken_at` nulo ('Foto sem data', sem selo)."
- Exemplo do dono (caso de teste): "Treino de hoje pago", dia 22, início 22:00, total 1 h 30; Musculação 22:00 1 h + Esteira 23:00 30 min; Personalizado com 10 por lançamento + Musculação 15 + Esteira 10 + 1 a cada 10 min = 10 + 25 + 9 = **44**.
- Testes esperados (SQL, Fase 1.6): "`challenge_entry_detail` para membro ativo sim, pendente/removido/de fora não, `data_foto_diferente` igual à função do app; policy do storage não deixa apagar foto publicada com nome diferente do id; `add_challenge_checkin` sem os campos novos continua aceito."
- Contrato deste arquivo: "Colunas novas", as funções da T32 na tabela, o "Retorno de `challenge_entry_detail`" e o "Código de erro novo" (este só é usado pela T35, mas `pode_editar` já segue a mesma regra).
**Ler antes:**
- `supabase/migrations/20261222140000_desafios_lancamento_v2.sql`: `_challenge_checkin_points` (linhas 77–105, a fórmula que a composição repete em parcelas), `_challenge_gravar_lancamento` (linhas 111–360: como lê o payload com casts protegidos e o retorno), `add_challenge_checkin` (365–374), `_challenge_media_desafio_do_meu_lancamento` (437–452) e as policies (505–513).
- `supabase/migrations/20261222150000_desafios_lancamento_v2_compat.sql`: `challenge_feed_v2` (119–169: o join de autor ativo, o `label` do Outro e o `jsonb_agg` das atividades, a imitar no detalhe), `_challenge_media_pode_apagar_lancamento` (273–297: a versão a trocar) e os grants (300–318).
- `supabase/migrations/20261220140000_desafios_fase1.sql`: `_challenge_estado` (linha 304), `_desafio_uid` (317), `_desafio_exigir_membro` (412), `delete_challenge_entry` (1642, para ver o prazo de 24 h).
- `supabase/tests/desafios_lancamento_v2.test.sql`: helpers (`_t_u`, `_t_c`, `_t_e`, `_t_path`, `_t_as`, `_t_hora`, `_t_err`, `_t_rls`, `_t_grava`, `_t_apaga`, `_t_add`, `_t_mk`, linhas 24–180), o exemplo do dono (200–233) e as policies da foto (470–490). `supabase/tests/desafios_lancamento_v2_compat.test.sql` (cabeçalho e `set local storage.allow_delete_query`).
**Pronto quando:**
- `add_challenge_checkin` sem os campos novos lança como antes (mesmo retorno) e grava `photo_taken_at`/`photo_original_name` nulos; com os campos, grava os dois; data inválida (ex.: `"2026:12:22 21:58:00"` ou `"lixo"`) vira `null` sem erro; nome com mais de 255 é cortado; reenvio com o mesmo `entry_id` continua devolvendo o existente.
- `challenge_entry_detail` devolve o JSON do contrato para membro ativo (no próprio e no de outro membro); para pendente, removido, banido, de fora e lançamento inexistente: `desafio_nao_encontrado`.
- No exemplo do dono em Personalizado: `pontos = {lancamento: 10, atividades: 25, tempo: 9, km: 0, kcal: 0, total: 44}` e `activities[].points` = 15 e 10. Em Presença: `{10, 0, 0, 0, 0, 10}`.
- `data_foto_diferente`: foto de ontem em lançamento de ontem = `false`; foto de hoje em lançamento de ontem = `true`; `photo_taken_at` nulo = `false`; `'…T23:50:00-03:00'` no mesmo `local_day` = `false`.
- `is_mine` certo para autor e outro membro; `pode_editar` = `true` no próprio com menos de 24 h e desafio em andamento, `false` com `created_at` de 25 h atrás, `false` com o desafio encerrado (`ends_on` no passado) e `false` no de outra pessoa.
- Policy: o autor **não** apaga uma foto publicada cujo nome é diferente do id do lançamento (simular com `update challenge_entries set photo_path = <outro uuid>` no teste); apaga o arquivo que nenhum lançamento usa; continua sem apagar na pasta de outro usuário.
- Migration idempotente (rodar duas vezes não falha); `NOTICE 'DESAFIOS_DETALHE_LANCAMENTO: ALL PASS'`.
**Verificar:** chat principal, depois de aplicar as migrations no banco local: `docker exec -i supabase_db_nutrion psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/desafios_detalhe_lancamento.test.sql`; e os antigos `desafios_lancamento_v2.test.sql` e `desafios_lancamento_v2_compat.test.sql` continuam passando.
**Notas:**
- Gravar os metadados sem reescrever o `_challenge_gravar_lancamento` (função grande, em produção): `add_challenge_checkin` chama a função como hoje e depois faz `update challenge_entries set photo_taken_at = …, photo_original_name = … where id = <entry_id do retorno> and user_id = <uid> and photo_taken_at is null and photo_original_name is null`. A T35 pode mexer nisso depois; aqui não.
- `challenge_entry_detail` é `stable security definer` com `search_path = public`; `#variable_conflict use_column` se usar `returns table` (aqui é `jsonb`, mais simples).
- A policy `challenge_media_delete_lancamento` não precisa ser recriada: basta o `create or replace` da função. Mantenha o grant a `authenticated` (a policy roda como quem chama).
- Não mudar `challenge_feed_v2`, `challenge_feed`, `delete_challenge_entry` nem `add_challenge_entry`.

### T33 — App: regras puras da data da foto, do EXIF e do detalhe (tipos e erros)
**Onda:** 1 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** Funções puras, com TDD, que (1) leem a data da foto do EXIF do picker e o nome do arquivo, (2) dizem se a data da foto bate com o dia do lançamento no fuso do desafio, (3) montam os textos de "Sobre a foto", da composição dos pontos e da linha de cada atividade no detalhe. Mais os tipos novos e a mensagem do erro `lancamento_prazo_editar`.
**Arquivos:** `src/lib/desafioDataFoto.ts`, `src/lib/desafioDataFoto.test.ts`, `src/lib/desafioDetalheLancamento.ts`, `src/lib/desafioDetalheLancamento.test.ts`, `src/lib/challengePeriods.ts`, `src/lib/challengePeriods.test.ts`, `src/types/desafios.ts`, `src/lib/desafiosErro.ts`, `src/lib/desafiosErro.test.ts`
**Da spec:**
- Fatos: "`expo-image-picker` 17.0.11 aceita `exif: true` em `launchCameraAsync` e `launchImageLibraryAsync` (iOS e Android) e devolve `asset.exif` e `asset.fileName`." "O EXIF se perde na conversão para WebP (DS-20): a data tem de ser lida **na escolha da foto**, antes de comprimir."
- Modelo: "`photo_taken_at` é montado no app a partir de `DateTimeOriginal` (ou `DateTime`, se faltar) + `OffsetTimeOriginal` quando existir; sem offset, a hora é lida no fuso do desafio (`America/Sao_Paulo`). Texto de EXIF inválido = nulo." "'Data diferente' é **calculado** (não gravado): `photo_taken_at` não nulo e `(photo_taken_at at time zone c.timezone)::date <> local_day`. Uma função pura igual no app (`src/lib/`) e no SQL." "`photo_original_name text` (≤ 255, `fileName` do picker; nulo quando não há)".
- DS-71: "foto grande (tocar abre em tela cheia com zoom), título, autor, dia, início, tempo total, as atividades (nome, início, duração, km e kcal quando houver, selo LIVRE) e a composição dos pontos (ex.: 'Por lançamento 10 · Musculação 15 · Esteira 10 · Tempo 9 = 44')." "Seção **'Sobre a foto'**: 'Tirada em 22/12 às 21:58' (ou **'Foto sem data'**), 'Arquivo: IMG_4821.HEIC' (some quando o picker não informa) e 'Lançado no app em 22/12 às 22:41' (`created_at`); 'Editado em …' quando houver `updated_at`."
- DS-73: "**'A data da foto e o lançamento não batem. Você pode prosseguir, mas poderá não receber pontuação.'**" "Lançar hoje o treino de **ontem** com foto de **ontem** = sem aviso. Foto **sem data** no EXIF = sem aviso. Foto de hoje num lançamento de ontem = aviso." "selo discreto **'Data da foto diferente'**".
- DS-72: "Fora disso: `lancamento_prazo_editar` / `lancamento_prazo_apagar`."
- Testes esperados: "vitest da regra de data (`dataFotoDiferente`): foto de ontem em lançamento de ontem = sem aviso; foto de hoje em lançamento de ontem = aviso; sem data = sem aviso; foto 23:50 de Brasília com offset `-03:00` e sem offset no mesmo dia; EXIF com offset de outro fuso convertido para o fuso do desafio; texto de EXIF inválido = sem data. Vitest da leitura do EXIF (`DateTimeOriginal` → `DateTime` → nulo)."
- Contrato deste arquivo: "Retorno de `challenge_entry_detail`", "Payload de `update_challenge_checkin`", "Código de erro novo" e "App" (itens da T33).
**Ler antes:**
- `src/lib/challengePeriods.ts` (linhas 1–60: `DESLOCAMENTO_MIN`, `diaLocalDoDesafio`, `hojeDoDesafio`, `rotuloDiaFeed`; é onde entra `instanteNoFuso`) e `src/lib/challengePeriods.test.ts` (estilo dos testes de fuso).
- `src/lib/desafioFeed.ts` (`linhaAtividade`: "Esteira · 30 min · 4,0 km · 300 kcal", a reaproveitar em `linhaAtividadeDetalhe`) e `src/lib/cardioFormat.ts` (`dois`, `formatHora`, `virgula`, `valido`).
- `src/lib/desafioCheckin.ts` (`formatarDuracao`: "30 min", "1 h", "1 h 30").
- `src/types/desafios.ts` (linhas 150–222: `PayloadCheckin`, `AtividadeCheckinPayload`, `AtividadeDoLancamento`, `LancamentoFeedV2`).
- `src/lib/desafiosErro.ts` e `src/lib/desafiosErro.test.ts` (como cada código entra em `MENSAGENS` e é testado).
- `node_modules/expo-image-picker/ios/ImageUtils.swift` (linhas 295–310: no iOS o `exif` é o dicionário `{Exif}` achatado + `{TIFF}` mesclado + `GPS*`) e `node_modules/expo-image-picker/android/src/main/java/expo/modules/imagepicker/ImagePickerConstants.kt` (lista de tags do Android: tem `DateTime`/`DateTimeOriginal`, **não** tem `OffsetTimeOriginal`).
**Pronto quando:**
- `lerDataExif` (todos com vitest): `{DateTimeOriginal: '2026:12:22 21:58:00', OffsetTimeOriginal: '-03:00'}` → `'2026-12-23T00:58:00.000Z'`; mesma hora sem offset no fuso `America/Sao_Paulo` → o mesmo instante; offset `+01:00` (outro fuso) convertido certo; sem `DateTimeOriginal` usa `DateTime`; sem os dois, `null`; texto inválido (`'2026-12-22 21:58'`, `'0000:00:00 00:00:00'`, mês 13, hora 25, não-string) → `null`; `exif` nulo/indefinido → `null`.
- `dataFotoDiferente`: foto de ontem em lançamento de ontem = `false`; foto de hoje em lançamento de ontem = `true`; `null` = `false`; 23:50 de Brasília (com `-03:00` e sem offset) no mesmo dia = `false`; 02:50Z (23:50 do dia anterior em Brasília) contra o dia seguinte = `true`.
- `nomeOriginalDaFoto`: `'IMG_4821.HEIC'` igual; vazio/espaços/nulo → `null`; mais de 255 caracteres → cortado em 255. `metaDaFoto` junta os dois.
- `linhasSobreAFoto` devolve, nesta ordem: `'Tirada em 22/12 às 21:58'` ou `'Foto sem data'`; `'Arquivo: IMG_4821.HEIC'` (só com nome); `'Lançado no app em 22/12 às 22:41'`; `'Editado em 22/12 às 23:05'` (só com `updated_at`). Datas no fuso do desafio, formato `dd/MM às HH:mm`.
- `textoComposicaoPontos` do exemplo do dono = `'Por lançamento 10 · Musculação 15 · Esteira 10 · Tempo 9 = 44'`; parcelas com 0 somem; km = `'Distância N'`, kcal = `'Calorias N'`; nenhuma parcela > 0 = `'0 pts'`; o total é `pontos.total`.
- `linhaAtividadeDetalhe` = `'22:00 · Musculação · 1 h'` e `'23:00 · Esteira · 30 min · 4,0 km · 300 kcal'` (hora no fuso do desafio).
- `mensagemDesafio('lancamento_prazo_editar')` = `{ title: 'Prazo', message: 'O prazo para editar este lançamento já passou.' }`, com teste.
- Tipos do contrato em `src/types/desafios.ts`; `npm test`, `npx tsc --noEmit` e `npx eslint` dos arquivos sem erro.
**Verificar:** `npm test -- src/lib/desafioDataFoto.test.ts src/lib/desafioDetalheLancamento.test.ts src/lib/challengePeriods.test.ts src/lib/desafiosErro.test.ts`; `npx tsc --noEmit`.
**Notas:**
- Sem `Date` do aparelho nas regras: tudo por instante ISO + fuso (tabela `DESLOCAMENTO_MIN`, fuso padrão −180 min), para o teste não depender do fuso da máquina.
- Offset do EXIF vem como `'-03:00'`, `'+01:00'` ou `'Z'`; aceite também `'-0300'`. Offset inválido = trata como sem offset.
- O EXIF do iOS e do Android chega achatado (chaves `DateTimeOriginal`, `DateTime`, `OffsetTimeOriginal` no primeiro nível); por garantia, se vier aninhado em `'{Exif}'`/`'{TIFF}'`, procure lá também.
- Não exporte nada que devolva ou guarde o objeto `exif` inteiro (tem GPS).

### T34 — App: lista de Atividades compacta
**Onda:** 1 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** Cada lançamento da aba Atividades vira uma linha compacta tocável: miniatura quadrada da foto à esquerda (ou o ícone da primeira atividade quando não há foto) e, à direita, avatar pequeno + nome, título, resumo das atividades, hora de início e pontos. Continua agrupada por dia. Tocar abre o detalhe do lançamento (rota da T36). O botão "Apagar" sai da lista (vai para o detalhe como "Remover", na T36).
**Arquivos:** `src/components/desafios/detalhe/ItemAtividade.tsx`, `src/components/desafios/detalhe/AbaAtividades.tsx`, `src/components/desafios/IconeAtividade.tsx`, `src/lib/desafioFeed.ts`, `src/lib/desafioFeed.test.ts`
**Da spec:**
- DS-70: "Cada lançamento vira **uma linha**: miniatura **quadrada** da foto à esquerda (~64 px, cantos arredondados, recorte centralizado) e, à direita, avatar pequeno + nome, **título**, resumo das atividades (ex.: 'Musculação 1 h · Esteira 30 min'), hora de início e pontos à direita. Continua agrupada por dia ('Hoje', 'Ontem', 'Quarta, 16 dez')." "Lançamento sem foto (antigo ou com a foto apagada no fim do desafio): a miniatura mostra o ícone da primeira atividade." "Verificável: com 5 lançamentos, todos cabem numa tela de iPhone padrão sem rolar o cabeçalho para fora (antes, 1 a 2)." "Substitui o layout do DS-66 (foto grande em cima, dados embaixo)."
- DS-71: "QUANDO qualquer membro ativo toca num lançamento (dele ou de outro), ENTÃO abre a tela de detalhe".
- RPCs: "a lista compacta usa o `challenge_feed_v2` como está."
- Contrato deste arquivo: "App" (itens da T34) e a rota do detalhe (`/desafio/${id}/lancamento/${entryId}`).
**Ler antes:**
- `src/components/desafios/detalhe/ItemAtividade.tsx` (o item atual: `FotoDoLancamento` com `onError` + `esquecerUrlAssinada`, o selo de pontos `rgba(57,255,20,0.14)`, "Você" para o próprio, `Avatar`, `memo`; `AcaoApagar` sai daqui).
- `src/components/desafios/detalhe/AbaAtividades.tsx` (agrupamento por dia com `agruparPorDia`, paginação via `registrarFim`, estados de carregando/erro/vazio).
- `src/lib/desafioFeed.ts` e `src/lib/desafioFeed.test.ts` (`linhaAtividade`, `resumoLancamento` "22:00 · 1 h 30", padrão dos testes).
- `src/lib/desafioCheckin.ts` (`formatarDuracao`).
- `app/desafio/[id]/index.tsx` (linha 132: `rotaDe` com `as Href`, o jeito de navegar para rota de desafio).
- Catálogo de atividades (chaves) em `supabase/migrations/20261220140000_desafios_fase1.sql` linhas 93–123.
- Prints do GymRats em `.specs/features/2026-12-20-desafios/assets/prints_gym_rats/` (só citar; quem olha é o tester).
**Pronto quando:**
- `resumoAtividades` (vitest): `[Musculação 60, Esteira 30]` → `'Musculação 1 h · Esteira 30 min'`; Outro usa o nome dado (`label`); lista vazia → `''`.
- `iconeDaAtividade` (vitest) devolve um nome fixo por chave, com padrão para chave desconhecida/`undefined`. Mapa sugerido (todos existem no lucide 1.8): `musculacao` → `Dumbbell`; `corrida`, `caminhada`, `esteira` → `Footprints`; `trilha` → `Mountain`; `ciclismo`, `mountain_bike`, `bike_ergometrica` → `Bike`; `natacao` → `Waves`; `remo` → `Sailboat`; `funcional`, `crossfit`, `hiit`, `escada`, `eliptico` → `Flame`; `yoga`, `pilates`, `alongamento` → `PersonStanding`; `boxe`, `muay_thai`, `jiu_jitsu`, `judo` → `Swords`; `futebol`, `volei`, `basquete`, `tenis`, `beach_tennis` → `Volleyball`; `danca` → `Music`; `outro` e padrão → `Activity`.
- `ItemAtividade` é uma linha `Pressable` (`testID="atividade-<entry_id>"`, `accessibilityRole="button"`) que faz `router.push('/desafio/<challengeId>/lancamento/<entry_id>' as Href)`; miniatura 64×64, `borderRadius` ~12, `resizeMode="cover"` (`testID="atividade-miniatura-<entry_id>"`); sem `photo_url` ou com erro ao carregar, a mesma caixa mostra `IconeAtividade` da primeira atividade (`testID="atividade-icone-<entry_id>"`); à direita: avatar ~20 px + nome ("Você" no próprio), título (1 linha), resumo das atividades (1 linha), hora de início (`formatHora` do `started_at`) e `+N pts` alinhado à direita.
- Sem botão "Apagar" na lista; o tocar na foto não abre mais a tela cheia (isso fica no detalhe).
- Agrupamento por dia e paginação continuam iguais; `npm test`, `npx tsc --noEmit` e `npx eslint` dos arquivos sem erro.
**Verificar:** `npm test -- src/lib/desafioFeed.test.ts`; `npx tsc --noEmit`. Tela (chat principal, Simulador): desafio com 5 lançamentos (com e sem foto) — os 5 cabem na tela sem o cabeçalho sumir; sem foto mostra o ícone; tocar abre o detalhe (depois da T36).
**Notas:**
- Linha baixa: o objetivo é caber 5 numa tela (~76–84 px de altura por linha, `gap` pequeno entre linhas).
- `IconeAtividade` é só o mapa nome → componente lucide; a regra fica em `iconeDaAtividade` (testável).
- Mantenha o `memo` no item (lista longa) e a `uri` com falha guardada por `uri` (URL assinada nova tenta de novo), como no `FotoDoLancamento` atual.
- `FotoTelaCheia.tsx` não é desta tarefa (a T36 muda ela); aqui só deixa de usá-la.

### T35 — Banco: `update_challenge_checkin` (editar o próprio lançamento)
**Onda:** 2 · **Visual:** não · **Depende de:** T32 · **Status:** finalizado
**O quê:** Migration nova com a RPC que edita o próprio lançamento: só o autor, até 24 h depois de cadastrado e com o desafio em andamento; revalida tudo como no lançamento novo (janela contada a partir de agora, máximo do novo dia sem contar o próprio), troca as atividades, recalcula os pontos, aceita troca de foto (arquivo com uuid novo) e grava `updated_at`. Com teste SQL, inclusive do ranking dos dois dias quando o dia muda.
**Arquivos:** `supabase/migrations/20261223130000_desafios_editar_lancamento.sql`, `supabase/tests/desafios_editar_lancamento.test.sql`
**Da spec:**
- RPCs: "Nova `update_challenge_checkin(p_entry_id, p)`: mesmo payload e mesmas validações do `add_challenge_checkin`, só para o autor, recalcula `points_raw` no servidor e devolve `points_counted` do dia (novo)."
- DS-72: "Os dois só aparecem (e o servidor só aceita) **até 24 h depois de cadastrado** e com o desafio **em andamento** — o mesmo prazo que já vale para apagar. Fora disso: `lancamento_prazo_editar` / `lancamento_prazo_apagar`." "**Editar** abre o mesmo formulário do lançamento já preenchido: título, dia, horários, tempo total, atividades (adicionar, editar, remover) e **Trocar foto**". "O servidor revalida tudo (janela retroativa contada a partir de agora, entrada da pessoa, período, plausibilidade, máximo de lançamentos do **novo** dia sem contar o próprio) e recalcula `points_raw`. Se o dia mudar, o teto diário vale para os dois dias (o ranking é calculado na hora, então o dia antigo perde e o novo ganha na próxima leitura). Grava `updated_at`; `created_at` não muda." "Verificável: editar a duração de um lançamento de Minutos muda os pontos no detalhe e no ranking; mover de hoje para ontem tira os pontos de hoje e põe em ontem, respeitando o teto de cada dia."
- Modelo: "Foto trocada na edição vai para `{challenge_id}/{user_id}/{uuid novo}.webp` (o formato atual do caminho aceita qualquer uuid); o arquivo antigo, sem nenhum lançamento apontando para ele, o app apaga depois da RPC (o que sobrar sai no DS-29)."
- DS-65 (as validações que valem de novo): "sem foto; sem título; sem atividade ou mais de 5; atividade inválida/inativa ou Outro desligado ou sem nome; duração de atividade fora de 1–300 min; total fora de 1–600 min; dia/início fora da janela retroativa, antes da entrada da pessoa ou fora do período do desafio; início no futuro (tolerância 5 min); valores impossíveis **por atividade** (velocidade máxima da modalidade, mais de 2.000 kcal ou mais de 1.200 kcal/h); passou do máximo de **lançamentos** por dia". "lançamento e atividades gravados na mesma transação (ou tudo, ou nada)."
- Testes esperados (SQL): "`update_challenge_checkin` só pelo autor (outro membro e não membro recebem não encontrado), depois de 24 h ou com desafio encerrado recusa, recalcula `points_raw`, mover de dia muda o ranking dos dois dias com teto, máximo do novo dia não conta o próprio".
- Contrato deste arquivo: "Payload de `update_challenge_checkin`" (ordem das checagens, o que grava, `points_counted`), "Storage" e "Código de erro novo".
**Ler antes:**

**Ajuste da onda 1 (T32) — faz parte desta tarefa:** em `add_challenge_checkin`, o update dos metadados da foto só vale quando `created_at = now()` (reenvio não preenche metadados de lançamento antigo); manter essa regra se mexer na função. Migration NOVA depois de 20261223120000 (não editar a da T32).
- `supabase/migrations/20261222140000_desafios_lancamento_v2.sql` linhas 111–360 (`_challenge_gravar_lancamento`: cada validação, códigos e a ordem; a trava `pg_advisory_xact_lock(hashtextextended(p_uid::text || ':' || v_cid::text, 0))`; o cálculo de `v_conta`) e 77–105 (`_challenge_checkin_points`).
- `supabase/migrations/20261223120000_desafios_detalhe_lancamento.sql` (T32: `_challenge_lancamento_editavel`, `_challenge_ler_foto_meta`, como o `add_challenge_checkin` grava os metadados).
- `supabase/migrations/20261222150000_desafios_lancamento_v2_compat.sql` linhas 21–68 (`add_challenge_entry` usa `_challenge_gravar_lancamento(…, false)`: se você refatorar, ele precisa continuar igual) e 199–265 (`_challenge_ranking`, teto por dia).
- `supabase/tests/desafios_lancamento_v2.test.sql` (helpers `_t_mk` com os modos 1 presença, 2 minutos, 6 limite 1/dia, 7 encerrado, 9 teto; `_t_add`; `_t_grava`/`_t_apaga` para storage; e o bloco 5 de limite diário) — copie os helpers para o teste novo.
**Pronto quando:**
- Outro membro ativo e não membro recebem `desafio_nao_encontrado`; lançamento com `created_at` de 25 h atrás ou desafio encerrado recebe `lancamento_prazo_editar`.
- Lançamento de Minutos (10 a cada 10 min) com 60 min → editado para 90 min: `points_raw` 60 → 90 e o `challenge_leaderboard` do dia mostra 90.
- Mover de hoje para ontem (desafio com teto 20, Presença 10): hoje perde e ontem ganha no `challenge_leaderboard`, cada dia limitado ao seu teto.
- Desafio com máximo 1 lançamento/dia: editar o único do dia passa; mover para um dia que já tem 1 → `lancamento_limite_diario`.
- As mesmas recusas do lançamento novo (ao menos: título vazio → `lancamento_sem_titulo`, 6 atividades → `lancamento_atividades_quantidade`, total 0 → `lancamento_total_invalido`, início fora da janela → `lancamento_fora_da_janela`, atividade em outro dia → `lancamento_atividade_outro_dia`); a recusa não altera nada (atividades e pontos iguais aos de antes).
- Troca de foto: `photo_file_id` sem objeto → `lancamento_sem_foto`; com objeto → `photo_path` novo, `photo_status = 'visible'`, `photo_taken_at`/`photo_original_name` do payload; depois disso o autor consegue apagar o arquivo antigo pela policy e não consegue apagar o novo. Sem `photo_file_id`, foto e metadados ficam iguais.
- `updated_at` preenchido; `created_at`, `checkin_id` e `id` iguais; atividades substituídas com `position` 0..n−1; `points_counted` segue o contrato.
- Se `_challenge_gravar_lancamento` for refatorado, `desafios_lancamento_v2.test.sql`, `desafios_lancamento_v2_compat.test.sql` e `desafios_detalhe_lancamento.test.sql` continuam passando sem mudança nos testes.
- `NOTICE 'DESAFIOS_EDITAR_LANCAMENTO: ALL PASS'`.
**Verificar:** chat principal: `docker exec -i supabase_db_nutrion psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/desafios_editar_lancamento.test.sql`, e os três testes antigos citados acima.
**Notas:**
- Não duplique as ~150 linhas de validação: extraia para uma função interna (ex.: `_challenge_validar_checkin(p_uid uuid, p_c public.challenges, p_m public.challenge_members, p jsonb, p_ignorar_entry uuid) returns jsonb` com `{title, started_at, total_minutes, local_day, acts}`) e redefina `_challenge_gravar_lancamento` **com a mesma assinatura e o mesmo comportamento** para usá-la. A ordem dos `raise` precisa continuar a mesma (os testes antigos dependem dela). `revoke all` nas internas.
- `lancamento_prazo_editar` vem **antes** das validações de conteúdo; foto vem depois do limite diário (o lançamento novo checa a foto antes do título, mas na edição a foto é opcional).
- `select … for update` no lançamento antes de validar evita duas edições simultâneas.
- `delete_challenge_entry` continua sem mudança (a spec é explícita); o app esconde "Remover" fora de `pode_editar`.

### T36 — App: tela de detalhe do lançamento (foto com zoom, "Sobre a foto", selo, Remover)
**Onda:** 2 · **Visual:** não · **Depende de:** T32, T33, T34 · **Status:** finalizado
**O quê:** Tela nova aberta ao tocar num lançamento: foto grande (tocar abre em tela cheia com zoom de pinça), título, autor, dia, início, tempo total, atividades (início, nome, duração, km, kcal, selo LIVRE), composição dos pontos, selo "Data da foto diferente" e a seção "Sobre a foto". No próprio lançamento, dentro do prazo, os botões "Editar" (abre o Lançar em modo edição) e "Remover" (confirmação; apaga lançamento, atividades e foto). Quem não é membro ativo vê o erro e volta.
**Arquivos:** `app/desafio/[id]/lancamento/[entryId].tsx`, `src/components/desafios/lancamento/SobreAFoto.tsx`, `src/components/desafios/lancamento/AcoesDoLancamento.tsx`, `src/services/desafioDetalheLancamento.ts`, `src/hooks/useDetalheLancamento.ts`, `src/lib/queryKeys.ts`, `src/components/desafios/detalhe/FotoTelaCheia.tsx`
**Da spec:**
- DS-71: "QUANDO qualquer membro ativo toca num lançamento (dele ou de outro), ENTÃO abre a tela de detalhe com: foto grande (tocar abre em tela cheia com zoom), título, autor, dia, início, tempo total, as atividades (nome, início, duração, km e kcal quando houver, selo LIVRE) e a composição dos pontos (ex.: 'Por lançamento 10 · Musculação 15 · Esteira 10 · Tempo 9 = 44')." "Seção **'Sobre a foto'**: 'Tirada em 22/12 às 21:58' (ou **'Foto sem data'**), 'Arquivo: IMG_4821.HEIC' (some quando o picker não informa) e 'Lançado no app em 22/12 às 22:41' (`created_at`); 'Editado em …' quando houver `updated_at`." "Quem não é membro ativo (pendente, removido, de fora) recebe 'não encontrado' do servidor."
- DS-72: "No detalhe do **próprio** lançamento: **Editar** e **Remover**. No de outra pessoa: só visualização (sem os botões)." "Os dois só aparecem (e o servidor só aceita) **até 24 h depois de cadastrado** e com o desafio **em andamento**". "**Remover** = DS-67 (confirmação, apaga lançamento, atividades e foto)."
- DS-67: "O autor apaga o lançamento inteiro (até 24 h depois, como hoje): somem o lançamento, as atividades e a **foto** do storage (o app apaga o arquivo depois da RPC; o que sobrar por falha sai no DS-29). O ranking recalcula na próxima leitura."
- DS-73: "No detalhe (DS-71), quando não bate, aparece o selo discreto **'Data da foto diferente'** para todos os membros." "Nada automático: não bloqueia, não tira pontos e não avisa o organizador por push."
- DS-66: "A foto é lida por URL assinada; lançamento antigo sem foto aparece só com os textos."
- Testes esperados (tela): "detalhe com 2 contas (só o autor vê Editar/Remover)."
- Contrato deste arquivo: "Retorno de `challenge_entry_detail`" e "App" (itens da T33 e da T36, rotas).
**Ler antes:**

**Ajustes da onda 1 (T34) — fazem parte desta tarefa:** a lista já navega para `/desafio/[id]/lancamento/[entryId]`; esta tarefa cria a rota. Usar `useApagarLancamento`, `FotoTelaCheia` e o `SeloLivre` (que saiu da lista) no detalhe; o botão Remover usa `pode_editar` do `challenge_entry_detail` — depois remover `podeApagar` de `src/lib/challengeLancamento.ts` (e teste) se ficar sem uso, e `linhaAtividade`/`resumoLancamento` de `src/lib/desafioFeed.ts` se nada mais usar.
- `app/desafio/[id]/index.tsx` (estrutura de tela: `Screen variant="hero"`, cabeçalho com voltar, `useGuardaDesafios()`, `rotaDe(...) as Href`, tratamento de `ehDesafioNaoEncontrado`).
- `src/components/desafios/detalhe/ItemAtividade.tsx` (antes da T34 mexer: `AcaoApagar` com `useApagarLancamento` + `ConfirmModal` — o padrão do Remover; `FotoDoLancamento` com `esquecerUrlAssinada` no `onError`) e `src/components/desafios/detalhe/FotoTelaCheia.tsx` (o modal a ganhar zoom).
- `src/services/desafioDetalhe.ts` (`listarFeedV2`: chamada de RPC + `urlsAssinadas` que não derruba a tela) e `src/services/desafioMidia.ts` (`urlsAssinadas`, `esquecerUrlAssinada`).
- `src/hooks/useDesafioDetalhe.ts` (`useDesafio`: `enabled` com `useDesafiosLiberado`, `retry` que não repete `desafio_nao_encontrado`) e `src/lib/queryKeys.ts` (linhas 49–64).
- `src/hooks/useLancarDesafio.ts` (`useApagarLancamento(challengeId)` com `mutate({ entryId, photoPath })`) e `src/hooks/desafioCache.ts` (`invalidarLancamentos`).
- `src/lib/desafioDetalheLancamento.ts` e `src/lib/desafioDataFoto.ts` (T33: `linhasSobreAFoto`, `textoComposicaoPontos`, `linhaAtividadeDetalhe`, `SELO_DATA_FOTO`), `src/lib/challengePeriods.ts` (`rotuloDiaFeed`, `hojeDoDesafio`), `src/lib/desafioFeed.ts` (`resumoLancamento`), `src/components/desafios/SeloLivre.tsx`, `src/components/desafios/IconeAtividade.tsx` (T34).
- Zoom: `react-native-gesture-handler` (`Gesture.Pinch`, `Gesture.Pan`, `Gesture.Tap().numberOfTaps(2)`, `GestureDetector`, `GestureHandlerRootView`) + `react-native-reanimated` (`useSharedValue`, `useAnimatedStyle`, `withTiming`), ambos já no binário.
**Pronto quando:**
- Rota `app/desafio/[id]/lancamento/[entryId].tsx` busca `challenge_entry_detail` (`useDetalheLancamento`, chave `queryKeys.desafioLancamento(entryId)`, `photo_url` assinada; falha ao assinar = tela sem foto, não erro).
- Mostra foto grande (`testID="lancamento-foto"`; tocar abre `FotoTelaCheia` com zoom de pinça, arrastar com zoom e toque duplo para voltar a 1×), título, autor ("Você" no próprio), dia (`rotuloDiaFeed`), início e total (`resumoLancamento`), atividades (`testID="lancamento-atividade-<position>"`, com `SeloLivre` no Outro), composição (`testID="lancamento-pontos"`), selo `'Data da foto diferente'` só com `data_foto_diferente` (`testID="lancamento-selo-data-foto"`) e "Sobre a foto" (`testID="lancamento-sobre-foto"`). Sem foto: sem caixa de foto e sem placeholder de erro.
- "Editar" e "Remover" (`testID="lancamento-editar"`, `"lancamento-remover"`, lado a lado com `fullWidth={false}`) só quando `pode_editar`; no de outra pessoa, nenhum botão.
- "Editar" faz `router.push('/desafio/<id>/lancar?editar=<entryId>' as Href)`.
- "Remover" abre `ConfirmModal` (título `'Remover este lançamento?'`, mensagem `'Os pontos e a foto saem do desafio.'`, ações `'Remover'` (danger, com loading) e `'Cancelar'`); confirma → `useApagarLancamento(challengeId).mutateAsync({ entryId, photoPath })`, tira a chave do detalhe do cache e volta; erro → `alert.showError`.
- `desafio_nao_encontrado` (ou outro erro ao carregar): `alert.showError` e `router.back()`, como na tela de lançar.
- `npx tsc --noEmit` e `npx eslint` dos arquivos sem erro.
**Verificar:** `npx tsc --noEmit`; `npx eslint app/desafio/[id]/lancamento src/components/desafios/lancamento src/services/desafioDetalheLancamento.ts src/hooks/useDetalheLancamento.ts src/components/desafios/detalhe/FotoTelaCheia.tsx`. Tela (chat principal, Simulador com 2 contas): abrir o próprio lançamento (vê Editar/Remover) e o de outra conta (só ver); pinça na foto em tela cheia; lançamento com foto de outro dia mostra o selo; Remover tira o item do feed e do ranking.
**Notas:**
- Dentro de `Modal` do React Native, os gestos no Android só funcionam com um `GestureHandlerRootView` envolvendo o conteúdo do modal.
- Limite o zoom (ex.: 1× a 4×) e, ao soltar abaixo de 1×, volte a 1× com `withTiming`.
- Não confie só no relógio do aparelho para os botões: use `pode_editar` do servidor; se o prazo passar com a tela aberta, o servidor recusa e a mensagem vem traduzida.
- Rota nova não precisa de entrada no `app/_layout.tsx` (a Stack raiz pega a rota sozinha; abre como tela normal, não modal).
- O "Editar" só funciona de fato depois da T38 (até lá abre o Lançar comum).

### T37 — App: data da foto na escolha e aviso no Lançar
**Onda:** 2 · **Visual:** não · **Depende de:** T33 · **Status:** finalizado
**O quê:** Ao escolher a foto do lançamento (câmera ou galeria), o app lê a data do EXIF e o nome do arquivo **antes** de converter para WebP e guarda junto da foto. O formulário do Lançar mostra o aviso quando o dia da foto (no fuso do desafio) é diferente do dia do lançamento — sem bloquear — e reavalia quando a pessoa muda o dia ou troca a foto. Os dois dados vão no `add_challenge_checkin` (em todos os desafios do "Lançar em").
**Arquivos:** `src/hooks/useFotoLancamento.ts`, `src/lib/desafioCheckin.ts`, `src/lib/desafioCheckin.test.ts`, `app/desafio/[id]/lancar.tsx`
**Da spec:**
- DS-73: "Ao escolher a foto (câmera ou galeria), o app lê o EXIF (`exif: true`) **antes** da conversão para WebP e guarda `photo_taken_at` e `photo_original_name` para enviar com o lançamento." "QUANDO a foto tem data e o **dia da foto** (no fuso do desafio) é diferente do **dia do lançamento**, ENTÃO o formulário mostra, sem bloquear: **'A data da foto e o lançamento não batem. Você pode prosseguir, mas poderá não receber pontuação.'** O aviso reavalia quando a pessoa muda o dia do lançamento ou troca a foto." "Lançar hoje o treino de **ontem** com foto de **ontem** = sem aviso. Foto **sem data** no EXIF = sem aviso. Foto de hoje num lançamento de ontem = aviso." "Nada automático: não bloqueia, não tira pontos e não avisa o organizador por push."
- Fatos: "O EXIF se perde na conversão para WebP (DS-20): a data tem de ser lida **na escolha da foto**, antes de comprimir."
- RPCs: "`add_challenge_checkin(p)` passa a aceitar `photo_taken_at` e `photo_original_name` **opcionais**".
- Testes esperados (tela): "Simulador com foto da galeria de outro dia (aviso aparece e some ao mudar o dia)".
- Contrato deste arquivo: "App" (itens da T33 e da T37).
**Ler antes:**
- `src/hooks/useFotoLancamento.ts` (o fluxo inteiro: permissão, `launchCameraAsync`/`launchImageLibraryAsync` com `exif: false` na linha 60, `prepararFotoLancamento`, filtro `verificarFoto`, `rodada` para ignorar escolha abandonada, `setFoto({ uri })`).
- `app/desafio/[id]/lancar.tsx` (uso de `foto.foto`, `dia`/`setDia`, `MiniaturaFotoLancamento`, onde entra o aviso — entre a miniatura e o título ou logo abaixo do seletor de Dia —, `salvar()` montando `montarPayloadCheckin` para cada alvo do "Lançar em").
- `src/lib/desafioCheckin.ts` (`montarPayloadCheckin`, linhas 220–253) e `src/lib/desafioCheckin.test.ts` (testes do payload).
- `src/lib/desafioDataFoto.ts` (T33: `metaDaFoto`, `dataFotoDiferente`, `MSG_AVISO_DATA_FOTO`, `MetaFoto`).
**Pronto quando:**
- O picker é aberto com `exif: true`; `metaDaFoto({ exif: asset.exif, fileName: asset.fileName }, fuso)` é calculado antes de `prepararFotoLancamento`; `foto` = `{ uri, meta }`. O objeto `exif` não é guardado nem enviado a lugar nenhum.
- `montarPayloadCheckin({ ..., foto: meta })` inclui `photo_taken_at` e `photo_original_name` só quando não nulos (vitest: com os dois, com um só, sem nenhum, sem o parâmetro = payload igual ao de hoje).
- No formulário, `dataFotoDiferente(foto.meta.takenAt, dia, d.timezone)` controla um aviso não bloqueante (`testID="lancar-aviso-data-foto"`, texto exato da spec, estilo de aviso e não de erro); muda ao trocar o dia ou a foto; o botão "Lançar" não depende dele.
- Todos os payloads do "Lançar em" levam os mesmos metadados.
- `npm test`, `npx tsc --noEmit` e `npx eslint` dos arquivos sem erro.
**Verificar:** `npm test -- src/lib/desafioCheckin.test.ts`; `npx tsc --noEmit`. Tela (chat principal, Simulador): foto da galeria de outro dia → aviso aparece; mudar o dia para o da foto → aviso some; foto da câmera (hoje) em lançamento de hoje → sem aviso; lançar e conferir no detalhe (T36) "Tirada em …" e "Arquivo: …".
**Notas:**
- `useFotoLancamento(fuso)` recebe o fuso do desafio (`d.timezone`); a tela só renderiza o passo da foto depois de `d` carregar.
- No Android o EXIF não traz `OffsetTimeOriginal`: a hora é lida no fuso do desafio (regra da T33).
- A T38 vai usar o mesmo aviso no modo edição; deixe o cálculo do aviso numa variável simples da tela (ex.: `const avisoDataFoto = …`), fácil de reaproveitar.

### T38 — App: editar o próprio lançamento (Lançar em modo edição, trocar foto)
**Onda:** 3 · **Visual:** não · **Depende de:** T33, T35, T36, T37 · **Status:** finalizado
**O quê:** A tela Lançar ganha o modo edição (`/desafio/<id>/lancar?editar=<entryId>`): carrega o detalhe, preenche título, dia, início, tempo total, atividades e a foto atual; permite adicionar/editar/remover atividades e "Trocar foto" (nova compressão, filtro e aviso de data); ao salvar, sobe a foto nova (se trocou) com uuid novo, chama `update_challenge_checkin` e apaga a foto antiga. Sem "Lançar em".
**Arquivos:** `app/desafio/[id]/lancar.tsx`, `src/lib/desafioEdicao.ts`, `src/lib/desafioEdicao.test.ts`, `src/services/desafioLancamento.ts`, `src/hooks/useLancarDesafio.ts`, `src/hooks/useFotoLancamento.ts`
**Da spec:**
- DS-72: "**Editar** abre o mesmo formulário do lançamento já preenchido: título, dia, horários, tempo total, atividades (adicionar, editar, remover) e **Trocar foto** (a nova passa de novo pela compressão, pelo filtro de nudez e pelo aviso de data, DS-73)." "Os dois só aparecem (e o servidor só aceita) **até 24 h depois de cadastrado** e com o desafio **em andamento**". "O servidor revalida tudo (janela retroativa contada a partir de agora, entrada da pessoa, período, plausibilidade, máximo de lançamentos do **novo** dia sem contar o próprio) e recalcula `points_raw`." "Verificável: editar a duração de um lançamento de Minutos muda os pontos no detalhe e no ranking; mover de hoje para ontem tira os pontos de hoje e põe em ontem, respeitando o teto de cada dia."
- Modelo: "Foto trocada na edição vai para `{challenge_id}/{user_id}/{uuid novo}.webp` (o formato atual do caminho aceita qualquer uuid); o arquivo antigo, sem nenhum lançamento apontando para ele, o app apaga depois da RPC (o que sobrar sai no DS-29)."
- DS-73: "O aviso reavalia quando a pessoa muda o dia do lançamento ou troca a foto."
- DS-63: "QUANDO a pessoa edita um desses campos à mão, ENTÃO ele deixa de ser recalculado (um 'Recalcular' volta ao automático)."
- Contrato deste arquivo: "Payload de `update_challenge_checkin`", "Storage", "Código de erro novo" e "App" (itens da T33, T36, T37 e T38).
**Ler antes:**

**Ajuste da onda 2 (T36) — faz parte desta tarefa:** na tela de detalhe do lançamento, o início no cabeçalho usa `resumoLancamento` (fuso do aparelho) enquanto as atividades e "Sobre a foto" usam o fuso do desafio. Usar o fuso do desafio também no cabeçalho (o mesmo `relogioNoFuso` de `src/lib/challengePeriods.ts`). Reaproveitar `avisoDataFoto` de `lancar.tsx` (T37) no modo edição.
- `app/desafio/[id]/lancar.tsx` (inteiro, já com o aviso da T37: estados do formulário, `cabecalho`/`aplicarAtividades`/`recalcular`, `diasPermitidos`, `EditorAtividade`, `salvar()`, bloco "Lançar em", `ConfirmModal` de descarte).
- `src/lib/desafioEnvio.ts` e `src/lib/desafioEnvio.test.ts` (`executarEnvio` com `DepsEnvio`: o padrão a imitar em `executarEdicao` — arquivo duplicado aceito, `recusadoPeloServidor` apaga o arquivo novo, sem resposta guarda para nova tentativa).
- `src/services/desafioLancamento.ts` (`lerResultado`, `lancarCheckin`, `enviarLancamento`: como ligar as deps reais) e `src/services/desafioFotoLancamento.ts` (`enviarFotoLancamento`, `apagarFotoLancamento` que nunca lança).
- `src/hooks/useLancarDesafio.ts` (`useLancarCheckin`: invalidações de feed, ranking, "Meus desafios" e favoritos) e `src/lib/queryKeys.ts` (`desafioLancamento`, da T36).
- `src/hooks/useDetalheLancamento.ts` (T36) e `src/lib/desafioCheckin.ts` (`AtividadeRascunho`, `CabecalhoLancamento`, `calcularInicioETotal`, `montarPayloadCheckin`, `validarCheckin`; `instante(dia, min)` usa o fuso do **aparelho**).
- `src/lib/desafioFotoLancamento.ts` (`caminhoFotoLancamento`) e `src/lib/desafioDataFoto.ts` (`dataFotoDiferente`, `MetaFoto`).
- `src/types/desafios.ts` (`DetalheLancamento`, `PayloadEdicaoCheckin`, `AtividadeCatalogo`).
**Pronto quando:**
- `rascunhoDoDetalhe(detalhe, catalogo)` (vitest) devolve `{ titulo, dia: local_day, atividades: AtividadeRascunho[], cabecalho }`: atividade do catálogo pela chave (se sumiu do catálogo, monta uma com `key`, `label`, `kind` do detalhe); `nomeOutro` = `label` no Outro; `inicioMin` em minutos desde 00:00 **no fuso do aparelho** (o mesmo de `instante`); `cabecalho.inicioManual`/`totalManual` = `true` só quando o valor gravado difere do calculado pelas atividades. Exemplo do dono: início 22:00, total 90, automático.
- `montarPayloadEdicao` (vitest) = payload do contrato, sem `challenge_id`/`entry_id`/`checkin_id`; `photo_file_id`, `photo_taken_at` e `photo_original_name` só quando a foto foi trocada (e os dois últimos só quando não nulos).
- `executarEdicao` (vitest, deps falsas): sem foto nova → só chama `editar`; com foto nova → sobe em `caminhoFotoLancamento(cid, uid, novoId)`, chama `editar` com `photo_file_id = novoId`, depois apaga a foto antiga; servidor recusou (erro com `code`) → apaga a foto nova e mantém a antiga; sem resposta → não apaga nada e devolve o erro.
- `editarCheckin(entryId, payload)` chama `update_challenge_checkin` com `{ p_entry_id, p }` e passa pelo `lerResultado`; `useEditarCheckin(challengeId)` invalida feed, ranking, "Meus desafios", favoritos e `queryKeys.desafioLancamento(entryId)`.
- Em `lancar.tsx` com `editar`: título do cabeçalho `'Editar lançamento'`; carrega o detalhe e preenche tudo uma vez; foto atual (`photo_url`) na miniatura com "Trocar foto"; sem bloco "Lançar em"; botão `'Salvar'` (`testID="lancar-salvar"`); aviso de data usa `photo_taken_at` do detalhe enquanto a foto não for trocada e o da foto nova depois; o dia original fica selecionável mesmo fora da janela atual (o servidor responde com a mensagem traduzida); `pode_editar` falso ao abrir → `alert.showAlert` com `'O prazo para editar este lançamento já passou.'` e volta; sucesso → `alert.showAlert({ title: 'Lançamento atualizado', message: 'Agora vale N pts.', type: 'success' })` (N = `points_raw`) e volta; erro → `alert.showError`. Descartar com mudanças pede confirmação (`'Descartar alterações?'` / `'O que você mudou será perdido.'`).
- Modo de lançar novo continua igual (mesmos testIDs e fluxo); `npm test`, `npx tsc --noEmit` e `npx eslint` dos arquivos sem erro.
**Verificar:** `npm test -- src/lib/desafioEdicao.test.ts src/lib/desafioEnvio.test.ts src/lib/desafioCheckin.test.ts`; `npx tsc --noEmit`. Tela (chat principal, Simulador, com as migrations no banco local ou de teste): editar a duração de um lançamento de Minutos → pontos mudam no detalhe e no ranking; mover de hoje para ontem → ranking dos dois dias muda respeitando o teto; trocar a foto por uma de outro dia → aviso aparece e, depois de salvar, o detalhe mostra a nova foto e o selo; o arquivo antigo some do storage.
**Notas:**
- Os ids da foto nova valem para as novas tentativas da mesma edição (como o `EstadoEnvio` do lançar): gere o `novoId` uma vez por foto escolhida, não por toque em "Salvar".
- O dia mostrado vem de `local_day` (fuso do desafio) e as horas de `started_at` no fuso do aparelho, igual ao lançar novo; isso só diverge para quem está fora do fuso do desafio (limitação já existente).
- Mexa em `useFotoLancamento.ts` só se for indispensável (ex.: começar o modo edição com a foto atual); o resto da tela de lançar novo não pode mudar de comportamento.
- `delete_challenge_entry` não é chamado aqui (o Remover está no detalhe, T36).

### T39 — Banco: compatibilidade com o app sem o OTA da 1.6 e regressão das RPCs antigas
**Onda:** 3 · **Visual:** não · **Depende de:** T32, T35 · **Status:** finalizado
**O quê:** Teste SQL que, com as duas migrations novas aplicadas, repete o que o app sem o OTA da 1.6 faz (OTA da 1.5 e o 1.6.0 antigo): lançar, ver os dois feeds, ranking, apagar e apagar a foto — tudo sem erro e sem mudança de colunas —, e confere que a policy nova não muda nada para quem não edita. Se achar defeito, corrige nas duas migrations novas (ainda não aplicadas).
**Arquivos:** `supabase/tests/desafios_detalhe_compat.test.sql`, `supabase/migrations/20261223120000_desafios_detalhe_lancamento.sql`, `supabase/migrations/20261223130000_desafios_editar_lancamento.sql`
**Da spec:**
- DS-74: "Com a migration nova aplicada, o app sem o OTA da Fase 1.6 (OTA da 1.5 e o 1.6.0 antigo) continua lançando, vendo o feed e o ranking sem erro; seus lançamentos ficam com `photo_taken_at` nulo ('Foto sem data', sem selo)." "A troca da policy de apagar foto (checar só `photo_path`) não muda nada para quem não edita."
- RPCs: "`add_challenge_checkin(p)` passa a aceitar `photo_taken_at` e `photo_original_name` **opcionais** (o OTA anterior não os manda e continua funcionando)." "`challenge_feed_v2` e `challenge_feed` (app antigo) **não mudam**; a lista compacta usa o `challenge_feed_v2` como está." "`delete_challenge_entry` não muda."
- DS-68 (contratos que continuam): "`add_challenge_entry` continua aceitando o payload antigo e grava no modelo novo (1 atividade, `title` = rótulo, sem foto) e `challenge_feed` continua devolvendo as mesmas colunas". "`delete_challenge_entry`, `challenge_leaderboard`, `my_challenges`, `challenge_detail` e `challenge_activity_favorites` mantêm a assinatura."
- Contrato deste arquivo: tabela de funções (linha "Não mudam") e o "Retorno de `challenge_entry_detail`".
**Ler antes:**
- `supabase/tests/desafios_lancamento_v2_compat.test.sql` (o teste de compatibilidade da Fase 1.5: chamadas de `add_challenge_entry` e `challenge_feed` com o payload/colunas antigos, `challenge_feed_v2`, ranking e a policy da foto; base para copiar helpers e casos).
- `supabase/tests/desafios_lancamento_v2.test.sql` (helpers `_t_add`, `_t_grava`, `_t_apaga`, `_t_rls`).
- `supabase/migrations/20261223120000_desafios_detalhe_lancamento.sql` (T32) e `supabase/migrations/20261223130000_desafios_editar_lancamento.sql` (T35): o que mudou e o que pode ter afetado `_challenge_gravar_lancamento`, `add_challenge_checkin` e a policy.
- `supabase/migrations/20261222150000_desafios_lancamento_v2_compat.sql` (assinaturas e colunas de `challenge_feed`, `challenge_feed_v2`, `add_challenge_entry`, grants).
**Pronto quando:**
- `add_challenge_entry` com o payload antigo grava (mesmo retorno de antes) e o lançamento aparece em `challenge_feed` e `challenge_feed_v2`; `add_challenge_checkin` com o payload exato do OTA da 1.5 (sem os campos novos) grava com `photo_taken_at` e `photo_original_name` nulos.
- As colunas de `challenge_feed` e `challenge_feed_v2` são as mesmas de antes (conferir nomes e tipos via `pg_get_function_result` ou consulta às colunas devolvidas).
- `challenge_entry_detail` desses lançamentos: `photo_taken_at` nulo e `data_foto_diferente = false`.
- `challenge_leaderboard` soma os lançamentos feitos pelos dois caminhos; `delete_challenge_entry` apaga até 24 h e recusa depois com `lancamento_prazo_apagar` (igual a antes).
- Policy para quem não edita: apaga o arquivo de um envio abandonado (nenhum lançamento aponta); depois de `delete_challenge_entry`, apaga a foto que era do lançamento; não apaga a foto publicada; não grava nem apaga na pasta de outro usuário.
- Se algum caso falhar por defeito das migrations novas, a correção está nelas (não nos testes antigos); `NOTICE 'DESAFIOS_DETALHE_COMPAT: ALL PASS'`.
**Verificar:** chat principal: `docker exec -i supabase_db_nutrion psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/desafios_detalhe_compat.test.sql`, e de novo `desafios_lancamento_v2.test.sql`, `desafios_lancamento_v2_compat.test.sql`, `desafios_detalhe_lancamento.test.sql` e `desafios_editar_lancamento.test.sql`.
**Notas:**
- Não editar migrations até `20261222150000` nem os testes antigos; só as duas migrations deste plano podem ser corrigidas, e só se o teste mostrar defeito (descreva a correção no relatório).
- Ids de teste próprios (ex.: prefixo `'de5af39e-…'`) para não colidir com os outros testes.
