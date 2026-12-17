# Vídeos de funcionalidades do Persona Fit: design

Data: 2026-12-15 · Status: **aprovado pelo dev em 2026-12-15**

## Intenção

Vídeos curtos, cada um mostrando **uma funcionalidade real do app**, para postar no **feed do Instagram
(@personafitapp, como Reels)** e reaproveitar no **Kwai**, onde vai ser um canal novo de posts (a conta já
existe, com média de mil views por vídeo, e está sendo renomeada para @personafitapp). Quem assiste é o
público geral das duas redes, que rola o feed rápido e muitas vezes sem som.

Junto vem um **backlog**: um mapa de todas as funcionalidades do app, com quais já têm vídeo, quantos e
quais faltam.

O primeiro vídeo é o **sanity check**: o usuário fotografa o prato, a IA analisa e a análise vira uma
refeição salva no diário.

## Objetivos

- Gravar o app real (Simulador iOS) **uma vez por vídeo**, e não um mockup.
- Ajustar a narração depois, em cima do vídeo já gravado, quantas vezes for preciso e sem regravar.
- Gerar a narração em áudio por API (TTS).
- Deixar a legenda **gravada no vídeo**.
- Criar um vídeo novo só com uma pasta nova (pauta e fluxo do Maestro), sem mexer no pipeline.
- Ter um backlog que mostra quais funcionalidades têm vídeo e quantos.

## Fora do escopo (por enquanto)

- Publicar sozinho no Instagram ou no Kwai. Dá para ligar depois na fila `instagram_posts`.
- Música de fundo no arquivo: quem posta escolhe o áudio da própria rede, o que ajuda no alcance.
- Prévia de loja (App Store e Play).
- Gravar o app no Android.

## Anti-objetivos (é fracasso mesmo funcionando)

- O vídeo mostrar erro, paywall, aviso de limite de IA, tela carregando para sempre, menu de dev do Expo ou faixa de debug.
- Aparecer nome com cara de teste ("Aluno Um", "Coach Teste", `@nutrion.test`) ou dado de gente real.
- A narração falar uma coisa enquanto a tela mostra outra.
- Voz robótica ou com sotaque estrangeiro. Tem que soar pt-BR natural.
- Gastar análises de IA do app a cada ajuste de narração.

## Restrições encontradas

- **Simulador:** usar iOS 26.5 (o app fecha ao abrir no iOS 27). O `expo run:ios` falha no Xcode 27, então
  o build sai do `xcodebuild` e é instalado com `simctl install` (ver a memória "testar-no-simulador"). Já
  existe um simulador "iPhone 14 vídeo 26".
- **Sem câmera no Simulador:** a foto do prato entra pela **Galeria**, colocada antes com `xcrun simctl addmedia`.
- **Maestro nesta app:** os campos só têm placeholder; o `hideKeyboard` no iOS abre "Esqueci a senha"; os
  modais precisam de toque por coordenada. Os fluxos que já funcionam (login, abrir tela por link
  `nutrion://…`) estão em `nutrion-brand/instagram/ferramentas/maestro/`.
- **ffmpeg 9.0.1 local sem `drawtext` nem `subtitles`/libass:** a legenda é desenhada como PNG transparente
  por uma ferramenta Swift (mesmo caminho do `render-story.swift`) e entra no vídeo com `overlay` e
  `enable='between(t,a,b)'`. Os filtros `tpad`, `setpts`, `trim` e `overlay` estão disponíveis.
- **Dados de produção:** o Supabase das contas de teste é o mesmo do app publicado. A análise chama a IA de
  verdade e "Salvar como refeição" grava em `food_logs` do Lucas. Isso é aceito por ser conta de teste.
- **Acesso e cota de IA** (conferido em 2026-12-15): o Lucas (`aluno1@`) tem `ai_personal: true` e tier
  premium herdados do `coach@` (premium pela Play). A cota do sanity check é de 15 análises bem-sucedidas por
  dia (`ai_usage_log`). Como cada vídeo é gravado uma vez, isso basta. **Não apagar `ai_usage_log`**, porque
  alimenta as métricas do painel. O `comum@` está no free e não serve para vídeos de IA.
- **TTS:** a chave `AI_GOOGLE_STUDIO_API_KEY` (`app/.env`) dá acesso aos modelos `gemini-3.8-flash-tts`,
  `gemini-2.5-pro-preview-tts` e outros. A resposta vem em PCM 24 kHz mono, que o ffmpeg converte. A reserva
  sem rede é o `say -v Luciana`.
- **A pasta `personafit/` não tem git.** O `nutrion-brand` já foi apagado uma vez numa limpeza do Mac.

## Abordagens consideradas

| | Como funciona | Troca | Escolha |
|---|---|---|---|
| **A. Gravar a tela do app real** | O Maestro roda o fluxo no Simulador enquanto o `simctl io recordVideo` grava; depois entram a narração por TTS, a legenda e a marca | Mostra a interação real, e um vídeo novo é só uma pauta nova. A primeira montagem dá mais trabalho | **Escolhida pelo dev** |
| B. Prints animados | Um print por cena, com zoom e transição | Mais simples, mas parece slideshow e perde o "uau" da IA respondendo | Descartada |
| C. O dev grava no celular | Gravação manual, e o pipeline só põe voz, legenda e marca | Mais autêntico, mas depende do dev a cada vídeo | Fica como porta aberta: o bruto pode ser um arquivo gravado à mão |

**Refinamento do dev, dentro da A:** gravar o vídeo bruto **uma vez**, numa tomada contínua. Depois a
narração é escrita e reescrita com tempos de início e fim em cima desse bruto. No desenho anterior, cada
cena era gravada à parte, e qualquer ajuste de tempo exigia regravar e gastar mais análises de IA.

## Decisões do dev

- Abordagem A, com gravação única e narração encaixada depois.
- Pasta `videos/` ao lado de `app/` (`personafit/videos/`), com **uma subpasta por vídeo**.
- Arquivos de cada vídeo: pauta, vídeo bruto, roteiro de narração com tempos e vídeo final
  (nomes abaixo).
- Áudio da narração gerado por API.
- Backlog na raiz de `videos/`, com o mapa das funcionalidades e a contagem de vídeos.
- Usar os usuários de teste que já aparecem nos prints dos posts (Lucas Andrade / `aluno1@`, Rafael Lima / `coach@`).
- Destino: Reels do Instagram e Kwai, **um MP4 só**, com "@personafitapp" valendo para as duas redes.

## Desenho

### Formato do vídeo (decisão do Claude)

- MP4 H.264 + AAC, **1080×1920 (9:16)**, 30 fps, de **20 a 45 s**.
- **Gancho nos 2 primeiros segundos:** pergunta na narração e título grande na tela.
- A tela do app fica no centro, com cantos arredondados, sobre o fundo da marca. A legenda fica numa faixa
  embaixo, dentro da área segura das duas redes (longe dos 250 px de baixo e dos 200 px de cima).
- Status bar limpa: `xcrun simctl status_bar override` com 9:41, bateria e sinal cheios.
- Fechamento padrão (gerado, não gravado): logo, "Persona Fit", "Baixe grátis na App Store e no Google
  Play" e @personafitapp, com narração curta.
- Narração em pt-BR, próxima e animada, com frases curtas e "você". Uma voz fixa para a série, configurável.

```
┌──────────────────────┐
│  Esse prato tem       │  ← título do gancho
│  quantas calorias?    │
│ ┌──────────────────┐ │
│ │  tela do app     │ │  ← trecho do vídeo bruto
│ │  (gravação)      │ │
│ └──────────────────┘ │
│  ▌a IA calcula pra   │  ← legenda gravada (de 5 a 7 palavras por vez)
│  ▌você na hora▐      │
└──────────────────────┘
```

### Estrutura de pastas

Nomes sem acento, porque acento em nome de arquivo dá problema em terminal e upload (decisão do Claude).

```
personafit/videos/
├── BACKLOG.md                              # mapa funcionalidades × vídeos
├── README.md                               # como fazer um vídeo novo, passo a passo
├── .gitignore                              # ignora *.mp4 e _cache/
├── _ferramentas/
│   ├── gravar.mjs        # preparo + Maestro + recordVideo → bruto + marcas de tempo
│   ├── narrar.mjs        # roteiro → TTS por fala → .wav (cache por hash) + checagem de encaixe
│   ├── montar.mjs        # bruto + falas + legenda + marca + fechamento → final
│   ├── backlog.mjs       # recontagem de vídeos por funcionalidade no BACKLOG.md
│   ├── legenda.swift     # desenha legenda, título e cartão final em PNG
│   ├── config.json       # voz, modelo de TTS, cores, fontes, simulador, conta
│   ├── maestro/          # fluxos comuns: login, fechar avisos
│   ├── marca/            # logo, fundo, fontes
│   └── midia/            # fotos de prato e outros arquivos para pôr no Simulador
└── sanity_check/                          # nome da pasta = sufixo dos arquivos
    ├── pauta_sanity_check.txt               # ideia do vídeo + o que acontece na tela, passo a passo
    ├── fluxo_sanity_check.yaml              # fluxo Maestro da gravação (gerado a partir da pauta)
    ├── video_sanity_check.mp4               # bruto, gravado uma vez
    ├── marcas_sanity_check.txt              # segundo em que cada passo começou (sai da gravação)
    ├── roteiro_narracao_sanity_check.txt    # falas com início e fim
    ├── video_final_sanity_check.mp4         # finalizado
    └── _cache/                              # áudios das falas, PNGs de legenda
```

Cada pasta tem uma pauta, e o cabeçalho dela diz qual funcionalidade o vídeo mostra (o `id` do backlog) e qual conta usar.

### Etapa 1: gravar (uma vez por vídeo)

`node _ferramentas/gravar.mjs sanity_check`

1. **Preparo (fora do vídeo):** sobe o simulador, aplica o override da status bar, coloca as fotos de
   `midia/` com `addmedia`, faz login com a conta da pauta e fecha os avisos. Confere se o app instalado não
   mostra overlay de dev (se mostrar, precisa de build Release).
2. **Gravação:** inicia o `simctl io <udid> recordVideo`, roda o `fluxo_*.yaml` e para. Sai o `video_*.mp4`.
3. **Marcas de tempo:** o fluxo é dividido em passos com nome, iguais aos da pauta. O `gravar.mjs` roda os
   passos em sequência enquanto a gravação continua e anota o segundo em que cada um começou em
   `marcas_*.txt` (ex.: `00:04.2 toca-galeria`).
4. **Proteção:** se um passo falhar ou aparecer um texto proibido (paywall, "limite", erro), a gravação é
   descartada e o comando para mostrando o motivo. O bruto anterior **não** é sobrescrito sem `--regravar`.

Regravar só é necessário quando a tela do app muda ou o fluxo muda.

### Etapa 2: roteiro de narração (iterável)

O primeiro rascunho do `roteiro_narracao_*.txt` é escrito pelo Claude a partir da pauta, das marcas e de
quadros extraídos do bruto (`ffmpeg` a cada 0,5 s), para conferir o que aparece em cada momento. O dev
pode editar à vontade.

Formato:

```
# título do gancho (aparece na tela nos primeiros segundos)
@titulo Esse prato tem quantas calorias?

[00:00.0 - 00:02.5] Esse prato tem mesmo as calorias que você acha?
[00:02.5 - 00:05.0] Tira uma foto do prato, ou escolhe da galeria.
[00:05.0 - 00:09.0] Descreve rapidinho o que tem nele.
[00:09.0 - 00:16.0] {acelerar 3x}
[00:09.0 - 00:12.0] A IA analisa a foto junto com o que você escreveu…
[00:16.0 - 00:22.0] …e devolve as calorias, os macros e uma dica sobre o prato.
[00:22.0 - 00:26.0] Gostou? Salva como refeição e pronto, tá no seu diário.
[00:26.0 - 00:26.0] {cortar-depois}
[fechamento] Persona Fit. Baixa grátis e testa no seu próximo prato.
```

- Os tempos são do **vídeo bruto**. A montagem recalcula quando há aceleração ou corte.
- Diretivas entre chaves: `{acelerar Nx}`, `{cortar}` (remove o trecho), `{congelar Ns}` (segura o quadro
  daquele momento para caber uma fala) e `{cortar-depois}` (descarta o resto do bruto).
- `[fechamento]` é a fala do cartão final, que dura o tempo da fala mais uma folga.

### Etapa 3: narrar e montar (segundos, sem Simulador)

`node _ferramentas/montar.mjs sanity_check`

1. **Narrar:** cada fala vira um `.wav` pelo Gemini TTS, com cache por hash de texto + voz + modelo. Só as
   falas alteradas vão para a API.
2. **Checar encaixe:** mede cada áudio contra a janela da fala, já com a aceleração aplicada. Se não couber,
   avisa por linha ("linha 6: fala de 4,1 s numa janela de 3,0 s. Encurte o texto ou use {congelar}") e
   **não gera o final**, a menos que se passe `--forcar`, que nesse caso congela o último quadro da janela
   automaticamente.
3. **Montar:** corta, acelera e congela o bruto conforme as diretivas, encaixa o app no layout 9:16 da marca,
   sobrepõe título e legenda (PNG do `legenda.swift`, blocos de 5 a 7 palavras com tempo proporcional dentro da
   janela da fala), põe cada áudio no início da sua janela, anexa o fechamento, normaliza o volume
   (`loudnorm` por volta de -14 LUFS) e grava o `video_final_*.mp4`, refazendo o arquivo no mesmo lugar.

O ciclo de ajuste é: editar o roteiro, rodar `montar`, assistir, repetir. Só gasta TTS nas falas que mudaram.

### Sanity check: pauta (primeiro vídeo)

Conta: `aluno1@nutrion.test` (Lucas Andrade). Funcionalidade: `sanity-check`.

| Passo | Na tela |
|---|---|
| home | Home do Lucas, parada por ~2 s |
| abre-sanity | Toque em "Validar refeição com IA" |
| toca-galeria | Toque em "Galeria" e escolha da foto do prato |
| descreve | Digita "150g arroz, 120g frango grelhado, 80g feijão, salada" e fecha o teclado |
| analisa | Toque em "Analisar refeição" e espera pelo resultado |
| resultado | Rolagem lenta pelos macros (kcal, proteína, carbo, gordura) e pelo feedback |
| salva | Toque em "Salvar como refeição" e mostra a refeição no diário |

### Backlog (`videos/BACKLOG.md`)

Tabela agrupada por perfil (usuário/aluno e professor), com as colunas `id` · funcionalidade · tela/rota ·
perfil · vídeos (quantidade) · status (`sem vídeo` / `pauta` / `gravado` / `pronto` / `postado`) · observação.

A lista inicial sai das rotas do app (`app/app/…`): home, chat com IA, treino e rotina, treino ativo, diário
de refeições e água, sanity check, evolução, anamnese, encontrar professor, solicitações, notificações,
perfil, exportar dados. Do lado do professor: painel, alunos, avaliações, templates, importar treino,
contratações e bloqueados.

O `backlog.mjs` reconta a coluna "vídeos": cada pasta de vídeo cuja pauta aponta para o `id` vale 1, e o
status vem dos arquivos presentes (pauta → gravado → pronto). `postado` é marcado à mão e o script respeita
essa marcação. Uma funcionalidade pode ter vários vídeos (ex.: `sanity_check/` e `sanity_check_academia/`).

### Onde guardar

`videos/` ganha o próprio `git init` local, com os MP4 e `_cache/` fora do git. Pautas, roteiros e ferramentas,
que são o que dá trabalho refazer, ficam protegidos. Um remoto privado no GitHub é **recomendado, mas fica para
o dev decidir**, porque envia para fora.

## O que fica com o builder

- A voz exata do Gemini e a frase de estilo: testar 2 ou 3 vozes com o gancho e ficar com a mais natural em pt-BR.
- Cores, fontes e logo da marca, que já estão em `nutrion-brand` e no app.
- Margens, folga do fechamento e o limite de aceleração.
- A foto do prato: real e bonita, de uso livre ou feita pelo dev, nunca de terceiros sem licença.
- Build **Release** para o simulador, se o Debug mostrar overlay de dev.
- Como dividir o fluxo Maestro em passos com marca de tempo (um `.yaml` por passo rodado em sequência, ou
  outro jeito), desde que o vídeo seja uma tomada contínua.
