# Spec — Importar treino por PDF + exercício público/privado

Branch: `feature/importar-treino-pdf`. Origem: pedido do dono em 2026-12-29 ("o professor importa o PDF dos treinos do
aluno, a IA mostra o que identificou… não tem um padrão, cada professor faz de um jeito").

Base que já existe (não refazer): tela `app/(coach)/import-workout.tsx` (até 3 imagens + texto livre),
`src/services/workoutImport.ts`, prévia `src/components/coach/ImportWorkoutPreview.tsx` (editar, remover/adicionar
treino e exercício, exercício sem correspondência marcado "novo"), edge `coach-import-workout-ai` (extrai, sem gravar) e
`coach-save-imported-workout` (grava; exercício novo nasce `owner_id = professor`, `visibility = 'exclusivo'`). Destino
aluno (`app/(coach)/aluno/[id]/index.tsx`) ou modelo (`app/(coach)/templates/novo.tsx`).

Esta spec diz **o quê**. Detalhes de implementação ficam no design/tasks.

## Estado atual que a spec precisa levar em conta (lido em 2026-12-29)
- `exercises.visibility` já existe (`exclusivo` | `publico`, migration `20260826050000`). O formulário manual de
  exercício (`src/components/routine/ExerciseFormModal.tsx`) **já deixa o professor publicar direto** no catálogo
  ("Público: entra no catálogo do app") — sem revisão. A importação nunca publica (corrigido depois da poluição de 13
  linhas em CAIXA ALTA, ver STATE "Poluição do catálogo global por import de IA").
- RLS de `exercises`: lê público, o próprio e o do seu professor; insert só professor premium; update/delete só o dono.
  Índices únicos parciais: `(group_id, name) where owner_id is null` e `(group_id, name, owner_id) where owner_id is not null`.
- Três tabelas apontam para `exercises.id`, todas `on delete set null` e com `exercise_name` como snapshot:
  `workout_routine_exercises`, `workout_template_exercises`, `workout_logs`.
- Não há coluna de descanso, cadência nem técnica: essas informações vivem em `notes`. Bi-set existe como par
  (`pair_key` + `pair_role` = `principal` | `conjunto`), só **pares** (migration `20260915000000`).
- `coach-import-workout-ai` hoje: modelo de visão padrão `meta-llama/llama-4-scout-17b-16e-instruct` (**404 no Groq**;
  produção depende do secret `GROQ_VISION_MODEL`), `response_format: json_object` sem schema, `max_tokens: 2048`, sem
  retry/failover (não usa `_shared/groqRetry.ts`), casamento por Jaccard de tokens com limiar 0,6, sem cota diária
  (só o gating `ai_coach`), e loga o conteúdo da IA no `console.error` quando o parse falha.
- Painel (`../painel`, Vite+React) já tem a página Exercícios (`src/features/exercicios/`) com `admin_list_exercises`,
  `admin_upsert_exercise`, `admin_set_exercise_archived` (migration `20261203180000`).
- Groq (documentação consultada em 2026-12-29): visão só em `qwen/qwen3.8-27b` (até **3 imagens** por chamada, cada uma
  conta 2.048 tokens) e `meta-models/muse-spark-open` (prévia fechada). **Não aceita PDF.** Structured Outputs com
  `strict: true` funciona em `openai/gpt-oss-120b`, `openai/gpt-oss-20b` e `qwen/qwen3.8-27b` (sem streaming e sem tool use).
- Supabase Edge: 256 MB de memória, **2 s de CPU** por requisição (I/O assíncrono não conta), 150 s (free) / 400 s
  (pro) de relógio, bundle até 20 MB pela CLI; sem módulos nativos nem multithread (sem `sharp`, sem canvas).
- App: `expo-file-system` 19 e `expo-image-picker` instalados; **`expo-document-picker` não**. `runtimeVersion =
  appVersion` → módulo nativo novo exige versão nova (1.7.0) e as OTAs da 1.7.0 não chegam à 1.6.0.

## Decisões técnicas desta spec (tomadas pelo agente; as de produto foram confirmadas pelo dono em 2026-12-29, ver o fim)
1. **Público = pedido de inclusão, não publicação direta.** Vale para a importação **e** para o formulário manual
   (uma regra só). O banco garante isso (trigger), para que versões antigas do app que ainda mandam `publico` também
   caiam na fila. Confirmado pelo dono (D1).
2. **Aprovar mantém o mesmo `id`.** O exercício vira global trocando dono/visibilidade na própria linha; nenhum treino
   precisa ser migrado. Juntar repõe as referências no exercício global e apaga o pedido.
3. **No "juntar", o aluno continua vendo o nome que o professor escreveu** (`exercise_name` é snapshot e não é tocado);
   imagem, vídeo e descrição passam a vir do global (vêm pelo `exercise_id`). Confirmado pelo dono (D4).
4. **Nada de catálogo no prompt.** A IA extrai o nome como está escrito e um nome normalizado; o casamento com a base é
   feito no código (determinístico, testável, sem a IA "forçar" correspondência).
5. **Descanso, cadência, técnica e carga vão para `notes`**, compostos por função pura. Sem coluna nova em rotina.
6. **Bi-set vira par (`pair_key`).** Tri-set e circuito maiores: os dois primeiros viram par, os demais ficam soltos, e
   todos recebem a nota "tri-set com X e Y".
7. **O PDF nunca é gravado.** Vai no corpo da requisição, é processado em memória e descartado. Só se o limite de
   payload impedir (verificar, CA-21) usa bucket temporário privado com exclusão imediata.
8. **Dados pessoais do aluno** (nome, telefone, e-mail, CPF, idade, peso) não entram na saída; no caminho de texto,
   telefone/e-mail/CPF são mascarados **antes** de ir ao provedor.
9. **Cota diária de importação por plano do professor** (D2): free 0, pro 1, premium 5, elite 10. Conta os sucessos
   em `ai_usage_log` do dia (`day`, feature `coach_import_workout`, `status = 'success'`), como o `generate-workout` já
   faz. Uma importação de PDF escaneado em lotes conta como uma.

## Fase A — Público/privado + extração mais robusta (OTA na 1.6.0 + functions + migration + painel)

Tudo desta fase vale para o que já existe (imagens e texto digitado). Nenhum módulo nativo novo.

### Exercício público ou privado

#### CA-01 — Escolha na prévia da importação
- QUANDO a prévia mostra um exercício marcado "novo", ENTÃO ele tem a escolha **Privado** (padrão) / **Público**, com o
  texto: "Privado: só você e seus alunos. Público: vai para análise da equipe e, se aprovado, entra no catálogo do app.
  Até lá, funciona como privado."
- Há um atalho "Marcar todos os novos como…" no topo da prévia, quando houver 2 ou mais novos.
- QUANDO salva, ENTÃO todo exercício novo nasce do professor (`owner_id`), `visibility = 'exclusivo'`, e os marcados
  Público ficam com pedido `pendente` (CA-02). O treino funciona na hora, para o professor e o aluno, nos dois casos.
- O nome do exercício novo é gravado com capitalização de frase ("Cadeira extensora", não "CADEIRA EXTENSORA"),
  preservando siglas conhecidas (RDL, TRX, KB) — função pura.

#### CA-02 — Pedido de inclusão no banco
- Colunas novas em `exercises`: `public_request_status` (`null` | `pendente` | `aprovado` | `recusado`),
  `public_requested_at`, `public_reviewed_at`, `public_review_note` (motivo da recusa) e `created_by` (professor que
  criou; `on delete set null` — guarda o crédito depois que `owner_id` vira null na aprovação).
- Regra no banco (trigger `before insert or update`): QUANDO quem grava não é admin E a linha tem `owner_id` E pede
  `visibility = 'publico'`, ENTÃO grava `visibility = 'exclusivo'` e `public_request_status = 'pendente'`. Assim a
  1.6.0 sem OTA e qualquer cliente antigo também caem na fila, sem erro.
- Exercício pendente ou recusado continua exclusivo: o seletor de outros professores nunca o vê.
- Professor pode pedir de novo um recusado (volta a `pendente`), depois de editar ou não.

#### CA-03 — Formulário manual com a mesma regra
- Em `ExerciseFormModal`, o texto vira: "Privado: só você e seus alunos veem. Público: pede para entrar no catálogo do
  app; a equipe analisa antes." A escolha "Público" grava o pedido (CA-02).
- O formulário e o seletor mostram o estado: selo "Em análise", "Recusado" (com o motivo) ou nada. Depois de aprovado,
  o exercício passa a ser do catálogo: o professor não edita mais (a RLS já impede, porque `owner_id` vira null) e o
  formulário abre só leitura com "Aprovado — agora faz parte do catálogo do app".

#### CA-04 — Painel: fila de pedidos
- Na página Exercícios, uma aba/filtro **"Pedidos de inclusão"** com contador, listando os pendentes do mais antigo
  para o mais novo: miniatura, nome, grupo, modalidade, equipamento, professor, data do pedido, uso (rotinas +
  modelos) e até 3 **parecidos do catálogo global** (similaridade de nome por `pg_trgm` + `unaccent`, extensões
  habilitadas na migration).
- Cada linha tem **Aprovar**, **Recusar** e **Juntar com…**. Todas as funções novas são `security definer`, com o mesmo
  check de admin das `admin_*` existentes e `search_path` fixo.
- O filtro "Públicos de professor (antigos)" lista os que já estão `publico` com `owner_id` de professor (legado,
  publicados direto antes desta spec) para o admin poder aprovar ou juntar também. A migration **não** mexe neles.

#### CA-05 — Aprovar
- QUANDO o admin aprova (podendo antes corrigir nome, grupo, modalidade, equipamento e classificação no formulário que
  já existe), ENTÃO na mesma linha: `owner_id = null`, `visibility = 'publico'`, `created_by` preservado,
  `public_request_status = 'aprovado'`, `public_reviewed_at = now()`. O `id` não muda: rotinas, modelos e histórico
  continuam apontando para ele sem migração.
- QUANDO já existe global com o mesmo `(grupo, nome)`, ENTÃO a aprovação falha com "Já existe no catálogo — use Juntar"
  (o índice único `exercises_seed_group_name_uk` impediria de qualquer forma).
- `requires_lower_limbs` null bloqueia a aprovação ("classifique 'exige membros inferiores' antes de aprovar"): exercício
  global não classificado sumiria dos planos de quem tem restrição sem ninguém saber.

#### CA-06 — Recusar
- Motivo obrigatório (até 200 caracteres). O exercício segue privado do professor, `public_request_status = 'recusado'`.

#### CA-07 — Juntar com um existente (merge)
- QUANDO o admin escolhe o global de destino e confirma, ENTÃO numa transação: `exercise_id` do pedido é trocado pelo
  destino em `workout_routine_exercises`, `workout_template_exercises` e `workout_logs`; o exercício do pedido é apagado.
  `exercise_name` (snapshot) não muda.
- A função recusa destino que não seja global (`owner_id is null`) ou que esteja oculto (`archived_at`).
- Teste de banco garante que a lista de tabelas repontadas é **igual** à lista de FKs para `exercises(id)` no catálogo do
  Postgres — tabela nova com FK para exercícios quebra o teste em vez de ficar com referência órfã.
- Imagens do pedido no bucket `exercise-photos` ficam (risco baixo; limpeza fora do escopo).

### Extração mais robusta (vale já para imagem e texto)

#### CA-10 — Saída estruturada e validada
- A IA responde com `response_format: json_schema` em modo `strict`. Schema (todos os campos obrigatórios; opcionais
  como `tipo | null`):
  - `workouts[]`: `name`, `day_label` (ex.: "Segunda", "A"), `modality`, `group_slug`, `notes` (observações do treino),
    `source_pages[]`, `exercises[]`.
  - `exercises[]`: `name_raw` (como está na ficha), `name` (nome normalizado em português), `equipment`, `sets`,
    `reps_min`, `reps_max`, `reps_text` (o texto original da prescrição, ex.: "4x10-8"), `duration_sec`, `rest_sec`,
    `load_text`, `technique` (`normal` | `bi_set` | `tri_set` | `circuito` | `drop_set` | `rest_pause` | `piramide` |
    `isometria` | `falha` | `outro`), `superset_group` (rótulo comum dos exercícios do mesmo bi/tri-set), `cadence`,
    `is_warmup`, `is_cardio`, `notes`, `confidence` (`alta` | `media` | `baixa`), `source_text` (trecho cru que originou
    o exercício).
  - `general_notes` (observações gerais da ficha) e `unparsed_segments[]` (`text`, `page`, `reason`): tudo que a IA viu
    e não conseguiu transformar em treino/exercício.
- O código valida e corrige a saída com função pura (sem zod — não está instalado): descarta exercício sem nome, limita
  faixas (séries 1–20, reps 1–100, duração ≤ 180 min, descanso ≤ 15 min), inverte `reps_min > reps_max`, troca
  `group_slug`/`modality` inválidos por `null`/`generico`, e preenche campos faltantes a partir de `reps_text` com o
  parser do CA-11 (não sobrescreve o que a IA preencheu; quando discordam, rebaixa `confidence`).
- QUANDO o modelo recusa o schema (`400 json_validate_failed`), ENTÃO uma nova tentativa em `json_object` + o mesmo
  validador. Parse impossível → erro "IA devolveu formato inválido" (como hoje), **sem** logar o conteúdo.
- **Compatibilidade:** a resposta ao app mantém todos os campos atuais (`name`, `equipment`, `sets`, `reps_min`,
  `reps_max`, `duration_min`, `notes`, `suggested_group_slug`, `matched_exercise_id`, `match_confidence`) e acrescenta os
  novos como opcionais. App sem OTA continua funcionando.

#### CA-11 — Prompt para fichas sem padrão (few-shot) e parser de prescrição
- O prompt vira módulo versionado em `supabase/functions/_shared/` (TS puro), com regras e **7 a 10 exemplos curtos**
  de entrada → saída cobrindo: tabela com colunas; texto corrido; lista por dia da semana; divisão A/B/C; um treino por
  página e vários na mesma página; bi-set/tri-set; drop set; rest-pause; pirâmide; isometria; cadência; aquecimento e
  cárdio na ficha; observações do professor; cabeçalho com dados do aluno (ignorado).
- Regras que o prompt e o parser seguem (o parser puro `parsePrescription` implementa as mesmas, testado):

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

- Não inventar exercício; manter a ordem da ficha; um treino por bloco (letra, dia ou título); nomes populares
  preservados em `name_raw` e normalizados em `name`; trecho ilegível ou ambíguo vai para `unparsed_segments` com o texto
  literal.

#### CA-12 — Bi-set e tri-set viram par no treino
- Exercícios com o mesmo `superset_group` saem pareados: o primeiro `principal`, o segundo `conjunto` (mesmo
  `pair_key`, gerado como no `RoutineEditor`). Tri-set ou maior: CA-12 segue a decisão 6.
- A prévia mostra o par ligado e permite desfazer. O save (`coach-save-imported-workout`) aceita o par como campo
  opcional; cliente antigo que não manda continua salvando exercícios soltos.

#### CA-13 — Casamento de nomes com a base
- Módulo puro `supabase/functions/_shared/exerciseMatch.ts` (testável no vitest) substitui o `findBestMatch` atual:
  1. **Normalização:** caixa, acentos, pontuação, plural simples, stopwords, e abreviações comuns (`c/`→com, `hal`/`HBC`
     →halter, `BB`/`barra`, `maq`/`máq`→máquina, `uni`→unilateral, `pron.`→pronada, `sup.`→supinada, `alt.`→alternado,
     `inc.`→inclinado, `dec.`→declinado, `cav.`→cavalinho, `pol.`→polia).
  2. **Sinônimos** (lista curada, um arquivo de dados): pulldown/pulley frente → puxada alta; leg 45/leg press 45°;
     extensora → cadeira extensora; flexora/mesa → mesa flexora; peck deck/voador → crucifixo máquina; hip thrust →
     elevação pélvica; gêmeos → panturrilha; remada T → remada cavalinho; stiff; terra; supino com barra → supino reto
     (barra); crunch → abdominal supra; etc. Revisável sem mexer no algoritmo.
  3. **Similaridade:** igual normalizado ou via sinônimo = alta; senão combinação de Jaccard de tokens e Dice de bigramas
     de caracteres, com o equipamento e o grupo como desempate (grupo divergente rebaixa a nota).
  4. Escopo: só exercícios visíveis ao professor (público + os dele), **sem os ocultos** (`archived_at`); empate prefere
     o do próprio professor.
- Saída por exercício: `matched_exercise_id`, `match_confidence` (`high` ≥ 0,85 / `medium` 0,6–0,85 / `low`) e até 3
  `match_candidates` (`id`, `name`). Limiares ajustados pelos testes (CA-41), não por palpite.
- Mesmo exercício novo repetido em vários treinos da importação vira **um** exercício novo (chave normalizada).

#### CA-14 — Prévia mostra o que a IA entendeu e deixa corrigir
- Exercício casado: nome da base em destaque e "na ficha: {name_raw}" quando diferente. `medium` mostra o selo "Confira".
- **Trocar:** abre o seletor de exercícios que já existe para escolher outro da base, ou "manter como novo".
  Exercício novo mostra os `match_candidates` como "Parecidos: …" (um toque troca).
- Observações do treino (`notes`) entram na descrição do treino salvo; `general_notes` aparecem num quadro no topo e o
  professor escolhe se copia para a descrição de cada treino.
- Bloco **"Trechos que a IA não entendeu"** (quando houver `unparsed_segments`): texto cru, página (quando PDF), e as
  ações "Adicionar como exercício" (abre o novo exercício com o texto pré-preenchido no nome/nota) e "Ignorar".
- Exercício com `confidence` baixa aparece destacado ("Revise").

#### CA-15 — Quando a IA não entende quase nada
- QUANDO `workouts` vem vazio mas há `unparsed_segments`, ENTÃO abre a prévia vazia com os trechos crus (o professor
  monta à mão a partir deles), em vez do alerta genérico de hoje.
- Vazio total → mantém a mensagem atual, com dica: "Fotos nítidas, uma página por foto" / "Se for PDF, atualize o app"
  (a segunda só na Fase B).

#### CA-16 — Modelo, resiliência e cota
- A function passa a usar `_shared/groqRetry.ts` (`groqBody` + `groqFetchWithFailover`): retry em 429/5xx, esforço de
  raciocínio correto por modelo, failover de texto (gpt-oss-120b → 20b).
- Visão padrão no código: `qwen/qwen3.8-27b` (o padrão atual, llama-4-scout, está fora do ar); o secret continua
  sobrepondo. `max_tokens` sobe para comportar fichas longas (valor definido no design, medido com as fixtures).
- **Cota diária por plano (D2).** Hoje não existe: a importação só tem o gating `ai_coach` (true para professor com
  plano pago ou em teste, `_resolve_entitlement`; free = false → 402 `needs_upgrade` → paywall). Passa a ter:
  - Valores num lugar só: `coachImport` em `supabase/functions/_shared/aiQuota.ts`, por tier (`free` 0, `pro` 1,
    `premium` 5, `elite` 10), resolvido pelo `tier` do entitlement do professor (nomes de `_shared/tier.ts` /
    `public._tier_rank`: free < pro < premium < elite; tier desconhecido = free). Mudar valor = editar só ali + deploy
    da function, sem OTA. Teste no `aiQuota.test.ts` cobre os 4 tiers.
  - Free (ou limite 0): continua o 402 `needs_upgrade` de hoje → paywall no app (comportamento atual mantido).
  - Ao estourar: grava `status = 'quota_exceeded'` e responde 429 `{ error: 'daily_limit', limit, tier }`, no mesmo
    formato do `generate-workout`. O app mostra "Você usou as {limit} importações de hoje do seu plano. Amanhã libera de
    novo." e, quando há plano acima, o botão "Ver planos" (paywall). Antes de enviar, a tela de importação mostra
    "Importações hoje: X de N".
  - A checagem acontece antes de chamar a IA; o PDF escaneado (CA-23/24) só consome ao final, uma vez.
  - Sem impacto nas outras cotas de IA.
- `console.error` não imprime texto da ficha nem resposta da IA (só status, código e tamanho).

#### CA-17 — Dados pessoais
- O prompt manda ignorar dados do aluno (nome, contato, documento, idade, peso, medidas) e não devolvê-los.
- No caminho de texto (texto digitado agora; texto do PDF na Fase B), função pura mascara e-mail, telefone e CPF antes
  da chamada. Imagens vão como estão (não há OCR prévio) — registrado na política (pendência P-3).

#### CA-18 — Foto em duas etapas e "Ficha muito grande" (decisão do dono, 2026-12-29)
- Motivo: no plano grátis da Groq o `qwen/qwen3.8-27b` só gera 1.000 tokens de saída por minuto (OTPM) e a ficha
  estruturada pede ~2.000 (429 real, `respostas-reais/03-imagem.erro.json`).
- **Etapa 1 (visão):** cada imagem, na ordem, só é transcrita em texto simples (prompt curto, sem schema,
  `max_tokens` 900; a ficha 3 gastou 254). Transcrições juntadas com `--- imagem N ---`. Entre imagens, a edge respeita
  o OTPM pelo uso real da janela de 1 minuto: usa a sobra quando ela passa de 400 tokens, senão espera; 429 de janela
  cheia espera o `retry-after` e tenta uma vez. Espera total máxima 65 s. Lógica em `_shared/importVision.ts`.
- **Etapa 2 (texto):** a transcrição mascarada (`maskPersonalData`) segue o caminho de texto (few-shot + schema strict +
  validação + casamento) no modelo de texto. Verificação real: entrada 4,8k / saída 3,3k tokens, ficha 3 certa.
- **Ficha muito grande:** 413 `{ error: 'ficha_muito_grande', reason, pages, workouts_detected }` quando:
  a página sai cortada com `max_tokens` cheio (`transcricao`), a espera entre imagens passaria de 65 s (`paginas`), a
  Groq responde "Request too large"/413 (`limite_tokens`), o material passa de 4.000 caracteres (`entrada`, vale também
  para texto colado) ou o JSON sai cortado (`saida`). Não conta na cota (grava `error`/`ficha_muito_grande`).
- O app mostra "Ficha muito grande" com **"Importar os 5 primeiros treinos"** (refaz com `max_workouts: 5`: o prompt
  pede só os 5 primeiros, a saída é cortada neles, e o que não cabe — página cortada, imagens além da espera, texto
  além de 4.000 caracteres — vale até onde deu) e **"Enviar os treinos separados"** (explica: uma foto/página por
  treino). A primeira opção some quando já foi tentada ou quando foram detectados 5 treinos ou menos.

## Fase B — PDF (build de loja 1.7.0)

### CA-20 — Escolher o PDF
- Dependência nova: `expo-document-picker` (o renderizador do CA-24 é módulo local, sem dependência npm — D6). Botão **"Importar PDF"** na tela de importação,
  visível só quando `requireOptionalNativeModule('ExpoDocumentPicker')` não é null (lição do STATE: `try/require` não
  protege módulo nativo ausente). A 1.6.0 não mostra o botão e segue com imagens/texto.
- Tipo `application/pdf`, cópia para o cache. Limites: **1 PDF por importação, até 10 MB e 12 páginas**. Acima disso
  (conferido no app, antes de enviar), o mesmo aviso **"Ficha muito grande"** do CA-18, com "Importar os 5 primeiros
  treinos" (no PDF: manda só as páginas até o 5º treino, ou o texto cortado como no CA-18) e "Enviar os treinos
  separados" (dividir o PDF ou mandar as páginas do treino como foto). O PDF que passa no app mas não cabe na IA
  (texto acima do limite, saída cortada) recebe o mesmo 413 `ficha_muito_grande` da edge. O campo de texto continua
  valendo como complemento.
- PDF com senha → "PDF protegido por senha; exporte sem senha".

### CA-21 — Envio ao servidor
- O PDF vai em base64 no corpo para a mesma `coach-import-workout-ai` (mesma autenticação, gating, cota e log), com
  `pdf: { base64, name }`. A biblioteca de PDF é carregada por `import()` dinâmico só quando há PDF (não pesa no caminho
  de imagem).
- **Verificar no início da Fase B** o limite real de payload da Edge Function com um PDF de 10 MB (~13,4 MB em base64).
  Se não passar: upload para bucket privado temporário `coach-import-tmp` (`<coach_id>/<stamp>.pdf`, RLS só do dono),
  a function lê, apaga no `finally`, e um cron apaga sobras com mais de 1 hora.

### CA-22 — PDF com texto: extração preservando a estrutura
- Biblioteca: **`unpdf`** (build serverless do PDF.js, sem canvas nem dependência nativa; roda em Workers/Node — rodar
  em Deno via `npm:` é **pendente de verificação** na POC). Usa `extractTextItems` (texto com x, y, tamanho de fonte).
- Função pura `pdfLayout` (testável no vitest com os itens salvos das fixtures) reconstrói a leitura: agrupa por linha
  (tolerância de y), ordena por x, detecta colunas de tabela (lacunas de x consistentes → células separadas por " | "),
  detecta layout em duas colunas de página (lê a da esquerda inteira e depois a da direita), remove cabeçalho/rodapé
  repetido em todas as páginas e marca `--- Página N ---`.
- O texto resultante (até 40.000 caracteres, mascarado pelo CA-17) vai ao modelo de **texto** (`gpt-oss-120b`, schema
  strict). PDF com texto não usa visão.
- Orçamento de CPU: a extração das fixtures é medida localmente; se a maior (12 páginas) passar de ~1 s de CPU, o limite
  de páginas cai até caber com folga nos 2 s.

### CA-23 — Detectar PDF escaneado (ou misto)
- Por página: menos de 40 caracteres alfanuméricos úteis = "página sem texto".
- QUANDO há páginas sem texto, ENTÃO a resposta traz `needs_page_images: [n…]` (até 6 páginas), sem chamar a IA e sem
  consumir cota; as páginas com texto já voltam extraídas (texto) e o resultado é unido depois.
- Todas as páginas com texto → caminho do CA-22 direto.

### CA-24 — PDF escaneado: páginas viram imagens no celular
- Rasterizar no servidor está descartado: não há canvas no Edge, e PDFium/PDF.js em WASM + codificação de imagem em JS não
  cabem em 2 s de CPU / 256 MB para várias páginas.
- **Decidido pelo dono (D5): o celular converte.** O app renderiza as páginas pedidas em JPEG (largura 1280, mesma
  compressão das fotos de hoje) com um **módulo Expo local próprio** (D6, `modules/pdf-pages`), sobre o renderizador do
  sistema: PDFKit no iOS e `android.graphics.pdf.PdfRenderer` no Android, respeitando a rotação da página. Conta as
  páginas, grava os JPEGs no cache e devolve erros tipados (senha, PDF corrompido). Sem dependência npm nova.
- **Primeiro passo da Fase B (portão):** verificar o renderizador num dev client com o Expo SDK 54 e a nova arquitetura
  (instala, renderiza as páginas da fixture 8 e uma página com `/Rotate 90` no Android e no iOS, sem crash no release).
  Se não funcionar, o dono é avisado e decide sobre o plano B abaixo.
- As imagens seguem pelo caminho de visão em duas etapas do CA-18 (uma transcrição por página, respeitando o OTPM),
  no máximo 6 páginas; o que não couber na espera vira "Ficha muito grande". As transcrições vão juntas (com o marcador
  de página) para uma só estruturação, então treino que continua na página seguinte não precisa de `mergeBatches`.
  Conta como **uma** importação na cota.
- **Plano B** (se o módulo não servir): o servidor extrai a imagem JPEG embutida de cada página escaneada sem decodificar
  (stream `DCTDecode`, via `pdf-lib`), quando houver uma por página e ≤ 4 MB; outro formato (JBIG2, CCITT, Flate) →
  "Este PDF escaneado não é suportado; envie fotos das páginas". Plano B também pendente de verificação.
- O provedor não aceita PDF (ver "Estado atual"); por isso não há caminho "mandar o PDF inteiro ao modelo".

### CA-25 — Prévia de PDF
- Mesma prévia da Fase A; cada treino mostra "página N" de origem e os trechos não entendidos mostram a página.

### CA-26 — Retenção e privacidade
- O PDF e as páginas renderizadas existem só em memória/cache durante a importação: o app apaga os arquivos de cache ao
  terminar (sucesso, erro ou cancelamento); o servidor não grava (ou apaga no `finally`, no caso do CA-21).
- Ao provedor de IA vão só o texto mascarado (PDF com texto) ou as imagens das páginas (escaneado). Nada do PDF vai para
  `ai_usage_log`, logs ou Sentry.

### CA-27 — Lançamento
- `version` 1.7.0 (runtime novo). Depois de as lojas liberarem: `app_config.recommended_version = 1.7.0`.
- A 1.6.0 continua recebendo as OTAs da Fase A (publicadas antes de o `develop` mudar de versão) e o servidor responde
  aos dois (campos só acrescentados).

## Testes

### CA-40 — Fixtures de PDF (criadas pelos agentes)
- Pasta `tests/fixtures/treino-pdf/` com um script gerador versionado (dependência de desenvolvimento para gerar PDF,
  ex.: `pdf-lib`) e, para cada PDF, um `esperado.json` (treinos, exercícios em ordem, séries/reps, técnica, notas-chave
  e trechos que devem cair em "não entendidos").
- Estilos mínimos:
  1. Planilha estilo Excel: tabela A/B/C com colunas Exercício | Séries | Reps | Descanso | Obs.
  2. Texto corrido estilo Word: "Segunda — peito e tríceps: supino reto 4x10-8, …" com observações.
  3. Lista por dia da semana com bi-set, tri-set, drop set, rest-pause, cadência e isometria.
  4. App de personal: cabeçalho com dados fictícios do aluno, um treino por página, 3 páginas, rodapé repetido.
  5. Duas colunas lado a lado (Treino A | Treino B) — testa ordem de leitura.
  6. Abreviações e nomes populares pesados (pulldown, leg 45, extensora, remada cav., HBC, 3xF, 1'30").
  7. Aquecimento e cárdio na ficha + observações gerais.
  8. **Escaneado**: páginas como imagem (sem camada de texto), levemente tortas e com ruído.
  9. PDF sem treino (ex.: cardápio) → resposta vazia, sem trechos inventados.
- Dados de aluno nas fixtures são fictícios.

### CA-41 — Lógica pura no vitest (sem IA)
- `parsePrescription` (todas as linhas da tabela do CA-11 e variações), `composeNotes`, validador do JSON (CA-10),
  `exerciseMatch` (catálogo-amostra exportado do banco como fixture; casos de sinônimo, abreviação, falso positivo que
  **não** pode casar, ex.: "rosca direta" × "rosca martelo"), capitalização de nome, máscara de dados pessoais,
  pareamento bi/tri-set (CA-12), `pdfLayout` (itens de texto das fixtures 1–7 salvos em JSON → texto esperado),
  detecção de página sem texto (fixture 8), `mergeBatches`.
- Os exemplos few-shot do prompt passam pelo validador (prompt e schema não divergem).
- Banco: aprovar/recusar/juntar/trigger de pedido em teste SQL ou script contra o banco local; o teste de FKs do CA-07.

### CA-42 — IA real: no máximo 2 chamadas por verificação
- Fase A: 1 chamada com imagem (fixture 3 renderizada) e 1 com texto digitado (fixture 6).
- Fase B: 1 chamada com PDF de texto (fixture 4) e 1 com o escaneado (fixture 8, 1 lote).
- Respostas reais salvas como fixture para os testes seguintes rodarem sem rede.

## Fora do escopo
- DOCX/XLSX direto (o professor exporta para PDF), vários PDFs por importação, OCR no aparelho.
- Métricas de cárdio na importação (limitação já registrada no STATE: entram como exercício com duração).
- Push ao professor quando o pedido é aprovado/recusado (D3: só o selo na tela).
- Limpeza das 13 linhas em CAIXA ALTA do catálogo global (pendência antiga do dono) e das imagens de pedidos juntados.
- Professor editar a classificação pelo app.

## Pendências (dono/manual)
- P-1: Política de privacidade: citar que fichas importadas (imagem/PDF) são enviadas a provedor de IA para extração e
  não são guardadas. Atualizar Data Safety (Play) e rótulo de privacidade (Apple) se o texto atual não cobrir.
- P-2: Conferir a política de retenção de dados do Groq para a conta (se guarda entrada/saída) antes da Fase B.
- P-3: Valor do secret `GROQ_VISION_MODEL` em produção (confirmar `qwen/qwen3.8-27b`).
- P-4: Build e envio da 1.7.0 às lojas (EAS), depois `recommended_version`.

## Decisões tomadas (2026-12-29)
- **D1 — Público no formulário manual:** vira pedido pendente, igual à importação (CA-02, CA-03).
- **D2 — Cota diária de importação com IA, por plano do professor:** free 0 (não importa; paywall), pro 1, premium 5,
  elite 10. "Inicialmente esses valores": ficam num lugar só (`_shared/aiQuota.ts`) para mudar fácil (CA-16).
- **D3 — Aviso de aprovado/recusado:** só o selo na tela, sem push (CA-03).
- **D4 — Nome depois de "juntar":** o aluno continua vendo o nome que o professor escreveu (CA-07).
- **D5 — PDF escaneado:** o celular converte as páginas em imagem com módulo nativo; a verificação de compatibilidade
  com o Expo SDK 54 é o primeiro passo da Fase B, e o plano B do servidor entra se não funcionar (CA-24).
- **D6 (2026-12-30) — Renderizador de PDF próprio:** não usar o `react-native-pdf-to-image` (aprovado no spike, mas pouco
  usado, traz `printPDF` por socket e ignora `/Rotate` no iOS). No lugar, módulo Expo local com PDFKit (iOS) e
  `PdfRenderer` (Android), sem dependência npm nova (CA-24).
