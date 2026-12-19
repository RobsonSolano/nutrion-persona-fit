# Tarefas — Cárdio, Fase 1 (cárdio manual)

- **Spec de origem:** `.specs/features/2026-12-19-cardio/spec.md`
- **Escopo deste plano:** Fase 1 — Cárdio manual (CA-01 a CA-05). Fases 2 (GPS) e 3 (compartilhar e cadência) ficam para outro plano.
- **Data:** 2026-12-19
- **Branch:** `feature/cardio`
- **Pesquisa técnica:** `.specs/research/cardio-gps.md` (seções 1, 4.6, 6.2, 6.3 e 9 "Fase 1")
- **Referência visual:** `.specs/features/2026-12-19-cardio/assets/cardio-poc-celular.html` e `assets/poc-cardio.html` (telas "Aba Treinos", "Iniciar cárdio", "Lançamento manual")

## Ondas

| Onda | Tarefas |
|---|---|
| 1 | T01 — Banco: `cardio_activities`, RLS e RPC `log_cardio_activity` · T02 — Lógica pura: modalidades, calorias, validação e payload · T03 — Lógica pura: formatação e rota (polyline) |
| 2 | T04 — Camada de dados: tipos, service, hooks, chaves e exportação · T05 — Componentes de exibição do cárdio |
| 3 | T06 — "Iniciar cárdio": botão, folha de modalidades e lançamento manual · T07 — Histórico e detalhe do cárdio (com excluir) · T08 — Professor: cárdios do aluno na ficha |
| 4 | T09 — Aba Treino: card "Último cárdio" e "Ver histórico" |

## Regras que valem para todas as tarefas

- App Expo SDK 54 / RN 0.81 + expo-router 6 + NativeWind + TanStack Query + zustand + Supabase. **Não roda na web**: nada de Playwright nem servidor web. Todas as tarefas têm Visual = não; o teste de tela é feito depois pelo chat principal no Simulador iOS com Maestro (por texto da tela, então mantenha os textos exatamente como estão aqui).
- **Fase 1 sai por OTA:** nenhuma dependência npm nova, nenhum módulo nativo, nada de `app.config.ts`. Não há date picker nativo no projeto (e não pode entrar): data e hora são escolhidas com controles em JS.
- Suíte: `npx vitest run` (só pega `src/lib/**/*.test.ts`). Qualidade: `npx tsc --noEmit` e `npx eslint <arquivos da tarefa>`.
- Supabase é remoto e único (produção): escreva a migration idempotente em `supabase/migrations/`, mas **nunca** rode `supabase db push`, deploy, nem altere dados.
- Tudo em pt-BR com acentuação (textos de tela, comentários, mensagens). Nada de comentário em inglês. Commits em Conventional Commits pt-BR com scope `cardio` (ex.: `feat(cardio): ...`).
- Gratuito para todos os planos (free, trial, pro, premium, elite), sem cota: **não** usar `useEntitlement`, `needsUpgrade`, paywall nem `PaywallNotice` no cárdio.
- Comum e aluno usam (o professor não chega na aba Treino; ele só lê na ficha do aluno). O botão "Iniciar cárdio" aparece também para aluno (diferente do FAB "+" que é escondido para aluno).
- Modalidades (chave → rótulo), nesta ordem: `corrida` → Corrida, `caminhada` → Caminhada, `bike` → Bike, `esteira` → Esteira, `bike_ergometrica` → Bike ergométrica, `eliptico` → Elíptico, `remo` → Remo ergômetro, `outro` → Outro.
- Toda falha mostrada ao usuário passa por `alert.showError(err)` (`useAlert` de `src/components/GlobalAlertProvider.tsx`), que usa `src/lib/friendlyError.ts`. Nunca montar alerta com `err.message`.
- Sugestão para o Maestro: coloque `testID` nos elementos-chave citados em cada tarefa (o projeto ainda não usa, mas não atrapalha).

---

### T01 — Banco: tabela `cardio_activities`, RLS e RPC `log_cardio_activity`
**Onda:** 1 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** Criar a tabela que guarda cada cárdio (1:1 com uma `workout_sessions`), as políticas de acesso (dono lê e grava os seus, professor do aluno só lê) e a RPC idempotente que grava a sessão de treino e o cárdio na mesma transação, validando os números no servidor.
**Arquivos:** `supabase/migrations/20261219120000_cardio_activities.sql`
**Da spec:**
- CA-02: "QUANDO salva, ENTÃO vira uma sessão de treino (entra na sequência, na atividade semanal e no histórico como hoje) mais um registro de cárdio com `source = 'manual'`. Gravação por RPC idempotente (`client_id`): repetir o envio não duplica."
- CA-02: "Validação no servidor: duração > 0 e ≤ 24 h; distância ≥ 0 e coerente com a modalidade (velocidade impossível recusada)."
- CA-03: "Calorias editadas viram `calories_source = 'user'`."
- CA-05: "RLS: dono lê e grava os seus; o professor do aluno só lê."
- Modalidades da spec (CA-01): corrida, caminhada, bike, esteira, bike ergométrica, elíptico, remo ergômetro, outro.
- Schema completo proposto: `.specs/research/cardio-gps.md`, seção "6.2 Schema proposto (Supabase)"; RLS: seção "6.3 RLS".
**Ler antes:**
- `.specs/research/cardio-gps.md` seções 6.2 e 6.3 (o `create table` pronto e o porquê de ser 1:1 com `workout_sessions`).
- `supabase/migrations/20260422120000_workout_routines.sql` linhas 56-70 e 136-152 (tabela `workout_sessions`: `user_id`, `routine_id` nulo, `routine_name` snapshot, `day date`, `duration_min`, `notes`; padrão `drop policy if exists` + `create policy` de dono).
- `supabase/migrations/20260509000000_coach_view_student_logs.sql` linhas 37-44 (política `sessions_select_coach`: `user_id in (select id from public.profiles where coach_id = auth.uid())`, o modelo da leitura do professor).
- `supabase/migrations/20260525000000_routine_sort_order.sql` (padrão de cabeçalho comentado, `create or replace function ... language plpgsql security invoker set search_path = public` e `comment on function`).
**Pronto quando:**
- Migration idempotente (`create table if not exists`, `create index if not exists`, `drop policy if exists` antes de cada `create policy`, `create or replace function`), com cabeçalho em pt-BR explicando o propósito.
- Tabela `public.cardio_activities` com todas as colunas da seção 6.2 da pesquisa (as colunas de GPS ficam nulas na fase 1, mas já existem para a fase 2 não precisar de migration). `activity_type` com check nas 8 chaves: `'corrida','caminhada','bike','esteira','bike_ergometrica','eliptico','remo','outro'`. `source` check `('manual','gps')`. `calories_source` check `('estimated','user')`. `client_id uuid not null unique`, `session_id uuid not null unique references public.workout_sessions(id) on delete cascade`, `user_id ... references public.profiles(id) on delete cascade`. Índice `(user_id, started_at desc)`.
- RLS ligada: select/insert/update/delete do dono (`auth.uid() = user_id`); insert/update exigem também que `session_id` seja uma `workout_sessions` do próprio usuário (`exists`); select do professor no padrão `sessions_select_coach`. Professor não tem insert/update/delete.
- RPC `public.log_cardio_activity(p jsonb) returns jsonb`, `security invoker`, `set search_path = public`, com `grant execute ... to authenticated` e `revoke ... from anon, public`:
  - Usa sempre `auth.uid()` como dono (ignora qualquer `user_id` no payload); sem usuário → `raise exception 'not_authenticated'`.
  - Idempotência: `perform pg_advisory_xact_lock(hashtextextended((p->>'client_id'), 0))`; se já existe cárdio com esse `client_id` do usuário, devolve o existente com `created = false` sem inserir nada.
  - Validação (antes de qualquer insert), cada erro com `raise exception '<código>' using errcode = '22023'`:
    - `activity_type` fora das 8 chaves → `cardio_tipo_invalido`; `source` fora de manual/gps → `cardio_origem_invalida`.
    - `elapsed_s` nulo, ≤ 0 ou > 86400 → `cardio_duracao_invalida`.
    - `distance_m` < 0 ou > 1000000, ou `activity_type = 'outro'` com distância > 0 → `cardio_distancia_invalida`.
    - velocidade média `distance_m / elapsed_s` acima do teto da modalidade (m/s): corrida 8, caminhada 4, bike 25, esteira 8, bike_ergometrica 25, eliptico 8, remo 7 → `cardio_velocidade_impossivel`.
    - `avg_rpm` informado fora de 0..300, ou informado numa modalidade que não é `bike_ergometrica` → `cardio_rpm_invalido`.
    - `calories_kcal` < 0 ou > 20000 → `cardio_calorias_invalidas`.
    - `started_at` maior que `now() + interval '5 minutes'` → `cardio_data_futura`.
  - Insere em `workout_sessions` (`user_id = auth.uid()`, `routine_id = null`, `routine_name = coalesce(nullif(trim(p->>'routine_name'), ''), 'Cárdio')`, `day = (p->>'day')::date`, `duration_min = greatest(1, round(elapsed_s / 60.0))`, `notes`), depois em `cardio_activities` com `session_id` da sessão; o servidor calcula `ended_at = started_at + elapsed_s`, `moving_s = elapsed_s` quando vier nulo, e quando há distância > 0: `avg_speed_mps = distance_m / elapsed_s` e `avg_pace_s_km = round(elapsed_s / (distance_m / 1000.0))`.
  - Retorna `jsonb_build_object('cardio_id', ..., 'session_id', ..., 'created', true|false)`.
- Comentários `comment on table` / `comment on function` em pt-BR.
**Verificar:** não há banco local: revise o SQL lendo de ponta a ponta (rodar duas vezes não pode quebrar; nenhuma instrução destrutiva sobre dados existentes). `npx vitest run` continua verde (nada de TS muda). Não aplicar a migration.
**Notas:**
- Contrato do payload `p` (T02 monta, T04 envia — não mude nomes): `client_id` (uuid texto), `activity_type`, `source` (`'manual'` na fase 1), `started_at` (ISO com fuso), `day` (`'AAAA-MM-DD'` do dia local escolhido), `elapsed_s` (int), `distance_m` (int ou null), `calories_kcal` (int ou null), `calories_source` (`'estimated'|'user'|null`), `avg_rpm` (int ou null), `notes` (texto ou null), `routine_name` (ex.: "Corrida · 6,50 km"), `device_platform` (`'ios'|'android'`), `app_version` (texto ou null).
- Os códigos de erro acima são traduzidos para o usuário pela T02 em `src/lib/friendlyError.ts`: mantenha a grafia exata.
- Apagar a `workout_sessions` apaga o cárdio pela cascata (é assim que o "Excluir" do app funciona). Excluir do perfil (LGPD) já é coberto pela cascata de `profiles`.
- Sem PostGIS: rota é `route_polyline text` (encoded polyline).
- Os tetos de velocidade e limites são os mesmos da T02 (validação no cliente): se mudar um, a outra fica incoerente.

---

### T02 — Lógica pura: modalidades, calorias, validação e payload do lançamento manual
**Onda:** 1 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** Concentrar em `src/lib` (testável com vitest, sem React Native) tudo o que o formulário manual calcula: catálogo de modalidades, estimativa de calorias (ACSM e MET), leitura dos campos digitados, validação com as mesmas regras do servidor, montagem do payload da RPC (com `client_id` uuid) e a tradução dos códigos de erro do servidor para mensagens amigáveis.
**Arquivos:** `src/lib/cardioActivity.ts`, `src/lib/cardioActivity.test.ts`, `src/lib/friendlyError.ts`, `src/lib/friendlyError.test.ts`
**Da spec:**
- CA-01: modalidades "(corrida, caminhada, bike, esteira, bike ergométrica, elíptico, remo ergômetro, outro)" e modo "**GPS** (só corrida, caminhada e bike) ou **Lançar manualmente**".
- CA-02: "Campos: data e hora (padrão agora), duração (h/min), distância em km (não aparece em "outro"), RPM só na bike ergométrica, calorias (estimadas e editáveis) e notas." "Validação no servidor: duração > 0 e ≤ 24 h; distância ≥ 0 e coerente com a modalidade (velocidade impossível recusada)."
- CA-03: "ACSM para corrida e caminhada; MET (Compendium) para as demais; usa o peso do perfil." "Sem peso no perfil: usa 70 kg e mostra "estimado com 70 kg". Calorias editadas viram `calories_source = 'user'`."
- Fórmulas: `.specs/research/cardio-gps.md` seção "4.6 Calorias".
**Ler antes:**
- `src/lib/cardioMetrics.ts` (padrão de lib pura com comentário de cabeçalho; reaproveite `horaMinParaMinutos` para compor a duração; tetos `MAX_DISTANCIA_M = 1_000_000`, `MAX_RPM = 300`, `MAX_MINUTOS = 1440`).
- `src/lib/cardioMetrics.test.ts` e `src/lib/workoutTimer.test.ts` (como os testes são nomeados e organizados com `describe`/`it`).
- `src/lib/idLocal.ts` (por que o projeto não usa `crypto.randomUUID`/`expo-crypto`: módulo nativo exigiria build novo).
- `src/lib/friendlyError.ts` (função `parseError`: casos conhecidos testados por `lower.includes('<código>')` antes do filtro `TECHNICAL_MARKERS`) e `src/lib/friendlyError.test.ts`.
- `.specs/research/cardio-gps.md` seção 4.6.
**Pronto quando:**
- `src/lib/cardioActivity.ts` exporta:
  - Tipos `CardioActivityType` (as 8 chaves), `CardioSource = 'manual' | 'gps'`, `CaloriesSource = 'estimated' | 'user'`.
  - `CARDIO_MODALIDADES`: lista ordenada (ordem das "Regras que valem para todas") com `{ tipo, rotulo, gps: boolean (só corrida, caminhada, bike), temDistancia: boolean (false só em outro), temRpm: boolean (só bike_ergometrica), usaKmh: boolean (bike e bike_ergometrica mostram km/h em vez de ritmo), met: number, tetoVelocidadeMps: number | null }`; e `modalidade(tipo)` / `rotuloModalidade(tipo: string)` (chave desconhecida → "Cárdio").
  - MET (Compendium, valores do POC): corrida 9,8 · caminhada 3,5 · bike 8,0 · esteira 9,0 · bike_ergometrica 6,8 · eliptico 5,0 · remo 7,0 · outro 5,0. Tetos (m/s): corrida 8 · caminhada 4 · bike 25 · esteira 8 · bike_ergometrica 25 · eliptico 8 · remo 7 · outro null (não aceita distância).
  - `estimarCalorias({ tipo, elapsedS, distanceM, pesoKg })` → `{ kcal: number (inteiro arredondado), pesoUsadoKg: number, pesoPadrao: boolean, metodo: 'acsm' | 'met' }`. Corrida e caminhada **com distância > 0** usam ACSM (v em m/min = distância/minutos; caminhada `VO2 = 0,1·v + 3,5`, corrida `VO2 = 0,2·v + 3,5`; `MET = VO2/3,5`); as demais, ou corrida/caminhada sem distância, usam o MET fixo. `kcal = MET × peso × horas`. Peso nulo, zero ou inválido → 70 kg com `pesoPadrao = true`.
  - `PESO_PADRAO_KG = 70` e o texto `"estimado com 70 kg"` disponível para a tela (ex.: `notaEstimativa(resultado)` devolvendo `"estimado com 70 kg"` quando `pesoPadrao`, senão `"estimado com <peso> kg do perfil"`).
  - `parseDistanciaKm(texto)` aceita "6,5", "6.5", "10", vazio → metros inteiros, `null` (vazio) ou erro de formato.
  - `parseHora(texto)` aceita "7:30" e "07:30" (00:00 a 23:59) e `montarInicio(diaIso, hora)` → `Date` local.
  - `validarLancamentoManual(form, agora)` → mensagem pt-BR ou `null`, com as mesmas regras e limites da T01: duração > 0 e ≤ 24 h ("Informe a duração." / "A duração máxima é de 24 horas."), distância ≥ 0 e ≤ 1.000 km, velocidade acima do teto ("Essa distância não combina com o tempo informado. Confira os números."), RPM 0..300 só na bike ergométrica, calorias 0..20000, início não pode estar no futuro ("A data e a hora não podem estar no futuro.").
  - `montarPayloadManual({...form, clientId, devicePlatform, appVersion, caloriasEditadas})` → objeto com exatamente os campos do contrato da T01 (ver Notas), `source: 'manual'`, `calories_source` `'user'` quando editado, senão `'estimated'`; `distance_m` null em "outro"; `avg_rpm` null fora da bike ergométrica; `routine_name` no formato "Corrida · 6,50 km" (com distância) ou "Elíptico · 40 min" (sem distância).
  - `novoUuidV4()` só com `Math.random` (sem módulo nativo), no formato uuid v4 válido.
- `friendlyError.ts`: `parseError` reconhece os códigos `cardio_tipo_invalido`, `cardio_origem_invalida`, `cardio_duracao_invalida`, `cardio_distancia_invalida`, `cardio_velocidade_impossivel`, `cardio_rpm_invalido`, `cardio_calorias_invalidas`, `cardio_data_futura` com título e mensagem pt-BR (ex.: título "Confira os números", mensagem igual à da validação local correspondente).
- Testes cobrindo: ACSM corrida e caminhada com números conferidos à mão; MET nas demais; corrida sem distância cai no MET; sem peso usa 70 kg e `pesoPadrao`; validação de cada limite (0 min, 24 h + 1 min, distância negativa, 1.000 km + 1 m, velocidade impossível em caminhada, RPM fora da ergométrica, futuro); payload de "outro" sem distância; `calories_source` 'user' x 'estimated'; formato do uuid (regex v4) e unicidade em 1.000 chamadas; parse de "6,5"; tradução dos códigos no `friendlyError`.
**Verificar:** `npx vitest run src/lib/cardioActivity.test.ts src/lib/friendlyError.test.ts`, `npx tsc --noEmit`, `npx eslint src/lib/cardioActivity.ts src/lib/cardioActivity.test.ts src/lib/friendlyError.ts src/lib/friendlyError.test.ts`.
**Notas:**
- Contrato do payload (igual à T01, não mude nomes): `client_id`, `activity_type`, `source`, `started_at` (ISO, `toISOString()`), `day` ('AAAA-MM-DD' do dia **local** escolhido, não do UTC), `elapsed_s`, `distance_m`, `calories_kcal`, `calories_source`, `avg_rpm`, `notes` (vazio → null), `routine_name`, `device_platform`, `app_version`.
- Funções puras recebem `agora: Date` por parâmetro (nada de `new Date()` escondido), para o teste ser determinístico. Monte datas nos testes com o construtor local (`new Date(2026, 11, 19, 7, 30)`), não com string UTC.
- O `client_id` é gerado **uma vez por formulário aberto** (a tela guarda num `useRef`): reenviar depois de erro de rede reaproveita o mesmo e a RPC não duplica.
- Nada de React, `react-native` ou Supabase neste arquivo (o vitest roda em node).

---

### T03 — Lógica pura: formatação de exibição e rota (encoded polyline)
**Onda:** 1 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** Funções puras de exibição do cárdio em pt-BR (distância, tempo, ritmo, velocidade, calorias, "quando foi", rótulo de dia) e de rota (decodificar/codificar encoded polyline, bbox e transformar a rota em caminho SVG), usadas pelos cards, pelo detalhe, pelo formulário e, na fase 2, pelo GPS.
**Arquivos:** `src/lib/cardioFormat.ts`, `src/lib/cardioFormat.test.ts`, `src/lib/polyline.ts`, `src/lib/polyline.test.ts`
**Da spec:**
- CA-04: "A aba Treino mostra só o **último** registro de cárdio (card com mini-rota se tiver GPS, ou ícone; modalidade, selo GPS/MANUAL, km · tempo · kcal, quando foi)". "Tocar num cárdio abre o detalhe (números, splits e mapa quando houver)".
- CA-05: "o histórico mostra os cárdios do aluno (números e, quando houver, a rota no mapa)".
- Rota salva como encoded polyline simplificada: `.specs/research/cardio-gps.md` seção "4.5 Simplificação da rota para salvar" (Google Encoded Polyline, precisão 1e5).
**Ler antes:**
- `src/lib/cardioMetrics.ts` (`numeroPtBr` com `toLocaleString('pt-BR')` e `formatDuracao`: o estilo de formatação já usado no app).
- `src/lib/cardioMetrics.test.ts` (estilo de teste).
- `.specs/research/cardio-gps.md` seções 4.4 e 4.5 (ritmo "5'32\"/km", bike em km/h, splits `[{ km, duration_s, elevation_delta_m }]`).
**Pronto quando:**
- `src/lib/cardioFormat.ts` exporta:
  - `CardioSplit = { km: number; duration_s: number; elevation_delta_m?: number | null }`.
  - `formatDistanciaKm(metros)` → "6,50 km" (2 casas, vírgula); `formatTempo(segundos)` → "40:00" abaixo de 1 h e "1:05:12" acima; `formatRitmo(segPorKm)` → `5'32"/km` (valor inválido, ≤ 0 ou > 1 h/km → `–'––"/km`); `formatVelocidade(mps)` → "24,3 km/h"; `formatKcal(kcal, fonte)` → "≈ 412 kcal" quando estimada e "412 kcal" quando informada pela pessoa (`'user'`); `resumoCardio({ distance_m, elapsed_s, calories_kcal, calories_source })` → "6,50 km · 40:00 · ≈ 412 kcal", omitindo partes ausentes (sem distância não mostra "0 km").
  - `quandoFoi(inicio: Date, agora: Date)` → "Hoje · 07:30", "Ontem · 18:10", "Seg · 07:30" (até 6 dias), "12 dez" (mesmo ano) e "12 dez 2025" (outro ano).
  - `rotuloDia(diaIso, hojeIso)` para o seletor de data do formulário → "Hoje, 19 dez", "Ontem, 18 dez", "Qua, 17 dez".
  - `formatSplit(split)` → { rotulo: "Km 1", tempo: `5'31"` }.
- `src/lib/polyline.ts` exporta `decodePolyline(encoded)` → `{ lat, lng }[]`, `encodePolyline(pontos)`, `bboxDe(pontos)` → `{ minLat, minLng, maxLat, maxLng } | null` e `rotaParaPathSvg(pontos, largura, altura, margem)` → string `"M x y L x y ..."` com projeção equiretangular local (corrige longitude por `cos(latMédia)`), mantendo a proporção e centralizando; rota vazia ou com 1 ponto → string vazia.
- Testes: exemplo oficial do Google (`_p~iF~ps|U_ulLnnqC_mqNvxq@` ↔ `(38.5,-120.2), (40.7,-120.95), (43.252,-126.453)`), ida e volta encode→decode, bbox, path dentro da caixa e com proporção preservada; cada formatador com casos-limite (0, < 1 km, > 1 h, ritmo inválido, kcal estimada x informada, `quandoFoi` em hoje/ontem/semana/outro ano com `agora` fixo).
**Verificar:** `npx vitest run src/lib/cardioFormat.test.ts src/lib/polyline.test.ts`, `npx tsc --noEmit`, `npx eslint src/lib/cardioFormat.ts src/lib/cardioFormat.test.ts src/lib/polyline.ts src/lib/polyline.test.ts`.
**Notas:**
- Sem dependência nova (`@mapbox/polyline` não entra): o algoritmo cabe em ~40 linhas. Especificação: https://developers.google.com/maps/documentation/utilities/polylinealgorithm
- Datas: use getters locais (`getHours`, `getDate`) e receba `agora` por parâmetro. Nos testes, monte com `new Date(ano, mês, dia, h, min)`.
- Dias da semana abreviados com inicial maiúscula e sem ponto ("Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"); meses "jan, fev, mar, abr, mai, jun, jul, ago, set, out, nov, dez". Não dependa do ICU do Hermes para isso (monte com tabela própria): `toLocaleDateString` varia entre node e o aparelho.
- Este arquivo não importa nada de `cardioActivity.ts` (T02 roda em paralelo).

---

### T04 — Camada de dados do cárdio: tipos, service, hooks, chaves de cache e exportação
**Onda:** 2 · **Visual:** não · **Depende de:** T01, T02, T03 · **Status:** finalizado
**O quê:** Tipos TypeScript da tabela, service Supabase (gravar pela RPC, listar os meus, último, detalhe, excluir, listar do aluno para o professor), hooks TanStack Query com as invalidações certas (sequência, atividade semanal, sessões de hoje) e inclusão do cárdio na exportação de dados (LGPD).
**Arquivos:** `src/types/database.ts`, `src/services/cardio.ts`, `src/hooks/useCardio.ts`, `src/lib/queryKeys.ts`, `src/services/dataExport.ts`
**Da spec:**
- CA-02: "QUANDO salva, ENTÃO vira uma sessão de treino (entra na sequência, na atividade semanal e no histórico como hoje) mais um registro de cárdio com `source = 'manual'`. Gravação por RPC idempotente (`client_id`): repetir o envio não duplica."
- CA-04: "A aba Treino mostra só o **último** registro de cárdio [...] e o link "Ver histórico", que abre a lista de cárdios." "Tocar num cárdio abre o detalhe [...], com opção de excluir."
- CA-05: "Na ficha do aluno, o histórico mostra os cárdios do aluno". "RLS: dono lê e grava os seus; o professor do aluno só lê."
- Pesquisa 6.4: "`src/services/dataExport.ts` (LGPD) — incluir `cardio_activities`."
**Ler antes:**
- `src/services/routines.ts` linhas 157-212 (`insertSession`, `deleteSession`, `listTodaySessions`: padrão de service que lança `error` do Supabase).
- `src/services/enrollment.ts` linhas 130-180 (padrão de chamada `supabase.rpc('nome', { ... })`).
- `src/hooks/useRoutines.ts` linhas 180-234 (`useTodaySessions`, `useCreateSession`, `useDeleteSession`: hooks com `useAuth`, e invalidação de `queryKeys.todaySessions(user.id, todayKey())` e `queryKeys.weeklyActivity(user.id, todayKey())`).
- `src/hooks/useStudents.ts` linhas 30-75 (`useStudentTracking`: query por `studentId` com `enabled` e `staleTime`).
- `src/lib/queryKeys.ts` (onde as chaves vivem e `todayKey()`).
- `src/types/database.ts` linhas 325-334 (`WorkoutSession`: estilo dos tipos de linha, escritos à mão).
- `src/services/dataExport.ts` (tipo `DataExport` e o `Promise.all` de consultas por `user_id`).
- `src/lib/cardioActivity.ts` (T02: `CardioActivityType`, `CardioSource`, `CaloriesSource`, `montarPayloadManual` e o tipo do payload) e `src/lib/cardioFormat.ts` (T03: `CardioSplit`).
**Pronto quando:**
- `src/types/database.ts` ganha `CardioActivity` (linha da tabela) com **exatamente** estes campos: `id`, `client_id`, `user_id`, `session_id`, `activity_type: CardioActivityType`, `source: CardioSource`, `started_at: string`, `ended_at: string | null`, `day: string`, `elapsed_s: number`, `moving_s: number | null`, `distance_m: number | null`, `avg_speed_mps: number | null`, `max_speed_mps: number | null`, `avg_pace_s_km: number | null`, `elevation_gain_m: number | null`, `calories_kcal: number | null`, `calories_source: CaloriesSource | null`, `steps: number | null`, `avg_cadence_spm: number | null`, `avg_rpm: number | null`, `route_polyline: string | null`, `route_bbox: { minLat: number; minLng: number; maxLat: number; maxLng: number } | null`, `start_lat: number | null`, `start_lng: number | null`, `splits: CardioSplit[] | null`, `gps_quality: unknown | null`, `device_platform: string | null`, `app_version: string | null`, `notes: string | null`, `created_at: string` (importando os tipos de `@/lib/cardioActivity` e `@/lib/cardioFormat` com `import type`).
- `src/services/cardio.ts`: `logCardioActivity(payload)` → `supabase.rpc('log_cardio_activity', { p: payload })` devolvendo `{ cardio_id, session_id, created }`; `fetchLastCardio(userId)`; `listCardio(userId, limit = 100)` ordenado por `started_at desc`; `fetchCardio(id)` (`maybeSingle`); `deleteCardio(sessionId)` apagando a **`workout_sessions`** (a cascata apaga o cárdio); `listStudentCardio(studentId, limit = 100)`.
- `src/lib/queryKeys.ts`: `cardioLast(userId)`, `cardioList(userId)`, `cardioDetail(id)`, `studentCardio(studentId)`.
- `src/hooks/useCardio.ts`: `useLastCardio()`, `useCardioList()`, `useCardioDetail(id)`, `useStudentCardio(studentId)`, `useLogCardio()` e `useDeleteCardio()`. As duas mutations invalidam `cardioLast`, `cardioList`, `todaySessions(user.id, todayKey())` e `weeklyActivity(user.id, todayKey())`; a de excluir também remove `cardioDetail(id)` do cache.
- `dataExport.ts`: `cardio_activities: unknown[]` no tipo e consulta `.from('cardio_activities').select('*').eq('user_id', user.id)` junto das demais.
- `npx tsc --noEmit` limpo.
**Verificar:** `npx tsc --noEmit`, `npx eslint src/types/database.ts src/services/cardio.ts src/hooks/useCardio.ts src/lib/queryKeys.ts src/services/dataExport.ts`, `npx vitest run` verde.
**Notas:**
- A RPC usa `auth.uid()`: o service não manda `user_id`.
- O tipo `CardioActivity` precisa ser atribuível ao `CardioExibivel` da T05 (mesmos nomes de campo): não renomeie para camelCase.
- O professor lê pelo `listStudentCardio`/`fetchCardio` graças à política de select do professor (T01); ele não grava nem exclui.
- Erros: só `throw error` no service; quem mostra é a tela via `alert.showError`.

---

### T05 — Componentes de exibição do cárdio (mini-rota, card e corpo do detalhe)
**Onda:** 2 · **Visual:** não · **Depende de:** T02, T03 · **Status:** finalizado — bloqueio era do teste de tela (app sem web); conferência visual no Simulador no fim da fase
**O quê:** Componentes reutilizados pela aba Treino, pelo histórico, pelo detalhe e pela ficha do aluno: a mini-rota em SVG, o card de um cárdio (ícone ou mini-rota, modalidade, selo GPS/MANUAL, "km · tempo · kcal", quando foi) e o corpo do detalhe (números, parciais, rota e notas, com botão de excluir opcional).
**Arquivos:** `src/components/cardio/types.ts`, `src/components/cardio/MiniRota.tsx`, `src/components/cardio/CardioActivityCard.tsx`, `src/components/cardio/CardioDetailView.tsx`
**Da spec:**
- CA-04: "card com mini-rota se tiver GPS, ou ícone; modalidade, selo GPS/MANUAL, km · tempo · kcal, quando foi". "Tocar num cárdio abre o detalhe (números, splits e mapa quando houver), com opção de excluir."
- CA-05: "números e, quando houver, a rota no mapa".
- CA-03: calorias estimadas aparecem como estimativa; editadas pela pessoa (`calories_source = 'user'`) aparecem como informadas.
**Ler antes:**
- `src/components/ui/Card.tsx` e `src/components/ui/index.ts` (Card com `padding`, `glow`, `accent`; o que já existe para reutilizar).
- `app/(tabs)/treino.tsx` função `RoutineCard` (linhas ~290-350): layout de card do app (ícone 44×44 `rounded-2xl` com borda colorida, título `text-text text-base font-semibold`, subtítulo `text-text-dim text-xs`, selo `rounded-full border px-2 py-0.5 text-[10px] font-semibold`).
- `src/components/ui/Sparkline.tsx` (como o projeto usa `react-native-svg`).
- `src/lib/theme.ts` (`colors.accent` verde para GPS, `colors.info` azul para MANUAL, `textDim`, `textMuted`).
- `src/lib/cardioFormat.ts` e `src/lib/polyline.ts` (T03) e `src/lib/cardioActivity.ts` (T02: `rotuloModalidade`, `modalidade(tipo).usaKmh`).
- Visual: `.specs/features/2026-12-19-cardio/assets/cardio-poc-celular.html`, tela "Aba Treinos" (card do "Último cárdio": selo verde "GPS" ou azul "MANUAL", ícone azul de atividade quando não há rota).
**Pronto quando:**
- `types.ts` exporta `CardioExibivel` com os campos (nomes iguais aos da tabela): `id`, `activity_type: CardioActivityType`, `source: CardioSource`, `started_at`, `elapsed_s`, `moving_s`, `distance_m`, `avg_speed_mps`, `avg_pace_s_km`, `calories_kcal`, `calories_source`, `avg_rpm`, `route_polyline`, `splits: CardioSplit[] | null`, `notes`.
- `MiniRota`: props `{ polyline: string; size?: number (padrão 44); strokeColor?: string; strokeWidth?: number }`; decodifica com `decodePolyline`, desenha com `rotaParaPathSvg` num `Svg` com fundo `surfaceMuted` e cantos arredondados; polyline vazia ou inválida não quebra (renderiza só o fundo). Variante grande (ex.: `size` = largura da tela) serve para o detalhe.
- `CardioActivityCard`: props `{ cardio: CardioExibivel; onPress?: () => void; agora?: Date; testID?: string }`; à esquerda `MiniRota` quando `source === 'gps'` e há `route_polyline`, senão ícone `Activity` (lucide) em caixa azul; título = `rotuloModalidade`; selo "GPS" (verde) ou "MANUAL" (azul); linha `resumoCardio(...)`; à direita `quandoFoi(...)`. Envolto em `Pressable` com `active:opacity-80` quando há `onPress`.
- `CardioDetailView`: props `{ cardio: CardioExibivel; onDelete?: () => void; deleting?: boolean }`; mostra modalidade + selo + data/hora; grade de números: Distância (quando houver), Duração, Ritmo médio (`/km`) ou Velocidade média (km/h quando `usaKmh`), Calorias (com "estimativa" ou "informado por você"), RPM médio (quando houver); seção "Parciais" só se `splits` tiver itens; seção "Rota" com `MiniRota` grande só se houver `route_polyline`; "Notas" quando houver; botão "Excluir cárdio" (variante de perigo do `Button`) **só** quando `onDelete` existe.
- Sem chamadas a Supabase nem hooks de dados nesses componentes (só recebem props).
**Verificar:** `npx tsc --noEmit`, `npx eslint src/components/cardio/types.ts src/components/cardio/MiniRota.tsx src/components/cardio/CardioActivityCard.tsx src/components/cardio/CardioDetailView.tsx`, `npx vitest run` verde. Tela conferida depois, no Simulador, pelas T07, T08 e T09.
**Notas:**
- `CardioExibivel` precisa ser compatível com `CardioActivity` da T04 (que roda em paralelo): use exatamente os nomes e tipos listados (todos os opcionais como `X | null`).
- Na fase 1 todo cárdio é manual: a mini-rota e a seção "Rota" só aparecem com dado de GPS (fase 2). O "mapa" de verdade (`react-native-maps`) entra na fase 2; por ora a rota é SVG, que funciona por OTA.
- Para ritmo: se `avg_pace_s_km` vier nulo, calcule de `elapsed_s / (distance_m/1000)`; sem distância, não mostre ritmo.

---

### T06 — "Iniciar cárdio": botão na aba Treino, folha de modalidades e tela de lançamento manual
**Onda:** 3 · **Visual:** não · **Depende de:** T02, T03, T04 · **Status:** finalizado — conferência visual no Simulador no fim da fase
**O quê:** Botão "Iniciar cárdio" na aba Treino; ao tocar, uma folha para escolher a modalidade e o modo (GPS desabilitado com "em breve"; "Lançar manualmente" funcionando); a tela do lançamento manual com data/hora, duração, distância, RPM, calorias estimadas e editáveis e notas, que grava pela RPC e volta para a aba Treino.
**Arquivos:** `app/(tabs)/treino.tsx`, `src/components/cardio/StartCardioSheet.tsx`, `app/cardio/manual.tsx`, `app/_layout.tsx`
**Da spec:**
- CA-01: "QUANDO a pessoa abre a aba Treino, ENTÃO vê o botão "Iniciar cárdio" abaixo do cabeçalho, acima da lista de treinos." "QUANDO toca, ENTÃO uma folha mostra as modalidades (corrida, caminhada, bike, esteira, bike ergométrica, elíptico, remo ergômetro, outro) e o modo: **GPS** (só corrida, caminhada e bike) ou **Lançar manualmente**." "Na fase 1, o modo GPS aparece desabilitado com "em breve" (ou escondido), e o manual funciona."
- CA-02: "Campos: data e hora (padrão agora), duração (h/min), distância em km (não aparece em "outro"), RPM só na bike ergométrica, calorias (estimadas e editáveis) e notas." "QUANDO salva, ENTÃO vira uma sessão de treino [...] mais um registro de cárdio com `source = 'manual'`. Gravação por RPC idempotente (`client_id`): repetir o envio não duplica."
- CA-03: "ACSM para corrida e caminhada; MET (Compendium) para as demais; usa o peso do perfil." "Sem peso no perfil: usa 70 kg e mostra "estimado com 70 kg". Calorias editadas viram `calories_source = 'user'`."
- Decisões: "Botão se chama **"Iniciar cárdio"** (não "Adicionar")." Gratuito para todos os planos, sem cota.
- Textos do POC: folha com título "Iniciar cárdio" e subtítulo "Escolha a modalidade e como registrar."; opção GPS "Iniciar com GPS" — "Mapa, distância, ritmo e tempo ao vivo, mesmo com a tela bloqueada" (modalidade sem GPS: "Em ambiente fechado o GPS não mede. Lance manualmente."); opção manual "Lançar manualmente" — "Tempo, distância, RPM e calorias do painel do aparelho ou do relógio" (", RPM" só na bike ergométrica). Tela manual: título "Lançar <modalidade em minúsculas>", subtítulo "Manual · conta como treino de hoje"; campos "Data", "Hora", "Horas", "Minutos", "Distância (km)", "RPM médio (painel da bike)", "Calorias", "Notas" (placeholder "Opcional"); card de prévia "Ritmo médio" (ou "Velocidade média" em km/h) e "Duração"; abaixo de Calorias: "Estimativa: N kcal (...). Digite para usar o valor do relógio." ou "Valor informado por você", com botão "Estimar" para voltar à estimativa; botão "Salvar como treino".
**Ler antes:**
- `app/(tabs)/treino.tsx` inteiro (cabeçalho com "Gerar novo treino", `isEmpty` com `EmptyStudentState`/`EmptyState`, `FlatList` com `ListHeaderComponent` do `PlanRationaleCard`, uso de `Haptics`, `useAlert`, `GenerateWorkoutModal`).
- `src/components/routine/GenerateWorkoutModal.tsx` (padrão de folha/modal do app: `Modal transparent`, fundo `rgba(0,0,0,0.65)`, caixa `rounded-3xl border border-border bg-surface`, botão X, `ChoiceCard`).
- `src/components/ui/ChoiceCard.tsx` (props `icon`, `accent`, `title`, `description`, `onPress`, `badge`; não tem `disabled`, então o GPS precisa de estado desabilitado próprio ou `badge="em breve"` + opacidade e toque sem efeito).
- `app/rotina/nova.tsx` (tela aberta como modal no root: cabeçalho, `Input`, `KeyboardAvoidingView`/scroll e botão de salvar) e `src/components/ui/Input.tsx` / `Button.tsx`.
- `app/_layout.tsx` linhas 90-117 (`MODAL_OPTIONS` e o comentário: modais são declarados aqui, não dentro da tela).
- `src/hooks/useCardio.ts` (`useLogCardio`), `src/hooks/useProfile.ts` (`weight_kg` do perfil), `src/lib/cardioActivity.ts` (catálogo, `estimarCalorias`, `notaEstimativa`, `parseDistanciaKm`, `parseHora`, `montarInicio`, `validarLancamentoManual`, `montarPayloadManual`, `novoUuidV4`), `src/lib/cardioFormat.ts` (`rotuloDia`, `formatRitmo`, `formatVelocidade`, `formatTempo`).
- Visual: `.specs/features/2026-12-19-cardio/assets/cardio-poc-celular.html`, telas "Aba Treinos", "Iniciar cárdio" e "Lançamento manual".
**Pronto quando:**
- Aba Treino: botão "Iniciar cárdio" (ícone de atividade, `testID="iniciar-cardio"`) logo abaixo do cabeçalho e acima da lista, visível para comum **e aluno**, também nos estados vazios (fora do `FlatList`, para não sumir quando não há treinos).
- Folha `StartCardioSheet`: chips das 8 modalidades (uma selecionada, padrão Corrida), opção "Iniciar com GPS" desabilitada com selo "em breve" (tocar não faz nada além de um aviso leve opcional), opção "Lançar manualmente" (`testID="cardio-lancar-manual"`) que fecha a folha e abre `/cardio/manual?tipo=<chave>`.
- Tela `app/cardio/manual.tsx` (registrada como modal em `app/_layout.tsx` com `MODAL_OPTIONS`, como `rotina/nova`):
  - Data com seletor em JS (setas anterior/próximo dia, rótulo `rotuloDia`, padrão hoje, sem passar de hoje) e Hora "HH:MM" com padrão agora.
  - Horas e Minutos; Distância (km) escondida em "outro"; RPM só na bike ergométrica; prévia de ritmo/velocidade e duração quando há distância e tempo.
  - Calorias: campo vazio mostra a estimativa como placeholder "≈ N"; texto de apoio com a estimativa e "estimado com 70 kg" quando o perfil não tem peso; digitar troca para "Valor informado por você" e o botão "Estimar" limpa.
  - "Salvar como treino" (`testID="cardio-salvar"`): valida com `validarLancamentoManual` (mensagem na tela, sem chamar o servidor), envia `montarPayloadManual` pela `useLogCardio` com `client_id` gerado uma vez por abertura da tela (`useRef(novoUuidV4())`), `device_platform = Platform.OS`, `app_version = Constants.expoConfig?.version ?? null`; botão em loading e travado durante o envio (sem duplo toque).
  - Sucesso: haptic de sucesso, alerta "Cárdio salvo 💪" ("Conta como treino de hoje e entra na sua sequência." ou equivalente) e volta para a aba Treino. Erro: `alert.showError(err)` e o formulário continua preenchido (reenviar reaproveita o `client_id`).
- `npx tsc --noEmit` limpo.
**Verificar:** `npx tsc --noEmit`, `npx eslint "app/(tabs)/treino.tsx" src/components/cardio/StartCardioSheet.tsx app/cardio/manual.tsx app/_layout.tsx`, `npx vitest run` verde. Roteiro para o chat principal no Simulador iOS (Maestro), comparando com `assets/cardio-poc-celular.html`: aba Treino → ver "Iniciar cárdio" → tocar → folha "Iniciar cárdio" com 8 modalidades e GPS "em breve" → "Lançar manualmente" → escolher 0 h 40 min e 6,5 km → ver "Ritmo médio" e a estimativa de calorias → "Salvar como treino" → volta à aba Treino; trocar para "Outro" e confirmar que Distância some; "Bike ergométrica" mostra RPM.
**Notas:**
- Fase 1 sai por OTA: **não** adicionar `@react-native-community/datetimepicker` nem nenhum pacote; data/hora em JS puro.
- Não mexa no rodapé (tabs) nem no FAB "+": a aba Desafios é outra feature.
- O card "Último cárdio" e o link "Ver histórico" **não** são desta tarefa (T09, onda 4, no mesmo arquivo `treino.tsx`). Deixe o botão num bloco próprio para a T09 encaixar o card perto.
- Conflito com musculação ativa (CA-16) é da fase 2 (GPS); o lançamento manual não bloqueia.
- O dia da sessão é o dia **local** escolhido no seletor (não o UTC do `started_at`).

---

### T07 — Histórico de cárdio e detalhe com excluir (visão do dono)
**Onda:** 3 · **Visual:** não · **Depende de:** T04, T05 · **Status:** finalizado — conferência visual no Simulador no fim da fase
**O quê:** Tela "Histórico de cárdio" com a lista dos meus cárdios (mais recente primeiro) e tela de detalhe de um cárdio, com a opção de excluir (que apaga a sessão de treino e, pela cascata, o cárdio).
**Arquivos:** `app/cardio/index.tsx`, `app/cardio/[id].tsx`
**Da spec:**
- CA-04: "[...] e o link "Ver histórico", que abre a lista de cárdios." "Tocar num cárdio abre o detalhe (números, splits e mapa quando houver), com opção de excluir."
- CA-02: a sessão entra "na sequência, na atividade semanal e no histórico como hoje" (excluir tira de todos esses lugares).
**Ler antes:**
- `app/(coach)/aluno/[id]/historico.tsx` (padrão de tela de lista empilhada: `Screen variant="hero" edges={['top','bottom']}`, cabeçalho com botão voltar `ArrowLeft` 40×40, título + subtítulo, `ActivityIndicator`, estado vazio em `Card` com ícone).
- `app/(tabs)/treino.tsx` função `confirmDelete` (confirmação com `Alert.alert`, estilo `destructive`, haptics `Heavy` e `Success`, `alert.showError`).
- `src/hooks/useCardio.ts` (`useCardioList`, `useCardioDetail`, `useDeleteCardio`) e `src/hooks/useAuth.ts` (`user.id` para saber se sou o dono).
- `src/components/cardio/CardioActivityCard.tsx` e `src/components/cardio/CardioDetailView.tsx` (T05).
**Pronto quando:**
- `app/cardio/index.tsx`: cabeçalho "Histórico de cárdio" com voltar; lista de `CardioActivityCard` (um por cárdio, `started_at` desc) com pull-to-refresh; tocar abre `/cardio/<id>`; estado vazio "Nenhum cárdio ainda" com texto curto ("Seus cárdios lançados aparecem aqui.") ; carregando com `ActivityIndicator`; erro com `alert.showError` ou mensagem amigável via `friendlyMessage`.
- `app/cardio/[id].tsx`: cabeçalho com voltar e o nome da modalidade; corpo `CardioDetailView`; "Excluir cárdio" só quando o cárdio é do usuário logado; confirmação "Excluir este cárdio?" / "Ele sai do histórico, da sequência e da atividade da semana. Essa ação não pode ser desfeita." com "Cancelar" e "Excluir" (destrutivo); ao excluir chama `useDeleteCardio` com o `session_id`, haptic de sucesso e `router.back()`; cárdio inexistente (excluído ou sem acesso) mostra estado "Cárdio não encontrado" com voltar.
- `npx tsc --noEmit` limpo.
**Verificar:** `npx tsc --noEmit`, `npx eslint app/cardio/index.tsx "app/cardio/[id].tsx"`, `npx vitest run` verde. Roteiro para o Simulador (depois da T09 ligar o "Ver histórico"; antes disso dá para abrir por deep link `/cardio`): lista mostra o cárdio salvo na T06 com selo "MANUAL" → tocar → detalhe com Distância, Duração, Ritmo médio, Calorias → "Excluir cárdio" → confirmar → volta e o item some da lista.
**Notas:**
- Rotas no root (`app/cardio/...`) são empilhadas pelo `Stack` do `app/_layout.tsx` sem registro (só modais são registrados ali, e isso é da T06). `cardio/manual` (T06) é rota estática e convive com `cardio/[id]`.
- Excluir apaga a `workout_sessions` (`deleteCardio(session_id)`), nunca só a linha de `cardio_activities`, senão sobra um "treino" fantasma na sequência.

---

### T08 — Professor: cárdios do aluno na ficha (lista e detalhe, só leitura)
**Onda:** 3 · **Visual:** não · **Depende de:** T04, T05 · **Status:** finalizado — conferência visual no Simulador no fim da fase
**O quê:** Na ficha do aluno, aba "Histórico", um card "Cárdio" que abre a lista de cárdios do aluno; tocar num item abre o detalhe com números e, quando houver, a rota. O professor só lê: sem excluir, sem lançar.
**Arquivos:** `app/(coach)/aluno/[id]/index.tsx`, `app/(coach)/aluno/[id]/cardio/index.tsx`, `app/(coach)/aluno/[id]/cardio/[cardioId].tsx`
**Da spec:**
- CA-05: "Na ficha do aluno, o histórico mostra os cárdios do aluno (números e, quando houver, a rota no mapa)." "RLS: dono lê e grava os seus; o professor do aluno só lê."
- Decisão: "O professor vê o cárdio do aluno com **rota e números**". Professor não grava.
**Ler antes:**
- `app/(coach)/aluno/[id]/index.tsx` função `HistoricoTab` (linhas ~690-800): a lista de cards-atalho ("Anotações privadas", "Histórico de planos", "Contrato", "Evolução") com `Pressable` + `Card padding="md"` + ícone 44×44 + título + subtítulo + `ChevronRight`, e navegação `router.push(`/(coach)/aluno/${studentId}/historico` as Href)`. Só essa função muda neste arquivo grande (1.153 linhas).
- `app/(coach)/aluno/[id]/historico.tsx` (tela empilhada do professor: cabeçalho, carregando, estado vazio) — modelo para as duas telas novas.
- `app/(coach)/_layout.tsx` (Stack do professor; telas novas não precisam de registro).
- `src/hooks/useCardio.ts` (`useStudentCardio(studentId)`, `useCardioDetail(id)`) e `src/components/cardio/CardioActivityCard.tsx` / `CardioDetailView.tsx` (T05).
**Pronto quando:**
- `HistoricoTab`: card "Cárdio" (ícone `Activity`, subtítulo com o resumo do último cárdio do aluno, ex.: "Último: Corrida · 6,50 km · Hoje · 07:30", ou "Nenhum cárdio registrado") abrindo `/(coach)/aluno/<id>/cardio`.
- `app/(coach)/aluno/[id]/cardio/index.tsx`: cabeçalho "Cárdio do aluno" com voltar; lista de `CardioActivityCard` via `useStudentCardio`; vazio "Nenhum cárdio registrado" ("Quando o aluno lançar um cárdio, ele aparece aqui."); tocar abre `/(coach)/aluno/<id>/cardio/<cardioId>`.
- `app/(coach)/aluno/[id]/cardio/[cardioId].tsx`: `CardioDetailView` **sem** `onDelete`; não encontrado → "Cárdio não encontrado".
- `npx tsc --noEmit` limpo.
**Verificar:** `npx tsc --noEmit`, `npx eslint "app/(coach)/aluno/[id]/index.tsx" "app/(coach)/aluno/[id]/cardio/index.tsx" "app/(coach)/aluno/[id]/cardio/[cardioId].tsx"`, `npx vitest run` verde. Roteiro para o Simulador com conta de professor que tenha um aluno com cárdio lançado: ficha do aluno → aba "Histórico" → card "Cárdio" → lista → detalhe com números e sem botão de excluir.
**Notas:**
- A sessão de cárdio já aparece sozinha no card "Hoje" da ficha (ele lista `workout_sessions` pelo `routine_name`, ex.: "Corrida · 6,50 km"): não mexa em `TodayCard` nem em `studentTracking`.
- Rota: na fase 1 os cárdios são manuais (sem rota); a `MiniRota` grande aparece sozinha quando houver GPS (fase 2).
- Não use a rota do dono `/cardio/[id]`: ela tem "Excluir" e fica fora do Stack do professor.

---

### T09 — Aba Treino: card "Último cárdio" e link "Ver histórico"
**Onda:** 4 · **Visual:** não · **Depende de:** T04, T05, T06, T07 · **Status:** finalizado — conferência visual no Simulador no fim da fase
**O quê:** Mostrar na aba Treino só o último cárdio da pessoa (card que abre o detalhe) com o link "Ver histórico", que abre a lista de cárdios.
**Arquivos:** `app/(tabs)/treino.tsx`
**Da spec:**
- CA-04: "A aba Treino mostra só o **último** registro de cárdio (card com mini-rota se tiver GPS, ou ícone; modalidade, selo GPS/MANUAL, km · tempo · kcal, quando foi) e o link "Ver histórico", que abre a lista de cárdios." "Tocar num cárdio abre o detalhe (números, splits e mapa quando houver), com opção de excluir."
- POC: rótulo de seção "Último cárdio" à esquerda e "Ver histórico" em verde (accent) à direita, card logo abaixo.
**Ler antes:**
- `app/(tabs)/treino.tsx` já com o botão "Iniciar cárdio" da T06 (onde ele ficou, `FlatList` com `ListHeaderComponent`, estados vazios, `onRefresh`).
- `src/hooks/useCardio.ts` (`useLastCardio`) e `src/lib/queryKeys.ts` (`cardioLast`, para o pull-to-refresh).
- `src/components/cardio/CardioActivityCard.tsx` (T05).
- Rotas da T07: `/cardio` (lista) e `/cardio/<id>` (detalhe).
- Visual: `.specs/features/2026-12-19-cardio/assets/cardio-poc-celular.html`, tela "Aba Treinos".
**Pronto quando:**
- Com pelo menos um cárdio: seção "Último cárdio" + "Ver histórico" (`testID="ver-historico-cardio"`, abre `/cardio`) e o `CardioActivityCard` do último (`testID="ultimo-cardio"`, abre `/cardio/<id>`). Sem cárdio: a seção não aparece (o botão "Iniciar cárdio" já convida).
- Aparece com e sem treinos na lista (incluindo os estados vazios de comum e aluno); com treinos, fica depois da lista (rodapé do `FlatList`), como no POC.
- Pull-to-refresh da aba também invalida `queryKeys.cardioLast(user.id)`.
- Depois de salvar um cárdio na T06 ou excluir na T07, o card atualiza sozinho (as mutations já invalidam `cardioLast`).
**Verificar:** `npx tsc --noEmit`, `npx eslint "app/(tabs)/treino.tsx"`, `npx vitest run` verde. Roteiro completo da fase 1 para o chat principal no Simulador iOS (Maestro), comparando com `assets/cardio-poc-celular.html`: aba Treino → "Iniciar cárdio" → Corrida → "Lançar manualmente" → 40 min, 6,5 km → "Salvar como treino" → na aba Treino aparece "Último cárdio" com "Corrida", selo "MANUAL", "6,50 km · 40:00 · ≈ N kcal", "Hoje · HH:MM" → "Ver histórico" lista o cárdio → tocar abre o detalhe → "Excluir cárdio" → some da aba Treino e do histórico; na Home, a atividade da semana marca o dia enquanto o cárdio existe.
**Notas:**
- Só `treino.tsx` muda. Não altere o botão "Iniciar cárdio" nem a folha da T06 além do necessário para encaixar a seção.
- Não use paywall nem cota: o cárdio é gratuito para todos.
