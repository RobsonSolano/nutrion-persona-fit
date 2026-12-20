# Spec — Cárdio (manual, GPS e compartilhar)

Branch: `feature/cardio`. Escopo: fases 1 a 3 da pesquisa `.specs/research/cardio-gps.md` (fase 4 fica fora).
Referência visual: POC em `assets/cardio-poc-celular.html` (abrir no navegador) e `assets/poc-cardio.html`
(artefato completo, https://claude.ai/artifact/47ko3wJVn9NtkYVCuKTNgn). Detalhes técnicos (versões, filtros,
schema, armadilhas do iOS/Android) estão na pesquisa; esta spec diz **o quê**.

## Decisões do dev (2026-12-19)
- Gratuito para todos os planos (free, trial, pro, premium, elite), por enquanto. Sem cota.
- Comum e aluno usam. O professor vê o cárdio do aluno com **rota e números** (política de privacidade cita a rota).
- Cadência nas duas plataformas; no Android pede a permissão "Atividade física". Negou → só não mostra cadência.
- Auto-pausa **desligada** por padrão (a pessoa liga na tela).
- Card de compartilhar com duas opções de fundo: **Foto** (asset embutido `assets/pernas-corrida.jpg`, James Lee,
  Unsplash License, https://unsplash.com/photos/a-blurry-photo-of-a-person-running-_QvszySFByg) e **Mapa**.
- Não dá para rastrear cárdio com um treino de musculação aberto (e vice-versa).
- Botão se chama **"Iniciar cárdio"** (não "Adicionar").
- Localização só "durante o uso" (nunca "sempre"); a gravação continua com a tela bloqueada via foreground
  service (Android) e `UIBackgroundModes: location` (iOS).
- O rodapé ganhará a aba Desafios em outra feature; esta não mexe no rodapé.

## Fase 1 — Cárdio manual (sai por OTA)

### CA-01 — Iniciar cárdio
- QUANDO a pessoa abre a aba Treino, ENTÃO vê o botão "Iniciar cárdio" abaixo do cabeçalho, acima da lista de treinos.
- QUANDO toca, ENTÃO uma folha mostra as modalidades (corrida, caminhada, bike, esteira, bike ergométrica,
  elíptico, remo ergômetro, outro) e o modo: **GPS** (só corrida, caminhada e bike) ou **Lançar manualmente**.
- Na fase 1, o modo GPS aparece desabilitado com "em breve" (ou escondido), e o manual funciona.

### CA-02 — Lançamento manual
- Campos: data e hora (padrão agora), duração (h/min), distância em km (não aparece em "outro"), RPM só na bike
  ergométrica, calorias (estimadas e editáveis) e notas.
- QUANDO salva, ENTÃO vira uma sessão de treino (entra na sequência, na atividade semanal e no histórico como hoje)
  mais um registro de cárdio com `source = 'manual'`. Gravação por RPC idempotente (`client_id`): repetir o envio
  não duplica.
- Validação no servidor: duração > 0 e ≤ 24 h; distância ≥ 0 e coerente com a modalidade (velocidade impossível recusada).

### CA-03 — Calorias estimadas
- ACSM para corrida e caminhada; MET (Compendium) para as demais; usa o peso do perfil.
- Sem peso no perfil: usa 70 kg e mostra "estimado com 70 kg". Calorias editadas viram `calories_source = 'user'`.

### CA-04 — Último cárdio
- A aba Treino mostra só o **último** registro de cárdio (card com mini-rota se tiver GPS, ou ícone; modalidade,
  selo GPS/MANUAL, km · tempo · kcal, quando foi) e o link "Ver histórico", que abre a lista de cárdios.
- Tocar num cárdio abre o detalhe (números, splits e mapa quando houver), com opção de excluir.

### CA-05 — Professor
- Na ficha do aluno, o histórico mostra os cárdios do aluno (números e, quando houver, a rota no mapa).
- RLS: dono lê e grava os seus; o professor do aluno só lê.

## Fase 2 — GPS (build nativo novo)

### CA-10 — Permissão
- Antes do pedido do sistema, uma tela explica por que precisa da localização e que ela só é usada durante a atividade.
- Pede só "durante o uso". Negou → oferece "Lançar manualmente" e "Abrir ajustes".

### CA-11 — Aguardar GPS
- Mostra "procurando GPS" até a precisão chegar a ≤ 20 m; dá para "começar assim mesmo".

### CA-12 — Gravação com tela bloqueada
- Continua gravando com a tela bloqueada e o app em segundo plano (notificação persistente no Android).
- Pontos vão para um rascunho local (SQLite). QUANDO o app é fechado ou morto no meio, ENTÃO ao reabrir oferece
  continuar, salvar ou descartar.

### CA-13 — Tela ao vivo
- Mapa com a posição e a linha percorrida, seguindo a pessoa.
- Tempo em movimento e total, distância, ritmo atual e médio (km/h na bike), cadência (CA-21), kcal e parciais por km.
- Pausar/retomar; **parar com toque longo**; botão para ligar/desligar a auto-pausa (padrão desligada).

### CA-14 — Cálculo
- Filtro: precisão > 25 m descartada, salto/velocidade impossível por modalidade, jitter parado.
- Distância por haversine, parciais por km interpoladas, auto-pausa (quando ligada) após ~8 s parado.
- No fim: simplificação Douglas-Peucker + encoded polyline + bbox. Pontos brutos e imagem de mapa **não** vão ao banco.
- Lógica pura em `src/lib/` com testes (casos da simulação real do Ibirapuera da POC servem de fixture).

### CA-15 — Resumo e envio
- Resumo com mapa da rota, números e parciais; salvar ou descartar.
- Salvar usa a mesma RPC idempotente (`source = 'gps'`); sem rede, fica na fila e envia depois.

### CA-16 — Conflito com musculação
- QUANDO há treino de musculação ativo, ENTÃO "Iniciar cárdio" com GPS avisa e não inicia (e vice-versa).

## Fase 3 — Compartilhar e cadência

### CA-20 — Card de compartilhar
- Story 1080×1920 e Feed 1080×1350; fundo **Foto** (asset embutido) ou **Mapa** (mapa real com a rota; se o
  snapshot falhar, a rota em SVG sobre fundo escuro).
- Logo do Persona Fit no canto superior esquerdo; nome da atividade em caixa alta; 3 números grandes (distância,
  duração, calorias) com rótulos pequenos; no modo Foto a rota em traço branco fino no canto inferior direito.
- "Esconder início e fim" (corta 200 m de cada ponta) **ligado** por padrão.
- Gerado no aparelho (view-shot) e enviado pelo compartilhamento do sistema. Nada sobe ao servidor.

### CA-21 — Cadência
- Pedômetro: passos/min ao vivo em corrida e caminhada. iOS sem permissão extra; Android pede "Atividade física".
- Negou ou sem sensor → a métrica some, o resto funciona. Bike: mostra km/h, sem RPM.

## Fora do escopo
- Fase 4: guia de Android que mata o app, iniciar a partir de exercício de rotina, pontos brutos no Storage,
  ligação com Desafios.
- Foto da câmera/galeria no card.
- Avisos de voz por km.

## Pendências manuais do dev (antes da loja)
- Chave do Google Maps (Android) restrita por pacote e SHA-1, em variável do EAS.
- Bump de `version` (runtime novo: módulos nativos). Build de loja; não sai por OTA.
- Play Console: declaração de foreground service de localização (com vídeo), Data Safety.
- App Store: rótulo de privacidade (localização), textos de permissão.
- Política de privacidade citando localização e rota.

## Liberação gradual (feature flag) — decidido em 2026-12-20

### CA-30 — Cárdio controlado por flag remota
- Chave geral: `app_config.cardio_liberado boolean not null default false`. Lista de liberados: tabela própria
  `cardio_liberados (user_id)`, com RLS ligada e **nenhuma policy** — `app_config` é legível por qualquer um (até
  deslogado), então a lista não pode morar nela.
- Regra: **liberado = `cardio_liberado` OU o usuário está em `cardio_liberados`**. Com `cardio_liberado = true`, a
  lista é ignorada (todos veem).
- Valores iniciais (na própria migration): `cardio_liberado = false` e a tabela com o dev
  (`4c2c6c6f-6871-4f13-a587-bf469d19975f`), a conta de revisão da Apple (`39078131-fcf8-4b97-b246-d02238950ada`) e a da
  Google (`a6aa147d-bc3a-4ab6-890c-0e2d16f83434`).
- A lista **não é exposta** ao app: uma RPC `cardio_liberado()` (security definer, search_path fixo) devolve só o
  booleano para `auth.uid()`. Professor (área do professor) não usa a aba e não é afetado.
- A flag cobre o **Cárdio inteiro** (manual e GPS). QUANDO não liberado, ENTÃO o botão "Iniciar cárdio" aparece com o
  selo "Em breve", desabilitado, e as rotas `/cardio/*` de iniciar (folha, manual, ativo) não abrem (volta à aba Treino).
- QUANDO há gravação GPS em andamento ou rascunho a recuperar, ENTÃO continuar, salvar e o resumo funcionam mesmo com a
  flag desligada (desligar no meio nunca perde dados). O servidor não bloqueia o salvamento.
- Enquanto a resposta da RPC não chegou, o botão não aparece (sem piscar "Em breve" para quem está liberado). Falha de
  rede = não liberado até a próxima consulta.
- Histórico, detalhe e "Último cárdio" seguem visíveis para quem já tem cárdio; a visão do professor não muda.
- Ligar para todos: `update app_config set cardio_liberado = true`. Liberar/tirar alguém: `insert`/`delete` em
  `cardio_liberados`. Sem build nem OTA; vale na próxima vez que o app consultar (ao abrir).
