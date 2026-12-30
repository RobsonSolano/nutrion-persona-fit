# Spec — Desafios (grupos com ranking, estilo GymRats)

Branch: `feature/desafios` (a partir da `develop`). Referência visual: POC em `~/Desktop/desafios-poc.html` e artefato de
planejamento https://claude.ai/artifact/BE1YjDmsxHQ3f4myda12ii (POC, fluxos, rascunho de SQL). Decisões do dono em
`memory/desafios-decisoes.md`. **Quando o artefato e as decisões do dono divergem, valem as decisões** (ex.: a tabela de
limites por plano do artefato foi substituída; o professor fica de fora). Esta spec diz **o quê**; o rascunho de SQL do
artefato serve de ponto de partida para o design, não é contrato.

As perguntas em aberto foram respondidas pelo dono em 2026-12-20; os pontos afetados estão marcados como
**"decidido (2026-12-20)"** e a lista completa está em "Decisões tomadas", no fim do documento.

## Objetivo
Dar ao app um motivo social para voltar todo dia: a pessoa cria um desafio (ou entra num com código), lança as atividades
que fez e disputa um ranking com amigos, com o servidor calculando pontos e posições. Sem chat nem feed de conversa.

## Decisões do dono (2026-12-19)
- **Aba própria no rodapé:** Home → Chat → Treino → **Desafios** → Perfil. Ícone `Trophy` (lucide), mesmo `TabIcon` das
  outras abas, selo numérico de pendências. A aba Treino **não** ganha seção de Desafios.
- **Quem usa:** usuário comum e aluno. **Professor fica de fora** (não tem a aba e não ganha entrada na área do professor;
  o `_layout` das abas já redireciona o professor para `/(coach)`).
- **Plano:** ter ou estar em **1** desafio é grátis para todos; criar ou participar de **mais de 1** exige **Premium ou
  acima** (`tierAtLeast(tier, 'premium')`). Substitui a tabela de limites do artefato. O Cárdio segue grátis e sem limite.
- Sem chat/feed de conversa. Desafio tem **capa**. Ranking com **abas de período** no topo, **atividades separadas por
  dia**, **top 1 em destaque** e **"Você" fixado**. Botões curtos ("Convidar", "Novo", "Lançar").
- **Moderação de fotos** (App Store 1.2): denúncia com motivo (some na hora para quem denunciou); **2 denúncias de
  pessoas diferentes** ocultam para todos até revisão (os pontos continuam); organizador é avisado e pode remover a foto,
  remover o participante ou **banir do desafio**; fila de moderação no painel admin (remover foto, bloquear usuário);
  bloquear usuário no app.
- **Painel admin** (repo `painel/`): listagem dos desafios com o número de participantes + fila de moderação.

## Fatos do código que a spec respeita
- `app/(tabs)/_layout.tsx` tem 4 `Tabs.Screen` (index, chat, treino, perfil); Perfil já usa `tabBarBadge`.
- Tier efetivo vem de `resolve_entitlement` (`_resolve_entitlement`); aluno recebe **o melhor entre o próprio tier e o do
  professor**; o trial de servidor é **Pro** (não dá Premium). Gate SQL: `raise exception 'needs_upgrade:<feature>' using
  errcode = 'PT402'`, que o app converte com `needsUpgradeFromRpcError` e manda ao paywall.
- `workout_sessions` (treino do dia; `duration_min` informado pelo app; pode ser apagada) e `cardio_activities` (1:1 com
  uma `workout_sessions`, tipos `corrida, caminhada, bike, esteira, bike_ergometrica, eliptico, remo, outro`).
- Liberação gradual do cárdio: `app_config.cardio_liberado` + tabela `cardio_liberados` (RLS sem policies) + RPC
  `cardio_liberado()` que devolve só o booleano (`src/lib/cardioLiberacao.ts`). Desafios copia o padrão.
- `push_type` é enum (`push_preferences`, `push_history`); `send-push-notification` atende eventos transacionais.
- Admin do painel: tabela `admin_users` + função `is_admin(uid)`.
- Visão: `chat-ai` já chama o Groq com `llama-4-scout` (imagem por `image_url`) no sanity check.
- Scheme do app: `nutrion://`. Não há universal links nem `expo-clipboard`/`expo-media-library` no binário.
- O binário **1.6.0** (nas lojas) já tem `react-native-view-shot`, `expo-sharing`, `expo-image-picker` e
  `expo-image-manipulator`.

## Build de loja ou OTA
**Nada nesta spec exige build de loja.** Todas as fases saem por OTA para quem tem a 1.6.0, atrás de flag remota.
Restrições para manter isso verdade (quem implementar não pode furar sem avisar):
- Sem `expo-media-library` ("Salvar na galeria"): o compartilhamento do sistema já oferece salvar.
- WebP sem módulo novo: o `expo-image-manipulator` 14.0.8 da 1.6.0 já salva em `SaveFormat.WEBP` nas duas plataformas
  (conferido em `node_modules`: iOS codifica com `SDImageWebPCoder` — `SDWebImageWebPCoder`/`libwebp` estão no
  `ios/Podfile.lock` —, Android com `Bitmap.CompressFormat.WEBP`).
- Sem `expo-clipboard`: "Convidar" usa o `Share` nativo (que já tem "Copiar" no iOS e no Android).
- Sem universal links / App Links: o convite leva o código + o link `nutrion://desafio/entrar?c=CODIGO` + o link da loja.
- Relatório em imagem usa `react-native-view-shot` + `expo-sharing`, que já estão na 1.6.0.

O OTA só sai depois de as duas lojas aprovarem a 1.6.0 (mesma regra do cárdio: o OTA da `develop` só chega a quem tem a
1.6.0). Há pendências de formulário nas lojas por causa de conteúdo gerado por usuários (ver "Pendências manuais").

## Liberação gradual (feature flag)

### DS-01 — Desafios controlados por flag remota
- Chave geral `app_config.desafios_liberado boolean not null default false`; lista `desafios_liberados (user_id)` com RLS
  ligada e **nenhuma policy**; RPC `desafios_liberado()` (security definer, `search_path` fixo) devolve só o booleano para
  `auth.uid()`. Regra: liberado = chave geral OU usuário na lista. Valores iniciais: dev, revisão Apple e revisão Google
  (mesmos ids de `cardio_liberados`).
- QUANDO não liberado, ENTÃO a aba Desafios **não aparece** no rodapé (4 abas, como hoje) e as rotas `/desafio/*` voltam
  para a Home; o deep link de convite abre uma tela "Em breve".
- Enquanto a RPC não respondeu, a aba não aparece (sem piscar). Falha de rede = não liberado até a próxima consulta.
- No servidor, `create_challenge` e `request_join_challenge` recusam quem não está liberado (`desafios_indisponivel`).
  As demais RPCs não checam a flag: desligar no meio não perde dados nem impede ver o que já existe por outra porta.
- **A chave geral só pode ser ligada para todos depois da Fase 2** (fotos e moderação completas). A Fase 1 roda só com a
  lista de liberados.

## Modelo de dados (proposto)
Uma migration por fase, idempotente. Tudo com RLS ligada; **escrita só por RPC security definer com `search_path` fixo**;
leitura de quem não é membro ativo só pelo que as RPCs devolvem (nome, capa, organizador). Tudo apaga em cascata a partir
de `profiles` (exclusão de conta já limpa o banco).

| Tabela | Fase | Colunas principais | RLS em linhas gerais |
|---|---|---|---|
| `activity_types` (catálogo) | 1 | `key` PK, `label`, `category`, `kind` (`dist`, `tempo`, `habito`, `outro`), `sort`, `active` | leitura para autenticados; escrita só migration |
| `challenges` | 1 | `id`, `owner_id`, `name` (3–40), `description` (≤ 280), `invite_code` único (8 caracteres sem 0/O/1/I), `starts_on`, `ends_on`, `timezone` (`America/Sao_Paulo`), `main_period` (`day`), `cover_preset`, `cover_path` (F2), `cover_hidden_at` (F2), `scoring_preset` (`presenca`, `minutos`, `calorias`, `distancia`, `personalizado`), `points_per_entry`, `points_per_time` + `time_step_min` (X pts a cada N min; N em 5, 10, 15, 30 ou 60), `points_per_km`, `points_per_100kcal`, `daily_points_cap` (obrigatório no Personalizado), `max_entries_per_day` (3), `backlog_days` (1), `allow_other` (true), `max_members` (40, limite fixo), `created_at` | select: membro ativo ou dono |
| `challenge_activity_rules` | 1 | `challenge_id`, `activity_key` → `activity_types`, `points` (≥ 0, pontos por lançamento daquela modalidade); único (`challenge_id`, `activity_key`). Só existe no Personalizado com "por atividade" ligado; atividade sem linha vale 0 nessa parcela | select: membro ativo ou dono; escrita só por RPC |
| `challenge_members` | 1 | PK (`challenge_id`, `user_id`), `role` (`owner`, `member`), `status` (`pending`, `active`, `rejected`, `removed`, `left`, **`banned`**), `auto_post` (F3, "Sempre lançar", padrão false), `requested_code`, `requested_at`, `decided_at`, `decided_by` | select: a própria linha, ou membros ativos do mesmo desafio veem os ativos; pendentes só o dono, via RPC |
| `challenge_entries` | 1 | `id`, `challenge_id`, `user_id`, `checkin_id` (mesmo id nos desafios do mesmo lançamento), `activity_key`, `activity_label` (nome livre do Outro, ≤ 40), `title` (≤ 60), `occurred_at`, `local_day` (no fuso do desafio, preenchido no servidor), `duration_min`, `distance_m`, `calories`, `source` (`manual`, `workout_session`, `cardio_activity`), `session_id` → `workout_sessions` **on delete cascade**, `points_raw` (só o servidor escreve), `photo_path` (F2), `photo_status` (`none`, `visible`, `hidden`, `removed`) (F2), `created_at`; único (`challenge_id`, `session_id`). **Na Fase 1.5 vira o lançamento** (foto, título, `started_at`, `total_minutes`) e as atividades vão para `challenge_entry_activities` (ver Fase 1.5) | select: membro ativo; delete do próprio até 24 h; insert só por RPC |
| `challenge_reports` | 2 | `id`, `challenge_id`, `target` (`entry`, `cover`), `entry_id`, `reporter_id`, `reason` (enum), `details` (≤ 200), `created_at`, `resolved_at`, `resolved_by`, `resolution`; único (`entry_id`/`challenge_id`+`target`, `reporter_id`) | sem select direto; o denunciante vê as suas pela RPC; organizador e admin por RPC |
| `user_blocks` | 2 | PK (`blocker_id`, `blocked_id`), `created_at` | select/insert/delete só do próprio `blocker_id` |
| `desafios_bloqueados` | 2 | `user_id` PK, `motivo`, `blocked_by`, `created_at` — **decidido (2026-12-20):** bloqueio do painel vale só para Desafios; não usa `access_blocks` | sem policies; só admin por RPC |
| `challenge_period_winners` | 4 | PK (`challenge_id`, `period`, `period_start`, `rank`), `user_id`, `points` | select: membro ativo |
| Storage `challenge-media` (privado) | 2 | `{challenge_id}/{user_id}/{entry_id}.webp`, `{challenge_id}/cover.webp`; bucket com `allowed_mime_types = ['image/webp']` e `file_size_limit` de 500 KB. Coluna `challenges.media_purged_at` (F2) marca a limpeza do fim (DS-29) | leitura por URL assinada para membro ativo (capa também para pendente) e admin; upload só no caminho do próprio usuário |

Helper `is_challenge_member(challenge_id)` (security definer, stable) evita recursão de RLS. O painel usa RPCs `admin_*`
que checam `is_admin(auth.uid())`.

### RPCs (nomes de trabalho)
`create_challenge`, `update_challenge`, `delete_challenge`, `rotate_invite_code`, `challenge_preview(code)`,
`request_join_challenge(code)`, `list_join_requests`, `decide_join_request`, `leave_challenge`, `remove_member`,
`ban_member` / `unban_member`, `my_challenges`, `challenge_detail`, `add_challenge_entry`, `delete_challenge_entry`,
`challenge_feed(id, cursor)`, `challenge_leaderboard(id, period, ref)`, `challenge_pending_badge()`; F2: `report_content`,
`list_challenge_reports`, `resolve_report`, `block_user` / `unblock_user`, `admin_list_challenges`,
`admin_moderation_queue`, `admin_resolve_report`, `admin_block_user`; F3: `post_session_to_challenges`; F4:
`close_challenge_periods`, `challenge_report`.

## Regras de pontuação
- **Fórmula única** (servidor; o app só faz a prévia com a mesma função em `src/lib/challengeScoring.ts`):
  `points_raw = por lançamento + pontos da atividade + floor(min / N) × pts por tempo + floor(km × por km) +
  floor(kcal/100) × por 100 kcal`. Parcela desligada = 0.
- **A partir da Fase 1.5 (DS-64)**, com várias atividades por lançamento: por lançamento 1 vez; pontos da atividade
  somados por atividade; por tempo sobre o **tempo total do lançamento**; km e kcal somados das atividades que pontuam por
  eles. Teto diário no fim, sobre o dia.
- Por tipo de atividade: `dist` usa todos os termos; `tempo` ignora km; **`outro` — decidido (2026-12-20):** só por
  lançamento + por tempo, sem km e kcal, com selo LIVRE, aceito por padrão (`allow_other = true`); `habito` só existe a
  partir da Fase 5 (DS-51) e vale um valor fixo.
- **Modos prontos** (preenchem as colunas e o teto do desafio; a regra vale para todas as atividades):

| Modo | Por lançamento | Por tempo | Por km | Por 100 kcal | Teto/dia |
|---|---|---|---|---|---|
| **Presença** (padrão) | 10 | — | 0 | 0 | 20 |
| Minutos | 0 | 10 a cada 10 min | 0 | 0 | 120 |
| Calorias | 0 | — | 0 | 10 | 100 |
| Distância | 0 | — | 10 | 0 | sem teto |

- **Personalizado — decidido (2026-12-20), Fase 1 (DS-19):** o organizador liga uma ou mais formas e combina:
  **(a) por lançamento** (X pts por lançamento), **(b) por atividade** (cada modalidade com o seu valor, em
  `challenge_activity_rules`) e **(c) por tempo** (X pts a cada N min). Define a quantidade de pontos de cada forma e o
  **máximo de pontos por dia** (obrigatório). Km e kcal ficam só nos modos prontos.

- **Teto diário** aplicado no ranking (`least(soma do dia, teto)` por pessoa e dia local), não gravado no lançamento.
- Regras de pontuação só podem ser editadas **antes do início**; depois, só nome, descrição, capa e estender o fim
  (simplificação do MVP, evita recálculo).

## Ranking
- Abas de período no topo: **Hoje, Semana, Mês, Geral**. A aba inicial é a do período principal (diário por padrão).
  Semana = segunda a domingo; mês = do dia 1º ao último; tudo no fuso do desafio. Dias fora de `starts_on..ends_on` não
  contam.
- Calculado **sob demanda** pela RPC `challenge_leaderboard` (sem tabela de totais). Só membros `active` aparecem, inclusive
  com 0 ponto. Desempate: pontos ↓, dias ativos no período ↓, quem chegou primeiro à pontuação (último lançamento mais
  antigo) ↑.
- **Top 1 em destaque**: card do líder do período acima da lista. **Faixa "Líder × Você"** sob a capa.
- **"Você" fixado**: se a sua posição não está entre as 5 primeiras, sua linha aparece logo abaixo delas, depois de um
  separador; "Ver todos" abre a lista inteira.
- **Top 1 semanal / mensal** (destaque e, na Fase 4, "Vitórias"): **decidido (2026-12-20)** — quem
  somou mais pontos na semana/mês.

## Fase 1 — Núcleo do desafio (MVP utilizável, sem fotos; OTA, só lista de liberados)

### DS-02 — Aba Desafios no rodapé
- QUANDO comum ou aluno liberado abre o app, ENTÃO o rodapé mostra Home, Chat, Treino, **Desafios** (ícone Trophy, rótulo
  em caixa alta como as outras) e Perfil, nessa ordem.
- Professor nunca vê a aba (continua indo para `/(coach)`).
- O rótulo "DESAFIOS" cabe sem cortar em tela de 360 dp; em telas menores pode encolher a fonte, nunca quebrar linha.

### DS-03 — Selo de pendências
- QUANDO a pessoa organiza desafios com pedidos pendentes, ENTÃO a aba mostra o número total de pedidos (mesmo estilo do
  selo de Perfil). Na Fase 2 o número soma as denúncias a revisar (DS-32).
- O selo atualiza ao abrir o app, ao voltar para a aba e logo depois de aprovar/recusar.

### DS-04 — Termos de convivência
- QUANDO a pessoa usa Desafios pela primeira vez (criar ou entrar), ENTÃO aceita as regras de convivência (tolerância zero a
  conteúdo ofensivo, nudez e assédio; denúncia e banimento) antes de continuar. O aceite fica registrado no servidor e não é
  pedido de novo.

### DS-05 — Lista "Meus desafios" e estado vazio
- Topo com os botões **"Código"** (entrar) e **"Novo"** (criar).
- Seções: **Em andamento**, **Aguardando aprovação** (os meus pedidos), **Encerrados**. Card com capa, nome, período, nº de
  participantes e a minha posição de hoje.
- Sem nenhum desafio: estado vazio explicando o recurso com "Criar desafio" e "Entrar com código".

### DS-06 — Criar desafio
- Passo 1: capa (3 capas prontas do app na Fase 1; foto na Fase 2), nome (3–40), descrição (opcional, ≤ 280), início (hoje
  ou até 60 dias à frente) e fim (obrigatório, até 365 dias depois do início).
- Passo 2: como pontua — um dos modos prontos (Presença marcado) ou **Personalizado** (DS-19), com a prévia de um exemplo.
- Passo 3: período principal do ranking, aceitar "Outro" (ligado), janela retroativa (0–7 dias, padrão 1), máximo de
  lançamentos por dia (padrão 3).
- QUANDO conclui, ENTÃO o servidor cria o desafio, o organizador como membro `active` com `role = owner`, gera o código e
  abre a tela de convite.

### DS-07 — Limite do plano (1 grátis; mais de 1 = Premium ou acima)
- Conta como "estar em um desafio" — **decidido (2026-12-20):** participações `active` ou `pending` em desafios não
  encerrados, inclusive os que a pessoa organiza. Desafios encerrados não contam.
- QUANDO uma pessoa abaixo de Premium já está em 1 desafio e tenta criar outro ou pedir entrada em outro, ENTÃO o servidor
  recusa com `needs_upgrade:challenge_multi` (PT402) e o app abre o paywall (`PaywallNotice`) explicando "Participe de vários
  desafios com o Premium".
- Premium/Elite (próprio ou herdado do professor, no caso do aluno) cria e participa sem limite de quantidade (respeitando
  o limite de 40 participantes por desafio).
- Desafios são recurso grátis: a pessoa **só perde acesso a um desafio se sair, for removida ou banida**. Cair de plano
  nunca tira ninguém de desafio existente (nem pendente); só impede criar ou entrar em novos enquanto estiver em 1 ou mais
  desafios não encerrados.
- O cartão do Premium no paywall do comum ganha o item "Participe de vários desafios".

### DS-08 — Convite e código
- Tela de convite com o código grande (8 caracteres, legível, sem 0/O/1/I), botão **"Convidar"** (Share nativo com texto,
  código, link `nutrion://desafio/entrar?c=CODIGO` e link da loja) e botão **"Novo"** (gera outro código; o antigo para de
  funcionar na hora, pedidos já feitos continuam).
- Só o organizador vê o código e pode gerar outro.

### DS-09 — Entrar com código
- Tela "Entrar" aceita o código com ou sem espaço/maiúsculas e também abre preenchida pelo deep link.
- QUANDO o código é válido, ENTÃO mostra a prévia (capa, nome, organizador, período, nº de participantes) e "Pedir para
  entrar". Código inválido: mensagem clara, sem dizer se o desafio existe.
- Limite de 10 tentativas por hora por usuário (contra força bruta). Desafio lotado ou encerrado: recusa com mensagem.
- QUANDO pede, ENTÃO fica `pending` e o desafio aparece em "Aguardando aprovação". Pendente **não** lê ranking, atividades
  nem lista de membros.

### DS-10 — Pedidos de entrada
- O organizador vê "Pedidos" (nome, foto, quando pediu) com **Aprovar** e **Recusar**, a partir da tela do desafio e da
  notificação.
- Aprovado → `active`, vê o desafio e lança a partir de hoje. Recusado → `rejected`, some da lista do solicitante sem aviso
  explícito; só pode pedir de novo com um código diferente do usado no pedido recusado.

### DS-11 — Sair, remover e banir
- Participante pode **Sair** (`left`); seus lançamentos deixam de contar no ranking.
- Organizador pode **Remover** (`removed`: pode voltar com novo pedido) ou **Banir** (`banned`: sai, e qualquer novo pedido
  dele é recusado automaticamente, mesmo com código novo). Só o organizador desfaz o banimento (lista "Banidos" nos ajustes).
- O organizador não sai do próprio desafio: pode **Excluir desafio** (confirmação dupla; apaga tudo, inclusive as fotos do storage a partir da Fase 2).

### DS-12 — Tela do desafio
- Capa com o nome; faixa **Líder × Você**; seletor **Atividades / Ranking / Regras**; botão flutuante **"Lançar"**
  (escondido em desafio encerrado ou ainda não iniciado).
- **Atividades**: lançamentos do grupo agrupados por dia local ("Hoje", "Ontem", "Quarta, 16 dez"), mais recentes primeiro,
  paginados (30 por vez). Cada item: avatar, nome, atividade, números (km · min · kcal), pontos, hora, selo LIVRE quando é
  Outro.
- **Ranking**: abas de período, top 1 em destaque, "Você" fixado (seção Ranking acima).
- **Regras**: modo de pontuação e números (no Personalizado, as formas ligadas e a tabela por atividade), teto diário, janela retroativa, máximo por dia, se aceita Outro, período e datas.

### DS-13 — Lançar atividade (manual)
> Substituído na Fase 1.5 (DS-60 a DS-67): o lançamento passa a ter foto obrigatória, título e várias atividades. O
> seletor de atividades e a regra de "sem Lançar em" continuam valendo.
- Modal com: atividade (seletor), data/hora (padrão agora, dentro da janela retroativa), duração, distância (só tipo `dist`),
  calorias (opcional), título (opcional, ≤ 60) e a prévia de pontos com a fórmula do desafio.
- Seletor com busca, **Favoritos** (as 3 atividades mais lançadas pela pessoa) e as categorias do catálogo: Musculação,
  Corrida e caminhada, Ciclismo, Funcional, Máquinas de cárdio, Mente e corpo, Lutas, Esportes, Outro. Bons hábitos
  **não** entram (decidido 2026-12-20: só na Fase 5); maus hábitos nunca.
- **Outro** pede "Qual atividade você fez?" (obrigatório, ≤ 40) e só aparece se o desafio aceita Outro.
- QUANDO salva, ENTÃO o servidor valida e calcula os pontos; o ranking e as atividades atualizam na próxima leitura.
- **Decidido (2026-12-20):** o lançamento vai para o desafio de onde o modal foi aberto, **sem campo "Lançar em"**. Quem
  está em 1 desafio só nunca vê seleção de desafio. A escolha de outros desafios só existe para quem está em mais de 1
  (Premium), na Fase 3 (DS-31).

### DS-14 — Validações do lançamento (servidor)
> Na Fase 1.5, as checagens por atividade continuam e as do lançamento estão no DS-65.
- Recusa com mensagem: não é membro ativo; desafio fora do período; data fora de `[hoje − janela, agora]`; passou do máximo
  de lançamentos do dia; atividade Outro desligada; valores impossíveis (corrida > 25 km/h, caminhada > 9 km/h, bike >
  60 km/h, > 300 min, > 2.000 kcal ou > 1.200 kcal/h).
- `points_raw` nunca vem do app; insert direto na tabela é bloqueado pela RLS.
- O autor pode apagar o próprio lançamento até 24 h depois de criado.

### DS-15 — Encerramento
- Depois de `ends_on`, o desafio fica **Encerrado**: sem novos lançamentos, ranking final com o campeão em destaque, e deixa
  de contar no limite do plano (decidido 2026-12-20). Continua no histórico; a partir da Fase 2 fica sem fotos (DS-29).

### DS-16 — Notificações da Fase 1
- `challenge_join_request` para o organizador ("3 pessoas pediram para entrar no IncubersFit"), no máximo 1 por desafio a
  cada 30 min.
- `challenge_join_approved` para quem foi aprovado.
- Novo interruptor **"Desafios"** em Notificações (`push_preferences`). Esses pushes são transacionais: não entram no teto de
  3 pushes de IA por 24 h e não usam IA para o texto.

### DS-17 — Painel: listagem de desafios
- Nova página **Desafios** no painel: nome, organizador, período, status (em andamento, futuro, encerrado), nº de
  participantes ativos, nº de pedidos pendentes, lançamentos nos últimos 7 dias, criado em. Ordenável por participantes e
  data; total de desafios e de participantes no topo.
- Dados por RPC `admin_list_challenges` que checa `is_admin(auth.uid())`; quem não é admin recebe erro.

### DS-18 — Exclusão de conta
- QUANDO a pessoa exclui a conta, ENTÃO somem as participações, os lançamentos e os desafios que ela organiza (cascata).
  Na Fase 2, também as fotos dela no bucket e as capas dos desafios dela, as denúncias feitas e os bloqueios.

### DS-19 — Pontuação Personalizado (decidido 2026-12-20)
- No passo 2 da criação, a opção **Personalizado** mostra três formas com liga/desliga, combináveis:
  **Por lançamento** (X pts), **Por atividade** (lista das modalidades do catálogo, cada uma com o seu valor; Outro também
  tem valor e segue sem km/kcal) e **Por tempo** (X pts a cada N min, N em 5, 10, 15, 30 ou 60).
- Campo **Máximo de pontos por dia** obrigatório no Personalizado.
- QUANDO o organizador tenta salvar sem nenhuma forma ligada, sem valor numa forma ligada ou sem o máximo por dia, ENTÃO
  o app e o servidor recusam com mensagem.
- A prévia mostra um exemplo com as formas escolhidas (ex.: Corrida de 40 min = 10 por lançamento + 15 da corrida + 4 por
  tempo = 29 pts), calculada pela mesma função do servidor.
- O lançamento soma as formas ligadas; o teto diário vale no ranking (igual aos modos prontos). Regras só mudam antes do
  início.

## Fase 1.5 — Lançamento com foto e várias atividades (decidido 2026-12-22)

A Fase 1 está em produção (tabelas e RPCs das migrations `20261220140000`, `20261220150000` e `20261221120000`, com
lançamentos reais de 2 usuários). Esta fase troca o **lançamento** de "1 atividade, sem foto" para "1 foto + título +
várias atividades". Reaproveita da capa por foto (`20261222120000`, T19–T23): o bucket `challenge-media` (só
`image/webp` até 500 KB), a compressão WebP no aparelho, a edge function `challenge-photo-check` e a limpeza do fim do
desafio (DS-29). Traz para cá o lado do lançamento do DS-20 e do DS-22; denúncia, ocultação e moderação (DS-23 a DS-28)
continuam na Fase 2. Sai por OTA na 1.6.0 (câmera e galeria já estão no binário via `expo-image-picker`, com a permissão
de câmera configurada).

### Exemplo do dono (vale como caso de teste)
"Treino de hoje pago", dia 22, início **22:00**, total **1 h 30**. Atividades: **Musculação** 22:00, 1 h; **Esteira**
23:00, 30 min. Início e total foram preenchidos sozinhos a partir das atividades. Pontuação, por modo:
Presença = 10; Minutos (10 a cada 10 min) = 90; Personalizado com 10 por lançamento + Musculação 15 + Esteira 10 + 1 a
cada 10 min = 10 + 25 + 9 = **44**. O teto diário corta depois, sobre o total do dia.

### Modelo de dados (Fase 1.5)
- **`challenge_entries` vira o lançamento:** ganha `started_at timestamptz` (início do lançamento), `total_minutes int`
  (1–600; o que vale para "por tempo"); `title` passa a ser obrigatório no RPC novo (1–60, sem espaços nas pontas);
  `photo_path` e `photo_status` passam a ser usados (`visible` ao publicar). `local_day` = dia de `started_at` no fuso do
  desafio. `checkin_id` continua igual nos desafios do mesmo lançamento (DS-31). As colunas por atividade (`activity_key`,
  `activity_label`, `occurred_at`, `duration_min`, `distance_m`, `calories`, `source`, `session_id`) ficam **nulas e
  obsoletas** depois da migração e saem numa migration posterior, quando a compatibilidade (DS-68) acabar.
- **Nova `challenge_entry_activities`:** `id`, `entry_id` → `challenge_entries` **on delete cascade**, `challenge_id`
  (cópia, para o índice único), `position` (ordem na lista), `activity_key` → `activity_types`, `activity_label` (nome do
  Outro, ≤ 40), `started_at timestamptz`, `duration_min` (1–300), `distance_m` (só `kind = 'dist'`, opcional), `calories`
  (opcional, 0–2.000), `source` (`manual`, `workout_session`, `cardio_activity`), `session_id` → `workout_sessions` **on
  delete cascade**, `created_at`. Único (`challenge_id`, `session_id`) (a mesma sessão não entra 2× no mesmo desafio).
  RLS ligada: select para membro ativo do desafio; escrita só por RPC.
- **Storage:** foto do lançamento em `{challenge_id}/{user_id}/{entry_id}.webp`. Policies novas: o autor grava e apaga só
  no próprio caminho (`{challenge_id}/{auth.uid()}/…`) de desafio em que é membro ativo; leitura igual à da capa (membro
  ativo e admin). Com vários desafios (DS-31), o app sobe uma vez e **copia** para o prefixo de cada desafio (cada
  desafio continua limpável sozinho pelo DS-29).

### Migração dos dados existentes (na mesma migration, idempotente)
- Para cada `challenge_entries` sem atividade: cria 1 `challenge_entry_activities` com `activity_key`, `activity_label`,
  `started_at = occurred_at`, `duration_min`, `distance_m`, `calories`, `source`, `session_id` e `position = 0`; no
  lançamento grava `started_at = occurred_at`, `total_minutes = duration_min` e `title = coalesce(title, rótulo da
  atividade ou nome do Outro)`.
- `points_raw` **não muda**: com 1 atividade a fórmula nova dá o mesmo valor (conferido por teste em cima dos dados
  migrados). Ranking, `local_day` e `points_counted` continuam iguais.
- Lançamentos antigos ficam **sem foto** (a obrigatoriedade vale para o que for lançado daqui para frente); o feed mostra
  o item sem foto, sem placeholder de erro.
- Antes de aplicar em produção: `--dry-run` mostrando só esta migration e contagem de lançamentos antes/depois igual.

### DS-60 — Foto obrigatória, primeiro passo do lançamento
- QUANDO a pessoa toca **"Lançar"**, ENTÃO o primeiro passo é escolher a foto: **Câmera** ou **Galeria**. Sem foto não há
  formulário (cancelar volta à tela do desafio). Vale para **todo desafio**; a opção "Foto obrigatória" do organizador
  deixa de existir.
- A foto é reduzida e convertida para WebP no aparelho com a regra do DS-20 (lado maior 1080 px, qualidade 0,7; acima de
  300 KB refaz com 0,55), passa pelo filtro de nudez do DS-22 já reduzida ("Verificando foto…"; reprovada → "Essa foto não
  pode ser publicada" e volta à escolha; falha ou mais de 15 s → segue) e só então abre o formulário com a miniatura e
  "Trocar foto".
- O servidor recusa lançamento novo sem foto (`lancamento_sem_foto`) e confere que o objeto existe no caminho do próprio
  usuário naquele desafio. Verificável: o objeto é `image/webp`, ≤ 300 KB numa foto de 12 MP.

### DS-61 — Formulário do lançamento
- Campos: **Título** (obrigatório, até 60, ex. "Treino de hoje pago"), **Dia** (padrão hoje, dentro da janela retroativa),
  **Hora de início**, **Tempo total** em **horas** e **minutos** (dois campos separados) e a lista **Atividades** com
  **"Adicionar atividade"**. Prévia de pontos no rodapé com a regra do desafio (mesma função do servidor).
- QUANDO falta título, atividade ou o total é 0, ENTÃO o botão **"Lançar"** fica desabilitado e o campo mostra o que falta.

### DS-62 — Atividades do lançamento
- "Adicionar atividade" abre o seletor atual (busca, Favoritos, categorias, Outro com nome obrigatório quando o desafio
  aceita) e depois os campos: **hora de início**, **duração** em horas e minutos separados (1 min a 5 h), **calorias**
  (opcional) e **km** (opcional, só em atividade de distância: corrida, caminhada, esteira, trilha, ciclismo, mountain bike,
  remo, natação…).
- De 1 a **5** atividades por lançamento; cada uma pode ser editada e removida. Atividades ficam no mesmo dia do lançamento
  (sem cruzar meia-noite nesta fase).
- Favoritos passam a contar as atividades (não os lançamentos).

### DS-63 — Início e total calculados, editáveis
- Ao adicionar, editar ou remover atividade, o app preenche **Hora de início** = a mais cedo das atividades e **Tempo
  total** = soma das durações. QUANDO a pessoa edita um desses campos à mão, ENTÃO ele deixa de ser recalculado (um
  "Recalcular" volta ao automático).
- O **tempo total do lançamento** é o que vale para "por tempo"; as durações das atividades valem para as checagens de
  plausibilidade (velocidade, kcal/h).
- No exemplo do dono: atividades 22:00 (1 h) e 23:00 (30 min) → início 22:00, total 1 h 30.

### DS-64 — Pontuação com várias atividades
- Cada forma no seu nível: **por lançamento** conta 1 vez; **por atividade** soma o valor de cada atividade (a mesma
  modalidade 2× soma 2×); **por tempo** usa o tempo total do lançamento (`floor(total / N) × pts`); **km** e **kcal** somam
  os de todas as atividades que pontuam por eles (km só das de distância; kcal das de distância e de tempo; Outro não soma
  km nem kcal). Modos prontos seguem a mesma lógica.
- O **teto diário** continua no fim, sobre a soma do dia (ranking e `points_counted`), como hoje.
- Verificável pelo exemplo do dono (Presença 10, Minutos 90, Personalizado 44) e por: servidor e prévia do app iguais.

### DS-65 — Validações do lançamento novo (servidor)
- Recusa com mensagem: sem foto; sem título; sem atividade ou mais de 5; atividade inválida/inativa ou Outro desligado ou
  sem nome; duração de atividade fora de 1–300 min; total fora de 1–600 min; dia/início fora da janela retroativa, antes
  da entrada da pessoa ou fora do período do desafio; início no futuro (tolerância 5 min); valores impossíveis **por
  atividade** (velocidade máxima da modalidade, mais de 2.000 kcal ou mais de 1.200 kcal/h); passou do máximo de
  **lançamentos** por dia (cada lançamento conta 1, não cada atividade).
- `points_raw` calculado só no servidor; lançamento e atividades gravados na mesma transação (ou tudo, ou nada).

### DS-66 — Atividades do desafio mostram o lançamento
> Layout substituído pela lista compacta do DS-70 (Fase 1.6); os dados do item continuam os mesmos.
- Cada item do feed (agrupado por dia, como hoje) mostra **foto**, **título**, autor, hora de início, tempo total, pontos e a
  lista das atividades (nome, duração, km e kcal quando houver, selo LIVRE no Outro). Tocar na foto abre em tela cheia.
- A foto é lida por URL assinada; lançamento antigo sem foto aparece só com os textos.

### DS-67 — Apagar lançamento
- O autor apaga o lançamento inteiro (até 24 h depois, como hoje): somem o lançamento, as atividades e a **foto** do
  storage (o app apaga o arquivo depois da RPC; o que sobrar por falha sai no DS-29). O ranking recalcula na próxima
  leitura.

### DS-68 — Compatibilidade com o app 1.6.0 que ainda não baixou o OTA novo
- A Fase 1 em produção chama `add_challenge_entry(p jsonb)` (1 atividade, sem foto) e lê `challenge_feed` com as colunas
  antigas. O OTA novo sai junto com a migration, mas aparelhos sem ele continuariam chamando o contrato antigo.
- **Sem quebrar:** o lançamento novo usa uma RPC nova, `add_challenge_checkin(p jsonb)`, e o feed novo
  `challenge_feed_v2` (foto, título, total e atividades). Durante a transição, `add_challenge_entry` continua aceitando o
  payload antigo e grava no modelo novo (1 atividade, `title` = rótulo, sem foto) e `challenge_feed` continua devolvendo as
  mesmas colunas (a primeira atividade e os totais), para o app antigo seguir funcionando.
- `delete_challenge_entry`, `challenge_leaderboard`, `my_challenges`, `challenge_detail` e
  `challenge_activity_favorites` mantêm a assinatura.
- **Fim da transição:** quando todos os liberados (hoje 2 usuários + contas de revisão) estiverem no OTA novo, uma
  migration faz `add_challenge_entry` recusar com `app_desatualizado` (o app antigo mostra o erro genérico) e remove as
  colunas obsoletas. Antes de ligar a chave geral (DS-01), a transição tem de ter acabado.
- Verificável: com a migration aplicada, o build atual (sem o OTA novo) lança, vê o feed e o ranking sem erro.

## Fase 1.6 — Lista compacta, detalhe do lançamento e data da foto (decidido 2026-12-23)

Pedido do dono depois de usar o lançamento novo em produção. A Fase 1, a capa por foto e a Fase 1.5 estão no ar
(migrations até `20261222150000`, que não podem ser editadas). Tudo daqui vai numa **migration nova** depois dela e sai
por OTA na 1.6.0 (sem módulo nativo novo).

**Por que a data da foto:** evitar que alguém vá à academia 1 dia, tire fotos para a semana toda e vá subindo nos outros
dias. O sistema **não bloqueia nem tira pontos**: só avisa quem lança e mostra ao grupo (o organizador fiscaliza e
conversa com a pessoa).

**Fatos conferidos no código (2026-12-23):**
- `expo-image-picker` 17.0.11 aceita `exif: true` em `launchCameraAsync` e `launchImageLibraryAsync` (iOS e Android) e
  devolve `asset.exif` e `asset.fileName`. Nada nativo novo.
- O EXIF se perde na conversão para WebP (DS-20): a data tem de ser lida **na escolha da foto**, antes de comprimir.
- `delete_challenge_entry` deixa apagar até **24 h depois de `created_at`** (`lancamento_prazo_apagar`).
- `_challenge_media_pode_apagar_lancamento` (20261222150000) só impede apagar o arquivo cujo **nome é o id do lançamento**
  e que está em `photo_path`. Com troca de foto (arquivo com outro nome), isso deixaria o autor apagar e reenviar a foto
  publicada sem passar pelo filtro: a migration nova tem de checar só `photo_path = p_name` em qualquer lançamento.

### Modelo de dados (Fase 1.6)
- `challenge_entries` ganha: `photo_taken_at timestamptz` (data/hora da foto pelo EXIF; nula quando não há),
  `photo_original_name text` (≤ 255, `fileName` do picker; nulo quando não há) e `updated_at timestamptz` (última edição;
  nulo se nunca editado).
- `photo_taken_at` é montado no app a partir de `DateTimeOriginal` (ou `DateTime`, se faltar) + `OffsetTimeOriginal`
  quando existir; sem offset, a hora é lida no fuso do desafio (`America/Sao_Paulo`). Texto de EXIF inválido = nulo.
- "Data diferente" é **calculado** (não gravado): `photo_taken_at` não nulo e
  `(photo_taken_at at time zone c.timezone)::date <> local_day`. Uma função pura igual no app (`src/lib/`) e no SQL.
- Foto trocada na edição vai para `{challenge_id}/{user_id}/{uuid novo}.webp` (o formato atual do caminho aceita qualquer
  uuid); o arquivo antigo, sem nenhum lançamento apontando para ele, o app apaga depois da RPC (o que sobrar sai no DS-29).

### RPCs (Fase 1.6, migration nova)
- `add_challenge_checkin(p)` passa a aceitar `photo_taken_at` e `photo_original_name` **opcionais** (o OTA anterior não os
  manda e continua funcionando).
- Nova `challenge_entry_detail(p_entry_id)`: só membro ativo do desafio do lançamento (senão `desafio_nao_encontrado`);
  devolve autor, título, dia, início, total, foto (`photo_path` se `visible`), `photo_taken_at`, `photo_original_name`,
  `created_at`, `updated_at`, `data_foto_diferente`, `is_mine`, `pode_editar`, as atividades e a **composição dos pontos**
  (por lançamento, cada atividade, tempo, km, kcal, total `points_raw`).
- Nova `update_challenge_checkin(p_entry_id, p)`: mesmo payload e mesmas validações do `add_challenge_checkin`, só para o
  autor, recalcula `points_raw` no servidor e devolve `points_counted` do dia (novo).
- `challenge_feed_v2` e `challenge_feed` (app antigo) **não mudam**; a lista compacta usa o `challenge_feed_v2` como está.
- `delete_challenge_entry` não muda.

### DS-70 — Lista de Atividades compacta
- Cada lançamento vira **uma linha**: miniatura **quadrada** da foto à esquerda (~64 px, cantos arredondados, recorte
  centralizado) e, à direita, avatar pequeno + nome, **título**, resumo das atividades (ex.: "Musculação 1 h · Esteira
  30 min"), hora de início e pontos à direita. Continua agrupada por dia ("Hoje", "Ontem", "Quarta, 16 dez").
- Lançamento sem foto (antigo ou com a foto apagada no fim do desafio): a miniatura mostra o ícone da primeira atividade.
- Verificável: com 5 lançamentos, todos cabem numa tela de iPhone padrão sem rolar o cabeçalho para fora (antes, 1 a 2).
- Substitui o layout do DS-66 (foto grande em cima, dados embaixo).

### DS-71 — Tela de detalhe do lançamento
- QUANDO qualquer membro ativo toca num lançamento (dele ou de outro), ENTÃO abre a tela de detalhe com: foto grande
  (tocar abre em tela cheia com zoom), título, autor, dia, início, tempo total, as atividades (nome, início, duração, km e
  kcal quando houver, selo LIVRE) e a composição dos pontos (ex.: "Por lançamento 10 · Musculação 15 · Esteira 10 ·
  Tempo 9 = 44").
- Seção **"Sobre a foto"**: "Tirada em 22/12 às 21:58" (ou **"Foto sem data"**), "Arquivo: IMG_4821.HEIC" (some quando o
  picker não informa) e "Lançado no app em 22/12 às 22:41" (`created_at`); "Editado em …" quando houver `updated_at`.
- Quem não é membro ativo (pendente, removido, de fora) recebe "não encontrado" do servidor.

### DS-72 — Editar e remover o próprio lançamento
- No detalhe do **próprio** lançamento: **Editar** e **Remover**. No de outra pessoa: só visualização (sem os botões).
- Os dois só aparecem (e o servidor só aceita) **até 24 h depois de cadastrado** e com o desafio **em andamento** — o mesmo
  prazo que já vale para apagar. Fora disso: `lancamento_prazo_editar` / `lancamento_prazo_apagar`.
- **Editar** abre o mesmo formulário do lançamento já preenchido: título, dia, horários, tempo total, atividades
  (adicionar, editar, remover) e **Trocar foto** (a nova passa de novo pela compressão, pelo filtro de nudez e pelo aviso de
  data, DS-73).
- O servidor revalida tudo (janela retroativa contada a partir de agora, entrada da pessoa, período, plausibilidade,
  máximo de lançamentos do **novo** dia sem contar o próprio) e recalcula `points_raw`. Se o dia mudar, o teto diário vale
  para os dois dias (o ranking é calculado na hora, então o dia antigo perde e o novo ganha na próxima leitura). Grava
  `updated_at`; `created_at` não muda.
- **Remover** = DS-67 (confirmação, apaga lançamento, atividades e foto).
- Verificável: editar a duração de um lançamento de Minutos muda os pontos no detalhe e no ranking; mover de hoje para
  ontem tira os pontos de hoje e põe em ontem, respeitando o teto de cada dia.

### DS-73 — Aviso de data da foto
- Ao escolher a foto (câmera ou galeria), o app lê o EXIF (`exif: true`) **antes** da conversão para WebP e guarda
  `photo_taken_at` e `photo_original_name` para enviar com o lançamento.
- QUANDO a foto tem data e o **dia da foto** (no fuso do desafio) é diferente do **dia do lançamento**, ENTÃO o formulário
  mostra, sem bloquear: **"A data da foto e o lançamento não batem. Você pode prosseguir, mas poderá não receber
  pontuação."** O aviso reavalia quando a pessoa muda o dia do lançamento ou troca a foto.
- Lançar hoje o treino de **ontem** com foto de **ontem** = sem aviso. Foto **sem data** no EXIF = sem aviso. Foto de hoje
  num lançamento de ontem = aviso.
- No detalhe (DS-71), quando não bate, aparece o selo discreto **"Data da foto diferente"** para todos os membros.
- Nada automático: não bloqueia, não tira pontos e não avisa o organizador por push.

### DS-74 — Compatibilidade
- Com a migration nova aplicada, o app sem o OTA da Fase 1.6 (OTA da 1.5 e o 1.6.0 antigo) continua lançando, vendo o feed
  e o ranking sem erro; seus lançamentos ficam com `photo_taken_at` nulo ("Foto sem data", sem selo).
- A troca da policy de apagar foto (checar só `photo_path`) não muda nada para quem não edita.

## Fase 2 — Fotos e moderação (pré-requisito para liberar a todos)

### DS-20 — Foto no lançamento
- **Antecipado para a Fase 1.5 (decidido 2026-12-22):** a foto do lançamento é **obrigatória em todo desafio** e é o
  primeiro passo do lançamento (DS-60). Guardada no bucket privado `challenge-media` e exibida por URL assinada.
- **Decidido (2026-12-20): toda imagem é reduzida e convertida para WebP no aparelho antes do upload**, com
  `expo-image-manipulator` (`SaveFormat.WEBP`): lançamento com o **lado maior em 1080 px** (sem ampliar foto menor) e
  qualidade 0,7; se passar de 300 KB, refaz com 0,55. Função pura de parâmetros em `src/lib/` (ao lado de
  `imageCompress.ts`, que segue igual para as outras telas). Metadados (EXIF/GPS) não sobem: a reexportação já os descarta.
- Verificável: o objeto no storage tem `Content-Type image/webp` e, para uma foto típica de celular (12 MP), fica
  **≤ 300 KB**; o bucket recusa qualquer outro formato ou arquivo acima de 500 KB.
- ~~Opção do organizador "Foto obrigatória"~~: removida (2026-12-22); a foto é sempre obrigatória.

### DS-21 — Capa por foto
- No passo 1 da criação e nos ajustes, a capa pode ser uma foto da galeria, recortada em 16:9 e convertida para WebP
  no aparelho em **1280 × 720 px**, qualidade 0,75 (mesma regra de 300 KB do DS-20). As capas prontas continuam
  disponíveis.

### DS-22 — Pré-filtro de nudez (decidido 2026-12-20)
> Já existe para a capa (`challenge-photo-check`); a foto do lançamento passa pelo mesmo filtro na Fase 1.5 (DS-60).
- Antes de publicar uma foto (lançamento ou capa), uma edge function manda a imagem **já reduzida em WebP** (DS-20) à IA de
  visão já usada no sanity check (1 chamada por foto). Se o teste mostrar que a API de visão não aceita WebP, o app manda
  à função uma cópia JPEG reduzida gerada na mesma passada do manipulator (só para o filtro; o que sobe ao storage continua
  WebP). Reprovada → não publica e mostra "Essa foto não pode ser publicada". Falha/tempo esgotado da IA →
  publica (as denúncias cobrem). Teste com no máximo ~2 chamadas reais.

### DS-23 — Denunciar
- Em cada lançamento de outra pessoa (menu "…") e na capa: **Denunciar**, com motivo obrigatório (nudez ou conteúdo sexual,
  violência, ódio ou assédio, spam ou propaganda, foto que não é da atividade, outro com texto ≤ 200).
- QUANDO denuncia, ENTÃO a foto e os textos livres (título e nomes de Outro das atividades) daquele lançamento **somem na hora para quem
  denunciou** (vira "Você denunciou este conteúdo"); a mesma pessoa não denuncia o mesmo item duas vezes.

### DS-24 — Ocultação automática
- QUANDO um lançamento recebe denúncias de **2 pessoas diferentes**, ENTÃO a foto e os textos livres ficam ocultos para
  **todos** ("Conteúdo em revisão"), menos para o autor, que vê o aviso de que está em revisão. **Os pontos continuam
  contando.**
- Capa com 2 denúncias volta para a capa pronta padrão até a revisão.

### DS-25 — Revisão pelo organizador
- O organizador recebe o push `challenge_content_reported` (na ocultação automática) e vê "Denúncias" no desafio, com o
  conteúdo, os motivos e as ações: **Manter** (restaura), **Remover foto** (apaga o arquivo; o lançamento e os pontos
  ficam), **Remover participante** e **Banir** (DS-11).
- Denúncias da capa e denúncias contra o próprio organizador vão só para a fila do painel.

### DS-26 — Bloquear usuário (no app)
- No menu de um lançamento ou da linha do ranking: **Bloquear**. QUANDO bloqueia, ENTÃO os lançamentos da pessoa bloqueada
  somem das Atividades de quem bloqueou, em todos os desafios; no ranking ela continua aparecendo só com nome e pontos (sem
  foto). Lista de bloqueados com "Desbloquear" em Perfil > Privacidade (ou nos ajustes de Desafios).

### DS-27 — Painel: fila de moderação
- Nova página **Moderação**: itens com denúncia aberta (foto/capa, autor, desafio, motivos, nº de denúncias, se está
  oculto), mais antigos primeiro.
- Ações: **Restaurar**, **Remover foto**, **Banir do desafio** e **Bloquear usuário** (decidido 2026-12-20:
  só de Desafios, em `desafios_bloqueados`; não usa `access_blocks`). Bloqueado não cria nem pede entrada em desafios
  (`desafios_bloqueados` → erro `desafios_bloqueado`) e sai, como `banned`, dos desafios em que está; o resto do app segue
  normal. Desbloquear pelo painel. Toda ação grava quem resolveu e quando; o item sai da fila.
- Fotos abertas por URL assinada; só admin (`is_admin`).

### DS-29 — Fotos apagadas quando o desafio acaba (decidido 2026-12-20)
- Job diário (pg_cron 03:15 UTC → edge function `cron-challenge-media-cleanup` com `X-Cron-Secret`, padrão dos crons do
  projeto) pega os desafios com `ends_on` anterior a hoje (fuso do desafio) e `media_purged_at` nulo, apaga **pela API do
  Storage** (não por `delete` em `storage.objects`) todos os objetos do prefixo `{challenge_id}/` — fotos de lançamento e
  capa enviada —, zera `photo_path` (`photo_status = 'none'`) dos lançamentos e `cover_path` do desafio (volta para a capa
  pronta em `cover_preset`) e só então grava `media_purged_at`.
- Idempotente: rodar de novo não faz nada; falha no meio deixa `media_purged_at` nulo e o próximo dia tira o resto. Processa
  em lotes para caber no tempo da edge function.
- Não depende da Fase 4: entra junto com as fotos. Excluir desafio (DS-11) e exclusão de conta (DS-18) usam a mesma rotina
  de apagar prefixo, na hora.
- Verificável: depois do job, um desafio encerrado não tem nenhum objeto em `challenge-media/{challenge_id}/`, abre no
  histórico com capa pronta e lançamentos sem foto, com os mesmos pontos e ranking de antes.

### DS-28 — Selo com denúncias
- O selo da aba (DS-03) soma as denúncias aguardando revisão nos desafios que a pessoa organiza.

## Fase 3 — Treino e cárdio viram lançamento

### DS-30 — Lançar treino concluído (revisto em 2026-12-22 — **pendente de decisão**)
> Conflito: a decisão G (2026-12-20) previa lançar **automático, sem perguntar**, com 1 desafio; a foto obrigatória
> (2026-12-22) impede lançar sem a pessoa tirar ou escolher a foto. **Proposta:** o treino/cárdio concluído **preenche o
> lançamento**, e a pessoa só põe a foto e confirma.
- QUANDO a pessoa conclui um treino de musculação ou salva um cárdio (manual ou GPS) e está em desafio em andamento, ENTÃO
  aparece o convite **"Lançar no desafio"** (com 1 desafio, sem escolher desafio; com mais de 1, com os desafios
  marcados). Tocar abre a escolha da foto (DS-60) e o formulário já preenchido: título com o nome do treino ou da
  modalidade, dia, início, total e as atividades da sessão. "Agora não" fecha sem lançar.
- Treino e cárdio da mesma noite podem virar **um lançamento só**: se já há um lançamento meu de hoje criado a partir de
  outra sessão nas últimas 3 h, o convite oferece "Juntar ao lançamento de hoje" (acrescenta a atividade, sem nova foto).
- "Sempre lançar" (`auto_post`) **sai**: sem foto não há lançamento automático. A coluna fica sem uso.
- Musculação → atividade Musculação com a duração da sessão. Cárdio → atividade correspondente (corrida, caminhada,
  ciclismo, esteira, bike ergométrica, elíptico, remo; o "outro" do cárdio vira Outro com o nome "Cárdio") com distância e
  calorias do registro de cárdio, e selo **GPS** quando a origem é GPS.
- A mesma sessão nunca entra duas vezes no mesmo desafio (único por `challenge_id` + `session_id` em
  `challenge_entry_activities`). Apagar a sessão apaga a atividade ligada a ela; lançamento que fica sem atividade é
  apagado junto (com a foto).
- Vale a janela retroativa e as validações do DS-65.

### DS-31 — Um lançamento em vários desafios (só para quem está em mais de 1)
- QUANDO a pessoa está em mais de 1 desafio em andamento, ENTÃO o formulário do lançamento mostra "Lançar também em" com os
  outros desafios (o desafio de onde abriu já vem marcado e fixo; os demais desmarcados).
- O **mesmo lançamento** (foto, título, início, total e atividades) é gravado em cada desafio marcado, com a pontuação e as
  validações de cada um, compartilhando o `checkin_id`. A foto é enviada uma vez e copiada para o prefixo de cada desafio.
  Se um desafio recusar (ex.: máximo do dia), os outros gravam e o aviso diz qual recusou e por quê.
- QUANDO está em 1 desafio só, ENTÃO essa seção não existe (DS-13).
- Pode ser antecipado para a Fase 1.5, já que o formulário é refeito nela.

## Fase 4 — Fechamento, vitórias e relatório

### DS-40 — Fechamento de períodos
- Job diário (pg_cron 03:05 UTC, padrão dos crons com `X-Cron-Secret`) congela o top 3 de ontem; às segundas, da semana
  anterior; no dia 1º, do mês anterior; no dia seguinte ao fim, o resultado final. Idempotente.
- **Vitórias** na aba Ranking: quantas semanas (e meses) cada um fechou em 1º (critério decidido em 2026-12-20: mais pontos no período).

### DS-41 — Notificações de fechamento
- `challenge_period_winner`: semana e mês para o grupo; `challenge_ending_soon` 24 h antes do fim; `challenge_ended` com o
  resultado final. Respeitam o interruptor "Desafios".

### DS-42 — Relatório em imagem
- Organizador abre "Relatório" de um período fechado ou do final: imagem 1080×1920 (Story) ou 1080×1080 (Feed) com nome,
  período, pódio top 3 (avatar e pontos), até 4 menções honrosas (Mais constante, Mais minutos, Maior distância, Revelação;
  uma por pessoa, fora do pódio), totais do grupo e a marca Persona Fit. Gerada no aparelho (view-shot) e enviada pelo
  compartilhamento do sistema; nada sobe ao servidor.

## Fase 5 — Bons hábitos (só se o dono quiser)
### DS-51 — Bons hábitos (decidido 2026-12-20: só nesta fase)
- Categoria Bons hábitos (meta de água, dormir 8 h, comer saudável), valor fixo, no máximo 1 por hábito por dia,
  desligada por padrão no desafio.

## Fases × critérios

| Fase | Entrega | Critérios | Testável sozinha porque |
|---|---|---|---|
| 1 | Núcleo: flag, aba, criar (modos prontos e Personalizado), convite, pedidos, lançar manual, atividades por dia, ranking, plano, painel (lista) | DS-01 a DS-19 (19) | Grupo real usa de ponta a ponta com capas prontas, só a lista de liberados |
| 1.5 | Lançamento com foto obrigatória, título e várias atividades; migração dos dados; contrato antigo mantido na transição | DS-60 a DS-68 (9) | Lançar o exemplo do dono e ver foto, atividades e pontos; app sem o OTA novo continua lançando |
| 1.6 | Lista compacta (miniatura quadrada), detalhe do lançamento com dados da foto, editar/remover o próprio, aviso de data da foto | DS-70 a DS-74 (5) | Lançar com foto de ontem e de hoje, abrir o detalhe com outra conta, editar e ver o ranking mudar |
| 2 | Fotos (capa) e moderação completa + fila no painel | DS-20 a DS-29 (10; o lado do lançamento do DS-20/DS-22 já entra na 1.5) | Libera a chave geral; denúncia/ocultação testáveis com 3 contas |
| 3 | Treino e cárdio preenchem o lançamento (falta só a foto); vários desafios por lançamento (com mais de 1) | DS-30, DS-31 (2) | Concluir treino/cárdio e ver o ponto no ranking |
| 4 | Fechamento, vitórias, pushes de fim, relatório | DS-40 a DS-42 (3) | Rodar o job com data simulada e gerar a imagem |
| 5 | Bons hábitos | DS-51 (1) | Opcional |

## Testes esperados
- Imagem: função de parâmetros (lado maior 1080 px / capa 1280 × 720, qualidade, segunda tentativa acima de 300 KB) com
  vitest; no Simulador e num Android, conferir que o upload é `image/webp` e ≤ 300 KB numa foto de 12 MP.
- Limpeza (DS-29): teste da edge function com desafio de `ends_on` no passado e fotos de teste — prefixo vazio, colunas
  zeradas, `media_purged_at` gravado; segunda execução não faz nada; desafio em andamento não é tocado.
- Lógica pura com vitest: `challengeScoring` (fórmula, tipos, Outro, Personalizado combinando lançamento + atividade + tempo
  a cada N min, atividade sem regra = 0), `challengeLancamento` (1 desafio → sem seleção e automático; mais de 1 → folha,
  respeitando `auto_post`), `challengePeriods` (limites de dia/semana/mês no fuso,
  23h50 de domingo conta no domingo), normalização do código, regra de liberação e do selo.
- SQL: RLS (pendente não lê nada, não membro não lê nada, membro não insere direto), gate do plano (free com 1 → PT402;
  aluno de professor Premium passa; trial Pro não passa), banido recusado com código novo, teto diário e desempate do
  ranking, 2 denúncias de pessoas diferentes ocultam (mesma pessoa 2× não), 41º pedido recusado (lotado), quem caiu de
  plano continua ativo e lançando mas não entra em novo, `desafios_bloqueados` impede criar/entrar, `auto_post` lança sem
  perguntar e não duplica a sessão, Personalizado sem nenhuma forma ligada ou sem máximo por dia é recusado, servidor e
  prévia do app dão os mesmos pontos.
- Fase 1.6: vitest da regra de data (`dataFotoDiferente`): foto de ontem em lançamento de ontem = sem aviso; foto de
  hoje em lançamento de ontem = aviso; sem data = sem aviso; foto 23:50 de Brasília com offset `-03:00` e sem offset no
  mesmo dia; EXIF com offset de outro fuso convertido para o fuso do desafio; texto de EXIF inválido = sem data. Vitest da
  leitura do EXIF (`DateTimeOriginal` → `DateTime` → nulo). SQL: `update_challenge_checkin` só pelo autor (outro membro e
  não membro recebem não encontrado), depois de 24 h ou com desafio encerrado recusa, recalcula `points_raw`, mover de dia
  muda o ranking dos dois dias com teto, máximo do novo dia não conta o próprio; `challenge_entry_detail` para membro ativo
  sim, pendente/removido/de fora não, `data_foto_diferente` igual à função do app; policy do storage não deixa apagar foto
  publicada com nome diferente do id; `add_challenge_checkin` sem os campos novos continua aceito. Tela: Simulador com foto
  da galeria de outro dia (aviso aparece e some ao mudar o dia), detalhe com 2 contas (só o autor vê Editar/Remover).
- Fase 1.5: vitest de `challengeScoring` com várias atividades (exemplo do dono: Presença 10, Minutos 90, Personalizado
  44; km/kcal somados; Outro sem km/kcal; mesma modalidade 2× soma 2×) e da regra de início/total (mais cedo, soma,
  edição manual para de recalcular). SQL: migração dos dados de teste (1 atividade por lançamento, `points_raw` igual ao
  recalculado, mesma contagem antes/depois, ranking igual), `add_challenge_checkin` recusa sem foto/título/atividade, com 6
  atividades e com total 0; limite diário conta lançamentos; apagar lançamento apaga as atividades; `add_challenge_entry` e
  `challenge_feed` antigos continuam funcionando e o lançamento antigo aparece no `challenge_feed_v2`; policy do storage não
  deixa gravar no caminho de outro usuário. Tela: lançar o exemplo do dono no Simulador com foto da galeria e conferir feed
  e ranking; o filtro de nudez com no máximo ~2 chamadas reais.
- Tela: Simulador iOS + Maestro com 2–3 contas de teste (lição do cárdio: o tester web não roda o app; marcar
  `visual=false` na Maestro e testar no chat principal). Painel: vitest + navegador.

## Fora do escopo
- Chat, comentários e reações; times; Apple Health/Health Connect; verificação rígida (só câmera, EXIF); entrada aberta
  sem aprovação; professor; "Salvar na galeria"; universal links; card de relatório para cada membro; editar pontuação com o
  desafio em andamento; incluir Desafios no "Exportar meus dados" (anotado para depois).

## Pendências manuais do dev (antes de ligar a chave geral)
- **App Store Connect:** classificação etária — responder "conteúdo gerado pelo usuário"; notas para o revisor explicando
  Desafios, denúncia, bloqueio e moderação (e a conta de revisão na lista de liberados).
- **Play Console:** refazer o questionário de classificação de conteúdo (usuários compartilham conteúdo/fotos entre si) e
  revisar a Segurança dos dados (fotos enviadas pelo usuário). Sim, são formulários **novos** em relação aos preenchidos para
  o cárdio.
- Política de privacidade e termos: nome, foto e atividades visíveis aos membros do desafio; fotos de lançamentos;
  moderação e banimento; regras de convivência (DS-04).
- Ligar a chave geral só depois da Fase 2 no ar e testada.

## Decisões tomadas (dono, 2026-12-20)
- **A. Hábitos:** fora do MVP; bons hábitos só na Fase 5, desligados por padrão, 1 por hábito por dia; maus hábitos nunca.
- **B. "Outro":** pontos por lançamento + por tempo, sem km e kcal, selo LIVRE, aceito por padrão.
- **C. Top 1 semanal/mensal:** quem somou mais pontos no período (também é o critério das Vitórias).
- **D. Pré-filtro de nudez:** IA de visão em toda foto (lançamento e capa); se a IA falhar, publica mesmo assim.
- **E. Limite grátis de 1:** desafios não encerrados em que a pessoa está ativa ou com pedido pendente; organizar conta.
- **F. Bloquear usuário (painel):** só de Desafios, tabela própria `desafios_bloqueados`; não usa `access_blocks`.
- **G. Treino/cárdio concluído:** com 1 desafio, lança automático (sem folha e sem "Lançar em"); com mais de 1, folha com
  "Sempre lançar" por desafio. **Em revisão (2026-12-22):** a foto obrigatória impede o automático; ver DS-30.
- **Pontuação Personalizado (Fase 1):** formas por lançamento, por atividade e por tempo (X pts a cada N min), combináveis,
  com máximo de pontos por dia.
- **Regras menores aceitas:** pontuação só muda antes do início; valores impossíveis recusados na hora; organizador não
  sai do próprio desafio, só exclui.
- **Limite de participantes:** **40 por desafio** (não 100).
- **Recurso grátis:** a pessoa só perde acesso a um desafio se sair, for removida ou banida. Cair de plano não tira
  ninguém de desafio existente; só impede entrar em novos acima do limite.
- **Fotos (2026-12-20):** quando o desafio acaba, todas as fotos dele (lançamentos e capa enviada) são apagadas do storage
  (DS-29); toda imagem é reduzida e salva em WebP no aparelho antes do upload (DS-20, DS-21).

## Decisões tomadas (dono, 2026-12-22) — lançamento
- **Foto sempre obrigatória**, em todo lançamento e todo desafio; o lançamento começa pela foto (câmera ou galeria), com a
  mesma compressão WebP, o mesmo filtro de nudez (falhou, publica) e a mesma limpeza no fim do desafio da capa.
- **Várias atividades num lançamento, cada forma no seu nível:** por lançamento 1 vez; por atividade soma cada atividade;
  por tempo usa o tempo total do lançamento; km e kcal somam as atividades; teto diário no fim.
- **Início e tempo total calculados das atividades e editáveis** (início = a primeira; total = soma); o total é o que vale
  para pontos por tempo.
- **km opcional** nas atividades de distância (corrida, caminhada, bike…); calorias opcional em todas.
- Pendente: como fica o "lançar automático" do treino/cárdio concluído (DS-30) com a foto obrigatória — proposta no DS-30.

## Decisões tomadas (dono, 2026-12-23) — lista, detalhe e data da foto
- **Lista compacta estilo GymRats:** miniatura quadrada pequena à esquerda, dados à direita, agrupada por dia (DS-70).
- **Detalhe do lançamento para qualquer membro:** foto grande, dados, atividades com pontos e "Sobre a foto" (data/hora
  da foto pelo EXIF, nome do arquivo enviado, data/hora do cadastro no app) — é como o organizador fiscaliza (DS-71).
- **Próprio lançamento:** editar (inclusive trocar a foto) e remover, no mesmo prazo de apagar (24 h) e com o desafio em
  andamento; dos outros, só ver (DS-72).
- **Aviso de data da foto:** quando o dia da foto não bate com o dia do lançamento, avisa ("A data da foto e o lançamento
  não batem. Você pode prosseguir, mas poderá não receber pontuação."); não bloqueia nem tira pontos; o detalhe mostra o
  selo "Data da foto diferente" (DS-73).
