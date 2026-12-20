# Tarefas — Cárdio, Fase 1 (cárdio manual)

- **Spec de origem:** `.specs/features/2026-12-19-cardio/spec.md`
- **Escopo deste plano:** Fase 1 — Cárdio manual (CA-01 a CA-05). Fases 2 (GPS) e 3 (compartilhar e cadência) ficam para outro plano.
- **Fase 2 (GPS, CA-10 a CA-16):** planejada na seção "Fase 2 — GPS" no fim deste arquivo (T10 a T20, ondas 5 a 9).
- **Fase 3 (compartilhar e cadência, CA-20 e CA-21):** planejada na seção "Fase 3 — Compartilhar e cadência" no fim deste arquivo (T21 a T27, ondas 10 a 12).
- **Correções do teste E2E (onda 13):** planejadas na seção "Correções do teste E2E (onda 13)" no fim deste arquivo (T28 e T29, onda 13).
- **Correções do reteste (onda 14):** planejadas na seção "Correções do reteste (onda 14)" no fim deste arquivo (T30, onda 14).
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

---
---

# Fase 2 — GPS (build nativo novo)

- **Spec de origem:** `.specs/features/2026-12-19-cardio/spec.md`, seção "Fase 2 — GPS (build nativo novo)"
- **Escopo deste plano:** CA-10 a CA-16 (permissão, aguardar GPS, gravação com tela bloqueada e rascunho local, tela ao vivo, cálculo, resumo e envio com fila offline, conflito com musculação). A Fase 3 (compartilhar e cadência, CA-20 e CA-21) **não** entra.
- **Data:** 2026-12-19
- **Branch:** `feature/cardio`
- **Pesquisa técnica:** `.specs/research/cardio-gps.md` (seções 2, 3, 4, 6.1, 8 e 9 "Fase 2")
- **Referência visual:** `.specs/features/2026-12-19-cardio/assets/cardio-poc-celular.html` (telas "Permissão", "Ao vivo", "Resumo", "Recuperação") e `assets/poc-cardio.html` (mesmas telas + simulação; a rota real do Ibirapuera está na linha 220, `const ROTA_POLY = "..."`).

## Ondas da Fase 2

| Onda | Tarefas |
|---|---|
| 5 | T10 — Base nativa: dependências, `app.config.ts` e versão 1.6.0 · T11 — Lógica pura do trajeto GPS (filtro, distância, parciais, ritmo) + fixture do Ibirapuera · T12 — Banco e contrato: RPC aceita os campos de GPS, payload GPS e mensagens de erro |
| 6 | T13 — Lógica pura da sessão GPS (cronômetro, pausa, auto-pausa, lote, rota final) · T14 — Rascunho local (SQLite) e fila de envio offline · T15 — Componentes de mapa e detalhe do cárdio com mapa |
| 7 | T16 — Motor de gravação: task de localização, rastreio e store |
| 8 | T17 — Entrada do GPS: folha, permissão e conflito com musculação · T18 — Tela ao vivo (aguardar GPS, gravar, pausar, auto-pausa, parar segurando) · T19 — Resumo da atividade e envio (salvar, fila, descartar) |
| 9 | T20 — Recuperação do rascunho ao reabrir e cárdio em andamento na aba Treino |

Cobertura: CA-10 → T17 (textos do sistema na T10) · CA-11 → T18 (+ `gpsPronto` da T11) · CA-12 → T10, T14, T16, T20 · CA-13 → T13, T15, T18 · CA-14 → T11, T13, T12 · CA-15 → T19, T14, T12 · CA-16 → T17.

## Regras que valem para todas as tarefas da Fase 2

- App Expo SDK 54 / RN 0.81.5 New Architecture, dev client (`expo-dev-client`) + EAS. **Não roda na web**: nada de Playwright nem servidor web. Todas as tarefas têm Visual = não; o teste de tela é feito depois pelo chat principal no Simulador iOS com Maestro e um build nativo novo (rota simulada pelo Simulador: Features → Location → City Run, ou `xcrun simctl location`). Mantenha os textos de tela exatamente como estão aqui (o Maestro procura por texto) e coloque os `testID` citados.
- **Dependências nativas só na T10** (`npx expo install`). Nenhuma outra tarefa instala pacote. **Ninguém** roda `expo prebuild`, `pod install`, `expo run:*`, `eas build` nem `eas update`: o chat principal faz. As pastas `ios/` e `android/` são geradas e estão no `.gitignore`: não edite.
- Suíte: `npx vitest run` (só pega `src/lib/**/*.test.ts`; não importe `react-native`, `expo-*` nem Supabase em `src/lib`). Qualidade: `npx tsc --noEmit` e `npx eslint <arquivos da tarefa>`.
- Supabase remoto e único (produção): escreva a migration idempotente em `supabase/migrations/`, mas **nunca** rode `supabase db push`, deploy, nem altere dados.
- Tudo em pt-BR com acentuação (textos de tela, comentários, mensagens). Commits em Conventional Commits pt-BR com scope `cardio` (ex.: `feat(cardio): ...`).
- Gratuito para todos os planos: **não** usar `useEntitlement`, `needsUpgrade`, paywall nem cota.
- Localização **só "durante o uso"**: só `requestForegroundPermissionsAsync`; **nunca** `requestBackgroundPermissionsAsync`, nunca `ACCESS_BACKGROUND_LOCATION`. O rastreio só pode **iniciar com o app em primeiro plano** (Android 14+ lança `ForegroundServiceStartNotAllowedException` se iniciar em segundo plano).
- GPS só em corrida, caminhada e bike (`modalidade(tipo).gps === true` em `src/lib/cardioActivity.ts`). Bike mostra km/h (`usaKmh`).
- Auto-pausa **desligada** por padrão (toggle na tela). Parar é por **toque longo**. Cadência e compartilhar são da Fase 3: não implementar.
- Toda falha mostrada ao usuário passa por `alert.showError(err)` (`useAlert` de `src/components/GlobalAlertProvider.tsx`); nunca montar alerta com `err.message`.
- Rotas novas desta fase: `/cardio/permissao?tipo=<chave>` (T17), `/cardio/ativo` e `/cardio/ativo?tipo=<chave>` (T18), `/cardio/resumo` (T19). Use `as Href` ao navegar (typedRoutes).

### Contratos entre tarefas (resumo; cada tarefa repete o que usa)

- **T11 `src/lib/cardioGps.ts`:** `PontoGps = { ts: number; lat: number; lng: number; acc: number; alt: number | null; speed: number | null; segment: number }` (ts em epoch ms); `Trajeto` (serializável em JSON); `trajetoVazio()`, `acumularPontos(t, pontos, tipo)`, `avaliarPonto(...)`, `haversineM`, `gpsPronto(acc)`, `ritmoAtualSegKm`, `velocidadeAtualMps`, `ritmoMedioSegKm`, `qualidadeGps`, `segmentosParaDesenho`.
- **T12:** `PayloadCardioGps`, `PayloadCardio = PayloadCardioManual | PayloadCardioGps`, `montarPayloadGps(...)` em `src/lib/cardioActivity.ts`; RPC `log_cardio_activity` passa a gravar `moving_s`, rota, bbox, início, parciais e qualidade.
- **T13 `src/lib/cardioSessao.ts`:** `LeituraGps = { ts; lat; lng; acc; alt; speed }` (sem segmento), `SessaoGps` (serializável), `iniciarSessao`, `pausar`, `retomar`, `alternarAutoPausa`, `processarLote`, `finalizar`, `congelarParaRecuperacao`, `tempoTotalMs`, `tempoMovimentoMs`, `metricasAoVivo`, `finalizarRota`; `simplificarRota` em `src/lib/polyline.ts`.
- **T14 `src/services/cardioDraft.ts`:** tabelas SQLite `cardio_draft` / `cardio_draft_points`, status `'aberto' | 'finalizado' | 'pendente_envio'`, estado opaco (`unknown` em JSON); `src/hooks/useCardioEnvio.ts`: `processarFilaCardio(userId)` (função de módulo com trava única), `useEnviarCardioGps()`, `useCardioFila()` (só no `app/(tabs)/_layout.tsx`), `useCardioPendentes()`.
- **T16:** `CARDIO_TASK = 'cardio-location'` e helpers em `src/services/cardioTracking.ts`; store `useCardioGpsStore` em `src/stores/useCardioGpsStore.ts` (API na T16), com fase `'recuperacao'` para rascunho aberto de execução anterior (congelado; o `receberLote` num processo novo nunca segue gravando).
- **T20:** `decidirRecuperacao` por "processo novo + rascunho aberto + `ultimoVivoEm` velho (> 45 s)", nunca por "rastreio ativo".

---

### T10 — Base nativa: dependências de GPS, mapa e SQLite, `app.config.ts` e versão 1.6.0
**Onda:** 5 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** Instalar os módulos nativos da Fase 2 e configurar o app para gravar localização com a tela bloqueada pedindo só "durante o uso" (foreground service tipo `location` no Android, `UIBackgroundModes: location` no iOS), com a chave do Google Maps (Android) vinda de variável de ambiente e `version` 1.6.0 (runtime novo).
**Arquivos:** `package.json`, `package-lock.json`, `app.config.ts`
**Da spec:**
- Decisões: "Localização só "durante o uso" (nunca "sempre"); a gravação continua com a tela bloqueada via foreground service (Android) e `UIBackgroundModes: location` (iOS)."
- CA-12: "Continua gravando com a tela bloqueada e o app em segundo plano (notificação persistente no Android). Pontos vão para um rascunho local (SQLite)."
- Pendências manuais do dev: "Chave do Google Maps (Android) restrita por pacote e SHA-1, em variável do EAS." "Bump de `version` (runtime novo: módulos nativos). Build de loja; não sai por OTA."
- Pesquisa: versões do SDK 54 na seção "2.1 Versões para o SDK 54"; config do `expo-location` na seção "2.4 Configuração recomendada"; mapa na seção "3.3 Chave do Google Maps (Android)"; impacto em build na seção "8. Impacto em build e configuração".
**Ler antes:**
- `app.config.ts` inteiro: array `plugins` (padrão de plugin com opções e comentário em pt-BR), `android` (sem `config` hoje), `ios.infoPlist` (já tem `CFBundleDevelopmentRegion: 'pt-BR'`), `version: '1.5.0'` e o comentário do `runtimeVersion: { policy: 'appVersion' }`.
- `.specs/research/cardio-gps.md` seções 2.1, 2.3 (armadilhas), 2.4, 3.3 e 8.
- `package.json` (dependências atuais; não há `expo-location`, `expo-task-manager`, `react-native-maps`, `expo-sqlite`).
**Pronto quando:**
- `npx expo install expo-location expo-task-manager react-native-maps expo-sqlite` rodado: o `package.json` fica com as versões do SDK 54 (esperado: `expo-location ~19.0.8`, `expo-task-manager ~14.0.9`, `react-native-maps 1.20.1`, `expo-sqlite ~16.0.10`) e o `package-lock.json` atualizado. Nenhum outro pacote entra (nada de `expo-sensors`, `react-native-view-shot`, `expo-sharing`, NetInfo: são da Fase 3 ou não foram pedidos).
- `app.config.ts`:
  - `version: '1.6.0'` (comentário: módulos nativos novos, runtime novo; o binário 1.5.0 não recebe este JS por OTA).
  - Plugin `['expo-location', { ... }]` com exatamente:
    - `locationWhenInUsePermission: 'O Persona Fit usa sua localização para desenhar o trajeto e medir distância e ritmo das suas corridas, caminhadas e pedaladas enquanto você registra a atividade.'` (vira o `NSLocationWhenInUseUsageDescription`);
    - `locationAlwaysAndWhenInUsePermission: 'O Persona Fit usa sua localização apenas durante uma atividade que você iniciou, inclusive com a tela bloqueada, para registrar o trajeto.'`;
    - `locationAlwaysPermission: 'O Persona Fit usa sua localização apenas durante uma atividade que você iniciou.'`;
    - `isIosBackgroundLocationEnabled: true`, `isAndroidBackgroundLocationEnabled: false`, `isAndroidForegroundServiceEnabled: true`;
    - comentário explicando que nunca pedimos "sempre" e que as strings de "always" existem só porque a Apple pode cobrá-las (ITMS-90683).
  - `android.blockedPermissions: ['android.permission.ACCESS_BACKGROUND_LOCATION']` (defesa: nenhuma lib traz a permissão por tabela).
  - `android.config.googleMaps.apiKey` lido de `process.env.GOOGLE_MAPS_ANDROID_KEY`, incluído **só quando a variável existir** (sem chave o build passa; o mapa do Android fica em branco até o dev configurar a variável no EAS). Nunca escrever chave no repositório.
  - iOS usa Apple Maps (sem chave). Nada de `ios.config.googleMapsApiKey`.
  - Se `node_modules/expo-task-manager/app.plugin.js` ou `node_modules/expo-sqlite/app.plugin.js` existirem, **não** é preciso registrá-los para este uso (confira e registre a conclusão no commit). `releaseNotes` do `extra` fica como está.
- `npx expo config --type public` roda sem erro e mostra `version: '1.6.0'` e o plugin. `npx expo config --type introspect` (não grava arquivos) mostra `UIBackgroundModes` contendo `location`, `NSLocationWhenInUseUsageDescription` em pt-BR, e no Android `FOREGROUND_SERVICE_LOCATION` presente e `ACCESS_BACKGROUND_LOCATION` ausente. Se o `introspect` falhar por motivo alheio (ex.: credencial), registre a saída e confira pelo `public`.
- `npx tsc --noEmit` limpo e `npx vitest run` verde.
**Verificar:** `npx expo install --check` (sem aviso para os 4 pacotes), `npx expo config --type public`, `npx expo config --type introspect | grep -n -i "UIBackgroundModes\|location\|FOREGROUND_SERVICE"`, `npx tsc --noEmit`, `npx vitest run`.
**Notas:**
- Não rode `expo prebuild`, `pod install` nem build: o chat principal gera o dev client novo depois.
- `react-native-maps 1.20.1` roda no Fabric pela camada de interop (pesquisa 3.2). Se o `expo install` sugerir outra versão, aceite a do SDK 54 e anote; subir de versão é decisão do chat principal depois do teste no Simulador.
- O `expo-location` já declara o serviço com `android:foregroundServiceType="location"` no manifesto dele; o plugin com `isAndroidForegroundServiceEnabled` adiciona `FOREGROUND_SERVICE` e `FOREGROUND_SERVICE_LOCATION`.
- Em Expo Go nada disso funciona (o app já não usa Expo Go para build): não precisa de guarda.

---

### T11 — Lógica pura do trajeto GPS: filtro, haversine, distância, parciais e ritmo atual (+ fixture do Ibirapuera)
**Onda:** 5 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** Funções puras (sem I/O, testadas com vitest) que decidem se um ponto de GPS entra, somam a distância só com movimento real, interpolam as parciais por km, calculam ritmo atual e médio e a qualidade do GPS, mais uma fixture com a rota real do Ibirapuera (~5,08 km) e um gerador determinístico de pontos simulados para os testes desta tarefa e da T13.
**Arquivos:** `src/lib/cardioGps.ts`, `src/lib/cardioGps.test.ts`, `src/lib/cardioGps.fixture.ts`
**Da spec:**
- CA-14: "Filtro: precisão > 25 m descartada, salto/velocidade impossível por modalidade, jitter parado." "Distância por haversine, parciais por km interpoladas, auto-pausa (quando ligada) após ~8 s parado." "Lógica pura em `src/lib/` com testes (casos da simulação real do Ibirapuera da POC servem de fixture)."
- CA-11: "Mostra "procurando GPS" até a precisão chegar a ≤ 20 m; dá para "começar assim mesmo"."
- CA-13: "Tempo em movimento e total, distância, ritmo atual e médio (km/h na bike), [...] kcal e parciais por km."
- Pesquisa seção "4.1 Filtro de ruído", "4.2 Distância", "4.4 Ritmo, velocidade e splits".
**Ler antes:**
- `.specs/research/cardio-gps.md` seções 4.1 a 4.4.
- `.specs/features/2026-12-19-cardio/assets/poc-cardio.html`: linha 220 (`const ROTA_POLY = "..."`, a rota real), linhas 242-246 (`haversine` com R = 6371008.8), linha 325 (`gauss`, Box-Muller), linhas 356-358 (modelo de ruído: precisão 3–8 m nas boas e 26–46 m nas ~6% ruins; deriva lenta por eixo `n = 0.96·n + gauss()·min(acc, 8)·0.07`; deslocamento extra `gauss()·acc` só nas ruins), linhas 322-397 (`SEMAFOROS = [1065, 3536]`, `TETO_MPS`, função `passo`: filtro de precisão, de tempo, de velocidade e de jitter com âncora `Math.max(3, (ancora.acc + acc) / 4)`, splits interpolados entre âncora e ponto; `ritmoAtual` com janela de 30 s) e linhas 986-1012 (`TS_GPS`, esboço de `aceitarPonto`).
- `src/lib/polyline.ts` (tipo `Ponto = { lat; lng }` e `decodePolyline`: use para decodificar a fixture).
- `src/lib/cardioActivity.ts` (`CardioActivityType`, `modalidade(tipo).tetoVelocidadeMps`: corrida 8, caminhada 4, bike 25 m/s).
- `src/lib/cardioFormat.ts` (tipo `CardioSplit = { km; duration_s; elevation_delta_m? }`).
- `src/lib/workoutTimer.test.ts` e `src/lib/polyline.test.ts` (estilo de teste, nomes em pt-BR).
**Pronto quando:**
- `src/lib/cardioGps.fixture.ts` exporta:
  - `ROTA_IBIRAPUERA`: a string da linha 220 do POC copiada **como literal** (mantendo os `\\` do original, que no JS viram uma barra). Conferência: `decodePolyline(ROTA_IBIRAPUERA)` tem **240 pontos**, começa e termina em `(-23.58025, -46.66101)` e mede **5078 m ± 1** por haversine.
  - `gerarLeiturasSimuladas({ velocidadeMps, intervaloS = 2, ruidoM = 8, fracaoRuins = 0.06, paradas = [], semente = 1, inicioTs = 0, maxLeituras })` → `Array<{ ts; lat; lng; acc; alt: null; speed: number | null }>` ao longo da rota, com PRNG próprio com semente (ex.: mulberry32; nada de `Math.random`; `gauss` por Box-Muller sobre esse PRNG) e paradas `{ emM, duracaoS }` (velocidade zero, leituras continuam chegando). Termina ao fim da rota ou ao chegar a `maxLeituras` (obrigatório parar por ele quando `velocidadeMps = 0`). Determinístico: mesma semente, mesmas leituras.
  - **Modelo de ruído obrigatório = o do POC (linhas 356-358)**, não ruído independente por leitura: cada leitura sorteia se é ruim (`fracaoRuins`); `acc` = 3 a 8 m nas boas e 26 a 46 m nas ruins; deriva lenta por eixo, com estado que passa de uma leitura para a outra: `nx = 0.96·nx + gauss()·min(acc, ruidoM)·0.07` e o mesmo para `ny` (o `ruidoM` é a **escala da deriva**, o teto do `acc` na fórmula; padrão 8 como no POC); deslocamento da leitura em metros = `(nx, ny)` mais `gauss()·acc` em cada eixo **só nas ruins**; converte para graus com `lat += ey / 110540`, `lng += ex / (111320·cos(lat))`. Motivo: com ruído independente de ~4 m por leitura a diferença entre duas leituras passa do limiar de jitter `max(3, (acc_a + acc_p) / 4)` ≈ 3 m quase sempre, e os testes "60 leituras paradas somam < 10 m" e "distância ±3% de 5078 m" ficam impossíveis.
- `src/lib/cardioGps.ts` exporta:
  - `type PontoGps = { ts: number; lat: number; lng: number; acc: number; alt: number | null; speed: number | null; segment: number }`.
  - `PRECISAO_MAX_M = 25`, `PRECISAO_PRONTO_M = 20`, `gpsPronto(acc: number | null | undefined): boolean` (≤ 20 m).
  - `haversineM(a: { lat; lng }, b: { lat; lng }): number` (R = 6.371.008,8 m).
  - `tetoGpsMps(tipo)` = `modalidade(tipo).tetoVelocidadeMps ?? 25`.
  - `avaliarPonto(ultimoAceito: PontoGps | null, ancora: PontoGps | null, p: PontoGps, tipo)` → `{ aceito: false; motivo: 'precisao' | 'tempo' | 'velocidade' } | { aceito: true; somaM: number; novaAncora: boolean }`, nesta ordem: precisão > 25 m → `precisao`; `p.ts <= ultimoAceito.ts` → `tempo`; mesmo segmento do último aceito e `dist/dt` acima do teto → `velocidade` (entre segmentos diferentes **não** checa velocidade: o buraco de uma pausa ou queda do app não é salto); segmento diferente da âncora → aceito, `somaM = 0`, vira nova âncora; senão jitter: soma a distância até a âncora só se `d > max(3, (ancora.acc + p.acc) / 4)` (e aí vira nova âncora).
  - `type Trajeto` serializável em JSON (sem `Map`, `Date` ou classe): `distanciaM`, `tempoAtivoS` (soma de `dt` entre aceitos consecutivos **do mesmo segmento**), `splits: CardioSplit[]`, `ultimoAceito`, `ancora`, `ancoraTempoAtivoS`, `maxVelocidadeMps`, `recebidos`, `descartados`, `somaPrecisao`, `aceitos`, `historico: Array<{ t: number; d: number }>` (tempo ativo e distância, limitado aos últimos ~120 s para o estado não crescer).
  - `trajetoVazio(): Trajeto` e `acumularPontos(t: Trajeto, pontos: PontoGps[], tipo): { trajeto: Trajeto; aceitos: PontoGps[] }` (não muta a entrada). Parciais: ao cruzar cada múltiplo de 1000 m, interpola o tempo ativo do cruzamento entre a âncora anterior e o ponto (como `passo` do POC) e grava `{ km, duration_s }` (inteiro, segundos daquele km). `maxVelocidadeMps` usa `speed` do aparelho quando ≥ 0 e ≤ teto (senão ignora).
  - `ritmoAtualSegKm(t, janelaS = 30): number | null` (null com menos de 5 s ou 5 m na janela), `velocidadeAtualMps(t, janelaS = 10): number | null`, `ritmoMedioSegKm(movingS, distanceM): number | null`.
  - `qualidadeGps(t): { points: number; discarded: number; avg_accuracy_m: number | null }` (nomes do comentário da coluna `gps_quality`).
  - `segmentosParaDesenho(pontos: PontoGps[]): Ponto[][]` (um array por segmento, na ordem; segmentos com menos de 2 pontos ficam de fora).
- Testes (`cardioGps.test.ts`), com números conferidos:
  - fixture: 240 pontos, 5078 m ± 1, início = fim;
  - cada motivo de descarte (precisão 26 m, timestamp repetido, salto de 200 m em 2 s em caminhada) e a regra "segmento novo não checa velocidade";
  - jitter: as 60 leituras de `gerarLeiturasSimuladas({ velocidadeMps: 0, fracaoRuins: 0, maxLeituras: 60 })` (pessoa parada, deriva padrão do POC) somam menos de 10 m no trajeto;
  - corrida simulada a 3,05 m/s com paradas em 1065 m e 3536 m de 45 s: distância dentro de ±3% de 5078 m, 5 parciais, descartados > 0, `avg_accuracy_m` ≤ 8;
  - parciais: duração de cada km coerente com a velocidade (≈ 328 s a 3,05 m/s, ± 10%);
  - `ritmoAtualSegKm` ≈ 328 s/km no meio da corrida; `segmentosParaDesenho` separa segmentos;
  - `JSON.parse(JSON.stringify(trajeto))` equivale ao original.
**Verificar:** `npx vitest run src/lib/cardioGps.test.ts`, `npx tsc --noEmit`, `npx eslint src/lib/cardioGps.ts src/lib/cardioGps.test.ts src/lib/cardioGps.fixture.ts`.
**Notas:**
- Nada de `react-native`, `expo-location` nem Supabase aqui (vitest roda em node). O conversor `LocationObject → leitura` fica no store (T16).
- `cardioGps.fixture.ts` não termina em `.test.ts`, então o vitest não o executa; a T13 também vai importá-lo.
- O `Trajeto` vai para o SQLite como JSON (T14/T16) a cada lote: mantenha-o pequeno (histórico limitado; nada de guardar todos os pontos nele).
- Elevação/ganho de subida fica fora (vai `null`).

---

### T12 — Banco e contrato de gravação GPS: RPC aceita os campos de GPS, payload GPS e mensagens de erro
**Onda:** 5 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** Hoje a RPC `log_cardio_activity` ignora tudo que é de GPS (grava `moving_s = elapsed_s` e nenhuma rota). Esta tarefa substitui a função por uma versão que valida e grava tempo em movimento, rota (encoded polyline), bbox, ponto de início, parciais, qualidade do GPS e velocidade máxima, calcula ritmo e velocidade médios pelo tempo em movimento, e cria no app o tipo e o montador do payload GPS, com as mensagens amigáveis dos novos códigos de erro.
**Arquivos:** `supabase/migrations/20261219130000_cardio_gps.sql`, `src/lib/cardioActivity.ts`, `src/lib/cardioActivity.test.ts`, `src/lib/friendlyError.ts`, `src/lib/friendlyError.test.ts`
**Da spec:**
- CA-14: "No fim: simplificação Douglas-Peucker + encoded polyline + bbox. Pontos brutos e imagem de mapa **não** vão ao banco."
- CA-15: "Salvar usa a mesma RPC idempotente (`source = 'gps'`); sem rede, fica na fila e envia depois."
- CA-01: "**GPS** (só corrida, caminhada e bike)".
- CA-05: "RLS: dono lê e grava os seus; o professor do aluno só lê." (não muda)
**Ler antes:**
- `supabase/migrations/20261219120000_cardio_activities.sql` inteiro: a tabela já tem todas as colunas de GPS (`moving_s`, `max_speed_mps numeric(6,3)`, `elevation_gain_m`, `route_polyline text`, `route_bbox jsonb`, `start_lat`, `start_lng`, `splits jsonb`, `gps_quality jsonb`); a seção 3 é a função a substituir (leitura tolerante de cada campo com `begin ... exception`, códigos `raise exception '<código>' using errcode = '22023'`, advisory lock por `client_id`, idempotência, `grant`/`revoke` no fim).
- `src/lib/cardioActivity.ts`: `PayloadCardioManual` (linha ~277), `nomeDoLancamento` (privada, linha ~295), `montarPayloadManual`, `MSG_CARDIO` (linha ~217), `diaLocalIso`.
- `src/lib/friendlyError.ts` linhas 26-27 (`parseError`: hoje `const raw = err instanceof Error ? err.message : String(err)`), linhas 86-99 (lista `cardio` de `[código, mensagem]` com título "Confira os números"), linhas 148-158 (bloco "Sem conexão") e `src/lib/friendlyError.test.ts`.
- `src/services/cardio.ts` linha 21 (`if (error) throw error;`: o `error` do supabase-js é um **objeto simples** `PostgrestError` `{ message, details, hint, code }`, não uma instância de `Error`).
- `src/lib/cardioActivity.test.ts` (como os testes do payload manual são montados, datas locais com `new Date(2026, 11, 19, 7, 30)`).
- `src/lib/polyline.ts` (tipo `Bbox = { minLat; minLng; maxLat; maxLng }`) e `src/lib/cardioFormat.ts` (`CardioSplit`).
**Pronto quando:**
- Migration `20261219130000_cardio_gps.sql` (timestamp maior que o da Fase 1), idempotente, com cabeçalho em pt-BR explicando que substitui a função criada em `20261219120000` para aceitar os campos de GPS. Só `create or replace function public.log_cardio_activity(p jsonb)` + `comment on function` + `revoke`/`grant` iguais aos atuais. Tabela e RLS não mudam.
- Comportamento do manual **idêntico** ao de hoje (payload manual sem campos de GPS produz exatamente as mesmas linhas). Acréscimos, validados antes de qualquer insert:
  - `source = 'gps'` com `activity_type` fora de `corrida`, `caminhada`, `bike` → `cardio_origem_invalida`.
  - `moving_s` (opcional): se vier, precisa ser número > 0 e ≤ `elapsed_s` → senão `cardio_tempo_movimento_invalido`. Ausente → `moving_s = elapsed_s` (como hoje).
  - `route_polyline`, `route_bbox`, `start_lat`, `start_lng`: só aceitos com `source = 'gps'` (no manual → `cardio_rota_invalida`); `route_polyline` texto com até 200.000 caracteres; `route_bbox` objeto jsonb com `minLat`, `minLng`, `maxLat`, `maxLng` numéricos dentro de −90..90 / −180..180; `start_lat`/`start_lng` nas mesmas faixas. Violação → `cardio_rota_invalida`.
  - `splits` (opcional): array jsonb com até 1.000 itens, cada um objeto com `km` e `duration_s` numéricos > 0 → senão `cardio_parciais_invalidas`.
  - `gps_quality` (opcional): gravado se for objeto jsonb; outro tipo vira `null` (não recusa).
  - `max_speed_mps` (opcional): número entre 0 e 100 é gravado; fora disso vira `null` (não recusa). `elevation_gain_m` (opcional): inteiro 0..20000, senão `null`.
  - Com distância > 0: `avg_speed_mps = distance_m / moving_s` e `avg_pace_s_km = round(moving_s / (distance_m / 1000.0))` (pelo tempo em movimento; no manual dá o mesmo de hoje porque `moving_s = elapsed_s`). O teto de velocidade continua checado com `distance_m / elapsed_s` (como hoje).
  - O insert em `cardio_activities` passa a incluir `moving_s`, `max_speed_mps`, `elevation_gain_m`, `route_polyline`, `route_bbox`, `start_lat`, `start_lng`, `splits`, `gps_quality`. `workout_sessions` continua igual (`duration_min` pelo `elapsed_s`).
- `src/lib/cardioActivity.ts`:
  - Exporta `nomeDoLancamento` (sem mudar o comportamento).
  - `type PayloadCardioGps` = os campos de `PayloadCardioManual` com `source: 'gps'`, `avg_rpm: null`, mais `moving_s: number`, `max_speed_mps: number | null`, `elevation_gain_m: number | null`, `route_polyline: string | null`, `route_bbox: Bbox | null`, `start_lat: number | null`, `start_lng: number | null`, `splits: CardioSplit[]`, `gps_quality: { points: number; discarded: number; avg_accuracy_m: number | null } | null`. E `type PayloadCardio = PayloadCardioManual | PayloadCardioGps`.
  - `montarPayloadGps(i: { clientId; tipo; inicio: Date; elapsedS; movingS; distanciaM; maxVelocidadeMps: number | null; calorias: number | null; rota: { polyline: string; bbox: Bbox; startLat: number; startLng: number } | null; splits: CardioSplit[]; qualidade: {...} | null; notas: string; devicePlatform: 'ios' | 'android'; appVersion: string | null }): PayloadCardioGps`: `elapsed_s` inteiro ≥ 1; `moving_s` inteiro entre 1 e `elapsed_s`; `distance_m` inteiro ou `null` quando < 1; `calories_source = 'estimated'` quando há calorias, senão `null`; `day = diaLocalIso(inicio)`; `started_at = inicio.toISOString()`; `routine_name = nomeDoLancamento(...)` (ex.: "Corrida · 5,08 km"); `max_speed_mps` com 3 casas; tipo sem GPS lança `Error('cardio_origem_invalida')`.
  - `MSG_CARDIO` ganha `tempoMovimento: 'O tempo em movimento não combina com a duração total.'`, `rota: 'Não foi possível ler o trajeto gravado. Tente salvar de novo.'`, `parciais: 'As parciais por km vieram inválidas. Tente salvar de novo.'`.
- `src/lib/friendlyError.ts`:
  - `parseError` passa a ler `.message` de objetos simples: `Error` → `err.message`; objeto não nulo com `message` do tipo string → essa `message`; resto → `String(err)` (como hoje). Sem isso os códigos `cardio_*` do servidor (os da Fase 1 e os 3 novos) chegam ao `showError` como `'[object Object]'` e caem na mensagem genérica.
  - A lista `cardio` reconhece `cardio_tempo_movimento_invalido`, `cardio_rota_invalida` e `cardio_parciais_invalidas` (título "Confira os números", mensagens acima).
- Testes: payload GPS completo (campos e arredondamentos), `moving_s` limitado ao `elapsed_s`, distância 0 → `null`, rota `null`, `routine_name` "Corrida · 5,08 km" e "Bike · 12,40 km", `day` local perto da meia-noite, tipo "esteira" lança erro; os 3 códigos novos no `friendlyError`; `parseError` com o formato exato do supabase-js: `{ message: 'cardio_rota_invalida', details: null, hint: null, code: '22023' }` → título "Confira os números" e a mensagem de `MSG_CARDIO.rota`; um código da Fase 1 no mesmo formato de objeto também; `{ message: 'TypeError: Network request failed', details: 'TypeError: Network request failed', hint: '', code: '' }` → título "Sem conexão"; objeto sem `message` e `null` continuam caindo no caminho antigo sem lançar; os testes antigos continuam verdes.
**Verificar:** revise o SQL de ponta a ponta (rodar duas vezes não quebra; nenhuma instrução destrutiva; o caminho manual não mudou: compare com a função da Fase 1). `npx vitest run src/lib/cardioActivity.test.ts src/lib/friendlyError.test.ts`, `npx tsc --noEmit`, `npx eslint src/lib/cardioActivity.ts src/lib/cardioActivity.test.ts src/lib/friendlyError.ts src/lib/friendlyError.test.ts`. Não aplicar a migration.
**Notas:**
- Mantenha a grafia exata dos códigos: o app os procura com `lower.includes(...)`.
- A migration da Fase 1 pode ainda não estar em produção: o dev aplica as duas em ordem. Não junte as duas.
- O `client_id` do GPS é gerado uma vez por atividade (no início da gravação) e guardado no rascunho: reenvios pela fila reaproveitam e a RPC não duplica.
- Não importe nada de `cardioGps.ts` (T11 roda em paralelo): o montador recebe números prontos.

---

### T13 — Lógica pura da sessão GPS: cronômetro, pausa, auto-pausa, processamento do lote e rota final
**Onda:** 6 · **Visual:** não · **Depende de:** T11 · **Status:** finalizado — conferência visual no Simulador no fim da fase
**O quê:** O "cérebro" da gravação, puro e testável: estado da sessão (tempo total e em movimento por timestamps, pausa manual, auto-pausa opcional com segmento novo a cada retomada), o processamento de cada lote de leituras do GPS (filtra, acumula o trajeto, decide auto-pausa e diz quais pontos gravar), métricas ao vivo, congelamento para a recuperação e a rota final simplificada por Douglas-Peucker pronta para o banco.
**Arquivos:** `src/lib/cardioSessao.ts`, `src/lib/cardioSessao.test.ts`, `src/lib/polyline.ts`, `src/lib/polyline.test.ts`
**Da spec:**
- CA-13: "Tempo em movimento e total, distância, ritmo atual e médio (km/h na bike), cadência (CA-21), kcal e parciais por km." "Pausar/retomar; **parar com toque longo**; botão para ligar/desligar a auto-pausa (padrão desligada)."
- CA-14: "auto-pausa (quando ligada) após ~8 s parado." "No fim: simplificação Douglas-Peucker + encoded polyline + bbox. Pontos brutos e imagem de mapa **não** vão ao banco."
- CA-12: "QUANDO o app é fechado ou morto no meio, ENTÃO ao reabrir oferece continuar, salvar ou descartar."
- Pesquisa "4.3 Tempo, pausa e auto-pausa" e "4.5 Simplificação da rota para salvar".
**Ler antes:**
- `src/lib/cardioGps.ts` e `src/lib/cardioGps.fixture.ts` (T11: `PontoGps`, `Trajeto`, `trajetoVazio`, `acumularPontos`, `haversineM`, `ritmoAtualSegKm`, `velocidadeAtualMps`, `ritmoMedioSegKm`, `qualidadeGps`, `ROTA_IBIRAPUERA`, `gerarLeiturasSimuladas`).
- `src/lib/workoutTimer.ts` (modelo `accumulatedMs + runningSince` com `now` por parâmetro, `pause`/`resume` idempotentes, `freezeForPending` usando `lastSeenAt`) e `src/lib/workoutTimer.test.ts`.
- `src/lib/polyline.ts` (`Ponto`, `encodePolyline`, `bboxDe`) e `src/lib/polyline.test.ts`.
- `src/lib/cardioActivity.ts` (`estimarCalorias({ tipo, elapsedS, distanceM, pesoKg })`, `modalidade(tipo).usaKmh`).
- `.specs/features/2026-12-19-cardio/assets/poc-cardio.html` linhas 266-279 (`simplifica`: Douglas-Peucker iterativo em metros com `x = lng·111320·cos(lat0)`, `y = lat·110540`) e 282-292 (`rotaFinal` com tolerância 4 m).
- `.specs/research/cardio-gps.md` seções 4.3 e 4.5.
**Pronto quando:**
- `src/lib/polyline.ts` ganha `simplificarRota(pontos: Ponto[], toleranciaM: number): Ponto[]` (Douglas-Peucker iterativo, mantém primeiro e último, < 3 pontos volta cópia). Teste: a rota do Ibirapuera (240 pontos) com 4 m fica com menos pontos, mesmo início e fim, e distância total dentro de 1% da original.
- `src/lib/cardioSessao.ts` exporta:
  - `type LeituraGps = { ts: number; lat: number; lng: number; acc: number; alt: number | null; speed: number | null }`.
  - `type SessaoGps` (serializável em JSON): `tipo`, `iniciadoEm`, `finalizadoEm: number | null`, `movimentoAcumuladoMs`, `movimentoDesde: number | null` (null = parado), `pausa: 'manual' | 'auto' | null`, `segmento`, `autoPausaLigada`, `autoPausa: { abaixoDesde: number | null; acimaDesde: number | null }`, `janela: LeituraGps[]` (últimos ~10 s), `ultimaLeitura: LeituraGps | null`, `ultimoVivoEm`, `trajeto: Trajeto`.
  - `iniciarSessao(tipo, agora, autoPausaLigada = false)`; `tempoTotalMs(s, agora)` = `(finalizadoEm ?? agora) − iniciadoEm`; `tempoMovimentoMs(s, agora)` = acumulado + trecho atual.
  - `pausar(s, agora)` (pausa manual; idempotente), `retomar(s, agora)` (sai de pausa manual ou automática, `segmento + 1`), `alternarAutoPausa(s, ligada, agora)` (desligar estando em auto-pausa retoma na hora com segmento novo).
  - `processarLote(s, leituras: LeituraGps[], agora) → { sessao; gravar: PontoGps[]; evento: 'autoPausou' | 'autoRetomou' | null }`: ordena por `ts`; toda leitura atualiza `ultimaLeitura`, `ultimoVivoEm` e a janela; em pausa manual nada vai ao trajeto; com auto-pausa ligada, velocidade suavizada da janela (distância entre a leitura mais antiga e a atual, só leituras com precisão ≤ 25 m, dividida pelo tempo) abaixo do limiar por ≥ 8 s → auto-pausa (pontos seguintes não vão ao trajeto), acima do limiar por ≥ 3 s → retoma com segmento novo; limiares: caminhada 0,6 m/s, corrida 1,0 m/s, bike 1,5 m/s. Leituras que vão ao trajeto ganham `segment = s.segmento` e passam por `acumularPontos`; `gravar` = os aceitos. Finalizada → ignora o lote.
  - `finalizar(s, agora)` (congela tempos; `finalizadoEm = agora`).
  - `congelarParaRecuperacao(s)`: se estava em movimento, acumula até `ultimoVivoEm` e fica em pausa manual (o tempo morto depois da queda não conta como movimento). Para "Finalizar e salvar" depois de uma queda usa-se `finalizar(congelado, congelado.ultimoVivoEm)` (o total não inclui as horas em que o app ficou morto).
  - `metricasAoVivo(s, agora, pesoKg: number | null)` → `{ totalS, movimentoS, distanciaM, ritmoAtualSegKm, ritmoMedioSegKm, velocidadeAtualMps, velocidadeMediaMps, kcal, splits, kmFechados, precisaoM, pontoDescartado }` (kcal por `estimarCalorias` com `elapsedS = movimentoS`; `pontoDescartado` = última leitura com precisão > 25 m).
  - `finalizarRota(pontos: PontoGps[], toleranciaM = 4)` → `{ polyline: string; bbox: Bbox; startLat: number; startLng: number; brutos: number; simplificados: number } | null` (null com menos de 2 pontos): simplifica cada segmento com `simplificarRota`, concatena na ordem, codifica com `encodePolyline`, bbox com `bboxDe`, início = primeiro ponto.
- Testes (`cardioSessao.test.ts`), com a fixture da T11:
  - tempos: total x movimento com pausa manual de 60 s; `pausar`/`retomar` idempotentes; `retomar` incrementa o segmento; leituras em pausa manual não entram em `gravar`;
  - corrida simulada (3,05 m/s, paradas de 45 s em 1065 m e 3536 m): com auto-pausa **desligada** movimento = total e nenhum evento; **ligada** o movimento fica entre 50 s e 90 s menor que o total, há 2 eventos `autoPausou` e 2 `autoRetomou`, e a distância continua dentro de ±3% de 5078 m;
  - `congelarParaRecuperacao` usa `ultimoVivoEm`; `finalizar` congela; `finalizarRota` da corrida simulada decodifica de volta com início igual ao primeiro ponto e bbox contendo todos os pontos;
  - `JSON.parse(JSON.stringify(sessao))` equivale ao original e continua processando lotes.
**Verificar:** `npx vitest run src/lib/cardioSessao.test.ts src/lib/polyline.test.ts`, `npx tsc --noEmit`, `npx eslint src/lib/cardioSessao.ts src/lib/cardioSessao.test.ts src/lib/polyline.ts src/lib/polyline.test.ts`.
**Notas:**
- Tudo recebe `agora` por parâmetro (nada de `Date.now()` escondido). Nada de `react-native`/`expo-*`.
- A sessão vai inteira para o SQLite a cada lote (T16): sem campos que crescem sem limite (a janela fica em ~10 s; o trajeto da T11 já limita o histórico).
- Não mude o comportamento das funções existentes de `polyline.ts` (usadas pela mini-rota da Fase 1).
- Auto-pausa é opcional: com `autoPausaLigada = false` nenhuma regra de velocidade pausa a sessão.

---

### T14 — Rascunho local (SQLite) e fila de envio offline
**Onda:** 6 · **Visual:** não · **Depende de:** T10, T11, T12 · **Status:** finalizado — conferência visual no Simulador no fim da fase
**O quê:** Guardar a atividade em andamento num banco SQLite do aparelho (rascunho + pontos, escrita em lote numa transação), enviar o cárdio GPS pela RPC com uma função que, sem rede, deixa o rascunho na fila, e uma fila que re-tenta ao abrir o app e ao voltar ao primeiro plano, sem duplicar (mesmo `client_id`).
**Arquivos:** `src/services/cardioDraft.ts`, `src/lib/cardioFila.ts`, `src/lib/cardioFila.test.ts`, `src/hooks/useCardioEnvio.ts`, `src/services/cardio.ts`, `src/hooks/useCardio.ts`, `src/lib/queryKeys.ts`, `app/(tabs)/_layout.tsx`
**Da spec:**
- CA-12: "Pontos vão para um rascunho local (SQLite). QUANDO o app é fechado ou morto no meio, ENTÃO ao reabrir oferece continuar, salvar ou descartar."
- CA-15: "Salvar usa a mesma RPC idempotente (`source = 'gps'`); sem rede, fica na fila e envia depois."
- CA-14: "Pontos brutos e imagem de mapa **não** vão ao banco."
- Pesquisa "6.1 Durante a atividade (no aparelho)" (schema `cardio_draft` e `cardio_draft_points`, `pending_upload`, re-tentativa, idempotência).
**Ler antes:**
- `.specs/research/cardio-gps.md` seção 6.1.
- API do `expo-sqlite` 16 instalada pela T10: `node_modules/expo-sqlite/build/SQLiteDatabase.d.ts` (`openDatabaseAsync`, `execAsync`, `runAsync`, `getAllAsync`, `getFirstAsync`, `withExclusiveTransactionAsync`/`withTransactionAsync`).
- `src/services/activeWorkout.ts` (padrão de persistência local best-effort com parse defensivo).
- `src/services/cardio.ts` (`logCardioActivity(payload: PayloadCardioManual)`; linha 21 `if (error) throw error;` lança o `PostgrestError` do supabase-js, que é um **objeto simples**, não `Error`) e `src/hooks/useCardio.ts` linhas 52-66 (`useInvalidarCardio` privado: invalida `cardioLast`, `cardioList`, `todaySessions(user.id, todayKey())`, `weeklyActivity(user.id, todayKey())`).
- `src/lib/queryClient.ts` (instância única `queryClient`, importável fora de React: é o que a função de módulo da fila usa para invalidar).
- `src/lib/cardioActivity.ts` (T12: `PayloadCardio`, `PayloadCardioGps`) e `src/lib/cardioGps.ts` (T11: `PontoGps`).
- `src/lib/friendlyError.ts` linhas 148-158 (marcadores de erro de rede: `network request failed`, `fetch failed`, `failed to fetch`) e linha 211 (`friendlyMessage(err)`: é com ela que se monta o texto guardado em `ultimo_erro`; nunca use `err.message`). A T12 (onda 5) já fez o `parseError` ler `.message` de objetos simples.
- `src/hooks/useActiveWorkoutHeartbeat.ts` (padrão de `AppState.addEventListener('change', ...)` com limpeza) e `app/(tabs)/_layout.tsx` (onde os hooks globais do usuário logado são chamados: `useActiveWorkoutHeartbeat()`).
- `src/lib/queryKeys.ts` (chaves `cardio*`).
**Pronto quando:**
- `src/services/cardioDraft.ts` (banco `cardio.db`, aberto uma vez por processo com promessa memorizada, `PRAGMA journal_mode = WAL`, `create table if not exists`):
  - `cardio_draft(id text primary key, user_id text not null, client_id text not null, activity_type text not null, status text not null check (status in ('aberto','finalizado','pendente_envio')), started_at integer not null, state_json text not null, payload_json text, ultimo_erro text, tentativas integer not null default 0, created_at integer not null, updated_at integer not null)`;
  - `cardio_draft_points(draft_id text not null, seq integer not null, ts integer not null, lat real not null, lng real not null, alt real, acc real not null, speed real, segment integer not null, primary key (draft_id, seq))`.
  - Funções: `criarRascunho({ id, userId, clientId, tipo, startedAt, estado })`, `anexarPontos(draftId, pontos: PontoGps[])` (uma transação, `seq` continuando do maior), `salvarEstado(draftId, estado: unknown)`, `lerRascunhoAtual(userId?: string)` → o mais recente com status `aberto` ou `finalizado` (sem `userId`: de qualquer usuário, para a task em segundo plano) com `estado` já parseado (`unknown`), `lerPontos(draftId): Promise<PontoGps[]>` (ordem de `seq`), `marcarFinalizado(draftId, estado, ultimoErro?: string | null)`, `marcarPendenteEnvio(draftId, payload)`, `listarPendentes(userId)`, `registrarFalha(draftId, erro)` (tentativas + 1), `apagarRascunho(draftId)` (rascunho e pontos), `contarPendentes(userId)`.
- `src/lib/cardioFila.ts` (puro): `ehErroDeRede(err: unknown): boolean`.
  - **Formato real do erro de rede:** o supabase-js (postgrest-js 2.103) **não lança `Error`** em falha de rede; devolve o objeto simples `{ message: 'TypeError: Network request failed', details: '...', hint: '', code: '' }`, e o `logCardioActivity` faz `throw error` dele. Portanto **não** use o padrão `err instanceof Error ? err.message : String(err)` (daria `'[object Object]'`, o envio nunca iria para a fila e o CA-15 offline quebraria).
  - Leitura da mensagem: `Error` → `err.message`; objeto não nulo com `message` string → essa `message`; string → ela mesma; resto → `''`.
  - `code`: se o objeto tem `code` string **não vazia** (código do Postgres/PostgREST, ex.: `'22023'`, `'PGRST202'`) → `false`. `code` ausente ou `''` = "sem código do Postgres" e não decide nada.
  - Mensagem contendo `cardio_` → `false`. Senão `true` se a mensagem (minúsculas) contém `network request failed`, `fetch failed`, `failed to fetch`, `network error`, `timeout`, `timed out` ou `aborted`.
  - Testes com cada caso, incluindo **exatamente** `{ message: 'TypeError: Network request failed', details: 'TypeError: Network request failed', hint: '', code: '' }` → `true`; `{ message: 'cardio_rota_invalida', details: null, hint: null, code: '22023' }` → `false`; `{ message: 'Network request failed', code: 'PGRST301' }` → `false`; `new Error('Network request failed')` → `true`; `new TypeError('Failed to fetch')` → `true`; `'timeout'` → `true`; `null`, `undefined`, `{}` → `false`.
- `src/services/cardio.ts` e `src/hooks/useCardio.ts`: `logCardioActivity` e `useLogCardio` aceitam `PayloadCardio` (manual ou GPS). O corpo do `useInvalidarCardio` vira a função de módulo exportada `invalidarCardio(qc: QueryClient, userId: string)` (mesmas 4 chaves), e `useInvalidarCardio` (também exportado) passa a chamá-la. O lançamento manual da Fase 1 continua compilando sem mudança.
- `src/lib/queryKeys.ts`: `cardioPendentes(userId)`.
- `src/hooks/useCardioEnvio.ts`:
  - `processarFilaCardio(userId: string): Promise<void>` — **função de módulo exportada** (não hook), com a trava em nível de módulo: `let emAndamento: Promise<void> | null`; chamada enquanto outra roda devolve a mesma promessa (nunca dois laços ao mesmo tempo, não importa quantos chamadores). Envia `listarPendentes(userId)` do mais antigo ao mais novo; sucesso → `apagarRascunho` + `invalidarCardio(queryClient, userId)` + invalida `cardioPendentes(userId)`; erro de rede (`ehErroDeRede`) → `registrarFalha` e para o laço; outro erro → `marcarFinalizado(draftId, estado, friendlyMessage(err))` e segue para o próximo. Nunca lança (falha inesperada vai para o console). Usa o `queryClient` de `src/lib/queryClient.ts`.
  - `useEnviarCardioGps()` → `{ enviar(draftId, payload: PayloadCardioGps): Promise<'enviado' | 'enfileirado'>; enviando: boolean }`: chama a RPC; sucesso → `apagarRascunho`, invalida cárdio, sessões e pendentes → `'enviado'`; erro de rede (`ehErroDeRede`) → `marcarPendenteEnvio` → `'enfileirado'`; outro erro → relança (o rascunho fica `finalizado` para a pessoa corrigir ou descartar).
  - `useCardioFila(): void` — montado **só** no `app/(tabs)/_layout.tsx`: com usuário logado chama `processarFilaCardio(user.id)` ao montar e quando o `AppState` volta a `active` (com limpeza do listener). Não expõe nada: quem quiser "tentar agora" (T20) chama `processarFilaCardio(userId)` direto, nunca o hook.
  - `useCardioPendentes()` → contagem (React Query na chave `cardioPendentes`).
- `app/(tabs)/_layout.tsx`: chama `useCardioFila()` junto de `useActiveWorkoutHeartbeat()` (só isso muda no arquivo).
- Nenhum texto de erro guardado em `ultimo_erro` é montado com `err.message`: sempre `friendlyMessage(err)`.
- `npx tsc --noEmit` limpo.
**Verificar:** `npx vitest run src/lib/cardioFila.test.ts`, `npx tsc --noEmit`, `npx eslint src/services/cardioDraft.ts src/lib/cardioFila.ts src/lib/cardioFila.test.ts src/hooks/useCardioEnvio.ts src/services/cardio.ts src/hooks/useCardio.ts src/lib/queryKeys.ts "app/(tabs)/_layout.tsx"`, `npx vitest run` verde. O SQLite só roda no aparelho: o teste de verdade é do chat principal (T19/T20 no Simulador, com o modo avião do Mac ligado para forçar a fila).
**Notas:**
- O estado da sessão é opaco aqui (`unknown`, JSON): quem valida é o store (T16). Não importe `cardioSessao.ts` (T13 roda em paralelo).
- `user_id` no rascunho evita que a fila envie a atividade de outra conta depois de trocar de usuário (a RPC usa `auth.uid()`): a fila só envia os do usuário logado.
- Sem NetInfo (não foi pedido e é módulo nativo): a re-tentativa é ao abrir o app, ao voltar ao primeiro plano e pelo "Tentar agora" da T20 (que chama `processarFilaCardio`).
- Por que a trava é de módulo: se ficasse num `useRef` do hook, uma segunda instância do hook rodaria o laço junto e o `registrarFalha` contaria tentativas em dobro.
- A task de localização (T16) chama estas funções em segundo plano: nada de hook ou React no `cardioDraft.ts`.

---

### T15 — Componentes de mapa (rota e ao vivo) e detalhe do cárdio com mapa
**Onda:** 6 · **Visual:** não · **Depende de:** T10 · **Status:** finalizado — conferência visual no Simulador no fim da fase
**O quê:** Dois componentes com `react-native-maps` no tema escuro do app: o mapa de uma rota pronta (enquadrada, com início e fim) para o resumo e o detalhe, e o mapa ao vivo (segue a pessoa, desenha a linha por segmento, mostra a precisão enquanto procura GPS, botão de recentrar). O detalhe do cárdio (dono e professor) passa a mostrar a rota no mapa e o tempo em movimento.
**Arquivos:** `src/components/cardio/MapaRota.tsx`, `src/components/cardio/MapaAoVivo.tsx`, `src/components/cardio/mapaEstilo.ts`, `src/components/cardio/CardioDetailView.tsx`
**Da spec:**
- CA-13: "Mapa com a posição e a linha percorrida, seguindo a pessoa."
- CA-15: "Resumo com mapa da rota, números e parciais".
- CA-04: "Tocar num cárdio abre o detalhe (números, splits e mapa quando houver)".
- CA-05: "o histórico mostra os cárdios do aluno (números e, quando houver, a rota no mapa)".
- Pesquisa "3.1 Opções" (Apple Maps no iOS sem chave, Google no Android), "3.4 Desenho em tempo real" (polyline com throttle, seguir com recentrar, `fitToCoordinates` no resumo, `userInterfaceStyle="dark"` no iOS e `customMapStyle` no Android).
**Ler antes:**
- `.specs/research/cardio-gps.md` seções 3.1, 3.2 e 3.4.
- Tipos do `react-native-maps` instalado pela T10: `node_modules/react-native-maps/lib/MapView.d.ts` (`userInterfaceStyle`, `customMapStyle`, `scrollEnabled`, `zoomEnabled`, `onMapReady`, `onPanDrag`, `fitToCoordinates`, `animateCamera`), `Polyline`, `Marker` (`tracksViewChanges`), `Circle`.
- `src/components/cardio/CardioDetailView.tsx` (seção "Rota" com `MiniRota` grande, grade `Numero`, `Secao`; fallback de ritmo por `elapsed_s`) e `src/components/cardio/MiniRota.tsx` (decodificação defensiva com `try/catch`).
- `src/lib/polyline.ts` (`decodePolyline`, `Ponto`) e `src/lib/theme.ts` (`colors.accent` `#39FF14`, `colors.info` `#38BDF8`, `colors.bg`, `colors.surfaceMuted`, `colors.border`).
- Visual: `.specs/features/2026-12-19-cardio/assets/cardio-poc-celular.html`, telas "Ao vivo" e "Resumo" (linha verde com halo `rgba(57,255,20,.25)`, início branco com borda verde, ponto atual verde, círculo azul de precisão enquanto procura).
**Pronto quando:**
- `mapaEstilo.ts`: estilo escuro do Google Maps (JSON `customMapStyle`) em tons de `colors.bg`/`surface`, com ruas discretas e rótulos legíveis.
- `MapaRota`: props `{ polyline?: string | null; segmentos?: Ponto[][]; altura?: number (padrão 220); interativo?: boolean (padrão false: sem scroll/zoom, para não roubar o scroll da tela); testID?: string }`. Decodifica a polyline (falha → não renderiza mapa), desenha halo + linha verde (largura ~9 e ~4), marcador de início (branco com borda verde) e fim (verde), enquadra com `fitToCoordinates` (padding ~40) no `onMapReady`; cantos arredondados (`overflow: hidden`); tema escuro (`userInterfaceStyle="dark"` no iOS, `customMapStyle` no Android). Sem pontos → `null`.
- `MapaAoVivo`: props `{ posicao: { lat: number; lng: number; acc: number | null } | null; segmentos: Ponto[][]; aguardando?: boolean; altura?: number; testID?: string }`. Uma `Polyline` por segmento (pausa não liga a linha); marcador próprio (verde gravando; azul com `Circle` de raio = precisão enquanto `aguardando`); segue a posição com `animateCamera` (no máximo a cada ~2 s); arrastar o mapa (`onPanDrag`) desliga o seguir e mostra o botão "Recentrar" (ícone `LocateFixed` do lucide, `testID="mapa-recentrar"`), que volta a seguir. Sem posição ainda → mapa centrado no último ponto da rota ou num zoom amplo, sem quebrar.
- `CardioDetailView`: a seção "Rota" usa `MapaRota` (não interativo) no lugar da `MiniRota` grande; quando `source === 'gps'` e `moving_s` existe e é menor que `elapsed_s`, a grade mostra também "Em movimento" (`formatTempo(moving_s)`); o ritmo de fallback usa `moving_s` quando existir. O resto (cards, professor sem excluir) não muda.
- Nenhum componente chama Supabase, store ou hooks de dados (só props).
**Verificar:** `npx tsc --noEmit`, `npx eslint src/components/cardio/MapaRota.tsx src/components/cardio/MapaAoVivo.tsx src/components/cardio/mapaEstilo.ts src/components/cardio/CardioDetailView.tsx`, `npx vitest run` verde. Tela conferida pelo chat principal no Simulador iOS depois das T18/T19 (mapa ao vivo e resumo) e no detalhe de um cárdio GPS salvo (dono e professor), comparando com `assets/cardio-poc-celular.html`.
**Notas:**
- Não use mapa em listas (card do último cárdio, histórico): lá continua a `MiniRota` em SVG (barata).
- `react-native-maps 1.20.1` roda no Fabric por interop: se `Marker` com filho customizado der problema, use `Circle` para os pontos (anote no commit).
- O Android só mostra o mapa com a chave (`GOOGLE_MAPS_ANDROID_KEY`, pendência do dev); no iOS é Apple Maps sem chave.
- Não aplique `followsUserLocation`/`showsUserLocation` (o primeiro é só iOS e briga com o seguir manual; o ponto é desenhado por nós).

---

### T16 — Motor de gravação: task de localização, rastreio em segundo plano e store do cárdio GPS
**Onda:** 7 · **Visual:** não · **Depende de:** T10, T11, T13, T14 · **Status:** finalizado — conferência no Simulador fica para o chat principal
**O quê:** A peça que grava de verdade: a task do `TaskManager` (definida no escopo de módulo e importada no layout raiz) recebe os lotes de localização mesmo com a tela bloqueada e os entrega ao store; o serviço de rastreio liga e desliga o `startLocationUpdatesAsync` com as opções certas (foreground service no Android, `pausesUpdatesAutomatically: false` no iOS); o store zustand mantém a sessão viva, grava pontos e estado no SQLite a cada lote e expõe as ações para as telas.
**Arquivos:** `src/services/cardioTracking.ts`, `src/tasks/cardioLocationTask.ts`, `src/stores/useCardioGpsStore.ts`, `app/_layout.tsx`
**Da spec:**
- CA-12: "Continua gravando com a tela bloqueada e o app em segundo plano (notificação persistente no Android). Pontos vão para um rascunho local (SQLite)."
- CA-13: "Pausar/retomar; **parar com toque longo**; botão para ligar/desligar a auto-pausa (padrão desligada)."
- CA-14: "Pontos brutos e imagem de mapa **não** vão ao banco."
- CA-12: "QUANDO o app é fechado ou morto no meio, ENTÃO ao reabrir oferece continuar, salvar ou descartar." (a decisão e o modal são da T20; aqui o store não pode seguir gravando um rascunho de uma execução anterior)
- Pesquisa "2.2 Foreground x background", "2.3" (armadilha do iOS `pausesUpdatesAutomatically`), "2.4" (chamada `startLocationUpdatesAsync` pronta), "2.5", "6.1" (task só filtra, anexa e avisa o store; cold start com `hasStartedLocationUpdatesAsync`) e "8" (`TaskManager.defineTask` importado no entry antes do expo-router montar).
**Ler antes:**
- `.specs/research/cardio-gps.md` seções 2.2 a 2.6, 6.1 e 8.
- `src/stores/useActiveWorkoutStore.ts` (padrão de store zustand com ações que persistem a cada mudança, `void` em promessas best-effort).
- `src/lib/cardioSessao.ts` (T13: `LeituraGps`, `SessaoGps`, `iniciarSessao`, `pausar`, `retomar`, `alternarAutoPausa`, `processarLote`, `finalizar`, `congelarParaRecuperacao`) e `src/lib/cardioGps.ts` (T11: `PontoGps`, `segmentosParaDesenho`); `simplificarRota` em `src/lib/polyline.ts`.
- `src/services/cardioDraft.ts` (T14: `criarRascunho`, `anexarPontos`, `salvarEstado`, `lerRascunhoAtual(userId?)`, `lerPontos`, `marcarFinalizado`, `apagarRascunho`).
- `src/lib/cardioActivity.ts` (`novoUuidV4`, `rotuloModalidade`) e `src/lib/idLocal.ts`.
- `app/_layout.tsx` (imports no topo, `MODAL_OPTIONS`, lista de `<Stack.Screen>`).
- API instalada: `node_modules/expo-location/build/Location.d.ts` (`startLocationUpdatesAsync`, `stopLocationUpdatesAsync`, `hasStartedLocationUpdatesAsync`, `watchPositionAsync`, `Accuracy.BestForNavigation`, `ActivityType.Fitness`, `LocationObject`) e `node_modules/expo-task-manager/build/TaskManager.d.ts` (`defineTask`, `isTaskDefined`).
**Pronto quando:**
- `src/services/cardioTracking.ts`:
  - `CARDIO_TASK = 'cardio-location'`.
  - `iniciarRastreio(tipo)` → `Location.startLocationUpdatesAsync(CARDIO_TASK, { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 2000, distanceInterval: 5, activityType: Location.ActivityType.Fitness, pausesUpdatesAutomatically: false, showsBackgroundLocationIndicator: true, foregroundService: { notificationTitle: '<Rótulo> em andamento', notificationBody: 'Registrando seu trajeto. Toque para voltar.', notificationColor: colors.accent, killServiceOnDestroy: false } })`.
  - `pararRastreio()` (só para se `hasStartedLocationUpdatesAsync` for true; nunca lança), `rastreioAtivo(): Promise<boolean>` (falha → false), `observarPosicao(cb: (l: LeituraGps) => void): Promise<{ remove(): void }>` com `watchPositionAsync({ accuracy: BestForNavigation, timeInterval: 1000, distanceInterval: 0 })` (só para o "aguardando GPS", em primeiro plano), e `deLocationObject(loc): LeituraGps` (`ts = loc.timestamp`, `acc = coords.accuracy ?? 999`, `alt = coords.altitude ?? null`, `speed` só se ≥ 0).
- `src/tasks/cardioLocationTask.ts`: `TaskManager.defineTask(CARDIO_TASK, ...)` no escopo de módulo; com erro, só registra (Sentry/console) e sai; com `data.locations`, converte com `deLocationObject` e chama `useCardioGpsStore.getState().receberLote(leituras)`; nunca lança.
- `src/stores/useCardioGpsStore.ts` (zustand), API que as T17 a T20 usam:
  - estado: `fase: 'ocioso' | 'gravando' | 'pausado' | 'finalizado' | 'recuperacao'` (`recuperacao` = rascunho aberto de uma execução anterior do app, já congelado, rastreio parado, esperando a pessoa escolher na T20), `tipo`, `draftId`, `clientId`, `userId`, `sessao: SessaoGps | null`, `ultimoErro: string | null` (o `ultimo_erro` do rascunho, para o modal da T20), `rotaDesenho: Ponto[][]` (por segmento, atualizada no máximo a cada ~3 s; segmento com mais de 500 pontos é simplificado com `simplificarRota(…, 2)`), `ultimaLeitura: LeituraGps | null`, `ultimoEvento: { tipo: 'autoPausou' | 'autoRetomou'; em: number } | null`;
  - `iniciar({ tipo, autoPausa, userId })`: cria `draftId`/`clientId` (`novoUuidV4`), `criarRascunho`, `iniciarSessao`, `iniciarRastreio`; se o rastreio falhar, apaga o rascunho, volta a `ocioso` e relança (a tela mostra o erro);
  - `pausar()`, `retomar()`, `alternarAutoPausa(ligada)`: atualizam a sessão e chamam `salvarEstado`;
  - `parar()`: `finalizar`, `pararRastreio`, `marcarFinalizado` → `fase = 'finalizado'`;
  - `descartar()`: `pararRastreio`, `apagarRascunho`, zera tudo;
  - `receberLote(leituras)` (serializa lotes concorrentes com promessa encadeada):
    - só processa quando a fase é `gravando` ou `pausado` **e** a sessão foi criada ou retomada por `iniciar`/`continuarAposQueda` **nesta execução** do processo: `processarLote` → `anexarPontos(gravar)` + `salvarEstado(sessao)` → atualiza `ultimaLeitura`, `rotaDesenho`, `ultimoEvento`;
    - fase `recuperacao` → `pararRastreio()` e ignora as leituras;
    - **sem sessão em memória (processo novo)** → `hidratar()` (sem `userId`, a task pode rodar sem UI); resultado `'recuperacao'`, `'finalizado'` ou `'nenhum'` → `pararRastreio()` e **descarta o lote** (não chama `processarLote`; o `ultimoVivoEm` salvo continua sendo o de antes da queda). Motivo: o `expo-task-manager` registra a task de novo quando o processo volta (inclusive ao reabrir o app) e as atualizações de localização religam sozinhas; se o lote fosse processado, o tempo com o app morto entraria como movimento e o primeiro ponto depois do buraco somaria uma reta no mesmo segmento, e o modal "Continuar / Finalizar e salvar / Descartar" da T20 nunca apareceria;
  - `hidratar(userId?)` → `'nenhum' | 'recuperacao' | 'finalizado'`: se a memória já tem uma sessão desta execução não relê nada: fase `finalizado` → devolve `'finalizado'`; fase `gravando`/`pausado` → devolve `'nenhum'` sem mexer em nada (quem chama confere `fase` antes; sessão viva desta execução não se hidrata). Senão lê `lerRascunhoAtual(userId)`, valida o estado (forma mínima de `SessaoGps`; inválido → trata como nenhum), recompõe `rotaDesenho` com `lerPontos` + `segmentosParaDesenho` e guarda `ultimoErro`; status `finalizado` → fase `finalizado`; status `aberto` → aplica `congelarParaRecuperacao(sessao)` (acumula movimento só até `ultimoVivoEm` e fica em pausa manual; idempotente), `salvarEstado` e fase **`recuperacao`** (nunca `gravando`/`pausado`). Já em `recuperacao` com o mesmo rascunho → devolve `'recuperacao'` sem reler;
  - `continuarAposQueda()` (só a partir de `recuperacao`; senão não faz nada): `iniciarRastreio(tipo)` (a pessoa tocou "Continuar", app em primeiro plano), fase `pausado` (segmento novo na retomada, pelo `retomar` da T13), `salvarEstado`; marca a sessão como "desta execução". Se o rastreio falhar, fica em `recuperacao` e relança;
  - `finalizarAposQueda()` (a partir de `recuperacao`): `finalizar(s, s.ultimoVivoEm)` + `marcarFinalizado`, fase `finalizado`, sem ligar rastreio;
  - `lerPontosDoRascunho(): Promise<PontoGps[]>` e `limpar()` (zera a memória sem tocar no SQLite; usado depois do envio);
  - seletor exportado `gpsEmAndamento(s) = s.fase === 'gravando' || s.fase === 'pausado'` (`recuperacao` **não** conta: quem decide é o modal da T20);
  - `iniciar(...)` com fase `recuperacao` não cria outro rascunho: lança `Error('cardio_recuperacao_pendente')` (o modal da T20 está na frente; é só defesa).
- `app/_layout.tsx`: `import '@/tasks/cardioLocationTask';` logo após os imports de polyfill, no topo (antes do `Stack` montar), e `<Stack.Screen name="cardio/ativo" options={{ gestureEnabled: false }} />` e `<Stack.Screen name="cardio/resumo" options={{ gestureEnabled: false }} />` (as telas chegam na onda 8; até lá o expo-router só avisa no console).
- `npx tsc --noEmit` limpo.
**Verificar:** `npx tsc --noEmit`, `npx eslint src/services/cardioTracking.ts src/tasks/cardioLocationTask.ts src/stores/useCardioGpsStore.ts app/_layout.tsx`, `npx vitest run` verde. O teste com GPS real (tela bloqueada, notificação no Android, indicador azul no iPhone) é do chat principal no Simulador/aparelho depois da T18.
**Notas:**
- **Rastreio só inicia com o app em primeiro plano** (`iniciar` e `continuarAposQueda` só são chamados pela UI com `AppState` em `active`: toque na tela ou o `retomar_direto` da T20, que confere o primeiro plano). Nunca chame `iniciarRastreio` dentro da task ou do `receberLote`.
- Sempre `pausesUpdatesAutomatically: false` (com true o iOS pausa no semáforo e, com permissão "Ao usar", não retoma em segundo plano). `activityType: Fitness`.
- Na pausa manual e na auto-pausa o rastreio **continua ligado** (mantém o foreground service e alimenta a detecção de retomada); só os pontos não entram no trajeto.
- A task roda no mesmo runtime JS quando o app está vivo em segundo plano. Se o processo morrer, o `expo-task-manager` registra a task de novo quando o processo volta e o `expo-location` religa as atualizações sozinho (`hasStartedLocationUpdatesAsync` dá `true` depois do kill): por isso "rastreio ativo" **não** prova que a gravação continuou, e o `receberLote` num processo novo congela e para em vez de gravar. A decisão de continuar, salvar ou descartar é da T20.
- Para distinguir "sessão desta execução" de "sessão hidratada", guarde no store um campo interno (ex.: `origem: 'execucao' | 'rascunho'`), sem persistir no SQLite.
- Não toque em `useActiveWorkoutStore` nem em `useStartWorkoutFlow` (conflito com musculação é a T17).
- Sem teto automático de duração nesta fase; a RPC recusa mais de 24 h (`cardio_duracao_invalida`).

---

### T17 — Entrada do GPS: folha "Iniciar cárdio", tela de permissão e conflito com musculação
**Onda:** 8 · **Visual:** não · **Depende de:** T16 · **Status:** finalizado
**O quê:** Ligar o modo GPS na folha "Iniciar cárdio" (corrida, caminhada e bike), decidir o que acontece ao tocar (já há cárdio GPS → volta para ele; treino de musculação ativo → avisa e não inicia; sem permissão → tela que explica antes do pedido do sistema; negou → "Lançar manualmente" ou "Abrir Ajustes") e, no sentido contrário, impedir iniciar musculação com um cárdio GPS em andamento.
**Arquivos:** `src/components/cardio/StartCardioSheet.tsx`, `app/(tabs)/treino.tsx`, `src/lib/cardioInicio.ts`, `src/lib/cardioInicio.test.ts`, `src/services/cardioPermissao.ts`, `src/hooks/useIniciarCardioGps.ts`, `app/cardio/permissao.tsx`, `src/hooks/useStartWorkoutFlow.ts`
**Da spec:**
- CA-10: "Antes do pedido do sistema, uma tela explica por que precisa da localização e que ela só é usada durante a atividade." "Pede só "durante o uso". Negou → oferece "Lançar manualmente" e "Abrir ajustes"."
- CA-16: "QUANDO há treino de musculação ativo, ENTÃO "Iniciar cárdio" com GPS avisa e não inicia (e vice-versa)."
- CA-01: "o modo: **GPS** (só corrida, caminhada e bike) ou **Lançar manualmente**." (na Fase 1 o GPS ficou "em breve"; agora funciona)
- Decisões: "Não dá para rastrear cárdio com um treino de musculação aberto (e vice-versa)." "Localização só "durante o uso" (nunca "sempre")".
- Textos do POC (tela "Permissão"): título "<Modalidade> com GPS"; "Precisamos da sua localização durante a atividade"; itens "Só enquanto você registra" — "Começa quando você toca em Iniciar e para quando toca em Parar."; "Funciona com a tela bloqueada" — "Uma notificação fica fixa enquanto o trajeto é gravado."; "Sua rota é sua" — "Não aparece para outras pessoas. Seu professor vê os números e o trajeto."; botão "Continuar"; rodapé "Pedimos só "durante o uso do app". Nunca "sempre"." Negado: "Sem localização não dá para medir o trajeto"; "Você pode liberar nos Ajustes do aparelho ou lançar a atividade à mão com tempo e distância."; botões "Abrir Ajustes" e "Lançar manualmente".
**Ler antes:**
- `src/components/cardio/StartCardioSheet.tsx` inteiro (opção GPS hoje com `selo="em breve"` e `desabilitada`; textos `gpsTexto` por `mod.gps`; componente `Opcao`).
- `app/(tabs)/treino.tsx` linhas 51-110 (`openCardio`, `cardioOpen`) e 325-332 (`<StartCardioSheet onManual=...>` com `router.push('/cardio/manual?tipo=...')`).
- `src/hooks/useStartWorkoutFlow.ts` (padrão de `Alert.alert` com "Cancelar" e ação, `startAction`) e `src/hooks/useActiveWorkout.ts` (`active` = treino de musculação ativo).
- `src/stores/useCardioGpsStore.ts` (T16: `fase`, seletor `gpsEmAndamento`).
- `app/cardio/manual.tsx` (cabeçalho de tela empilhada, `Screen`, `Button`, `useLocalSearchParams<{ tipo?: string }>` com fallback para `corrida`).
- `src/lib/cardioActivity.ts` (`modalidade(tipo).gps`, `rotuloModalidade`).
- API: `node_modules/expo-location/build/Location.d.ts` (`getForegroundPermissionsAsync`, `requestForegroundPermissionsAsync`, `LocationPermissionResponse` com `canAskAgain`, `android.accuracy` `'fine' | 'coarse'`, `ios.accuracy` `'full' | 'reduced'`).
- Visual: `.specs/features/2026-12-19-cardio/assets/cardio-poc-celular.html`, telas "Iniciar cárdio" e "Permissão" (ícone de pino, cartão com 3 itens, estado negado com ícone de alerta amarelo `colors.warn`).
**Pronto quando:**
- `src/lib/cardioInicio.ts` (puro): `decidirInicioGps({ gpsAtivo, musculacaoAtiva, permissao: 'concedida' | 'nao_perguntada' | 'negada' })` → `'abrir_gps_ativo' | 'bloquear_musculacao' | 'iniciar' | 'explicar_permissao' | 'permissao_negada'` (nessa prioridade) e `decidirInicioMusculacao({ gpsAtivo })` → `'bloquear_gps' | 'seguir'`. Testes de todas as combinações.
- `src/services/cardioPermissao.ts`: `statusPermissaoLocalizacao()` e `pedirPermissaoLocalizacao()` → `{ estado: 'concedida' | 'nao_perguntada' | 'negada'; precisa: boolean }` (`precisa`: Android `android.accuracy === 'fine'`, iOS `ios.accuracy === 'full'`; `undetermined` ou `canAskAgain` → `nao_perguntada`); `abrirAjustes()` → `Linking.openSettings()`. Nunca `requestBackgroundPermissionsAsync`.
- `StartCardioSheet`: nova prop `onGps(tipo)`; a opção "Iniciar com GPS" (`testID="cardio-iniciar-gps"`) fica habilitada, sem selo, nas modalidades com GPS e chama `onGps`; nas demais continua desabilitada com "Em ambiente fechado o GPS não mede. Lance manualmente.".
- `useIniciarCardioGps()` → `iniciar(tipo)`: aplica `decidirInicioGps` com o store do GPS, `useActiveWorkout().active` e `statusPermissaoLocalizacao()`:
  - `abrir_gps_ativo` → `router.push('/cardio/ativo')`;
  - `bloquear_musculacao` → `Alert.alert('Treino em andamento', 'Finalize ou descarte o treino de musculação antes de iniciar um cárdio com GPS.', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Ver treino', onPress: → '/treino-ativo' }])`;
  - `iniciar` → `router.push('/cardio/ativo?tipo=<chave>')`;
  - `explicar_permissao` e `permissao_negada` → `router.push('/cardio/permissao?tipo=<chave>')`.
- `app/(tabs)/treino.tsx`: a folha recebe `onGps={(tipo) => { setCardioOpen(false); iniciarGps(tipo); }}`. Nada mais muda neste arquivo.
- `app/cardio/permissao.tsx`: tela empilhada com os textos do POC acima (o item da tela bloqueada no iOS pode dizer "O iPhone mostra o indicador de localização enquanto o trajeto é gravado."); "Continuar" (`testID="cardio-permissao-continuar"`) chama `pedirPermissaoLocalizacao()`: concedida → se `precisa` for false avisa ("Localização precisa desligada" / "Sem a localização precisa, a distância e o ritmo podem ficar imprecisos. Você pode ligar nos Ajustes.") e segue; segue = `router.replace('/cardio/ativo?tipo=<chave>')`; negada → estado negado. Abre direto no estado negado se a permissão já estiver negada sem poder perguntar. Negado: "Abrir Ajustes" (`testID="cardio-permissao-ajustes"`) e "Lançar manualmente" (`testID="cardio-permissao-manual"`, vai para `/cardio/manual?tipo=<chave>` saindo desta tela). Ao voltar ao app (`AppState` → `active`) reconfere a permissão; concedida → segue para `/cardio/ativo`.
- `src/hooks/useStartWorkoutFlow.ts`: antes de iniciar musculação, se `gpsEmAndamento` → `Alert.alert('Cárdio em andamento', 'Finalize o cárdio com GPS antes de iniciar um treino de musculação.', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Ver cárdio', onPress: → '/cardio/ativo' }])` e não inicia (vale também para o "Iniciar <outro>" do alerta de treino em andamento).
- `npx tsc --noEmit` limpo.
**Verificar:** `npx vitest run src/lib/cardioInicio.test.ts`, `npx tsc --noEmit`, `npx eslint src/components/cardio/StartCardioSheet.tsx "app/(tabs)/treino.tsx" src/lib/cardioInicio.ts src/lib/cardioInicio.test.ts src/services/cardioPermissao.ts src/hooks/useIniciarCardioGps.ts app/cardio/permissao.tsx src/hooks/useStartWorkoutFlow.ts`, `npx vitest run` verde. Roteiro para o chat principal no Simulador iOS (Maestro), comparando com `assets/cardio-poc-celular.html` telas "Iniciar cárdio" e "Permissão": app sem permissão (`xcrun simctl privacy booted reset location br.com.personafit`) → aba Treino → "Iniciar cárdio" → Corrida → "Iniciar com GPS" → tela "Corrida com GPS" com os 3 itens → "Continuar" → diálogo do sistema sem opção "Sempre" → "Não permitir" → "Sem localização não dá para medir o trajeto" → "Lançar manualmente" abre o formulário de corrida; Esteira mostra GPS desabilitado; com um treino de musculação ativo, "Iniciar com GPS" mostra "Treino em andamento" e não inicia.
**Notas:**
- O `requestForegroundPermissionsAsync` só é chamado no toque em "Continuar" (contexto claro; App Store 5.1.1). No iOS o diálogo mostra "Permitir uma vez" / "Permitir durante o uso do app" / "Não permitir": as duas primeiras contam como concedida.
- O lançamento manual (`/cardio/manual`) continua sem bloqueio por musculação (decisão da Fase 1).
- A tela ao vivo (`/cardio/ativo`) é da T18, na mesma onda: só navegue para ela.
- O banner "em andamento" na aba Treino é da T20 (onda 9): não o faça aqui.

---

### T18 — Tela ao vivo: aguardar GPS, gravar, pausar, auto-pausa e parar com toque longo
**Onda:** 8 · **Visual:** não · **Depende de:** T13, T15, T16 · **Status:** finalizado
**O quê:** A tela `app/cardio/ativo.tsx`: primeiro "procurando GPS" com a precisão ao vivo e "Iniciar" liberado a ≤ 20 m (ou "Começar assim mesmo"); depois mapa seguindo a pessoa com a linha percorrida, tempo em movimento e total, distância, ritmo atual e médio (km/h na bike), kcal e parciais por km, com pausar/retomar, toggle de auto-pausa (desligado por padrão) e parar segurando o botão. Sair da tela não para a gravação.
**Arquivos:** `app/cardio/ativo.tsx`, `src/components/cardio/BotaoSegurar.tsx`, `src/components/cardio/MetricasAoVivo.tsx`, `src/hooks/useAguardarGps.ts`
**Da spec:**
- CA-11: "Mostra "procurando GPS" até a precisão chegar a ≤ 20 m; dá para "começar assim mesmo"."
- CA-13: "Mapa com a posição e a linha percorrida, seguindo a pessoa." "Tempo em movimento e total, distância, ritmo atual e médio (km/h na bike), cadência (CA-21), kcal e parciais por km." "Pausar/retomar; **parar com toque longo**; botão para ligar/desligar a auto-pausa (padrão desligada)."
- CA-12: "Continua gravando com a tela bloqueada e o app em segundo plano (notificação persistente no Android)."
- CA-14: "auto-pausa (quando ligada) após ~8 s parado."
- Textos do POC (tela "Ao vivo"): subtítulos "Aguardando GPS", "Gravando trajeto", "Pausada", "Auto-pausa: parado"; selo "GPS procurando · 34 m" / "GPS pronto · 8 m" (aguardando) e "GPS 6 m" / "GPS 31 m · ponto descartado" (gravando), selo "AUTO-PAUSA"; "Procurando satélites. Fique em local aberto." / "Sinal bom. Pode começar."; botão "Iniciar"; "Iniciar libera com precisão de até 20 m."; "Tempo em movimento", "total 1:02:03"; métricas "km", "ritmo atual" / "km/h agora", "ritmo médio" / "km/h média", "≈ kcal", "km fechados"; parciais "km 1 5'31""; dicas "Pause para ver o botão Parar." e "Segure o quadrado para parar (evita toque acidental no bolso)."; soltar antes do tempo: "Segure o botão para parar".
**Ler antes:**
- `app/treino-ativo.tsx` (tela de cronômetro: tick de 1 s só para re-render, volta quando não há sessão, haptics) e `app/cardio/manual.tsx` (cabeçalho, `Screen`, `useLocalSearchParams<{ tipo?: string }>`).
- `src/stores/useCardioGpsStore.ts` (T16: `fase`, `tipo`, `sessao`, `rotaDesenho`, `ultimaLeitura`, `ultimoEvento`, `iniciar`, `pausar`, `retomar`, `alternarAutoPausa`, `parar`) e `src/services/cardioTracking.ts` (`observarPosicao`).
- `src/lib/cardioSessao.ts` (T13: `metricasAoVivo(sessao, agora, pesoKg)`), `src/lib/cardioGps.ts` (T11: `gpsPronto`, `PRECISAO_MAX_M`), `src/lib/cardioFormat.ts` (`formatTempo`, `formatRitmo`, `formatVelocidade`, `formatDistanciaKm`, `formatSplit`), `src/lib/cardioActivity.ts` (`modalidade(tipo).usaKmh`, `rotuloModalidade`).
- `src/components/cardio/MapaAoVivo.tsx` (T15: props `posicao`, `segmentos`, `aguardando`).
- `src/hooks/useProfile.ts` (`weight_kg`), `src/hooks/useAuth.ts` (`user.id`), `src/components/GlobalAlertProvider.tsx` (`showAlert`, `showError`).
- Visual: `.specs/features/2026-12-19-cardio/assets/cardio-poc-celular.html`, tela "Ao vivo" (layout: mapa em cima, tempo grande, grade 3×2, chips de parciais, botão redondo de pausar, quadrado de parar com preenchimento enquanto segura).
**Pronto quando:**
- Abertura: `fase` `gravando`/`pausado` → mostra a gravação; `finalizado` → `router.replace('/cardio/resumo')`; `recuperacao` (rascunho de uma execução anterior esperando o modal da T20) → `router.replace('/(tabs)/treino')`; `ocioso` com `tipo` GPS válido → modo aguardando; `ocioso` sem `tipo` → "Nenhuma atividade em andamento." com "Voltar".
- `useAguardarGps(ativo)`: enquanto aguardando, `observarPosicao` alimenta a última leitura; remove a inscrição ao sair do modo ou desmontar.
- Aguardando (CA-11): `MapaAoVivo` com `aguardando`, selo de precisão, texto de satélites, toggle "Auto-pausa" (`Switch`, `testID="cardio-auto-pausa"`, desligado, descrição "Pausa sozinho quando você para por alguns segundos"), "Iniciar" (`testID="cardio-gps-iniciar"`) habilitado só com `gpsPronto`, e "Começar assim mesmo" (`testID="cardio-gps-comecar-assim"`) enquanto não está pronto. Iniciar/começar: remove o observador e chama `iniciar({ tipo, autoPausa, userId })`; erro → `alert.showError(err)` e continua aguardando.
- Gravando/pausado (CA-13): cabeçalho com o rótulo e o subtítulo do estado, botão de minimizar (volta para a aba Treino sem parar; `testID="cardio-gps-minimizar"`); `MapaAoVivo` com `rotaDesenho` e `ultimaLeitura`; `MetricasAoVivo` com os números de `metricasAoVivo` (tick de 1 s), bike em km/h; chips de parciais; toggle de auto-pausa também durante a gravação.
- Controles: gravando → "Pausar" (`testID="cardio-gps-pausar"`); pausado → "Retomar" (`testID="cardio-gps-retomar"`) + `BotaoSegurar` "Parar" (`testID="cardio-gps-parar"`, ~900 ms segurando, preenchimento animado, `accessibilityLabel="Parar (segure)"`); soltar antes mostra "Segure o botão para parar". Concluir → `parar()` → haptic → `router.replace('/cardio/resumo')`.
- `ultimoEvento` novo → haptic leve e aviso curto ("Auto-pausa" / "Retomado").
- `npx tsc --noEmit` limpo.
**Verificar:** `npx tsc --noEmit`, `npx eslint app/cardio/ativo.tsx src/components/cardio/BotaoSegurar.tsx src/components/cardio/MetricasAoVivo.tsx src/hooks/useAguardarGps.ts`, `npx vitest run` verde. Roteiro para o chat principal no Simulador iOS (Maestro, dev client novo), comparando com `assets/cardio-poc-celular.html` tela "Ao vivo": permissão concedida → "Iniciar cárdio" → Corrida → "Iniciar com GPS" → "GPS procurando"/"GPS pronto" → Features → Location → City Run → "Iniciar" → tempo andando e km subindo, linha no mapa → bloquear a tela 1 min e voltar: distância continuou → "Pausar" → aparece "Retomar" e "Parar" → toque curto em "Parar" mostra "Segure o botão para parar" → `longPressOn` em "Parar" abre o resumo. Ligar "Auto-pausa" e trocar a localização para um ponto fixo: em ~10 s aparece "AUTO-PAUSA".
**Notas:**
- Não chame `pararRastreio` ao desmontar a tela: minimizar não para a gravação.
- Cadência (CA-21) é da Fase 3: a grade não mostra passos/min agora (POC mostra; aqui fica "km fechados" e "≈ kcal").
- Nada de `expo-keep-awake` (bateria; pesquisa 2.6).
- O rastreio só pode iniciar com o app aberto: "Iniciar" é sempre um toque na tela.

---

### T19 — Resumo da atividade e envio: salvar como treino, fila offline e descartar
**Onda:** 8 · **Visual:** não · **Depende de:** T12, T13, T14, T15, T16 · **Status:** finalizado
**O quê:** A tela `app/cardio/resumo.tsx` depois de parar: mapa da rota simplificada, números, parciais e qualidade do GPS; "Salvar como treino" monta o payload GPS (rota Douglas-Peucker + encoded polyline + bbox, sem pontos brutos) e envia pela RPC idempotente; sem rede, o cárdio fica na fila e o app avisa; "Descartar" apaga o rascunho depois de confirmar.
**Arquivos:** `app/cardio/resumo.tsx`, `src/components/cardio/ParciaisBarras.tsx`
**Da spec:**
- CA-15: "Resumo com mapa da rota, números e parciais; salvar ou descartar." "Salvar usa a mesma RPC idempotente (`source = 'gps'`); sem rede, fica na fila e envia depois."
- CA-14: "No fim: simplificação Douglas-Peucker + encoded polyline + bbox. Pontos brutos e imagem de mapa **não** vão ao banco."
- CA-02 (vale para o GPS): "vira uma sessão de treino (entra na sequência, na atividade semanal e no histórico como hoje)".
- Textos do POC (tela "Resumo"): título "Resumo da corrida" (rótulo em minúsculas), subtítulo "Hoje · 07:12"; "Distância" grande; "Ritmo" (ou "Média" em km/h na bike); grade "em movimento", "tempo total", "≈ kcal", "km/h máx."; "Parciais por km" com barras (a mais rápida em destaque) e "Instante de cada km interpolado entre dois pontos de GPS."; "GPS: N pontos aceitos · M descartados (precisão pior que 25 m) · precisão média X m."; botões "Salvar como treino" e "Descartar".
**Ler antes:**
- `app/cardio/manual.tsx` linhas 100-175 (`salvar()`: trava com `useRef`, `Platform.OS`, `Constants.expoConfig?.version`, haptic de sucesso, `alert.showAlert({ title: 'Cárdio salvo 💪', message: 'Conta como treino de hoje e entra na sua sequência.', type: 'success' })`, `alert.showError(err)`).
- `app/(tabs)/treino.tsx` função `confirmDelete` (confirmação destrutiva com `Alert.alert`).
- `src/stores/useCardioGpsStore.ts` (T16: `fase`, `tipo`, `draftId`, `clientId`, `sessao`, `hidratar`, `lerPontosDoRascunho`, `descartar`, `limpar`).
- `src/lib/cardioSessao.ts` (T13: `metricasAoVivo`, `finalizarRota`, `tempoTotalMs`, `tempoMovimentoMs`), `src/lib/cardioGps.ts` (T11: `qualidadeGps`), `src/lib/cardioActivity.ts` (T12: `montarPayloadGps`, `estimarCalorias`), `src/lib/cardioFormat.ts` (`formatTempo`, `formatRitmo`, `formatVelocidade`, `formatDistanciaKm`, `formatSplit`, `quandoFoi`).
- `src/hooks/useCardioEnvio.ts` (T14: `useEnviarCardioGps().enviar(draftId, payload)` → `'enviado' | 'enfileirado'`, relança erro definitivo).
- `src/components/cardio/MapaRota.tsx` (T15) e `src/components/cardio/CardioDetailView.tsx` (grade `Numero`, seção "Parciais").
- `src/hooks/useProfile.ts` (`weight_kg`) e `src/hooks/useAuth.ts`.
- Visual: `.specs/features/2026-12-19-cardio/assets/cardio-poc-celular.html`, tela "Resumo".
**Pronto quando:**
- Abertura: com `fase === 'finalizado'` usa o store; senão tenta `hidratar(user.id)` e, se não for `'finalizado'`, volta para a aba Treino (`router.replace('/(tabs)/treino')`). Carrega os pontos com `lerPontosDoRascunho()` e calcula `finalizarRota(pontos)` uma vez (`useMemo`).
- Mostra `MapaRota` (polyline final, a mesma que vai ao banco), os números (`metricasAoVivo` com `agora = finalizadoEm`), "km/h máx." de `trajeto.maxVelocidadeMps`, `ParciaisBarras` (barra proporcional, a mais rápida em verde; bike mostra km/h), a linha de qualidade do GPS e um campo "Notas" (placeholder "Opcional"). Sem distância (0 m) mostra só tempo e kcal.
- "Salvar como treino" (`testID="cardio-gps-salvar"`, trava contra duplo toque): `montarPayloadGps({ clientId (do rascunho), tipo, inicio: new Date(sessao.iniciadoEm), elapsedS, movingS, distanciaM, maxVelocidadeMps, calorias: estimarCalorias({ tipo, elapsedS: movingS, distanceM, pesoKg }).kcal, rota, splits, qualidade: qualidadeGps(trajeto), notas, devicePlatform, appVersion })` → `enviar(draftId, payload)`:
  - `'enviado'` → haptic de sucesso, "Cárdio salvo 💪" / "Conta como treino de hoje e entra na sua sequência.", `limpar()` e `router.replace('/(tabs)/treino')`;
  - `'enfileirado'` → alerta `type: 'warning'` "Sem conexão" / "Seu cárdio ficou salvo no aparelho e será enviado quando a internet voltar.", `limpar()` e volta para a aba Treino;
  - erro → `alert.showError(err)` e continua na tela (o rascunho segue `finalizado`).
- "Descartar" (`testID="cardio-gps-descartar"`): `Alert.alert('Descartar esta atividade?', 'O trajeto gravado será apagado do aparelho. Essa ação não pode ser desfeita.', [Cancelar, Descartar (destrutivo)])` → `descartar()` → volta para a aba Treino com aviso "Atividade descartada".
- Depois de salvar, o card "Último cárdio" da aba Treino mostra o cárdio com selo "GPS" e mini-rota (as invalidações da T14 cuidam disso).
- `npx tsc --noEmit` limpo.
**Verificar:** `npx tsc --noEmit`, `npx eslint app/cardio/resumo.tsx src/components/cardio/ParciaisBarras.tsx`, `npx vitest run` verde. Roteiro para o chat principal no Simulador iOS (Maestro), comparando com `assets/cardio-poc-celular.html` tela "Resumo": depois da T18 → resumo com mapa, distância, parciais → "Salvar como treino" → "Cárdio salvo 💪" → aba Treino com "Último cárdio" selo "GPS" → tocar abre o detalhe com mapa e "Em movimento". Fila: gravar outro, desligar a rede do Mac, "Salvar como treino" → "Sem conexão" → religar a rede e voltar ao app (segundo plano → primeiro plano) → o cárdio aparece sem duplicar. Descartar: "Descartar" → confirmar → volta sem salvar nada.
**Notas:**
- O `client_id` é o do rascunho (gerado no início): reenviar nunca duplica.
- Pontos brutos ficam só no SQLite e são apagados depois do envio (T14). Imagem de mapa não é gerada aqui.
- "Compartilhar imagem" é da Fase 3: não coloque o botão.
- Se o total passar de 24 h a RPC recusa (`cardio_duracao_invalida`): mostre o erro normalmente; descartar continua possível.

---

### T20 — Recuperação do rascunho ao reabrir e cárdio em andamento na aba Treino
**Onda:** 9 · **Visual:** não · **Depende de:** T14, T16, T17, T18, T19 · **Status:** finalizado
**O quê:** Ao abrir o app (processo novo) com um rascunho aberto no aparelho: se o último ponto foi recebido há pouco (≤ 45 s, ex.: reabriu logo depois de o sistema matar o app) retoma direto na tela ao vivo, pausada e num segmento novo; se o último ponto é velho, pergunta "Continuar", "Finalizar e salvar" ou "Descartar"; se a atividade terminou e não foi salva, oferece ver o resumo ou descartar. Na aba Treino, um card "<Modalidade> em andamento" leva de volta à gravação e uma linha mostra os cárdios aguardando envio.
**Arquivos:** `src/lib/cardioRecuperacao.ts`, `src/lib/cardioRecuperacao.test.ts`, `src/hooks/useCardioRecuperacao.ts`, `src/components/cardio/CardioRecuperacaoModal.tsx`, `app/(tabs)/_layout.tsx`, `app/(tabs)/treino.tsx`, `src/lib/cardioDraft.ts`, `src/stores/` (store do cárdio GPS da T16)
**Correção herdada da T16 (aderência da onda 7):** num processo novo (app morto pelo sistema durante a gravação), a task de localização chama `hidratar()` sem `userId`, mas `cardioDraft.lerRascunhoAtual` exige `userId` e devolve "nenhum" — o rascunho aberto não é congelado nem colocado em `recuperacao`. Corrigir: `lerRascunhoAtual(userId?)` sem `userId` lê o rascunho aberto mais recente do aparelho (o banco SQLite é do próprio aparelho/conta), e o ramo "sem sessão em memória" do `processarLoteInterno` congela esse rascunho. Teste no `src/lib` cobrindo: processo novo + lote chegando + rascunho aberto → fase `recuperacao` e pontos preservados.
**Da spec:**
- CA-12: "QUANDO o app é fechado ou morto no meio, ENTÃO ao reabrir oferece continuar, salvar ou descartar."
- CA-15: "sem rede, fica na fila e envia depois."
- Textos do POC (tela "Recuperação"): título "Corrida não finalizada"; subtítulo "3,20 km · 18:04 · começou às 07:12"; "O app foi fechado durante a atividade e o rastreio parou. Os pontos até ali estão salvos no aparelho."; botões "Continuar", "Finalizar e salvar", "Descartar"; aviso ao continuar "Rastreio retomado num segmento novo". Aba Treinos: card "Corrida em andamento" com "3,20 km · 18:04" (e " · pausada").
- Pesquisa "6.1", parágrafo "Cold start". **Atenção:** a pesquisa sugere decidir por `hasStartedLocationUpdatesAsync`, mas isso não serve: o `expo-task-manager` registra a task de novo quando o app reabre e as atualizações voltam sozinhas, então o rastreio dá `true` mesmo depois de o app ter sido morto. Esta tarefa decide pelo "processo novo com rascunho aberto e `ultimoVivoEm` velho" (T16 já congela o rascunho e põe o store em `recuperacao`).
**Ler antes:**
- `src/hooks/usePendingWorkout.ts` e `src/components/workout/PendingWorkoutModal.tsx` (mesmo espírito: roda uma vez no cold start, só se o store em memória estiver vazio; modal transparente com `Card`; some com `useAppUpdate().blocked`).
- `app/(tabs)/_layout.tsx` (onde `<PendingWorkoutModal />` é montado e `useCardioFila()` da T14 é chamado).
- `app/(tabs)/treino.tsx` (bloco do botão "Iniciar cárdio" com `testID="iniciar-cardio"`, seção "Último cárdio", `onRefresh`; a T17 ligou `onGps` na folha).
- `src/stores/useCardioGpsStore.ts` (T16: `fase` com `'recuperacao'`, `sessao` (com `ultimoVivoEm`), `tipo`, `ultimoErro`, `hidratar(userId)` → `'nenhum' | 'recuperacao' | 'finalizado'` (rascunho aberto já sai congelado por `congelarParaRecuperacao`), `continuarAposQueda`, `finalizarAposQueda`, `descartar`, `gpsEmAndamento`; o `receberLote` num processo novo também hidrata e põe em `recuperacao`), `src/services/cardioTracking.ts` (`pararRastreio`).
- `src/hooks/useCardioEnvio.ts` (T14: `useCardioPendentes()` e a função de módulo `processarFilaCardio(userId)`, que tem a trava única da fila; **não** use `useCardioFila()` aqui: ele só pode ser montado no `app/(tabs)/_layout.tsx`).
- `src/lib/cardioSessao.ts` (T13: `congelarParaRecuperacao`, `tempoMovimentoMs`), `src/lib/cardioFormat.ts` (`formatDistanciaKm`, `formatTempo`, `formatHora`), `src/lib/cardioActivity.ts` (`rotuloModalidade`).
- Visual: `.specs/features/2026-12-19-cardio/assets/cardio-poc-celular.html`, telas "Recuperação" e "Aba Treinos" (card "em andamento" com brilho verde e ícone de navegação acima do "Iniciar cárdio").
**Pronto quando:**
- `src/lib/cardioRecuperacao.ts` (puro):
  - `LIMITE_QUEDA_MS = 45_000`.
  - `decidirRecuperacao({ sessaoNestaExecucao: boolean; rascunho: { status: 'aberto' | 'finalizado'; ultimoVivoEm: number | null } | null; agora: number; primeiroPlano: boolean; limiteMs?: number })` → `'nada' | 'retomar_direto' | 'perguntar_aberto' | 'perguntar_finalizado'`, nesta ordem: sessão criada/retomada nesta execução (store em `gravando`/`pausado`/`finalizado` por `iniciar`/`continuarAposQueda`/`parar`) → `nada`; sem rascunho → `nada`; `finalizado` → `perguntar_finalizado`; `aberto` com `ultimoVivoEm` nulo, ou `agora − ultimoVivoEm > limiteMs`, ou fora do primeiro plano → `perguntar_aberto`; `aberto` com `ultimoVivoEm` recente e app em primeiro plano → `retomar_direto`. **Não** recebe `fase === 'ocioso'` nem "rastreio ativo" como critério.
  - `resumoRascunho(sessao, tipo)` → "3,20 km · 18:04 · começou às 07:12" (tempo em movimento congelado; sem distância omite o km).
  - Testes de todas as combinações e do texto, incluindo **o caso do kill**: processo novo, store em `recuperacao` porque o `receberLote` hidratou antes do hook (logo `sessaoNestaExecucao = false`), rascunho `aberto` com `ultimoVivoEm` 10 min atrás e atualizações de localização religadas sozinhas → `perguntar_aberto` (e não `nada` nem `retomar_direto`); o mesmo com `ultimoVivoEm` 20 s atrás e primeiro plano → `retomar_direto`; com 20 s atrás e `primeiroPlano = false` → `perguntar_aberto`; limite exato (`= limiteMs`) → `retomar_direto`, `limiteMs + 1` → `perguntar_aberto`.
- `useCardioRecuperacao()` (uma vez por processo, com trava de módulo, com usuário logado): se o store está numa sessão desta execução → nada; senão `const r = await hidratar(user.id)` (aberto sai congelado e em `recuperacao`; idempotente se o `receberLote` já tiver hidratado) e chama `decidirRecuperacao` com `ultimoVivoEm` da sessão hidratada (o `congelarParaRecuperacao` não o altera e o `receberLote` em `recuperacao` não processa leituras), `agora = Date.now()` e `primeiroPlano = AppState.currentState === 'active'`:
  - `retomar_direto` → `continuarAposQueda()` + `router.push('/cardio/ativo')` + aviso "Rastreio retomado num segmento novo" (erro → `alert.showError(err)` e cai no modal de `perguntar_aberto`);
  - `perguntar_aberto` → `pararRastreio()` (as atualizações podem ter religado sozinhas; a notificação/indicador não deve ficar ligado enquanto a pessoa decide) e expõe os dados para o modal;
  - `perguntar_finalizado` → expõe os dados (com `ultimoErro`) para o modal.
  - Ações: `continuar()` → `continuarAposQueda()` + `router.push('/cardio/ativo')` + aviso "Rastreio retomado num segmento novo"; `finalizarESalvar()` → `finalizarAposQueda()` + `router.push('/cardio/resumo')`; `verResumo()` (finalizado) → `router.push('/cardio/resumo')`; `descartar()` → confirmação "Descartar esta atividade?" / "O trajeto gravado será apagado do aparelho. Essa ação não pode ser desfeita." → `descartar()` do store. Erros → `alert.showError(err)`.
- `CardioRecuperacaoModal` (montado em `app/(tabs)/_layout.tsx` ao lado do `<PendingWorkoutModal />`; some quando `useAppUpdate().blocked`): aberto → título "<Rótulo> não finalizada", subtítulo `resumoRascunho`, texto do POC, botões "Continuar" (`testID="cardio-recuperar-continuar"`), "Finalizar e salvar" (`testID="cardio-recuperar-salvar"`), "Descartar" (`testID="cardio-recuperar-descartar"`); finalizado → título "<Rótulo> não salva", texto "Você terminou esta atividade, mas ela ainda não foi salva." (+ a mensagem de `ultimo_erro`, se houver), botões "Ver resumo e salvar" (`testID="cardio-recuperar-resumo"`) e "Descartar".
- `app/(tabs)/treino.tsx`, no bloco acima do botão "Iniciar cárdio": com `gpsEmAndamento`, card "<Rótulo> em andamento" + "3,20 km · 18:04" (+ " · pausada") que abre `/cardio/ativo` (`testID="cardio-em-andamento"`, atualiza a cada segundo só enquanto visível); com pendentes > 0, linha "1 cárdio aguardando envio" / "N cárdios aguardando envio" com "Tentar agora" (`testID="cardio-pendentes"`), que chama `processarFilaCardio(user.id)` (função de módulo da T14; **não** monte `useCardioFila()` nesta tela). Nada mais muda no arquivo.
- `npx tsc --noEmit` limpo.
**Verificar:** `npx vitest run src/lib/cardioRecuperacao.test.ts`, `npx tsc --noEmit`, `npx eslint src/lib/cardioRecuperacao.ts src/lib/cardioRecuperacao.test.ts src/hooks/useCardioRecuperacao.ts src/components/cardio/CardioRecuperacaoModal.tsx "app/(tabs)/_layout.tsx" "app/(tabs)/treino.tsx"`, `npx vitest run` verde. Roteiro completo da Fase 2 para o chat principal no Simulador iOS (Maestro), comparando com `assets/cardio-poc-celular.html` telas "Recuperação" e "Aba Treinos": iniciar uma corrida com GPS (City Run) → minimizar → aba Treino mostra "Corrida em andamento" → tocar volta à tela ao vivo → matar o app (`xcrun simctl terminate booted br.com.personafit`) → **esperar mais de 1 min** com a City Run ligada → reabrir → modal "Corrida não finalizada" com km e tempo (o tempo e a distância são os de antes do kill: não cresceram com o app morto) → "Continuar" → tela ao vivo pausada, "Retomar" grava num segmento novo → parar e salvar; repetir e escolher "Finalizar e salvar" (abre o resumo) e "Descartar" (nada salvo). Kill rápido: matar e reabrir em menos de 45 s → abre direto a tela ao vivo pausada com "Rastreio retomado num segmento novo". Fila: salvar sem rede → aba Treino mostra "1 cárdio aguardando envio" → religar a rede → "Tentar agora" ou voltar ao app → a linha some e o "Último cárdio" mostra o novo.
**Notas:**
- "Continuar" e `retomar_direto` ligam o rastreio de novo: só funciona com o app em primeiro plano (por isso `primeiroPlano` entra na decisão). O buraco vira segmento novo (a linha não liga e a distância não soma) e o tempo com o app morto não conta como movimento (congelado até `ultimoVivoEm`).
- Não decida por `rastreioAtivo()`/`hasStartedLocationUpdatesAsync`: depois de um kill ele volta `true` sozinho.
- Não confunda com o treino de musculação pendente (`PendingWorkoutModal`): são modais independentes; não mexa nele.
- "Finalizar e salvar" depois de uma queda usa o tempo até o último ponto recebido (não conta as horas com o app morto).

---
---

# Fase 3 — Compartilhar e cadência

- **Spec de origem:** `.specs/features/2026-12-19-cardio/spec.md`, seção "Fase 3 — Compartilhar e cadência"
- **Escopo deste plano:** CA-20 (card de compartilhar: Story e Feed, fundo Foto ou Mapa, esconder início e fim, gerado no aparelho e enviado pelo compartilhamento do sistema) e CA-21 (cadência pelo pedômetro: ao vivo em corrida e caminhada, média no resumo e no detalhe). Fases 1 e 2 já estão implementadas e commitadas.
- **Data:** 2026-12-19
- **Branch:** `feature/cardio`
- **Pesquisa técnica:** `.specs/research/cardio-gps.md` seções "5. Cadência / RPM estimado", "7. Imagem compartilhável" (7.1 e 7.2) e "8. Impacto em build e configuração"
- **Referência visual:** `.specs/features/2026-12-19-cardio/assets/cardio-poc-celular.html` (tela "Compartilhar"; telas "Ao vivo" e "Resumo" para a cadência) e `assets/poc-cardio.html` (artefato completo). No `cardio-poc-celular.html`: CSS do card nas linhas 117-142 (`.pf-shr`), componente `CardShare` nas linhas 679-714, `TelaCompartilhar` nas linhas 716-735, célula "passos/min" do ao vivo na linha 623 e do resumo na linha 653. Foto do fundo: `assets/pernas-corrida.jpg` (1080×1920).

## Ondas da Fase 3

| Onda | Tarefas |
|---|---|
| 10 | T21 — Base nativa: view-shot, sharing, sensors, permissões e foto do card · T22 — Lógica pura do card de compartilhar (cortar pontas, números, medidas, enquadramento, projeção) · T23 — Cadência: regras puras, payload e RPC aceitam passos e cadência média |
| 11 | T24 — Pedômetro e cadência ao vivo na tela da atividade · T25 — Arte do card (Foto e Mapa, Story e Feed) e store de entrada |
| 12 | T26 — Tela "Compartilhar": prévia, opções, captura em 1080 px e envio pelo sistema · T27 — Resumo e detalhe: cadência média e botões "Compartilhar imagem" |

Cobertura: CA-20 → T21 (dependências e foto), T22 (corte de 200 m, números, medidas, enquadramento), T25 (arte Foto/Mapa, Story/Feed, logo, rota branca, faixa desfocada, fallback SVG), T26 (tela, captura com view-shot na resolução real, compartilhamento do sistema), T27 (entradas no resumo e no detalhe) · CA-21 → T21 (`expo-sensors`, `ACTIVITY_RECOGNITION`, `NSMotionUsageDescription`), T23 (regras, payload, RPC), T24 (permissão, pedômetro, passos/min ao vivo, some quando negado ou sem sensor, bike sem cadência), T27 (média no resumo e no detalhe, gravação).

## Regras que valem para todas as tarefas da Fase 3

- App Expo SDK 54 / RN 0.81.5 New Architecture, dev client (`expo-dev-client`) já compilado na versão **1.6.0** com `expo-location`, `expo-task-manager`, `react-native-maps` e `expo-sqlite`. **Não roda na web**: nada de Playwright nem servidor web. Todas as tarefas têm Visual = não; o teste de tela é feito depois pelo chat principal no Simulador iOS com Maestro, com um dev client novo (esta fase traz módulos nativos). Mantenha os textos de tela exatamente como estão aqui (o Maestro procura por texto) e coloque os `testID` citados.
- **Dependências nativas só na T21** (`npx expo install`). Nenhuma outra tarefa instala pacote. **Ninguém** roda `expo prebuild`, `pod install`, `expo run:*`, `eas build` nem `eas update`: o chat principal faz o rebuild. As pastas `ios/` e `android/` são geradas: não edite. A `version` continua **1.6.0** (ainda não foi para a loja): não mude.
- Suíte: `npx vitest run` (só pega `src/lib/**/*.test.ts`; não importe `react-native`, `expo-*`, `react-native-maps` nem Supabase em `src/lib`). Qualidade: `npx tsc --noEmit` e `npx eslint <arquivos da tarefa>`.
- Supabase remoto e único (produção): a migration nova é idempotente, com timestamp maior que as anteriores, em `supabase/migrations/`, e **nunca** é aplicada por agente (nada de `supabase db push`, deploy nem alteração de dados).
- Tudo em pt-BR com acentuação (textos de tela, comentários, mensagens). Commits em Conventional Commits pt-BR com scope `cardio` (ex.: `feat(cardio): ...`).
- Gratuito para todos os planos: **não** usar `useEntitlement`, `needsUpgrade`, paywall nem cota.
- Toda falha mostrada ao usuário passa por `alert.showError(err)` (`useAlert` de `src/components/GlobalAlertProvider.tsx`); nunca montar alerta com `err.message`.
- **Compartilhar (CA-20):** o card é gerado no aparelho (`react-native-view-shot`) e enviado pelo menu do sistema (`expo-sharing`). **Nada sobe ao servidor**: nenhuma chamada a Supabase/Storage nesta parte, nenhuma imagem de mapa vai ao banco.
- **Cadência (CA-21):** passos/min só em **corrida e caminhada** (`modalidade(tipo).temCadencia`, criado na T23). Bike mostra km/h e **não** mostra RPM nem cadência. Negou a permissão ou o aparelho não tem sensor → a métrica **some** (não aparece "—" eterno nem aviso), o resto funciona igual. Exibir sempre como "passos/min", nunca "RPM". Não estimar passos a partir de distância.
- Rotas novas desta fase: `/cardio/compartilhar` (T26). Use `as Href` ao navegar (typedRoutes). A tela é empilhada no `Stack` raiz sem registro em `app/_layout.tsx` (só modais são registrados lá).

### Contratos entre tarefas (resumo; cada tarefa repete o que usa)

- **T22 `src/lib/cardioCompartilhar.ts`:** `FormatoCard = 'story' | 'feed'`, `FundoCard = 'foto' | 'mapa'`, `CardioParaCompartilhar = { tipo: CardioActivityType; distanciaM: number | null; duracaoS: number; kcal: number | null; polyline: string | null }`, `dadosParaCompartilhar(...)`, `esconderPontas(...)`, `numerosCard(...)`, `tituloCard(...)`, `rotuloAcessivelCard(...)`, `ARTE`, `medidasCard(formato, larguraDp)`, `enquadrarFoto(...)`, `LimitesMapa`, `projetarNoMapa(...)`, `opcoesCaptura(formato, pixelRatio)`.
- **T23:** `Modalidade.temCadencia` em `src/lib/cardioActivity.ts`; `PayloadCardioGps` ganha `steps` e `avg_cadence_spm`; `montarPayloadGps({ ..., cadencia?: { passos; mediaSpm } | null })`; `src/lib/cardioCadencia.ts`: `CadenciaEstado`, `cadenciaVazia`, `abrirAssinatura`, `registrarPassos`, `fecharAssinatura`, `cadenciaAoVivoSpm`, `cadenciaMediaSpm`, `cadenciaParaSalvar`, `formatCadencia`, `formatPassos`, `MAX_PASSOS`, `MAX_CADENCIA_SPM`; migration `20261219140000_cardio_cadencia.sql`.
- **T24:** `src/services/cardioPedometro.ts` (`pedometroDisponivel`, `statusPermissaoPedometro`, `pedirPermissaoPedometro`, `observarPassos`, `passosEntre`) e `src/stores/useCadenciaStore.ts` (`ligarCadencia`, `prepararCadencia`, estado `draftId`, `estado: CadenciaEstado`, `ativa`).
- **T25:** `src/stores/useCompartilharCardioStore.ts` (`dados`, `abrir(dados)`, `limpar()`); `CardCompartilhar` (ref para captura, `onProntoMudou`).
- **T26:** rota `/cardio/compartilhar`; `src/services/cardioCompartilhar.ts` (`capturarCard`, `compartilharImagem`).
- **T27:** `CardioDetailView` e `CardioDetalheScreen` ganham `onCompartilhar?` (botão "Compartilhar imagem" antes de "Excluir cárdio"); o dono passa a prop em `app/cardio/[id].tsx`.

---

### T21 — Base nativa: view-shot, sharing, sensors, permissões de movimento e foto do card
**Onda:** 10 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** Instalar os três módulos nativos da Fase 3 (captura de view, compartilhamento do sistema e pedômetro), configurar as permissões de movimento (iOS `NSMotionUsageDescription` em pt-BR; Android `ACTIVITY_RECOGNITION`, a "Atividade física") e copiar a foto embutida do card para os assets do app.
**Arquivos:** `package.json`, `package-lock.json`, `app.config.ts`, `assets/cardio/pernas-corrida.jpg`
**Da spec:**
- CA-20: "Gerado no aparelho (view-shot) e enviado pelo compartilhamento do sistema. Nada sobe ao servidor."
- CA-21: "Pedômetro: passos/min ao vivo em corrida e caminhada. iOS sem permissão extra; Android pede "Atividade física"."
- Decisões: "Cadência nas duas plataformas; no Android pede a permissão "Atividade física". Negou → só não mostra cadência." "Card de compartilhar com duas opções de fundo: **Foto** (asset embutido `assets/pernas-corrida.jpg`, James Lee, Unsplash License, https://unsplash.com/photos/a-blurry-photo-of-a-person-running-_QvszySFByg) e **Mapa**."
- Pesquisa seção 5: "`expo-sensors` Pedometer (`~15.0.8`)"; "Android: [...] o manifesto do pacote declara `ACTIVITY_RECOGNITION` (permissão de runtime no Android 10+, pedir com `Pedometer.requestPermissionsAsync()`)"; "iOS: precisa `NSMotionUsageDescription` (plugin `expo-sensors`, `motionPermission`)". Seção 7.2: "`react-native-view-shot` `4.0.3`", "`expo-sharing` `~14.0.8`". Seção 8: "plugin `expo-sensors` com `motionPermission` em pt-BR (fase 3)"; "nada de `ACCESS_BACKGROUND_LOCATION`".
**Ler antes:**
- `app.config.ts` inteiro: array `plugins` (padrão de plugin com opções e comentário em pt-BR acima, como o do `expo-location`), bloco `android` (`blockedPermissions` já tem `ACCESS_BACKGROUND_LOCATION`; não há `permissions` hoje), `ios.infoPlist`, `version: '1.6.0'` e o comentário dela.
- `package.json` (dependências atuais: não há `react-native-view-shot`, `expo-sharing` nem `expo-sensors`).
- `.specs/research/cardio-gps.md` seções 5, 7.2 e 8.
**Pronto quando:**
- `npx expo install react-native-view-shot expo-sharing expo-sensors` rodado: `package.json` com as versões do SDK 54 (esperado: `react-native-view-shot 4.0.3`, `expo-sharing ~14.0.8`, `expo-sensors ~15.0.8`) e `package-lock.json` atualizado. Nenhum outro pacote entra (nada de `expo-media-library`, `expo-font`, `expo-speech`, Health Connect).
- `app.config.ts`:
  - Plugin `['expo-sensors', { motionPermission: 'O Persona Fit usa o sensor de movimento do aparelho para contar seus passos e mostrar a cadência (passos por minuto) das suas corridas e caminhadas.' }]`, com comentário em pt-BR: cadência da Fase 3 do cárdio; negar não impede o cárdio, só esconde a cadência.
  - `android.permissions: ['android.permission.ACTIVITY_RECOGNITION']` (a "Atividade física"; comentário: pedida em tempo de execução só ao iniciar corrida ou caminhada com GPS). Não mexa em `blockedPermissions`.
  - `version` continua `'1.6.0'` (o comentário pode ganhar "e na Fase 3: react-native-view-shot, expo-sharing, expo-sensors"; o binário 1.6.0 ainda não foi publicado).
  - Se `node_modules/expo-sharing/app.plugin.js` ou `node_modules/react-native-view-shot/app.plugin.js` existirem, confira se são necessários para **enviar** imagem (o plugin do `expo-sharing`, se houver, é para **receber** compartilhamentos: não registrar). Registre a conclusão no commit.
- `assets/cardio/pernas-corrida.jpg` = cópia byte a byte de `.specs/features/2026-12-19-cardio/assets/pernas-corrida.jpg` (`cp`; 1080×1920, ~87 KB). O crédito (James Lee, Unsplash License, link acima) vai em comentário no código que importa a foto (T25).
- `npx expo config --type public` roda sem erro e mostra o plugin `expo-sensors`. `npx expo config --type introspect` (não grava arquivos) mostra `NSMotionUsageDescription` em pt-BR, `android.permission.ACTIVITY_RECOGNITION` presente e `ACCESS_BACKGROUND_LOCATION` ainda ausente. Se o `introspect` falhar por motivo alheio (ex.: credencial), registre a saída e confira pelo `public`.
- `npx tsc --noEmit` limpo e `npx vitest run` verde.
**Verificar:** `npx expo install --check` (sem aviso para os 3 pacotes), `npx expo config --type public`, `npx expo config --type introspect | grep -n -i "NSMotionUsageDescription\|ACTIVITY_RECOGNITION\|ACCESS_BACKGROUND_LOCATION"`, `cmp assets/cardio/pernas-corrida.jpg .specs/features/2026-12-19-cardio/assets/pernas-corrida.jpg`, `npx tsc --noEmit`, `npx vitest run`.
**Notas:**
- Não rode `expo prebuild`, `pod install` nem build: o chat principal gera o dev client novo depois.
- `react-native-view-shot` **não captura** `MapView` no Android (pesquisa 7.1): por isso o modo Mapa usa o `takeSnapshot` do `react-native-maps` (T25). Não é problema desta tarefa, mas não tente "resolver" instalando outra lib.
- iOS: o diálogo de Movimento aparece na primeira chamada do pedômetro (texto do `motionPermission`); a spec chama isso de "sem permissão extra" porque não há tela própria nossa.
- `images.d.ts` já declara `*.jpg` (import vira `number`): nada a fazer.

---

### T22 — Lógica pura do card de compartilhar: cortar pontas, números, medidas, enquadramento da foto e projeção no mapa
**Onda:** 10 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** Concentrar em `src/lib` (testável com vitest) tudo o que o card calcula: os dados de entrada (a partir do resumo ou de um cárdio salvo), o corte de 200 m de cada ponta da rota, os textos (título em caixa alta e os 3 números com rótulos), as medidas do card escaladas a partir da POC para Story (1080×1920) e Feed (1080×1350), o enquadramento da foto (cover com zoom e foco), a área onde a rota fica, a projeção da rota sobre o snapshot do mapa e as opções de captura.
**Arquivos:** `src/lib/cardioCompartilhar.ts`, `src/lib/cardioCompartilhar.test.ts`
**Da spec:**
- CA-20: "Story 1080×1920 e Feed 1080×1350; fundo **Foto** (asset embutido) ou **Mapa** (mapa real com a rota; se o snapshot falhar, a rota em SVG sobre fundo escuro)." "Logo do Persona Fit no canto superior esquerdo; nome da atividade em caixa alta; 3 números grandes (distância, duração, calorias) com rótulos pequenos; no modo Foto a rota em traço branco fino no canto inferior direito." ""Esconder início e fim" (corta 200 m de cada ponta) **ligado** por padrão."
- Dev: "no Story a foto é ampliada para a pessoa ocupar o quadro e há uma faixa escurecida/desfocada embaixo com os dados".
- POC (`cardio-poc-celular.html`): números `km(s.d) + " KM"` / "DISTÂNCIA", `tempoLongo(s.mov)` / "DURAÇÃO" (sempre `HH:MM:SS`, linha 255), `Math.round(s.kcal) + " KCAL"` / "CALORIAS"; título `T.l.toUpperCase()`; o corte só vale com a rota maior que 800 m (`const corte = esconder && s.d > 800 ? 200 : 0`, linha 721); acessibilidade `Card da corrida com foto: 5,08 km em 00:28:32, 412 kcal` (linha 694).
**Ler antes:**
- `.specs/features/2026-12-19-cardio/assets/cardio-poc-celular.html` linhas 117-142 (CSS do card: `.marca` left/top 14 px, logo 28 px, texto 15 px itálico negrito letter-spacing .08em; `.base` left/right/bottom 14 px, Story bottom 16; `.rota` 40% da largura no Feed e 24% no Story; `.ativ` 17 px peso 600 letter-spacing .14em; `.nums b` 21 px negrito; `.nums span` 9,5 px letter-spacing .22em; `.faixa` altura 118 px no Feed e 150 px no Story; `.veu` gradientes) e 679-700 (`CardShare`: halos e larguras dos traços, enquadramento da rota no modo Mapa "ocupa ~58% da altura, centrada a 41%"). A POC desenha o card com ~360 px de largura: é a referência de escala.
- `src/lib/polyline.ts` (`Ponto`, `decodePolyline`, `rotaParaPathSvg(pontos, largura, altura, margem)`: projeção equiretangular local, norte em cima, centralizada).
- `src/lib/cardioGps.ts` linha 27 (`haversineM(a, b)`).
- `src/lib/cardioFormat.ts` (`formatDistanciaKmValor` → "5,08", `virgula`, `dois`, `valido`).
- `src/lib/cardioActivity.ts` (`CardioActivityType`, `rotuloModalidade`).
- `src/lib/polyline.test.ts` e `src/lib/cardioResumo.test.ts` (estilo de teste, nomes em pt-BR).
**Pronto quando:**
- `src/lib/cardioCompartilhar.ts` exporta:
  - `type FormatoCard = 'story' | 'feed'`, `type FundoCard = 'foto' | 'mapa'`, `ARTE = { story: { largura: 1080, altura: 1920 }, feed: { largura: 1080, altura: 1350 } }`, `LARGURA_REFERENCIA = 360`, `CORTE_PONTAS_M = 200`, `MINIMO_PARA_CORTAR_M = 800`.
  - `type CardioParaCompartilhar = { tipo: CardioActivityType; distanciaM: number | null; duracaoS: number; kcal: number | null; polyline: string | null }`.
  - `dadosParaCompartilhar({ tipo, distanceM, elapsedS, movingS, kcal, polyline })` → `CardioParaCompartilhar`: `duracaoS` = `movingS` quando é número > 0, senão `elapsedS`; `distanciaM` `null` quando < 1 ou inválida; `kcal` arredondado ou `null` quando ≤ 0/inválido; `polyline` vazia → `null`. Serve para o resumo (números da sessão) e para o detalhe (colunas `distance_m`, `elapsed_s`, `moving_s`, `calories_kcal`, `route_polyline`).
  - `esconderPontas(pontos: Ponto[], cortarM = 200, minimoM = 800)` → `{ pontos: Ponto[]; cortado: boolean }`: comprimento total por `haversineM`; total ≤ `minimoM` ou menos de 2 pontos → devolve a cópia com `cortado: false`; senão remove os primeiros e os últimos `cortarM` metros **interpolando** o ponto exato do corte em cada ponta (o primeiro ponto do resultado fica a 200 m do início, medido ao longo da rota). Não muta a entrada.
  - `formatDuracaoCard(s)` → `"00:28:32"` (sempre HH:MM:SS, como o `tempoLongo` da POC).
  - `tituloCard(tipo)` → `rotuloModalidade(tipo).toUpperCase()` ("CORRIDA", "BIKE ERGOMÉTRICA").
  - `numerosCard(d)` → `Array<{ valor: string; rotulo: string }>` na ordem distância, duração, calorias: `{ valor: '5,08 KM', rotulo: 'DISTÂNCIA' }`, `{ valor: '00:28:32', rotulo: 'DURAÇÃO' }`, `{ valor: '412 KCAL', rotulo: 'CALORIAS' }`; distância ou calorias ausentes são omitidas (a duração sempre aparece).
  - `rotuloAcessivelCard(d, fundo)` → `"Card da corrida com foto: 5,08 km em 00:28:32, 412 kcal"` / `"... com o mapa do trajeto: ..."` (partes ausentes omitidas).
  - `medidasCard(formato, larguraDp)` → todas as medidas do card em dp, escaladas por `k = larguraDp / 360` a partir da POC: `largura`, `altura` (largura × 16/9 no Story, × 5/4 no Feed), `margem` (14k), `margemBase` (Story 16k, Feed 14k), `logo` (28k), `marcaFonte` (15k), `tituloFonte` (17k), `numeroFonte` (21k), `rotuloFonte` (9,5k), `rotaLargura` (Story 0,24 × largura, Feed 0,40 × largura), `faixaAltura` (Story 150k, Feed 118k), traços (`rotaBrancaHalo` 5,5k, `rotaBranca` 2,6k, `rotaVerdeHalo` 9k, `rotaVerde` 3,5k) e `areaRotaMapa: { x, y, largura, altura }` (a faixa entre o logo e os dados onde a rota fica no modo Mapa: ~58% da altura, centro vertical a ~41% no Story e ~40% no Feed, com margem lateral).
  - `enquadrarFoto({ fotoLargura, fotoAltura, quadroLargura, quadroAltura, focoY, zoom })` → `{ width, height, left, top }` para um `Image` absoluto: "cover" (cobre o quadro inteiro, sem faixa vazia) vezes `zoom` (≥ 1), centralizado na horizontal e com o ponto `focoY` (0 a 1 da altura da foto) alinhado ao centro do quadro, limitado para nunca mostrar borda. Constantes `FOTO_STORY = { focoY: 0.5, zoom: 1.15 }` (ampliada: a pessoa ocupa o quadro) e `FOTO_FEED = { focoY: 0.72, zoom: 1.03 }` (POC: `object-position: 50% 72%`, `scale(1.03)`).
  - `type LimitesMapa = { norte: number; sul: number; leste: number; oeste: number }` e `projetarNoMapa(pontos, limites, largura, altura)` → `{ x, y }[]` em dp: x linear na longitude, y pela projeção de Mercator (`ln(tan(π/4 + φ/2))`), norte em cima. Serve para desenhar a rota por cima do snapshot do mapa com o mesmo enquadramento.
  - `opcoesCaptura(formato, pixelRatio)` → `{ format: 'png', quality: 1, result: 'tmpfile', width: ARTE[formato].largura / pixelRatio, height: ARTE[formato].altura / pixelRatio }` (pesquisa 7.2).
- Testes (`cardioCompartilhar.test.ts`): `esconderPontas` numa reta conhecida (ex.: 11 pontos a cada 100 m) corta 200 m de cada lado com interpolação (comprimento final = total − 400 m, ± 1 m), rota de 800 m não corta, rota de 801 m corta, entrada não muda; `dadosParaCompartilhar` usa `movingS` e cai no `elapsedS`; `numerosCard` completo e sem distância; `formatDuracaoCard(1712)` = "00:28:32" e acima de 10 h; `tituloCard('bike_ergometrica')` = "BIKE ERGOMÉTRICA"; `medidasCard` (Story 360 → altura 640, Feed 360 → 450; com largura 720 tudo dobra); `enquadrarFoto` cobre o quadro (left ≤ 0, top ≤ 0, `left + width ≥ quadro`, `top + height ≥ quadro`) para Story e Feed e respeita o foco; `projetarNoMapa` leva os cantos dos limites aos cantos do retângulo e o meio da latitude não é linear; `opcoesCaptura('story', 3)` dá 360×640.
**Verificar:** `npx vitest run src/lib/cardioCompartilhar.test.ts`, `npx tsc --noEmit`, `npx eslint src/lib/cardioCompartilhar.ts src/lib/cardioCompartilhar.test.ts`.
**Notas:**
- Nada de `react-native`, `react-native-maps` nem `expo-*` aqui (vitest roda em node). O componente (T25) passa `PixelRatio.get()` e os limites do mapa para estas funções.
- Os textos dos números usam `formatDistanciaKmValor` (vírgula, 2 casas) + " KM"; nada de `toLocaleString` (o ICU do Hermes varia).
- Este arquivo não importa nada de `cardioCadencia.ts` (T23 roda em paralelo).

---

### T23 — Cadência: regras puras, payload GPS com passos e RPC que aceita passos e cadência média
**Onda:** 10 · **Visual:** não · **Depende de:** — · **Status:** finalizado
**O quê:** As regras da cadência em `src/lib` (acumular passos do pedômetro por assinatura, passos/min ao vivo por janela, média pelo tempo em movimento, cobertura mínima no Android, o que salvar), o campo `temCadencia` no catálogo de modalidades, o payload GPS levando `steps` e `avg_cadence_spm`, e uma migration que substitui a RPC `log_cardio_activity` para gravar esses dois campos (as colunas já existem na tabela).
**Arquivos:** `supabase/migrations/20261219140000_cardio_cadencia.sql`, `src/lib/cardioActivity.ts`, `src/lib/cardioActivity.test.ts`, `src/lib/cardioCadencia.ts`, `src/lib/cardioCadencia.test.ts`
**Da spec:**
- CA-21: "Pedômetro: passos/min ao vivo em corrida e caminhada. iOS sem permissão extra; Android pede "Atividade física"." "Negou ou sem sensor → a métrica some, o resto funciona. Bike: mostra km/h, sem RPM."
- CA-13: a tela ao vivo mostra "cadência (CA-21)".
- Pesquisa seção 5: "iOS: `getStepCountAsync(início, fim)` → `cadência média = passos / moving_s × 60`. Confiável." "Android: mostrar cadência **ao vivo só com a tela ligada** e, no resumo, só se houver cobertura ≥ 80 % do tempo; caso contrário omitir. Não estimar passos a partir de distância/altura (seria número inventado)." "Exibir como "Cadência 168 passos/min", nunca "RPM", em corrida." "`watchStepCount(cb)`: passos desde a inscrição"; "Pedometer updates will not be delivered while the app is in the background."
**Ler antes:**
- `supabase/migrations/20261219130000_cardio_gps.sql` inteiro: é a função a copiar e estender (leitura tolerante por `jsonb_typeof`, campos opcionais que viram `null` sem recusar, como `max_speed_mps` nas linhas ~215-225; o `insert into public.cardio_activities` nas linhas ~332-350; `comment on function`, `revoke`/`grant` no fim).
- `supabase/migrations/20261219120000_cardio_activities.sql` linhas 40-45 (colunas `steps int` e `avg_cadence_spm int` já existem).
- `src/lib/cardioActivity.ts`: `Modalidade` e `CARDIO_MODALIDADES` (linhas ~38-64), `PayloadCardioGps` (linha ~336) e `montarPayloadGps` (linha ~351).
- `src/lib/cardioActivity.test.ts` linhas 35-55 (testes do catálogo) e 337-432 (`montarPayloadGps`; a linha ~362 compara o payload inteiro com `toEqual`: precisa ganhar os dois campos novos).
- `src/lib/cardioSessao.ts` (modelo de estado serializável com `agora` por parâmetro) e `src/lib/cardioSessao.test.ts` (estilo).
- `src/lib/cardioResumo.ts` (`montarPayloadResumo` chama `montarPayloadGps` sem cadência: deve continuar compilando sem mudança).
**Pronto quando:**
- Migration `20261219140000_cardio_cadencia.sql` (timestamp maior que `20261219130000`), idempotente, com cabeçalho em pt-BR explicando que substitui a função de `20261219130000_cardio_gps.sql` para gravar `steps` e `avg_cadence_spm`. Só `create or replace function public.log_cardio_activity(p jsonb)` (cópia fiel da versão de GPS + os acréscimos) + `comment on function` + `revoke`/`grant` iguais. Tabela e RLS não mudam.
  - `steps`: número inteiro entre 0 e 200000 → gravado; ausente, nulo, outro tipo ou fora da faixa → `null` (não recusa).
  - `avg_cadence_spm`: número entre 1 e 300 → gravado como inteiro arredondado; senão `null` (não recusa).
  - Os dois só são gravados quando `activity_type` é `corrida` ou `caminhada`; nas demais ficam `null`.
  - O caminho manual e o GPS sem esses campos gravam **exatamente** as mesmas linhas de hoje.
- `src/lib/cardioActivity.ts`:
  - `Modalidade` ganha `temCadencia: boolean` (true só em `corrida` e `caminhada`).
  - `PayloadCardioGps` ganha `steps: number | null` e `avg_cadence_spm: number | null`.
  - `montarPayloadGps` aceita `cadencia?: { passos: number; mediaSpm: number } | null` (opcional: quem não passa continua compilando) → `steps` inteiro em 0..200000 e `avg_cadence_spm` inteiro em 1..300, ambos `null` quando fora da faixa, sem cadência ou em modalidade sem `temCadencia` (bike).
- `src/lib/cardioCadencia.ts` (puro, serializável):
  - `MAX_PASSOS = 200_000`, `MAX_CADENCIA_SPM = 300`, `COBERTURA_MINIMA = 0.8`, `JANELA_AO_VIVO_MS = 20_000`, `AQUECIMENTO_MS = 10_000`.
  - `type CadenciaEstado = { passos: number; ultimoValor: number | null; amostras: Array<{ ts: number; passos: number }>; coberturaMs: number; assinadaDesde: number | null }` (`passos` = total contado na atividade; `ultimoValor` = último "passos desde a assinatura" do pedômetro; `amostras` = total acumulado por instante, só os últimos ~60 s).
  - `cadenciaVazia()`; `abrirAssinatura(c, agora)` (zera `ultimoValor`, marca `assinadaDesde`; idempotente se já aberta); `registrarPassos(c, passosDesdeAssinatura, agora, contar: boolean)` (delta = valor − `ultimoValor ?? 0`, nunca negativo; só soma ao total quando `contar`, que a tela passa como "sessão em movimento"; sempre atualiza `ultimoValor`; acrescenta amostra e descarta as com mais de 60 s); `fecharAssinatura(c, agora)` (soma `agora − assinadaDesde` em `coberturaMs` e fecha). Nenhuma muta a entrada.
  - `cadenciaAoVivoSpm(c, agora, janelaMs = 20_000)` → `number | null`: `null` sem assinatura aberta ou com menos de 10 s de assinatura; senão passos dentro da janela efetiva (`min(janelaMs, agora − assinadaDesde)`) convertidos para passos/min, arredondado (parado = 0).
  - `cadenciaMediaSpm(passos, movingS)` → `number | null`: `null` com `movingS < 60` ou `passos ≤ 0`; senão `round(passos / movingS × 60)`; resultado fora de 1..300 → `null`.
  - `cadenciaParaSalvar({ passosIos: number | null, estado: CadenciaEstado | null, totalMs: number, movingS: number })` → `{ passos: number; mediaSpm: number } | null`: `passosIos` > 0 (iOS, `getStepCountAsync` da janela inteira) tem prioridade; senão usa `estado.passos` só se `estado.coberturaMs / totalMs ≥ 0,8`; sem média válida → `null`.
  - `formatCadencia(spm)` → `"168 passos/min"`; `formatPassos(n)` → `"5.120 passos"` (milhar com ponto, sem `toLocaleString`).
- Testes: catálogo (`temCadencia` só em corrida e caminhada); `montarPayloadGps` com cadência (arredonda, limita, bike → `null`, sem `cadencia` → os dois `null`; o `toEqual` antigo atualizado); `registrarPassos` com duas assinaturas (o pedômetro recomeça do zero) somando certo, delta negativo ignorado, `contar = false` não soma; `cadenciaAoVivoSpm` (aquecimento → `null`, 50 passos em 20 s → 150, parado → 0); `cadenciaMediaSpm` (limites 59 s/60 s, fora da faixa → `null`); `cadenciaParaSalvar` (iOS tem prioridade, cobertura 79% → `null`, 80% → média); `formatPassos(5120)` = "5.120 passos"; `JSON.parse(JSON.stringify(estado))` equivale ao original.
**Verificar:** revise o SQL de ponta a ponta (rodar duas vezes não quebra; nenhuma instrução destrutiva; compare com `20261219130000_cardio_gps.sql`: só os acréscimos mudam). `npx vitest run src/lib/cardioActivity.test.ts src/lib/cardioCadencia.test.ts`, `npx vitest run` verde, `npx tsc --noEmit`, `npx eslint src/lib/cardioActivity.ts src/lib/cardioActivity.test.ts src/lib/cardioCadencia.ts src/lib/cardioCadencia.test.ts`. Não aplicar a migration.
**Notas:**
- As colunas `steps` e `avg_cadence_spm` já existem desde `20261219120000`; o tipo `CardioActivity` em `src/types/database.ts` já as tem. Não crie coluna nem altere tabela.
- As migrations da Fase 1 e 2 podem ainda não estar em produção: o dev aplica as três em ordem. Não junte.
- `cardioCadencia.ts` só usa `import type` de `cardioActivity.ts` (sem ciclo em runtime).
- Rascunhos pendentes na fila (gravados antes desta mudança) não têm os campos: a RPC grava `null`.
- Não importe `cardioCompartilhar.ts` (T22 roda em paralelo).

---

### T24 — Pedômetro e cadência ao vivo na tela da atividade
**Onda:** 11 · **Visual:** não · **Depende de:** T21, T23 · **Status:** finalizado
**O quê:** Ligar o pedômetro do `expo-sensors` à gravação GPS: ao iniciar corrida ou caminhada, pedir a permissão (Android "Atividade física"; iOS o diálogo de Movimento); enquanto a atividade está em andamento e o app em primeiro plano, contar os passos; na tela ao vivo, mostrar "passos/min" na grade de métricas. Negou ou sem sensor → a célula não aparece. Bike nunca mostra cadência.
**Arquivos:** `src/services/cardioPedometro.ts`, `src/stores/useCadenciaStore.ts`, `app/cardio/ativo.tsx`, `src/components/cardio/MetricasAoVivo.tsx`
**Da spec:**
- CA-21: "Pedômetro: passos/min ao vivo em corrida e caminhada. iOS sem permissão extra; Android pede "Atividade física"." "Negou ou sem sensor → a métrica some, o resto funciona. Bike: mostra km/h, sem RPM."
- CA-13: "Tempo em movimento e total, distância, ritmo atual e médio (km/h na bike), cadência (CA-21), kcal e parciais por km."
- POC (tela "Ao vivo", linha 623 do `cardio-poc-celular.html`): célula com o número e o rótulo "passos/min" (na bike a POC mostra "RPM: sem sensor", mas a spec manda **não** mostrar nada na bike).
- Pesquisa seção 5: "`watchStepCount(cb)`: passos desde a inscrição; "Pedometer updates will not be delivered while the app is in the background."" "`getStepCountAsync(start, end)`: **só iOS**". "Android: [...] pedir com `Pedometer.requestPermissionsAsync()`; sem histórico por intervalo → só conta enquanto o app está em primeiro plano."
**Ler antes:**
- `src/lib/cardioCadencia.ts` (T23: `CadenciaEstado`, `cadenciaVazia`, `abrirAssinatura`, `registrarPassos`, `fecharAssinatura`, `cadenciaAoVivoSpm`) e `src/lib/cardioActivity.ts` (`modalidade(tipo).temCadencia`, `usaKmh`).
- API instalada pela T21: `node_modules/expo-sensors/build/Pedometer.d.ts` (`isAvailableAsync`, `getPermissionsAsync`, `requestPermissionsAsync`, `watchStepCount(cb)` → `{ remove() }` com `{ steps }` desde a inscrição, `getStepCountAsync(start, end)` só iOS).
- `src/services/cardioTracking.ts` e `src/services/cardioPermissao.ts` (padrão de wrapper de módulo nativo que nunca lança: `try/catch` → valor neutro; formato `{ estado: 'concedida' | 'nao_perguntada' | 'negada' }`).
- `src/stores/useCardioGpsStore.ts` (zustand: `fase`, `tipo`, `draftId`, `sessao.pausa`, `origem`; seletor `gpsEmAndamento`; `limpar()` zera para `ocioso`). A cadência **não** muda este store: ela o observa com `useCardioGpsStore.subscribe(...)`.
- `src/hooks/useActiveWorkoutHeartbeat.ts` (padrão de `AppState.addEventListener('change', ...)` com limpeza).
- `app/cardio/ativo.tsx` inteiro: `comecar()` (iniciar a gravação), `MetricasComTick` (tick de 1 s que recalcula as métricas), `tipoParam`, `usaKmh`.
- `src/components/cardio/MetricasAoVivo.tsx` (grade: linha 1 "km", "ritmo atual"/"km/h agora", "ritmo médio"/"km/h média"; linha 2 "≈ kcal", "km fechados"; componente `Celula`).
- Visual: `.specs/features/2026-12-19-cardio/assets/cardio-poc-celular.html`, tela "Ao vivo".
**Pronto quando:**
- `src/services/cardioPedometro.ts` (nunca lança; falha → valor neutro): `pedometroDisponivel(): Promise<boolean>`; `statusPermissaoPedometro()` e `pedirPermissaoPedometro()` → `'concedida' | 'negada' | 'nao_perguntada'`; `observarPassos(cb: (passosDesdeAssinatura: number) => void): { remove(): void } | null`; `passosEntre(inicio: Date, fim: Date): Promise<number | null>` (só iOS via `getStepCountAsync`; Android ou erro → `null`).
- `src/stores/useCadenciaStore.ts` (zustand): estado `{ draftId: string | null; estado: CadenciaEstado; ativa: boolean }` (`ativa` = há cadência para mostrar nesta atividade: modalidade com `temCadencia`, sensor disponível e permissão concedida) e:
  - `prepararCadencia(tipo): Promise<void>` — só em modalidade com `temCadencia`: confere `pedometroDisponivel()`; disponível e permissão `nao_perguntada` → `pedirPermissaoPedometro()`; nunca lança nem bloqueia o início (qualquer resposta segue).
  - `ligarCadencia(): void` — idempotente (trava de módulo), assina `useCardioGpsStore.subscribe` e o `AppState`. Regra única: há assinatura do pedômetro **se e só se** fase `gravando`/`pausado` com `origem === 'execucao'`, `modalidade(tipo).temCadencia`, sensor disponível, permissão concedida (conferida com `statusPermissaoPedometro()`, sem pedir, quando ainda não se sabe — ex.: depois de "Continuar" na recuperação) e `AppState` `active`. Abre com `abrirAssinatura` e cada evento chama `registrarPassos(estado, steps, Date.now(), sessao.pausa === null)`; ao perder a condição, remove a inscrição e chama `fecharAssinatura`.
  - `draftId` do GPS mudou → zera para `cadenciaVazia()` com o novo `draftId`; fase `ocioso` (depois do `limpar()`) → zera tudo; fase `finalizado` → fecha a assinatura e **mantém** o estado (o resumo da T27 lê).
- `app/cardio/ativo.tsx`: chama `ligarCadencia()` ao montar; em `comecar()`, antes do `iniciar(...)`, `await useCadenciaStore.getState().prepararCadencia(tipoParam)` (sem `try` extra: não lança); `MetricasComTick` passa `cadenciaSpm` para a `MetricasAoVivo`: `undefined` quando `!ativa` (célula some), senão `cadenciaAoVivoSpm(estado, Date.now())` (`null` = aquecendo). Nada mais muda na tela.
- `src/components/cardio/MetricasAoVivo.tsx`: nova prop opcional `cadenciaSpm?: number | null`; com `cadenciaSpm !== undefined` a linha 2 fica "≈ kcal", "passos/min" (`testID="cardio-cadencia-ao-vivo"`, valor ou "—" enquanto `null`), "km fechados"; sem a prop, igual a hoje.
- `npx tsc --noEmit` limpo.
**Verificar:** `npx tsc --noEmit`, `npx eslint src/services/cardioPedometro.ts src/stores/useCadenciaStore.ts app/cardio/ativo.tsx src/components/cardio/MetricasAoVivo.tsx`, `npx vitest run` verde. Roteiro para o chat principal (dev client novo), comparando com `assets/cardio-poc-celular.html` tela "Ao vivo": **Simulador iOS** → "Iniciar cárdio" → Corrida → "Iniciar com GPS" → "Iniciar" → conferir o caminho "sem sensor": no Simulador `CMPedometer.isStepCountingAvailable()` devolve false, então `pedometroDisponivel()` dá false, `prepararCadencia` não pede permissão e `ativa` fica false → **não aparece diálogo de Movimento e a célula de cadência some**, e o resto da tela funciona; Bike → também nenhuma célula de cadência. **Aparelho físico iOS e Android** (não dá no Simulador): o diálogo de Movimento (iOS) / "Atividade física" (Android) ao iniciar corrida/caminhada → "Permitir" → a grade mostra "passos/min" com o número real; negar em outra rodada (iOS: Ajustes → Privacidade → Movimento) → a célula some e o resto funciona.
**Notas:**
- Pedômetro só entrega eventos com o app em primeiro plano (nas duas plataformas): com a tela bloqueada a cadência ao vivo para e volta ao desbloquear; o tempo fora entra como falta de cobertura (o iOS recupera o total pelo `getStepCountAsync` no resumo).
- O estado da cadência fica só em memória (não vai ao SQLite): se o app morrer, no Android a média some por falta de cobertura; no iOS o resumo usa o `getStepCountAsync`. Não mexa no `cardioDraft.ts` nem no store do GPS.
- Nunca chame `pedirPermissaoPedometro()` fora do toque em "Iniciar"/"Começar assim mesmo" (contexto claro para o usuário).
- Não use `Pedometer` na task de localização em segundo plano.
- Não forçar a célula de cadência para o teste passar no Simulador.

---

### T25 — Arte do card de compartilhar (Foto e Mapa, Story e Feed) e store de entrada
**Onda:** 11 · **Visual:** não · **Depende de:** T21, T22 · **Status:** finalizado
**O quê:** O card visual que vira a imagem: fundo Foto (asset embutido, ampliado no Story) ou Mapa (snapshot real do mapa com a rota verde por cima; se o snapshot falhar, a rota em SVG sobre fundo escuro), logo do Persona Fit no canto superior esquerdo, nome da atividade em caixa alta, 3 números grandes com rótulos pequenos numa faixa escurecida/desfocada embaixo, e no modo Foto a rota em traço branco fino no canto inferior direito. Mais o store mínimo que leva os dados do resumo/detalhe até a tela de compartilhar.
**Arquivos:** `src/components/cardio/compartilhar/CardCompartilhar.tsx`, `src/components/cardio/compartilhar/MapaSnapshot.tsx`, `src/components/cardio/compartilhar/RotaCard.tsx`, `src/stores/useCompartilharCardioStore.ts`
**Da spec:**
- CA-20: "Story 1080×1920 e Feed 1080×1350; fundo **Foto** (asset embutido) ou **Mapa** (mapa real com a rota; se o snapshot falhar, a rota em SVG sobre fundo escuro)." "Logo do Persona Fit no canto superior esquerdo; nome da atividade em caixa alta; 3 números grandes (distância, duração, calorias) com rótulos pequenos; no modo Foto a rota em traço branco fino no canto inferior direito." ""Esconder início e fim" (corta 200 m de cada ponta) **ligado** por padrão."
- Dev: "no Story a foto é ampliada para a pessoa ocupar o quadro e há uma faixa escurecida/desfocada embaixo com os dados"; "Mapa (snapshot do MapaRota via takeSnapshot do react-native-maps; se falhar, a rota em SVG sobre fundo escuro)"; "fonte condensada (a POC usa Barlow Condensed; se não houver fonte no app, usar a do sistema em peso forte)".
- Créditos da foto: James Lee, Unsplash License, https://unsplash.com/photos/a-blurry-photo-of-a-person-running-_QvszySFByg.
- POC (`cardio-poc-celular.html`): marca = logo redondo + "PERSONA FIT" (itálico, negrito, espaçado, sombra); Story: título e rota na mesma linha acima dos números (rota 24% da largura, à direita); Feed: rota (40%) acima do título, alinhada à direita; números em 3 colunas (esquerda, centro, direita); modo Mapa: véu `rgba(4,5,7,.55) → .35 (45%) → .8`, rota verde `#39FF14` 3,5 com halo `rgba(57,255,20,.25)` 9, marcador de início (branco com borda verde) só sem corte e marcador de fim verde; modo Foto: rota branca 2,6 com halo `rgba(0,0,0,.35)` 5,5, véu do Feed `transparente até 55% → rgba(0,0,0,.6)` e do Story `transparente até 70% → rgba(0,0,0,.35)`; faixa de dados com desfoque e escurecimento (`blur(12px) brightness(.72)`) e borda de cima esmaecida.
**Ler antes:**
- `src/lib/cardioCompartilhar.ts` (T22: `CardioParaCompartilhar`, `FormatoCard`, `FundoCard`, `esconderPontas`, `numerosCard`, `tituloCard`, `rotuloAcessivelCard`, `medidasCard`, `enquadrarFoto`, `FOTO_STORY`, `FOTO_FEED`, `LimitesMapa`, `projetarNoMapa`) e `src/lib/polyline.ts` (`decodePolyline`, `rotaParaPathSvg`, `Ponto`).
- `.specs/features/2026-12-19-cardio/assets/cardio-poc-celular.html` linhas 117-142 (CSS) e 679-714 (`CardShare`).
- `src/components/cardio/MapaRota.tsx` (MapView com `ref`, `fitToCoordinates` com `edgePadding` no `onMapReady`, `propsMapaEscuro`, sem scroll/zoom) e `src/components/cardio/mapaEstilo.ts` (`propsMapaEscuro`, `containerMapa`, `paraCoords`).
- Tipos do `react-native-maps` 1.20.1: `node_modules/react-native-maps/lib/MapView.d.ts` (`takeSnapshot(args: SnapshotOptions): Promise<string>` na linha ~653 com `{ width, height, format: 'png', quality, result: 'file' }`, `getMapBoundaries()`, `onMapReady`, `onMapLoaded` (Android), `fitToCoordinates`).
- `src/components/cardio/MiniRota.tsx` (como o projeto desenha rota com `react-native-svg`: `Svg` + `Path`, decodificação defensiva).
- `src/components/ui/Logo.tsx` e `src/components/ui/logo-symbol.png` (símbolo do Persona Fit, 512×512 **com transparência**: é o logo a usar; alternativa `assets/logotipo.png`, 1024×1024 com transparência).
- `src/lib/theme.ts` (`colors.accent` `#39FF14`, `colors.bg`, `colors.bgDeep`).
- Visual: `.specs/features/2026-12-19-cardio/assets/cardio-poc-celular.html`, tela "Compartilhar" (Foto e Mapa, Story e Feed); foto `assets/cardio/pernas-corrida.jpg` (copiada pela T21).
**Pronto quando:**
- `src/stores/useCompartilharCardioStore.ts` (zustand): `{ dados: CardioParaCompartilhar | null; abrir(dados): void; limpar(): void }` (só memória; a tela de compartilhar lê daqui).
- `RotaCard`: props `{ pontos: { x: number; y: number }[] | null; path?: string; largura; altura; variante: 'branca' | 'verde'; medidas }`; desenha o halo e o traço com `strokeLinecap`/`strokeLinejoin` `round` (branca: halo `rgba(0,0,0,.35)` + `#FFFFFF`; verde: halo `rgba(57,255,20,.25)` + `colors.accent`); menos de 2 pontos → `null`.
- `MapaSnapshot`: props `{ pontos: Ponto[]; largura; altura; area: { x; y; largura; altura }; onPronto(r: { uri: string; limites: LimitesMapa }): void; onFalha(): void }`. Renderiza um `MapView` (tema escuro do `propsMapaEscuro`, sem gestos, **sem** polyline nem marcadores) do tamanho do card (`largura`/`altura` = as do `CardCompartilhar`, ou seja, a largura real de captura, nunca a da prévia reduzida), enquadra a rota com `fitToCoordinates` usando `edgePadding` que deixa a rota dentro de `area`, espera os tiles (Android `onMapLoaded`; iOS `onMapReady` + ~1,2 s), lê `getMapBoundaries()` e chama `takeSnapshot({ width: largura, height: altura, format: 'png', quality: 1, result: 'file' })` → `onPronto({ uri, limites })`. Erro ou mais de 8 s sem resposta → `onFalha()`. Chama só uma vez por montagem.
- `CardCompartilhar` (`forwardRef` para a `View` raiz com `collapsable={false}`, que é o que a T26 captura): props `{ dados: CardioParaCompartilhar; formato: FormatoCard; fundo: FundoCard; esconderInicioFim: boolean; largura: number; onProntoMudou?: (pronto: boolean) => void; testID?: string }`. `largura` é a largura **real** do card em dp, a da captura (`ARTE[formato].largura / PixelRatio.get()`, ex.: 360 dp com PixelRatio 3), e não a da prévia: a T26 mostra o card reduzido com `transform: scale` num wrapper externo. O componente não aplica escala nem transform próprio.
  - Medidas por `medidasCard(formato, largura)`; rota = `decodePolyline(dados.polyline)` passada por `esconderPontas` quando `esconderInicioFim`.
  - **Foto:** `Image` da `require`/import de `assets/cardio/pernas-corrida.jpg` (comentário com o crédito James Lee / Unsplash License / link) posicionado por `enquadrarFoto` (Story `FOTO_STORY`, Feed `FOTO_FEED`); véu em `LinearGradient` (`expo-linear-gradient`, já instalado) com as paradas da POC; rota `RotaCard` branca (via `rotaParaPathSvg`) no canto inferior direito (Story: na linha do título; Feed: acima do título), com a largura `medidas.rotaLargura` e altura proporcional.
  - **Mapa:** enquanto não há snapshot, o `MapaSnapshot` ocupa o fundo; com o snapshot, troca por `Image` do `uri` e desenha a rota verde por cima com `projetarNoMapa(pontos, limites, largura, altura)`, marcador de início (branco, borda verde) só quando a rota **não** foi cortada e marcador de fim (verde); véu do modo Mapa. Falhou → fundo escuro (`colors.bgDeep`) com a rota verde por `rotaParaPathSvg` dentro de `medidas.areaRotaMapa`. Sem polyline, o fundo Mapa não é oferecido (a T26 desabilita o chip), mas o componente não quebra: cai no fundo escuro sem rota.
  - **Faixa de dados** (Story nos dois fundos; Feed no Mapa; no Feed com Foto o véu basta): faixa absoluta embaixo, altura `medidas.faixaAltura`, com `overflow: hidden` contendo a mesma imagem de fundo na mesma posição com `blurRadius` (~12) e escurecida (`rgba(0,0,0,.28)`), e um `LinearGradient` de transparente para a cor da faixa nos ~34 px de cima (borda esmaecida). Nada de `BlurView` (no Android a captura de `BlurView` não é confiável).
  - **Marca:** `Image` do `logo-symbol.png` (redondo, `medidas.logo`) + "PERSONA FIT" (itálico, negrito, `letterSpacing` ~0,08 × fonte, sombra de texto) no canto superior esquerdo (`medidas.margem`).
  - **Textos:** título `tituloCard` e `numerosCard` em branco, fonte condensada do sistema em peso forte: `Platform.select({ ios: 'AvenirNextCondensed-Bold', android: 'sans-serif-condensed' })` (Android com `fontWeight: '700'`), tamanhos e espaçamentos de `medidasCard`, `fontVariant: ['tabular-nums']` nos números, rótulos com `letterSpacing` ~0,22 × fonte e opacidade .9; 3 colunas alinhadas à esquerda, ao centro e à direita.
  - `accessibilityLabel` = `rotuloAcessivelCard(dados, fundo)`; `onProntoMudou(true)` quando a arte está completa (Foto: imagem carregada (`onLoad`); Mapa: snapshot pronto ou fallback desenhado), `false` enquanto carrega. Trocar formato, fundo ou "esconder" refaz o snapshot do Mapa (o enquadramento muda).
- Nenhum componente chama Supabase nem envia nada pela rede.
- `npx tsc --noEmit` limpo.
**Verificar:** `npx tsc --noEmit`, `npx eslint src/components/cardio/compartilhar/CardCompartilhar.tsx src/components/cardio/compartilhar/MapaSnapshot.tsx src/components/cardio/compartilhar/RotaCard.tsx src/stores/useCompartilharCardioStore.ts`, `npx vitest run` verde. Tela conferida pelo chat principal no Simulador iOS depois da T26 (tela "Compartilhar"), comparando com `assets/cardio-poc-celular.html` tela "Compartilhar" nos 4 casos (Foto/Mapa × Story/Feed).
**Notas:**
- **Por que a rota do Mapa é desenhada por nós:** o `takeSnapshot` pode não incluir overlays (polyline/marcadores) de forma igual nas duas plataformas, e o `react-native-view-shot` não captura `MapView` no Android (pesquisa 7.1). Snapshot só do mapa base + rota em SVG projetada com os limites lidos depois do `fitToCoordinates` dá o mesmo resultado em iOS e Android.
- O `MapView` do `MapaSnapshot` fica **dentro** do card, na posição do fundo (não fora da tela com `left: -9999`: o Google Maps no Android pode não carregar tiles fora da janela). Depois do snapshot ele desmonta.
- Android sem `GOOGLE_MAPS_ANDROID_KEY` (pendência do dev) mostra mapa em branco: o snapshot sai cinza. Não há como detectar; o teste visual é no iOS (Apple Maps, sem chave).
- No iOS o snapshot do Apple Maps traz o selo legal do mapa: não remover.
- O card é desenhado em dp proporcionais à largura (`medidasCard`): o preview na tela e a captura em 1080 px têm o mesmo layout. Não use tamanhos fixos.
- **Resolução:** o `takeSnapshot` recebe `width`/`height` em dp do `MapView`, que tem a largura real do card (ex.: 360×640 dp com PixelRatio 3 → 1080×1920 px). Se o snapshot fosse tirado no tamanho da prévia (~260 dp no Story), o mapa sairia borrado ao ampliar para 1080 px. A redução para a prévia é um `transform` num ancestral (T26) e não muda o layout nem o tamanho do snapshot.
- Sem fonte nova (nada de `expo-font`/Barlow): se `AvenirNextCondensed-Bold` não existir em algum iOS, o sistema cai na fonte padrão sem quebrar.
- **`pronto` no fundo Foto:** `onProntoMudou(true)` depende do `onLoad` do `Image`. Ao trocar o formato (Story/Feed) ou o "Esconder início e fim", o mesmo `Image` com o mesmo `require` pode não disparar `onLoad` de novo, e o botão "Compartilhar" (T26) ficaria desabilitado para sempre. Regra: no modo Foto, só voltar `pronto` para `false` quando o fundo **muda para** Foto (ou remontar o `Image` com `key` por formato); nunca ao trocar formato ou "esconder" se a foto já carregou.

---

### T26 — Tela "Compartilhar": prévia, opções, captura em 1080 px e envio pelo sistema
**Onda:** 12 · **Visual:** não · **Depende de:** T21, T22, T25 · **Status:** finalizado
**O quê:** A tela `app/cardio/compartilhar.tsx` com a prévia do card, os chips de fundo (Foto/Mapa) e de formato (Story 9:16/Feed 4:5), o switch "Esconder início e fim" ligado por padrão e o botão "Compartilhar". O botão captura o card em PNG de 1080×1920 ou 1080×1350 no aparelho, com o card renderizado na resolução real e só reduzido na tela, e abre o menu de compartilhamento do sistema. Os botões de entrada ("Compartilhar imagem" no resumo e no detalhe) são da T27.
**Arquivos:** `app/cardio/compartilhar.tsx`, `src/services/cardioCompartilhar.ts`
**Da spec:**
- CA-20: "Story 1080×1920 e Feed 1080×1350; fundo **Foto** (asset embutido) ou **Mapa**". ""Esconder início e fim" (corta 200 m de cada ponta) **ligado** por padrão." "Gerado no aparelho (view-shot) e enviado pelo compartilhamento do sistema. Nada sobe ao servidor."
- Dev: "Entrada: botão Compartilhar no resumo pós-atividade (app/cardio/resumo.tsx) e no detalhe do cárdio." (as duas entradas são da T27; esta tarefa cria a rota que elas abrem)
- Textos da POC (tela "Compartilhar", linhas 716-735): título "Compartilhar", subtítulo "Story 1080×1920" ou "Feed 1080×1350"; chips "Foto" e "Mapa"; linha "Esconder início e fim" com "Corta 200 m de cada ponta da rota" e switch; chips "Story 9:16" e "Feed 4:5"; botão "Compartilhar"; rodapé "Card montado e capturado no celular. Nada sobe para o servidor."
- Pesquisa 7.2: "`captureRef(ref, { format: 'png', quality: 1, result: 'tmpfile', width: 1080/PixelRatio.get(), height: 1920/PixelRatio.get() })` → arte 1080×1920 (Stories) ou 1080×1350 (feed)"; "`Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Compartilhar atividade' })` → menu nativo (Instagram, WhatsApp...)"; "Salvar na galeria (`expo-media-library`) é opcional [...] deixar para depois; o menu de compartilhar já tem "Salvar imagem" no iOS."
**Ler antes:**
- `src/components/cardio/compartilhar/CardCompartilhar.tsx` (T25: props `dados`, `formato`, `fundo`, `esconderInicioFim`, `largura` (largura **real** do card, a de captura), `onProntoMudou`, `ref` para captura) e `src/stores/useCompartilharCardioStore.ts` (T25: `dados`, `abrir`, `limpar`).
- `src/lib/cardioCompartilhar.ts` (T22: `ARTE`, `opcoesCaptura(formato, pixelRatio)`, `FormatoCard`, `FundoCard`).
- API instalada pela T21: `node_modules/react-native-view-shot/src/index.d.ts` (ou `lib/index.d.ts`: `captureRef(ref, options)`), `node_modules/expo-sharing/build/Sharing.d.ts` (`isAvailableAsync`, `shareAsync(url, { mimeType, dialogTitle, UTI })`).
- `src/components/cardio/CardioTelaHeader.tsx` (cabeçalho pronto: props `titulo`, `subtitulo`, `voltarTestID`; voltar com `router.back()`), `app/cardio/index.tsx` (tela empilhada com `Screen variant="hero" edges={["top","bottom"]}` + `CardioTelaHeader`) e a função `LinhaAutoPausa` de `app/cardio/ativo.tsx` (padrão de linha com título, descrição e `Switch` com as cores do tema).
- `src/components/ui/SegmentedControl.tsx`, **só como referência visual**: copie as classes e a sombra do `SegmentedVariant` (container `flex-row rounded-2xl border border-border bg-surface-muted p-1`; opção ativa `bg-surface-raised` com sombra `colors.accent` e texto `text-accent`; inativa `text-text-dim`; `minHeight: 44`). **Não importe nem altere** esse componente: o tipo `Option` dele é só `{ value, label }`, sem `disabled` nem `testID`.
- `src/components/ui/Button.tsx` (`variant` `'primary' | 'secondary' | 'ghost' | 'danger'`, `loading`, `disabled`, `fullWidth`, prop `icon`).
- Visual: `.specs/features/2026-12-19-cardio/assets/cardio-poc-celular.html`, tela "Compartilhar".
**Pronto quando:**
- `src/services/cardioCompartilhar.ts`: `capturarCard(ref, formato)` → `captureRef(ref, opcoesCaptura(formato, PixelRatio.get()))` devolvendo o `uri` do PNG temporário; `compartilharImagem(uri)` → se `!(await Sharing.isAvailableAsync())` lança `Error('compartilhar_indisponivel')`; senão `Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Compartilhar atividade', UTI: 'public.png' })`. Nenhuma chamada de rede.
- `app/cardio/compartilhar.tsx`:
  - Lê `dados` do `useCompartilharCardioStore`; sem dados → `router.back()` (ou volta para a aba Treino se não houver para onde voltar). Limpa o store ao desmontar.
  - Cabeçalho "Compartilhar" com subtítulo "Story 1080×1920" / "Feed 1080×1350" e voltar.
  - **Prévia reduzida, captura em tamanho real:** `larguraCaptura = ARTE[formato].largura / PixelRatio.get()` e `alturaCaptura = ARTE[formato].altura / PixelRatio.get()` (dp; ex.: 360×640 no Story com PixelRatio 3). `larguraPrevia` = largura da tela − 40 dp no Feed; no Story limitada para caber com os controles (altura máxima ~55% da tela, largura = altura × 9/16). `escala = larguraPrevia / larguraCaptura`. Estrutura:
    - container visível com `width: larguraPrevia`, `height: larguraPrevia × alturaCaptura / larguraCaptura`, `overflow: 'hidden'`, centralizado;
    - dentro, um wrapper `position: 'absolute'`, `left: 0`, `top: 0`, `width: larguraCaptura`, `height: alturaCaptura`, com `transform: [{ scale: escala }]` e `transformOrigin: 'top left'` (RN 0.81 suporta; alternativa equivalente: sem `transformOrigin`, deslocar com `left/top = (tamanhoPrevia − tamanhoCaptura) / 2`);
    - dentro do wrapper, o `CardCompartilhar` (`ref` da captura, `testID="cardio-card-preview"`) com `largura={larguraCaptura}`. O `ref` capturado é o do card, **nunca** o do wrapper com transform.
  - Chips de fundo e de formato **locais**, definidos neste arquivo (`ChipsOpcao` com opções `{ valor, rotulo, testID, desabilitado? }`), com o visual do `SegmentedVariant` (acima); opção desabilitada com opacidade ~0,4, sem `onPress` e `accessibilityState={{ disabled: true }}`; cada opção com `accessibilityRole="button"` e `accessibilityState.selected`.
  - Chips de fundo "Foto" (`testID="cardio-shr-foto"`) e "Mapa" (`testID="cardio-shr-mapa"`), padrão Foto. Sem `polyline`, o "Mapa" fica desabilitado e o switch de esconder some.
  - Linha "Esconder início e fim" / "Corta 200 m de cada ponta da rota" com `Switch` (`testID="cardio-shr-esconder"`), **ligado** por padrão.
  - Chips "Story 9:16" (`testID="cardio-shr-story"`) e "Feed 4:5" (`testID="cardio-shr-feed"`), padrão Story.
  - Botão "Compartilhar" (`testID="cardio-shr-enviar"`): desabilitado enquanto `onProntoMudou` não deu `true`; com loading e trava contra duplo toque; `capturarCard` → `compartilharImagem`; fechar o menu do sistema sem escolher não é erro. Erro `compartilhar_indisponivel` → `alert.showAlert({ title: 'Compartilhamento indisponível', message: 'Este aparelho não permite compartilhar imagens agora.', type: 'warning' })`; outros erros → `alert.showError(err)`.
  - Rodapé "Card montado e capturado no celular. Nada sobe para o servidor."
- A imagem gerada tem exatamente 1080×1920 (Story) ou 1080×1350 (Feed), com texto e mapa nítidos: o card é renderizado com a largura real de captura, e não ampliado de uma prévia de ~260 dp.
- `npx tsc --noEmit` limpo.
**Verificar:** `npx tsc --noEmit`, `npx eslint app/cardio/compartilhar.tsx src/services/cardioCompartilhar.ts`, `npx vitest run` verde. Roteiro para o chat principal no Simulador iOS (Maestro, dev client novo), comparando com `assets/cardio-poc-celular.html` tela "Compartilhar" (a entrada pelo detalhe e pelo resumo vem da T27, na mesma onda): aba Treino → "Último cárdio" GPS → detalhe → "Compartilhar imagem" → tela "Compartilhar" com subtítulo "Story 1080×1920", card com a foto, logo, "CORRIDA" e os 3 números, rota branca no canto, prévia inteira visível (não cortada pela escala) → "Mapa" → mapa real com a rota verde (sem marcador de início com "Esconder início e fim" ligado; desligar mostra o início) → "Feed 4:5" → subtítulo "Feed 1080×1350" → "Compartilhar" abre o menu do sistema → "Salvar imagem" → conferir na Fotos (ou pelos metadados via `xcrun simctl`) que a imagem tem 1080×1920 (Story) e 1080×1350 (Feed) e que texto e mapa estão nítidos ao ampliar. Cárdio manual: "Mapa" desabilitado e sem o switch de esconder.
**Notas:**
- **Por que renderizar em tamanho real:** o `captureRef` com `width = 1080/PixelRatio` só redimensiona o bitmap da view. Se a view capturada tivesse o tamanho da prévia (~260 dp no Story, ~780 px), o resultado seria ampliado para 1080 px e sairia borrado, e o `takeSnapshot` do `MapaSnapshot` (T25), que usa o tamanho do card, também. Com o card no tamanho real (`larguraCaptura` dp × PixelRatio = 1080 px), a captura sai nativa. O `transform: scale` fica num **ancestral** e não entra na captura (o view-shot desenha a view pelo próprio layout).
- Se mesmo assim a imagem não sair com 1080 px de largura (confira com `Image.getSize(uri)` durante o teste), corrija **nesta tela** (ex.: arredondamento de `larguraCaptura`) e registre no commit. Não altere `src/lib/cardioCompartilhar.ts` (é da T22): se `opcoesCaptura` precisar mudar, avise o chat principal.
- Android: o `MapView` dentro de um ancestral com `transform: scale` pode desenhar a prévia fora de escala. O `takeSnapshot` não é afetado, mas se a prévia quebrar no Android registre a observação no commit. O teste visual é no iOS.
- Nada vai para Supabase/Storage: o PNG fica no diretório temporário do app.
- Não adicione `expo-media-library` ("Salvar imagem" já vem no menu do sistema).
- Os botões "Compartilhar imagem" do resumo e do detalhe são da T27 (mesma onda). Esta tarefa não mexe em `app/cardio/[id].tsx`, `CardioDetalheScreen.tsx` nem `CardioDetailView.tsx`.

---

### T27 — Resumo e detalhe: cadência média e botões "Compartilhar imagem"
**Onda:** 12 · **Visual:** não · **Depende de:** T22, T23, T24, T25 · **Status:** finalizado
**O quê:** No resumo pós-atividade: calcular a cadência média (iOS pelo total de passos da janela; Android pelos passos contados quando a cobertura foi de pelo menos 80%), mostrar "passos/min" e enviá-la no payload, sem perder a cadência se a pessoa salvar antes de o cálculo terminar. Incluir o botão "Compartilhar imagem" que abre a tela de compartilhar com os números da atividade. No detalhe do cárdio (dono e professor), mostrar "Cadência média" quando houver; para o dono, botão "Compartilhar imagem" antes de "Excluir cárdio".
**Arquivos:** `app/cardio/resumo.tsx`, `src/lib/cardioResumo.ts`, `src/lib/cardioResumo.test.ts`, `src/components/cardio/CardioDetailView.tsx`, `src/components/cardio/CardioDetalheScreen.tsx`, `src/components/cardio/types.ts`, `app/cardio/[id].tsx`
**Da spec:**
- CA-21: "Pedômetro: passos/min ao vivo em corrida e caminhada." "Negou ou sem sensor → a métrica some, o resto funciona. Bike: mostra km/h, sem RPM."
- Dev: "média no resumo/detalhe".
- CA-20 + dev: "Entrada: botão Compartilhar no resumo pós-atividade (app/cardio/resumo.tsx) e no detalhe do cárdio."
- CA-05: o professor vê "números e, quando houver, a rota" (a cadência média entra nos números; o professor **não** compartilha).
- POC (tela "Resumo", linhas 653 e 667 do `cardio-poc-celular.html`): célula com o número e "passos/min" (só fora da bike); botão "Compartilhar imagem" (ícone de compartilhar) entre "Salvar como treino" e "Descartar".
- Pesquisa seção 5: "iOS: `getStepCountAsync(início, fim)` → `cadência média = passos / moving_s × 60`. Confiável." "Android: [...] no resumo, só se houver cobertura ≥ 80 % do tempo; caso contrário omitir."
**Ler antes:**
- `app/cardio/resumo.tsx` inteiro: carregamento por `fase`/`hidratar` (dois `useEffect` nas linhas ~61-95), `rota` e `metricas` por `useMemo` (linhas ~100-104), o **retorno antecipado** de carregamento na linha ~106 (`if (!pronto || !sessao || !metricas) return ...`), grade `Numero` com "em movimento", "tempo total", "≈ kcal", "km/h máx.", `salvar()` (linha ~127, trava `travado`, `montarPayloadResumo`), botões "Salvar como treino" e "Descartar", `limpar()` do store do GPS depois de salvar.
- `src/lib/cardioResumo.ts` (`montarPayloadResumo` → `montarPayloadGps`) e `src/lib/cardioResumo.test.ts` (como a sessão finalizada e os pontos são montados no teste).
- `src/lib/cardioSessao.ts` linhas 28-36 (`SessaoGps`: `iniciadoEm`, `finalizadoEm`, `movimentoAcumuladoMs`, `movimentoDesde`, `pausa`; **não guarda** a lista de intervalos em movimento).
- `src/lib/cardioActivity.ts` (T23: `montarPayloadGps({ ..., cadencia?: { passos; mediaSpm } | null })`, `modalidade(tipo).temCadencia`).
- `src/lib/cardioCadencia.ts` (T23: `cadenciaParaSalvar({ passosIos, estado, totalMs, movingS })`, `formatCadencia`, `formatPassos`).
- `src/stores/useCadenciaStore.ts` (T24: `draftId`, `estado`, `ativa`) e `src/services/cardioPedometro.ts` (T24: `passosEntre(inicio, fim)` só iOS, nunca lança).
- `src/lib/cardioCompartilhar.ts` (T22: `dadosParaCompartilhar`) e `src/stores/useCompartilharCardioStore.ts` (T25: `abrir(dados)`).
- `src/components/cardio/CardioDetailView.tsx` (props `cardio`, `onDelete`, `deleting`; grade `Numero` com `rotulo`, `valor`, `nota`; `valido`; seções "Rota" e "Notas"; botão "Excluir cárdio" `variant="danger"` no fim, linhas ~155-166), `src/components/cardio/CardioDetalheScreen.tsx` (props `onDelete`/`deleting` repassadas ao `CardioDetailView`; mesma tela para dono e professor) e `src/components/cardio/types.ts` (`CardioExibivel`; `CardioActivity` em `src/types/database.ts` já tem `steps` e `avg_cadence_spm`).
- `app/cardio/[id].tsx` (dono: `ehDono`, `cardio` do `useCardioDetail`, `onDelete={ehDono ? confirmarExclusao : undefined}`).
**Pronto quando:**
- `src/lib/cardioResumo.ts`: `montarPayloadResumo` aceita `cadencia?: { passos: number; mediaSpm: number } | null` e repassa para `montarPayloadGps`. Teste novo em `cardioResumo.test.ts`: com cadência numa corrida o payload leva `steps` e `avg_cadence_spm`; sem cadência, ambos `null`; bike com cadência → `null`. Testes antigos verdes.
- `app/cardio/resumo.tsx`:
  - **Cálculo da cadência, com hooks antes do retorno antecipado:** o `useState`/`useRef`/`useEffect` da cadência ficam **acima** do `if (!pronto || !sessao || !metricas) return ...` (linha ~106), junto dos outros hooks; hook depois desse `return` quebra a regra dos hooks. O efeito roda quando `pronto` e `metricas` existem, uma vez por `draftId`. Com `modalidade(sessao.tipo).temCadencia`, cria uma promessa `calcularCadencia()`: `passosIos = await passosEntre(new Date(sessao.iniciadoEm), new Date(sessao.finalizadoEm))` e `cadenciaParaSalvar({ passosIos, estado: useCadenciaStore.getState().draftId === draftId ? useCadenciaStore.getState().estado : null, totalMs: metricas.totalS × 1000, movingS: metricas.movimentoS })`. Sem `temCadencia`, a promessa resolve `null` na hora. A promessa fica num `useRef` (`calculoCadencia.current`) e o resultado vai para o estado `cadencia` (com guarda `vivo` contra desmontagem).
  - **Salvar não perde a cadência:** `salvar()`, logo depois da trava `travado`, faz `const cad = calculoCadencia.current ? await calculoCadencia.current : cadencia` e passa `cad` para `montarPayloadResumo` (o envio pela fila leva junto). O botão "Salvar como treino" continua habilitado: tocar antes de o cálculo terminar só espera a promessa, que nunca rejeita porque `passosEntre` não lança. Na dúvida, envolva com `.catch(() => null)`.
  - Com `cadencia`, a grade ganha a célula `Numero` "passos/min" com o número (`testID="cardio-resumo-cadencia"`); sem, não aparece nada (bike, negou, sem sensor, cobertura baixa ou cálculo ainda rodando).
  - Botão "Compartilhar imagem" (`variant="secondary"`, ícone `Share2` de `lucide-react-native`, `testID="cardio-gps-compartilhar"`) entre "Salvar como treino" e "Descartar", desabilitado durante o envio: `useCompartilharCardioStore.getState().abrir(dadosParaCompartilhar({ tipo: sessao.tipo, distanceM: metricas.distanciaM, elapsedS: metricas.totalS, movingS: metricas.movimentoS, kcal: metricas.kcal, polyline: rota?.polyline ?? null }))` + `router.push('/cardio/compartilhar' as Href)`. Compartilhar não salva nem descarta: a pessoa volta ao resumo e segue.
- `src/components/cardio/types.ts`: `CardioExibivel` ganha `steps: number | null` e `avg_cadence_spm: number | null` (mesmos nomes da tabela; `CardioActivity` continua atribuível).
- `src/components/cardio/CardioDetailView.tsx`:
  - Com `avg_cadence_spm` válido > 0 e `modalidade(activity_type).temCadencia`, `Numero` "Cadência média" com `formatCadencia(avg_cadence_spm)` e, com `steps` > 0, nota `formatPassos(steps)` (`testID="cardio-detalhe-cadencia"`). Sem cadência, nada muda. Vale para o dono e para o professor (mesmo componente).
  - Nova prop opcional `onCompartilhar?: () => void`: quando existe, botão "Compartilhar imagem" (`variant="secondary"`, ícone `Share2`, `fullWidth`, `testID="cardio-compartilhar"`) depois das seções ("Rota"/"Notas") e **antes** de "Excluir cárdio", na mesma ordem do resumo (compartilhar antes da ação destrutiva).
- `src/components/cardio/CardioDetalheScreen.tsx`: nova prop opcional `onCompartilhar?: () => void`, repassada ao `CardioDetailView`. O professor não passa: nada muda para ele.
- `app/cardio/[id].tsx`: só para o dono (`ehDono`), `onCompartilhar` = `useCompartilharCardioStore.getState().abrir(dadosParaCompartilhar({ tipo: cardio.activity_type, distanceM: cardio.distance_m, elapsedS: cardio.elapsed_s, movingS: cardio.moving_s, kcal: cardio.calories_kcal, polyline: cardio.route_polyline }))` + `router.push('/cardio/compartilhar' as Href)`. Cárdio manual (sem rota) também compartilha, só com fundo Foto.
- `npx tsc --noEmit` limpo.
**Verificar:** `npx vitest run src/lib/cardioResumo.test.ts`, `npx vitest run` verde, `npx tsc --noEmit`, `npx eslint app/cardio/resumo.tsx src/lib/cardioResumo.ts src/lib/cardioResumo.test.ts src/components/cardio/CardioDetailView.tsx src/components/cardio/CardioDetalheScreen.tsx src/components/cardio/types.ts "app/cardio/[id].tsx"`. Roteiro para o chat principal no Simulador iOS (Maestro, dev client novo), comparando com `assets/cardio-poc-celular.html` telas "Resumo" e "Compartilhar": gravar uma corrida (City Run) com a permissão de Movimento concedida → parar → resumo com "Compartilhar imagem" entre "Salvar como treino" e "Descartar" → tocar abre "Compartilhar" com os números do resumo → voltar ao resumo → "Salvar como treino" logo em seguida (não pode travar nem perder dados) → detalhe do cárdio salvo com "Compartilhar imagem" acima de "Excluir cárdio" (no Simulador não há passos: a "Cadência média" não aparece; com passos reais, em aparelho, aparece "Cadência média" "N passos/min"). Bike: resumo sem "passos/min". Professor: detalhe do cárdio do aluno sem "Compartilhar imagem".
**Notas:**
- Não mostre cadência calculada de distância nem um "—" fixo: sem dado confiável, a célula some.
- O `useCadenciaStore` guarda só a atividade atual; confira `draftId` antes de usar o estado (depois de uma recuperação de rascunho num processo novo o estado está vazio: no Android a média some, no iOS o `passosEntre` resolve).
- O `limpar()` do store do GPS depois de salvar zera a fase para `ocioso`, e a T24 zera a cadência junto. Por isso o cálculo usa o estado lido antes de salvar, e o `salvar()` aguarda a promessa já criada em vez de recalcular.
- **Aproximação aceita no iOS:** `passosEntre(iniciadoEm, finalizadoEm)` conta também os passos dados durante as pausas, e a média divide pelo `movingS`. Quem anda pausado tem a cadência média um pouco inflada. A sessão (`SessaoGps`) não guarda a lista de intervalos em movimento, só o acumulado, então somar `getStepCountAsync` por intervalo exigiria mudar o modelo da sessão e o rascunho, fora do escopo. `cadenciaParaSalvar`/`cadenciaMediaSpm` já descartam médias fora de 1..300. No Android não acontece: a T24 só soma passos com `sessao.pausa === null`. Registre isso num comentário curto no `resumo.tsx`.
- `CardioDetailView`/`CardioDetalheScreen` ficam só nesta tarefa nesta onda; a T26 cria a tela `/cardio/compartilhar` (como `router.push` usa `as Href`, compila mesmo antes da rota existir).

---

## Correções do teste E2E (onda 13)

Achados do teste E2E no Simulador iOS (2026-12-19). Plano curto, duas tarefas **paralelas e sem arquivo em comum**.

## Ondas da correção

| Onda | Tarefas |
|---|---|
| 13 | T28 — Motor: auto-pausa por tempo sem leitura, "estou vivo" periódico e arredondamento único do tempo em movimento · T29 — Acabamento visual (folha embaixo, respiro no botão, mapas limpos, recentralizar) e permissão de movimento no início |

**Fora do escopo:** o plural "refeiçãoões" na Visão do aluno do professor não é do cárdio.

### T28 — Motor: auto-pausa, "estou vivo" e arredondamento do tempo em movimento
**Onda:** 13 · **Visual:** não · **Depende de:** T13, T16, T20, T27 · **Status:** finalizado
**O quê:** Três correções do motor de gravação. (1) A auto-pausa nunca dispara com a pessoa parada: `aplicarAutoPausa` exige ≥ 2 leituras numa janela de 10 s durante 8 s, mas `iniciarRastreio` usa `distanceInterval: 5` e o sistema para de mandar leituras quando a pessoa para (e GPS sumido por 15 min também não pausa). Detectar parada também por tempo sem ponto aceito. (2) A recuperação perde o tempo: `ultimoVivoEm` só avança em `processarLote` e `congelarParaRecuperacao` fecha o tempo em movimento nesse instante (gravou ~32 s, recuperou "0,01 km · 00:01"). Criar um "estou vivo" periódico. (3) O tempo em movimento difere 1 s entre o Resumo (19:28) e o detalhe (19:29): o resumo formata com `Math.floor` e o payload grava com `Math.round`.
**Arquivos:** `src/lib/cardioSessao.ts`, `src/lib/cardioSessao.test.ts`, `src/lib/cardioActivity.ts`, `src/lib/cardioActivity.test.ts`, `src/lib/cardioGpsStore.test.ts`, `src/services/cardioTracking.ts`, `src/stores/useCardioGpsStore.ts`
**Da spec:**
- CA-14: "auto-pausa (quando ligada) após ~8 s parado."
- CA-12: "Continua gravando com a tela bloqueada e o app em segundo plano"; recuperação do rascunho ao reabrir com o tempo até a última vez em que o app estava vivo.
- CA-15/CA-05: o detalhe mostra os mesmos números do resumo (tempo em movimento igual nas duas telas).
**Ler antes:**
- `src/lib/cardioSessao.ts` inteiro: `aplicarAutoPausa` (janela de 10 s, 8 s parado, mínimo de 2 leituras), `processarLote` (único lugar onde `ultimoVivoEm` avança), `acumularMovimento`, `congelarParaRecuperacao` (linha ~250), `metricasAoVivo` e `SessaoGps` (`ultimoVivoEm`, `pausa`, `autoPausa`) e o `src/lib/cardioSessao.test.ts` (como a sessão é montada).
- `src/stores/useCardioGpsStore.ts`: `iniciar`, `processarLoteInterno`, `hidratarInterno` (linha ~196), `salvarEstado` (persistência do rascunho), `pausar`/`retomar`/`parar` e o estado `fase`. `src/lib/cardioGpsStore.test.ts` mostra como o store é testado.
- `src/services/cardioTracking.ts` (`iniciarRastreio`, `distanceInterval: 5`, `timeInterval: 2000`).
- `src/lib/cardioActivity.ts` linhas ~370-395 (`montarPayloadGps`: `Math.round` em `elapsed`, `moving`) e `app/cardio/resumo.tsx` linhas ~256-257 e `src/components/cardio/CardioDetailView.tsx` linhas ~121-122 (ambos usam `formatTempo` de `src/lib/cardioFormat.ts`, que faz `Math.floor`). **Só leitura**: essas duas telas e `cardioFormat.ts` não entram nesta tarefa.
**Pronto quando:**
- Função pura nova em `cardioSessao.ts` (ex.: `avaliarParadaPorTempo(sessao, agora)`) que, com auto-pausa ligada e gravando, pausa a sessão quando não há ponto aceito há ≥ 8 s (mesmo `evento` de auto-pausa de hoje) e que não conflita com `aplicarAutoPausa`. Quando chega leitura nova em movimento, a retomada automática continua como hoje. Testes vitest em `cardioSessao.test.ts`: parado sem leituras por 8 s → pausa; 7 s → não pausa; auto-pausa desligada → nunca; pausa manual → não mexe; GPS sumido por 15 min → pausa e o tempo em movimento não corre depois dos 8 s.
- `useCardioGpsStore.ts`: um relógio (ex.: `setInterval` de 1 s só enquanto `fase === 'gravando'`, limpo ao pausar/parar/recuperar) avalia a parada por tempo e, a cada 5 s, o "estou vivo": atualiza `ultimoVivoEm` e persiste no rascunho (`salvarEstado`), independente de pontos. Função pura correspondente em `cardioSessao.ts` (ex.: `marcarVivo(sessao, agora)`, nunca recua `ultimoVivoEm`) com teste: depois de 32 s sem lote, `congelarParaRecuperacao` fecha o tempo em ~32 s, não em ~1 s. Teste no `cardioGpsStore.test.ts` se o store permitir (timers falsos do vitest).
- Decisão do `distanceInterval` documentada em comentário curto em `cardioTracking.ts` (manter 5 m com o relógio por tempo, ou `distanceInterval: 0` com `timeInterval`, avaliando o custo de bateria). O relógio por tempo é a correção principal e vale com qualquer das duas escolhas.
- Arredondamento único: `montarPayloadGps` passa a gravar `elapsed_s` e `moving_s` com `Math.floor` (mesma regra do `formatTempo`), de modo que Resumo e detalhe mostrem o mesmo tempo. Teste novo em `cardioActivity.test.ts` (ex.: `movingS = 1168.7` → `moving_s = 1168`) e testes antigos ajustados só onde dependiam do `round`. Manter `moving <= elapsed` e o mínimo de 1 s.
- `npx tsc --noEmit` limpo.
**Verificar:** `npx vitest run src/lib/cardioSessao.test.ts src/lib/cardioActivity.test.ts src/lib/cardioGpsStore.test.ts`, `npx vitest run` verde, `npx tsc --noEmit`, `npx eslint src/lib/cardioSessao.ts src/lib/cardioSessao.test.ts src/lib/cardioActivity.ts src/lib/cardioActivity.test.ts src/lib/cardioGpsStore.test.ts src/services/cardioTracking.ts src/stores/useCardioGpsStore.ts`. Roteiro para o chat principal no Simulador iOS: gravar com "Auto-pausa" ligada, trocar a localização para um ponto fixo → em ~8-10 s aparece "AUTO-PAUSA" e o tempo em movimento para; gravar ~30 s, matar o app e reabrir → o modal de recuperação mostra ~30 s, não 00:01; salvar e comparar o "em movimento" do Resumo com o do detalhe (iguais).
**Notas:**
- Não mexa em `app/cardio/ativo.tsx` nem em `app/cardio/resumo.tsx` (a T29 tem o `ativo.tsx`); o relógio vive no store, para a tela não precisar mudar.
- O "estou vivo" persiste no SQLite a cada 5 s: mantenha a escrita barata (só o campo/linha do estado da sessão) e só enquanto grava.
- Pausa de auto-pausa por tempo não pode criar segmento novo no trajeto nem descartar pontos; só fecha o tempo em movimento.

### T29 — Acabamento visual e permissão de movimento no início
**Onda:** 13 · **Visual:** não · **Depende de:** T06, T15, T17, T18, T24 · **Status:** finalizado
**O quê:** (1) A folha "Iniciar cárdio" aparece como card flutuante no meio da tela; na POC é uma folha presa ao rodapé, com cantos de cima arredondados (bottom sheet): criar um componente de folha inferior e usá-lo no `StartCardioSheet`. (2) Na aba Treino, o botão "Iniciar cárdio" está colado no subtítulo "N treinos salvos": dar respiro. (3) Os mapas mostram pontos de interesse coloridos do Apple Maps que poluem e saem borrados no card: desligar POIs, edifícios e tráfego. (4) `MapaAoVivo` nem sempre recentraliza depois de um salto: a posição muda dentro dos 2 s do intervalo e depois fica parada, e a câmera não anda; garantir uma última animação (trailing do throttle). (5) A permissão de "Movimento e preparo físico" só aparece no Resumo, depois de parar: pedir no início da gravação (corrida/caminhada), sem bloquear a gravação se negar.
**Arquivos:** `src/components/ui/FolhaInferior.tsx`, `src/components/ui/index.ts`, `src/components/cardio/StartCardioSheet.tsx`, `app/(tabs)/treino.tsx`, `src/components/cardio/mapaEstilo.ts`, `src/components/cardio/MapaAoVivo.tsx`, `app/cardio/ativo.tsx`
**Da spec:**
- CA-01: folha "Iniciar cárdio" com modalidade e modo (POC: folha de rodapé).
- CA-13: "Mapa com a posição e a linha percorrida, seguindo a pessoa."
- CA-21: "Pedômetro: passos/min ao vivo em corrida e caminhada." "Negou ou sem sensor → a métrica some, o resto funciona."
- POC (`assets/cardio-poc-celular.html`, tela "Iniciar cárdio"): folha ancorada embaixo, cantos de cima arredondados; aba Treino com o botão "Iniciar cárdio" separado do subtítulo.
**Ler antes:**
- `src/components/ui/ModalCentral.tsx` (`Modal` transparente, fundo escuro que fecha ao toque, cabeçalho com título, subtítulo e botão X, props `visible`, `onClose`, `title`, `subtitle`, `testID`, `closeTestID`) e `src/components/ui/index.ts` (exportações). **Não altere `ModalCentral`**: outras telas o usam. Crie `FolhaInferior.tsx` com as mesmas props, `justifyContent: 'flex-end'`, cantos de cima `rounded-t-3xl`, padding inferior com `useSafeAreaInsets().bottom` e a barrinha de arraste da POC.
- `src/components/cardio/StartCardioSheet.tsx` (usa `ModalCentral`; manter todos os `testID`: `cardio-folha`, `cardio-folha-fechar`, `cardio-modalidade-*` e os botões de modo, e os textos).
- `app/(tabs)/treino.tsx` linhas ~255-275 (bloco `px-5 pb-1 gap-2` com `CardioEmAndamentoCard`, `CardioPendentesLinha` e o botão `testID="iniciar-cardio"`) e o cabeçalho acima dele, onde está o subtítulo "N treinos salvos" (use a margem/espaçamento dos outros blocos da tela).
- `src/components/cardio/mapaEstilo.ts` (`propsMapaEscuro`, usado por `MapaAoVivo`, `MapaRota` e `compartilhar/MapaSnapshot.tsx`; os dois últimos **não** entram na lista de arquivos porque herdam do estilo comum) e `src/components/cardio/MapaAoVivo.tsx` (`irPara`, `INTERVALO_SEGUIR_MS = 2000`, `ultimaCamera`, efeito `if (seguindo) irPara(false)`).
- `app/cardio/ativo.tsx` linhas ~130-175 (`iniciar`, chamada `useCardioGpsStore.getState().iniciar({ tipo: tipoParam, autoPausa, userId })`) e `src/stores/useCadenciaStore.ts` linhas ~110-135 (a permissão do pedômetro é pedida lá com `statusPermissaoPedometro`/`pedirPermissaoPedometro`; hoje só é acionada no resumo) e `src/services/cardioPedometro.ts`. **Só leitura**: o `useCadenciaStore` e o serviço do pedômetro não entram nesta tarefa; chame o que já existe a partir de `ativo.tsx`.
- Tipos do `react-native-maps` instalado (1.20.1) em `node_modules/react-native-maps/lib/MapView.d.ts` para confirmar `showsPointsOfInterest`, `showsBuildings`, `showsTraffic` e se `pointOfInterestFilter` existe.
**Pronto quando:**
- `src/components/ui/FolhaInferior.tsx` novo, exportado em `index.ts`, e `StartCardioSheet` o usa no lugar de `ModalCentral`, com os mesmos `testID` e textos; a folha abre ancorada embaixo, com cantos de cima arredondados, respeitando a safe area, com o X e o toque no fundo fechando. `ModalCentral` intacto.
- `treino.tsx`: margem entre o subtítulo "N treinos salvos" e o botão "Iniciar cárdio" coerente com o resto da tela (sem mexer no restante do layout).
- `mapaEstilo.ts`: `propsMapaEscuro` ganha `showsPointsOfInterest: false`, `showsBuildings: false`, `showsTraffic: false` e, no iOS, `pointOfInterestFilter` vazio/excluindo tudo se existir na 1.20.1 (se não existir, registrar em Notas). Vale para `MapaAoVivo`, `MapaRota` e o snapshot do card Mapa sem tocar neles.
- `MapaAoVivo.tsx`: ao parar de mudar a posição, a câmera faz uma última animação para a posição atual (trailing do throttle: agendar `setTimeout` com o tempo que falta para fechar os 2 s, cancelar e reagendar quando a posição mudar de novo, limpar ao desmontar ou ao deixar de seguir). Fora do modo seguir (a pessoa arrastou o mapa), nada anima.
- `ativo.tsx`: ao tocar "Iniciar"/"Começar assim mesmo" em corrida ou caminhada (`modalidade(tipo).temCadencia`), pedir a permissão de "Movimento e preparo físico" no INÍCIO da gravação, sem `await` bloqueante da gravação e sem erro visível se negar (a cadência simplesmente some). Bike não pede. Se a permissão já foi concedida ou negada antes, não reabre diálogo.
- `npx tsc --noEmit` limpo.
**Verificar:** `npx tsc --noEmit`, `npx eslint src/components/ui/FolhaInferior.tsx src/components/ui/index.ts src/components/cardio/StartCardioSheet.tsx "app/(tabs)/treino.tsx" src/components/cardio/mapaEstilo.ts src/components/cardio/MapaAoVivo.tsx app/cardio/ativo.tsx`, `npx vitest run` verde. Roteiro para o chat principal no Simulador iOS (Maestro, dev client novo), comparando com `assets/cardio-poc-celular.html`: aba Treino → o botão "Iniciar cárdio" tem respiro do subtítulo → tocar abre a folha presa ao rodapé, com cantos de cima arredondados → escolher Corrida → "Iniciar com GPS" → ao tocar "Iniciar" aparece o pedido de "Movimento e preparo físico" (e não só no Resumo) → mapa ao vivo sem pontos coloridos, edifícios nem tráfego → mudar a localização com um salto (Features → Location) e esperar: a câmera acaba centrada na posição atual → card "Mapa" do compartilhar sem POIs borrados.
**Notas:**
- **No Simulador não há pedômetro:** o diálogo de "Movimento e preparo físico" pode não aparecer lá. Isso é esperado; a verificação real do diálogo é em aparelho.
- Pedir a permissão no início não pode atrasar nem impedir a gravação; se negar, o resto funciona (CA-21).
- `MapaRota.tsx` e `compartilhar/MapaSnapshot.tsx` ficam de fora de propósito: herdam as props novas de `propsMapaEscuro`.
- Os arquivos desta tarefa não aparecem na T28 (`ativo.tsx` é só da T29; `useCardioGpsStore.ts` e `cardioTracking.ts` são só da T28).

---

## Correções do reteste (onda 14)

Achados do reteste no Simulador iOS (2026-12-19), depois da onda 13. Uma tarefa só.

## Ondas da correção (reteste)

| Onda | Tarefas |
|---|---|
| 14 | T30 — Card Mapa sem POIs no iOS, ritmo consistente entre Resumo e detalhe e trechos separados no mapa do Resumo |

### T30 — Card Mapa sem POIs no iOS, ritmo consistente e trechos separados
**Onda:** 14 · **Visual:** não · **Depende de:** T22, T25, T26, T28, T29 · **Status:** finalizado
**O quê:** Três correções. (1) O card "Mapa" de compartilhar ainda mostra pontos de interesse no iOS: `MapaSnapshot.tsx` usa `takeSnapshot` do react-native-maps 1.20.1, que no iOS usa o `MKMapSnapshotter`; ele só recebe tipo de mapa, região, tamanho e escala e ignora `showsPointsOfInterest`. No iOS, capturar o próprio `MapView` já renderizado (com `propsMapaEscuro`, sem POIs) via `react-native-view-shot` (`captureRef`, já instalado). No Android, manter o `takeSnapshot` (o Google Maps respeita as props; a pesquisa diz que o view-shot de `MapView` não funciona no Android). O fallback atual (rota em SVG) continua para falhas. (2) O ritmo médio difere entre o Resumo (7'58"/km) e o detalhe (7'54"/km) do mesmo cárdio: o detalhe usa os segundos em movimento já com `Math.floor` salvos no payload (T28); o Resumo usa os segundos fracionados. Unificar: o Resumo calcula o ritmo médio e a velocidade da bike com o mesmo inteiro (floor) que vai para o payload, por uma função comum em `src/lib`. (3) Depois de pausar e retomar (manual ou auto-pausa), o mapa ao vivo separa os trechos, mas Resumo, detalhe e card ligam os trechos por uma reta.
**Arquivos:** `src/components/cardio/compartilhar/MapaSnapshot.tsx`, `src/lib/cardioMedias.ts` (novo), `src/lib/cardioMedias.test.ts` (novo), `src/lib/cardioActivity.ts`, `app/cardio/resumo.tsx`
**Da spec:**
- CA-15/CA-05: o detalhe mostra os mesmos números do Resumo (ritmo, velocidade e tempo em movimento iguais nas duas telas).
- CA-13: mapa com a linha percorrida; trechos de pausas separados.
- CA-20: card "Mapa" legível e limpo (sem POIs).
**Ler antes:**
- `src/components/cardio/compartilhar/MapaSnapshot.tsx` inteiro: `enquadrar` (dispara em `onMapReady`; no iOS agenda `capturar` após `ESPERA_IOS_MS = 1200`), `aoCarregar` (`onMapLoaded`, só Android), `capturar` (`getMapBoundaries` + `takeSnapshot`), `LIMITE_MS = 8000` (vira `onFalha`), flag `encerrado` (a regra do "pronto": `onPronto` só uma vez e nunca depois de falha/desmontagem) e a `View` com `pointerEvents="none"` em volta do mapa. Para o `captureRef` a `View` precisa ter `collapsable={false}`.
- `src/components/cardio/mapaEstilo.ts` (`propsMapaEscuro`) e como `CardCompartilhar.tsx` (linhas ~185-200) consome `onPronto({ uri, limites })` e projeta a rota por cima (`projetarNoMapa`): o `uri` precisa ter exatamente `largura x altura` dp e os `limites` continuam vindo de `getMapBoundaries` depois do enquadramento.
- Uso existente do `react-native-view-shot` (`captureRef`) em `app/cardio/compartilhar.tsx` e `src/components/cardio/compartilhar/` para copiar as opções (`format`, `quality`, `result: 'tmpfile'`, `width`/`height`).
- `src/lib/cardioSessao.ts` linhas ~283-318 (`metricasAoVivo`: `ritmoMedioSegKm(movimentoS, distanciaM)` e `velocidadeMediaMps` com `movimentoS` fracionado) e `src/lib/cardioGps.ts` linhas ~181-183 (`ritmoMedioSegKm`). **Só leitura** (a T28 é a dona de `cardioSessao.ts`; o ao vivo continua fracionado).
- `src/lib/cardioActivity.ts` linhas ~370-420 (`montarPayloadGps`: `Math.floor` em `elapsed_s`/`moving_s`, `avg_pace_s_km`, `avg_speed_mps`) e `src/components/cardio/CardioDetailView.tsx` linhas ~73-90 (o detalhe usa `cardio.avg_pace_s_km`/`avg_speed_mps` salvos).
- `app/cardio/resumo.tsx` linhas ~100-110 (`rota`, `metricas`), ~175-185 (payload), ~228-256 (`MapaRota`, ritmo, "em movimento").
- `src/components/cardio/MapaRota.tsx` (já aceita `segmentos?: Ponto[][]` e desenha um `Polyline` por trecho) e `segmentosParaDesenho` em `src/lib/cardioGps.ts` linha ~198.
**Pronto quando:**
- `MapaSnapshot.tsx`: no iOS, depois de `onMapReady` + `enquadrar` (`fitToCoordinates` sem animação) e de o mapa terminar de renderizar (`onRegionChangeComplete`/`onMapLoaded` quando disparar, com a espera atual como piso), captura o `MapView` com `captureRef` (PNG, `width`/`height` = `largura`/`altura`, arquivo temporário) e só então chama `getMapBoundaries` e `onPronto`; sem `takeSnapshot` no iOS. No Android, o caminho atual com `takeSnapshot` fica igual. Qualquer erro, ou passar de `LIMITE_MS`, cai no `onFalha` (rota em SVG), e `onPronto` nunca dispara duas vezes nem depois de desmontar.
- `src/lib/cardioMedias.ts` novo com função pura (ex.: `mediasDoResumo({ movimentoS, distanciaM })` → `{ movingS: floor, ritmoMedioSegKm, velocidadeMediaMps }`), sem importar React Native. `montarPayloadGps` (`cardioActivity.ts`) passa a usá-la para `moving_s`, `avg_pace_s_km` e `avg_speed_mps` (mesmos números de hoje), e `resumo.tsx` mostra ritmo/velocidade a partir dela (e não de `metricas.ritmoMedioSegKm`/`velocidadeMediaMps`). O "em movimento" continua com `formatTempo`. Testes em `cardioMedias.test.ts`: `movingS = 1168.7` com 3 km → usa 1168 (ritmo e velocidade); distância 0 → `null`; movimento < 1 → mínimo de 1 s como no payload; e um teste em `cardioActivity.test.ts` provando que o payload e o Resumo dão o mesmo ritmo para a mesma entrada.
- Trechos separados: a rota salva (`route_polyline`) é **uma encoded polyline única, concatenada, sem marca de segmento** (`finalizarRota` junta os segmentos antes de codificar). Portanto **no detalhe e no card a correção não é possível sem mudar o dado salvo**: registrar isso nas Notas como limitação, sem tocar em `CardioDetailView`, `CardCompartilhar` nem no banco. Limitar a correção ao Resumo: `resumo.tsx` passa `segmentos={segmentosParaDesenho(pontos)}` ao `MapaRota`, que desenha um `Polyline` por trecho (hoje só recebe `polyline`).
- `npx tsc --noEmit` limpo.
**Verificar:** `npx vitest run src/lib/cardioMedias.test.ts src/lib/cardioActivity.test.ts`, `npx vitest run` verde, `npx tsc --noEmit`, `npx eslint src/components/cardio/compartilhar/MapaSnapshot.tsx src/lib/cardioMedias.ts src/lib/cardioMedias.test.ts src/lib/cardioActivity.ts app/cardio/resumo.tsx`. Roteiro para o chat principal no Simulador iOS: gravar um cárdio com uma pausa no meio (mudar a localização antes de retomar) → no Resumo as duas linhas aparecem separadas, sem reta ligando; salvar e abrir o detalhe → ritmo médio igual ao do Resumo (a reta entre trechos ainda aparece no detalhe: limitação conhecida); Compartilhar → card "Mapa" sem pontos de interesse coloridos e com a rota alinhada ao mapa; repetir no Story e no Feed.
**Notas:**
- **Limitação registrada (item 3):** `route_polyline` é única e sem marca de segmento. Separar os trechos no detalhe e no card exigiria gravar os segmentos (ex.: separador na polyline ou coluna nova + RPC + migração) e fica fora desta tarefa; decisão do dono se vale a pena.
- O `view-shot` de `MapView` só vale no iOS; não generalizar para o Android (a captura sai em branco). Se a captura no iOS vier em branco, aumentar a espera antes de recorrer ao fallback em SVG.
- A rota do card continua desenhada em SVG por cima da foto do mapa; por isso os `limites` precisam ser lidos depois do enquadramento e antes do `onPronto`.
- O ao vivo (`metricasAoVivo`) continua com segundos fracionados; só o Resumo e o payload usam o inteiro.

## Liberação gradual (onda 15)

| Onda | Tarefas |
|---|---|
| 15 | T31 |

### T31 — Feature flag do Cárdio (app_config + RPC + bloqueio no app)
**Onda:** 15 · **Visual:** não · **Depende de:** T01–T30 · **Status:** finalizado
**O quê:** Implementar o CA-30 da spec: colunas `cardio_liberado` e `cardio_liberado_ids` em `app_config` com os
valores iniciais, RPC `cardio_liberado()`, regra pura testada, hook `useCardioLiberado`, botão "Iniciar cárdio" com selo
"Em breve" quando não liberado, e guarda nas rotas de iniciar cárdio, sem bloquear gravação em andamento/recuperação.
**Arquivos:** `supabase/migrations/<timestamp maior que 20261219140000>_cardio_liberacao.sql` (novo),
`src/lib/cardioLiberacao.ts` e `src/lib/cardioLiberacao.test.ts` (novos), `src/services/cardioLiberacao.ts` (novo),
`src/hooks/useCardioLiberado.ts` (novo), `src/lib/queryKeys.ts`, `app/(tabs)/treino.tsx`,
`src/components/cardio/StartCardioSheet.tsx`, e as telas de iniciar em `app/cardio/` (folha/manual/ativo: só a guarda de
entrada).
**Da spec:** CA-30 (seção "Liberação gradual" do spec.md) — ler inteira.
**Ler antes:** `supabase/migrations/20261013160000_avisos_remotos.sql` (app_config, linha única, RLS de leitura);
`src/services/appConfig.ts`; `src/stores/useCardioGpsStore.ts` (fases `gravando`/`pausado`/`recuperacao` = gravação em
andamento); `app/(tabs)/treino.tsx` (botão Iniciar cárdio e card em andamento).
**Pronto quando:** testes da regra pura (flag true → todos; false + id na lista → só ele; false + lista vazia/null →
ninguém; gravação em andamento sempre pode continuar) passam; tsc e eslint limpos; a migration é idempotente
(`add column if not exists`, `create or replace function`, update dos ids só se a lista estiver null) e não é aplicada
pelo agente.
**Notas:** A RPC devolve `boolean` e nunca a lista. `grant execute` para `authenticated`. No app, enquanto carrega, não
renderizar o botão. testIDs: `cardio-iniciar` (existente) e `cardio-em-breve`.

## Correção: GPS impossível de salvar (onda 16)

| Onda | Tarefas |
|---|---|
| 16 | T32 |

### T32 — Atividade GPS nunca fica impossível de salvar por velocidade média
**Onda:** 16 · **Visual:** não · **Depende de:** T01–T31 · **Status:** finalizado
**O quê:** Achado no teste E2E de 2026-12-20: uma caminhada GPS com salto de pontos no começo deu ritmo de 3'50"/km
(~4,35 m/s), acima do teto de 4 m/s da caminhada. Ao tocar em "Salvar como treino", a validação recusou ("Confira os
números — Essa distância não combina com o tempo informado", `src/lib/cardioActivity.ts` ~linha 236), e como o Resumo
do GPS não permite editar números, a única saída era descartar: **perda de dados**. Correção: o teto de velocidade por
modalidade vale só para o lançamento **manual**. Para `source = 'gps'` (pontos já filtrados no aparelho), aceitar o que
veio, mantendo apenas um limite de sanidade alto e igual para todas as modalidades (ex.: 50 m/s, contra lixo/erro de
relógio). Aplicar nos dois lados: a validação/montagem do payload no app (`src/lib/cardioActivity.ts` e o que mais usar o
teto no caminho do GPS) e a RPC `log_cardio_activity` no banco (nova migration com `create or replace function`, timestamp
maior que 20261220120000), que hoje também confere distance_m/elapsed_s pelo teto da modalidade.
**Arquivos:** `src/lib/cardioActivity.ts`, `src/lib/cardioActivity.test.ts`, `supabase/migrations/<novo>_cardio_gps_sem_teto.sql`
(novo); outros só se o caminho do GPS usar o teto em outro lugar (diga no relatório).
**Ler antes:** a RPC atual na migration mais recente que a redefine (`grep -l "function public.log_cardio_activity"
supabase/migrations/*.sql`), para copiar a função inteira e mudar só a checagem de velocidade.
**Pronto quando:** testes: GPS com velocidade acima do teto da modalidade e abaixo do limite de sanidade → payload válido;
GPS acima do limite de sanidade → recusado; manual acima do teto da modalidade → continua recusado (comportamento atual
preservado). tsc e eslint limpos. Migration idempotente, NÃO aplicada pelo agente.
