# Vídeos de funcionalidades: plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development (recomendado) ou
> superpowers:executing-plans para implementar este plano task a task. Os passos usam checkbox (`- [ ]`).

**Objetivo:** criar um pipeline local que grava uma funcionalidade do app no Simulador numa tomada só,
encaixa uma narração por TTS com legenda e marca, e entrega um MP4 9:16. O primeiro vídeo é o sanity check.

**Arquitetura:** scripts Node ESM sem dependências em `personafit/videos/_ferramentas/`. A lógica que dá para
testar sem efeito colateral (parse do roteiro, linha do tempo, blocos de legenda, chave de cache, grafo do
ffmpeg, marcas, backlog) fica em módulos puros cobertos por `node --test`. Os efeitos ficam em CLIs finos:
Simulador + Maestro (`gravar.mjs`), Gemini TTS (`narrar.mjs`) e ffmpeg (`montar.mjs`). O texto em imagem
(legenda, título, fundo, cartão final) é desenhado por um binário Swift, porque o ffmpeg local não tem `drawtext`.

**Stack:** Node 20.19 (ESM, `node:test`), ffmpeg/ffprobe 9.0.1, Swift/AppKit (`swiftc`), Maestro 2.11.0,
`xcrun simctl`, API REST do Gemini TTS.

**Spec:** `app/docs/superpowers/specs/2026-12-15-videos-funcionalidades-design.md`

## Restrições globais

- Tudo vive em `/Users/robsonsolano/www/pessoais/pessoal/personafit/videos/`, **fora** do repo `app/`. Esse
  diretório ganha `git init` próprio, e `*.mp4` e `_cache/` ficam no `.gitignore`.
- Sem `npm install`: só módulos nativos do Node. Testes em `_ferramentas/test/*.test.mjs`, rodados com
  `node --test _ferramentas/test/` a partir de `videos/`.
- O ffmpeg local **não tem** `drawtext`, `subtitles` nem libass. Todo texto entra como PNG + `overlay`.
- Saída final: 1080×1920, 30 fps, H.264 `yuv420p` com `-movflags +faststart`, AAC 48 kHz, `loudnorm=I=-14:TP=-1.5:LRA=11`.
- Nomes de arquivo sem acento. Na pasta `<slug>/` ficam `pauta_<slug>.txt`, `fluxo_<slug>.yaml`,
  `video_<slug>.mp4`, `marcas_<slug>.txt`, `roteiro_narracao_<slug>.txt`, `video_final_<slug>.mp4` e `_cache/`.
- Simulador padrão: "iPhone 14 vídeo 26", UDID `FF8F032E-A2E2-4960-B285-177EC5C85195`, iOS 26.5. O appId é
  `br.com.personafit` e o esquema de link é `nutrion://`.
- Conta do primeiro vídeo: `aluno1@nutrion.test` / `123456789` (Lucas Andrade). **Nunca** apagar linhas de
  `ai_usage_log` nem mexer em plano ou assinatura.
- Chave do TTS: `AI_GOOGLE_STUDIO_API_KEY`, lida de `app/.env` e `app/.env.local`. Modelo padrão
  `gemini-3.8-flash-tts`. A reserva é `say -v Luciana`.
- Cores da marca (iguais às do `render-story.swift`): BG `#07080B`, TEXT `#F4F5F7`, DIM `#A1A6B2`, LIME `#39FF14`,
  VIOLET `#8B5CF6`, VSOFT `#A78BFA`. Logo: `app/assets/logotipo.png`. Fonte: system (SF), pesos black/bold.
- Área segura no quadro 1080×1920: nada de texto em y < 200 nem em y > 1670.
- Textos proibidos na gravação, que abortam a tomada: `Análises de hoje concluídas`, `Persona Fit Pro`
  (cabeçalho do paywall), `Algo deu errado` e `Tentar novamente`. Antes de usar, conferir com grep em `app/src`
  e `app/app` que esses textos existem e completar a lista com o título de erro do `alert.showError`.

## Foco de revisão

1. **Sobreposição ou falas fora de ordem no roteiro.** Uma fala que começa antes do fim da anterior deve dar
   erro com o número da linha, e não sair com dois áudios por cima um do outro. Teste no Task 2.
2. **Tempos além da duração do bruto,** ou fala dentro de um trecho `{cortar}` ou depois de `{cortar-depois}`:
   erro claro com a linha. Teste no Task 2.
3. **Texto pt-BR com acento, emoji, reticências e aspas,** no TTS, na legenda e na chave de cache. A legenda
   tem que renderizar e a mesma fala sempre gerar a mesma chave. Testes nos Tasks 3 e 4.
4. **TTS indisponível** (sem chave, 429 ou 5xx): cair no `say -v Luciana` com aviso visível no terminal, e
   nunca gerar uma fala muda. Teste no Task 4.
5. **Rodar o `gravar` com o bruto já existente:** recusar sem `--regravar`, para não perder a tomada boa
   (cada tomada gasta 1 análise de IA). Teste no Task 6.

---

### Task 1: Estrutura, pauta e roteiro

**Arquivos:**
- Criar: `videos/.gitignore`, `videos/_ferramentas/config.json`, `videos/_ferramentas/lib/caminhos.mjs`,
  `videos/_ferramentas/lib/pauta.mjs`, `videos/_ferramentas/lib/roteiro.mjs`
- Teste: `videos/_ferramentas/test/pauta.test.mjs`, `videos/_ferramentas/test/roteiro.test.mjs`

**Interfaces:**
- Produz:
  - `caminhos(slug: string) => { pasta, pauta, fluxo, bruto, marcas, roteiro, final, cache }` (caminhos absolutos).
  - `lerPauta(texto: string) => { funcionalidade: string, conta: string, midia: string[], corpo: string }`.
    Cabeçalho `chave: valor` até a linha `---`, com `midia` separada por vírgula. Sem `funcionalidade`
    ou `conta`, lança `Error('pauta: falta "funcionalidade"')`.
  - `lerRoteiro(texto: string) => { titulo: string|null, falas: Fala[], diretivas: Diretiva[], fechamento: string|null }`
    - `Fala = { linha: number, ini: number, fim: number, texto: string }` (segundos, float)
    - `Diretiva = { linha, tipo: 'acelerar'|'cortar'|'congelar'|'cortar-depois', ini, fim, valor?: number }`
      (`acelerar 3x` → valor 3; `congelar 1.5s` → valor 1.5)
    - Tempo `mm:ss.s` → segundos. Linhas vazias e `#…` são ignoradas. `@titulo X` vira o título. `[fechamento] X`
      vira o fechamento. Linha que não casa com nada lança `Error('roteiro linha N: não entendi "…"')`.
- `config.json`: `{ "simulador": "FF8F032E-…", "tts": { "modelo": "gemini-3.8-flash-tts", "voz": null, "estilo": "…" }, "fps": 30, "folgaFechamento": 0.8, "aceleracaoMax": 6 }`

- [ ] **Passo 1: escrever os testes que falham**
  - `lerRoteiro` com o exemplo do design: `titulo === 'Esse prato tem quantas calorias?'`, `falas.length === 6`,
    `falas[0]` igual a `{linha: 4, ini: 0, fim: 2.5, texto: 'Esse prato tem mesmo as calorias que você acha?'}`,
    a diretiva `acelerar` com `ini 9, fim 16, valor 3`, e `fechamento === 'Persona Fit. Baixa grátis e testa no seu próximo prato.'`.
  - `lerRoteiro('[01:02.5 - 01:04.0] oi')` → `ini === 62.5`.
  - `lerRoteiro('xpto')` lança uma mensagem que contém `linha 1`.
  - `lerPauta` com `funcionalidade: sanity-check\nconta: aluno1@nutrion.test\nmidia: a.jpg, b.jpg\n---\ntexto`
    → `midia` igual a `['a.jpg','b.jpg']` e `corpo === 'texto'`. Sem `conta`, lança.
- [ ] **Passo 2:** `node --test _ferramentas/test/` → FALHA (módulos inexistentes).
- [ ] **Passo 3:** implementar `caminhos.mjs`, `pauta.mjs` e `roteiro.mjs` com as assinaturas acima (parse por regex
  linha a linha), `.gitignore` (`*.mp4`, `_cache/`, `.DS_Store`) e `config.json`. Rodar `git init` em `videos/`.
- [ ] **Passo 4:** `node --test _ferramentas/test/` → PASSA.
- [ ] **Passo 5:** commit em `videos/`: `feat(videos): estrutura, leitura de pauta e roteiro`.

### Task 2: Linha do tempo e encaixe das falas

**Arquivos:**
- Criar: `videos/_ferramentas/lib/linha-do-tempo.mjs`
- Teste: `videos/_ferramentas/test/linha-do-tempo.test.mjs`

**Interfaces:**
- Consome: `Fala` e `Diretiva` (Task 1).
- Produz:
  - `montarLinhaDoTempo(diretivas: Diretiva[], duracaoBruto: number) => { segmentos: Segmento[], mapear(t: number): number, duracao: number }`
    - `Segmento = { de: number, ate: number, velocidade: number, congelarDepois: number }`: trechos do bruto
      mantidos, em ordem. `{cortar}` remove o trecho, `{cortar-depois}` encerra no seu `ini`, `{acelerar N}` vira
      um segmento com `velocidade N` (limitada por `aceleracaoMax`, acima disso lança) e `{congelar Ns}` soma N s
      ao `congelarDepois` do segmento que termina naquele instante.
    - `mapear(t)` converte o tempo do bruto no tempo do vídeo final. Se `t` cair num trecho cortado, lança.
  - `encaixar(falas: Fala[], duracoes: number[], linha: LinhaDoTempo, { forcar = false }) => { janelas: {ini, fim}[], erros: string[], congelamentosExtras: {em: number, s: number}[] }`
    - A janela final de cada fala é `[mapear(ini), mapear(fim)]`. Se `duracao > janela + 0.15`, gera o erro
      `linha N: fala de X,Xs numa janela de Y,Ys. Encurte o texto ou use {congelar}` (vírgula decimal, 1 casa).
      Com `forcar`, em vez do erro, gera um congelamento extra com a diferença no fim da janela (tempo do bruto).
    - Gera erro também quando: falas se sobrepõem, `fim < ini`, o tempo passa de `duracaoBruto` ou a fala cai
      em trecho cortado. Toda mensagem traz `linha N`.

- [ ] **Passo 1: testes que falham**
  - Bruto de 30 s com `{acelerar 3x}` de 9 a 16 e `{cortar-depois}` em 26: `duracao` ≈ `9 + 7/3 + 10` = 21,333 (±0,01);
    `mapear(16)` ≈ 11,333; `mapear(20)` ≈ 15,333.
  - `{cortar}` de 5 a 8 num bruto de 10 s: `mapear(9) === 6`; `mapear(6)` lança.
  - `{congelar 1.5s}` em 4 num bruto de 10 s: `duracao === 11.5` e `mapear(5) === 6.5`.
  - `encaixar`: fala `[0-2.5]` com duração 3,0 → `erros[0]` contém `linha` e `3,0s numa janela de 2,5s`.
    Com `forcar: true` → `erros` vazio e `congelamentosExtras` igual a `[{em: 2.5, s: 0.5}]`.
  - Falas `[0-3]` e `[2-4]` → erro de sobreposição. Fala `[28-32]` em bruto de 30 → erro. Fala `[27-28]`
    depois de `{cortar-depois}` em 26 → erro.
  - `{acelerar 10x}` com `aceleracaoMax` 6 → lança.
- [ ] **Passo 2:** rodar e ver FALHAR.
- [ ] **Passo 3:** implementar. A partir das diretivas ordenadas, montar a lista de segmentos cobrindo
  `[0, fimEfetivo)` e calcular `mapear` acumulando `(min(t,ate)-de)/velocidade + congelarDepois` dos segmentos
  anteriores.
- [ ] **Passo 4:** rodar e ver PASSAR.
- [ ] **Passo 5:** commit: `feat(videos): linha do tempo com cortes, aceleração e encaixe das falas`.

### Task 3: Legenda e artes em PNG

**Arquivos:**
- Criar: `videos/_ferramentas/lib/legenda.mjs`, `videos/_ferramentas/legenda.swift`,
  `videos/_ferramentas/compilar.sh` (gera `_ferramentas/bin/legenda` com `swiftc -O`; `bin/` fica no `.gitignore`)
- Teste: `videos/_ferramentas/test/legenda.test.mjs`

**Interfaces:**
- Produz:
  - `blocosDeLegenda(texto: string, ini: number, fim: number) => { texto: string, ini: number, fim: number }[]`.
    Blocos de 5 a 7 palavras (o último pode ter de 1 a 4, mas se tiver 1 ou 2 é juntado ao anterior).
    Prefere quebrar depois de pontuação (`, . ? ! … ;`). O tempo de cada bloco é proporcional aos caracteres
    e os blocos cobrem `[ini, fim]` sem buraco.
  - `bin/legenda <modo> [args] <saida.png>`, sempre um PNG RGBA:
    - `fundo` → 1080×1920, BG com glow VIOLET suave (estilo do `render-story.swift`).
    - `mascara <w> <h> <raio>` → retângulo arredondado branco em fundo transparente (para recortar a tela do app).
    - `legenda "<texto>"` → 1080×300 transparente, texto bold 54 pt TEXT centralizado, até 2 linhas, sobre uma
      pílula BG a 80% de opacidade.
    - `titulo "<texto>"` → 1080×360 transparente, texto black 76 pt TEXT, até 3 linhas, sobre uma faixa BG a 85% (fica por cima do topo da tela do app durante o gancho), com uma barra LIME embaixo.
    - `fechamento` → 1080×1920 com o logo (`app/assets/logotipo.png`), "PERSONA FIT", "Baixe grátis na App Store
      e no Google Play" e a pílula LIME "@personafitapp".

- [ ] **Passo 1: testes que falham** (só a parte pura)
  - Texto de 14 palavras, 0 a 7 s → 2 blocos; `blocos[0].ini === 0`; `blocos.at(-1).fim === 7`;
    `blocos[0].fim === blocos[1].ini`.
  - `'Gostou? Salva como refeição e pronto, tá no seu diário.'` → o primeiro bloco termina em uma pontuação
    (`?` ou `,`).
  - Texto com emoji e acento (`'Bora conferir 🍽️ já, ó'`) → os blocos juntos reproduzem o texto (`join(' ')`).
- [ ] **Passo 2:** rodar e ver FALHAR.
- [ ] **Passo 3:** implementar `blocosDeLegenda`, `legenda.swift` (reaproveitando `text()`, `pill()` e `glow()` do
  `nutrion-brand/instagram/ferramentas/render-story.swift`) e o `compilar.sh`.
- [ ] **Passo 4:** `node --test` → PASSA. Depois `sh _ferramentas/compilar.sh && for m in fundo fechamento; do _ferramentas/bin/legenda $m $TMPDIR/$m.png; done && _ferramentas/bin/legenda legenda "Descreve rapidinho o que tem nele, ó" $TMPDIR/l.png && sips -g pixelWidth -g pixelHeight $TMPDIR/*.png`
  → as larguras e alturas dos modos batem com a especificação. **Abrir as PNGs com o Read** para conferir o
  acento, o emoji e a área segura.
- [ ] **Passo 5:** commit: `feat(videos): blocos de legenda e renderizador Swift das artes`.

### Task 4: Narração (Gemini TTS com cache)

**Arquivos:**
- Criar: `videos/_ferramentas/lib/tts.mjs`, `videos/_ferramentas/narrar.mjs`
- Teste: `videos/_ferramentas/test/tts.test.mjs`

**Interfaces:**
- Consome: `lerRoteiro` (Task 1) e `config.json`.
- Produz:
  - `chaveCache(texto: string, voz: string, modelo: string, estilo: string) => string`: sha1 hex dos campos
    normalizados (NFC, espaços colapsados, trim).
  - `corpoRequisicao(texto, voz, estilo) => object`: o body de `POST https://generativelanguage.googleapis.com/v1beta/models/<modelo>:generateContent`,
    com `contents[0].parts[0].text = "<estilo>: <texto>"` e
    `generationConfig = { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voz } } } }`.
  - `async gerarFala(texto, { pastaCache, config, fetchImpl = fetch, sayImpl }) => { arquivo: string, duracao: number, origem: 'cache'|'gemini'|'say' }`.
    PCM base64 (`inlineData.data`, s16le 24 kHz mono) → `ffmpeg -f s16le -ar 24000 -ac 1 -i - <chave>.wav`.
    Com falha HTTP, sem chave ou sem áudio na resposta, usa `say -v Luciana -o x.aiff` → wav e mostra no stderr
    `aviso: TTS do Gemini indisponível (<motivo>); usando a voz do Mac`. A duração vem do `ffprobe`.
  - CLI `node _ferramentas/narrar.mjs <slug>`: gera as falas e o fechamento do roteiro no `_cache/` e imprime cada
    linha com a duração e a origem.
  - CLI `node _ferramentas/narrar.mjs --amostras "<frase>"`: gera a frase em 4 vozes (`Kore`, `Puck`, `Aoede`,
    `Charon`) em `videos/_amostras/voz-<nome>.wav`, para o dev escolher. A escolhida vai para `config.json`.

- [ ] **Passo 1: testes que falham**
  - `chaveCache('Olá  mundo ', …) === chaveCache('Olá mundo', …)`, e `chaveCache('Ola', …) !== chaveCache('Olá', …)`.
  - `corpoRequisicao('oi','Kore','Fale animado')` → `contents[0].parts[0].text === 'Fale animado: oi'` e
    `voiceName === 'Kore'`.
  - `gerarFala` com um `fetchImpl` que devolve 429 e um `sayImpl` falso → `origem === 'say'` e o aviso é escrito
    (stderr capturado).
  - Segunda chamada com o mesmo texto → `origem === 'cache'` e `fetchImpl` não é chamado.
- [ ] **Passo 2:** rodar e ver FALHAR.
- [ ] **Passo 3:** implementar. A leitura da chave procura `AI_GOOGLE_STUDIO_API_KEY` em `../app/.env.local` e
  depois em `../app/.env`, sem imprimir a chave.
- [ ] **Passo 4:** `node --test` → PASSA. Smoke real: `node _ferramentas/narrar.mjs --amostras "Esse prato tem mesmo as calorias que você acha? Bora conferir com IA."`
  → 4 wavs com duração > 1 s (`ffprobe`).
- [ ] **Passo 5:** commit: `feat(videos): narração por Gemini TTS com cache e voz reserva`.

### Task 5: Montagem do vídeo final

**Arquivos:**
- Criar: `videos/_ferramentas/lib/grafo.mjs`, `videos/_ferramentas/montar.mjs`
- Teste: `videos/_ferramentas/test/grafo.test.mjs`, `videos/_ferramentas/test/montar.smoke.test.mjs`

**Interfaces:**
- Consome: `lerRoteiro`, `montarLinhaDoTempo`, `encaixar`, `blocosDeLegenda`, `gerarFala` e `bin/legenda`.
- Produz:
  - `filtroDoApp(segmentos: Segmento[], fps: number) => string`: o `filter_complex` que, para cada segmento,
    faz `trim=start:end,setpts=(PTS-STARTPTS)/velocidade` + `tpad=stop_mode=clone:stop_duration=congelar`
    e junta tudo com `concat=n=N:v=1:a=0[app]`.
  - Layout (constantes em `grafo.mjs`): a tela do app é escalada para **altura 1380** (largura proporcional), com
    a máscara de raio 48, centralizada em x e com o topo em **y = 300**. A legenda fica com a caixa de 300 px em y = 1400–1700, por cima da
    parte de baixo da tela do app, e a pílula centralizada fica acima de 1670. O título fica em y = 200 de 0 até o
    fim da primeira fala.
  - `montar(slug, { forcar }) => Promise<string>` (caminho do final). Fluxo: lê o roteiro → narra → `encaixar` (com
    erro e sem `forcar`, imprime os erros e sai com código 1, sem gerar o final) → PNGs → um único `ffmpeg` com
    `fundo`, o app mascarado, overlays com `enable='between(t,a,b)'` e áudio com `adelay` + `amix=normalize=0`
    → concatena o fechamento (PNG parado durante a duração da fala + `folgaFechamento`) → `loudnorm` → `video_final_<slug>.mp4`.
  - CLI `node _ferramentas/montar.mjs <slug> [--forcar]`.

- [ ] **Passo 1: testes que falham**
  - `filtroDoApp([{de:0,ate:9,velocidade:1,congelarDepois:0},{de:9,ate:16,velocidade:3,congelarDepois:1.5}], 30)`
    contém `trim=start=9:end=16`, `setpts=(PTS-STARTPTS)/3`, `tpad=stop_mode=clone:stop_duration=1.5` e `concat=n=2`.
  - Smoke (`montar.smoke.test.mjs`, pulado se não houver `ffmpeg`): cria em tmp uma pasta `teste_smoke` com
    bruto `testsrc2=size=1170x2532:rate=30` de 12 s, um roteiro com `@titulo Teste`, duas falas, `{acelerar 2x}`
    de 4 a 8 e `[fechamento] Tchau`, e usa um `gerarFala` falso (sine de 1 s). `ffprobe` do final: 1080×1920,
    30 fps, com stream de áudio e duração ≈ `10 + 1 + folgaFechamento` (±0,3).
  - Smoke de erro: uma fala de 3 s (falsa) numa janela de 1 s → `montar` rejeita com `linha` e o final não é criado.
- [ ] **Passo 2:** rodar e ver FALHAR.
- [ ] **Passo 3:** implementar `grafo.mjs` e `montar.mjs`.
- [ ] **Passo 4:** `node --test` → PASSA. Extrair um quadro do smoke (`ffmpeg -ss 1 -frames:v 1`) e **abrir com o
  Read** para conferir o layout (título, tela arredondada e legenda dentro da área segura).
- [ ] **Passo 5:** commit: `feat(videos): montagem do vídeo final 9:16 com narração e legenda`.

### Task 6: Gravação no Simulador com marcas de tempo

**Arquivos:**
- Criar: `videos/_ferramentas/lib/marcas.mjs`, `videos/_ferramentas/gravar.mjs`,
  `videos/_ferramentas/maestro/login.yaml` e `videos/_ferramentas/maestro/fecha-aviso.yaml` (copiados de
  `nutrion-brand/instagram/ferramentas/maestro/`, sem o `clearState` no fluxo da tomada)
- Teste: `videos/_ferramentas/test/marcas.test.mjs`, `videos/_ferramentas/test/gravar.test.mjs`

**Interfaces:**
- Produz:
  - Convenção: no `fluxo_<slug>.yaml`, o primeiro comando de cada passo leva `label: "passo:<nome>"`.
  - `marcasDeComandos(comandos: object[], inicioGravacaoMs: number) => { t: number, passo: string }[]`, a partir do
    `commands-*.json` do `maestro test --debug-output <dir>`, usando o timestamp de início dos comandos com
    label `passo:*`.
  - `formatarMarcas(marcas) => string` (`00:04.2 toca-galeria` por linha) e `lerMarcas(texto)`, que faz o inverso.
  - `async gravar(slug, { regravar = false, exec }) => void`:
    1. Se `video_<slug>.mp4` existir e `!regravar`, lança `Error('já existe um bruto; use --regravar para gravar outra tomada (gasta 1 análise de IA)')`.
    2. Preparo: `simctl boot` (ignora "already booted"), `simctl status_bar <udid> override --time 9:41 --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3`,
       `simctl addmedia` para cada `midia` da pauta (de `_ferramentas/midia/`) e `maestro test` do `login.yaml`
       com `EMAIL=<conta>`, e então o `fecha-aviso.yaml`.
    3. Inicia `simctl io <udid> recordVideo --codec=h264 --force <tmp>.mp4`, guarda o `Date.now()` quando o stderr
       mostra "Recording started", roda `maestro test --debug-output <tmp> fluxo_<slug>.yaml`, manda SIGINT e espera o arquivo fechar.
    4. Se o Maestro falhar, descarta o tmp e lança com o passo que falhou. Se der certo, move para
       `video_<slug>.mp4` e grava `marcas_<slug>.txt`.
  - CLI `node _ferramentas/gravar.mjs <slug> [--regravar]`.
  - Textos proibidos (Restrições globais): o `gravar.mjs` gera `_ferramentas/maestro/proibidos.yaml` com um
    `assertNotVisible` por texto, e o `fluxo_` chama esse arquivo com `runFlow` depois de cada passo com IA.

- [ ] **Passo 0 (verificação):** rodar um fluxo de 2 comandos com label usando `--debug-output` e conferir se o
  `commands-*.json` traz timestamp por comando. **Se não trouxer**, usar o plano B: o fluxo chama
  `evalScript: ${console.log('PASSO <nome> ' + Date.now())}` e o `marcasDeComandos` passa a ler essas linhas
  do `maestro.log`. Registrar no commit qual caminho foi usado.
- [ ] **Passo 1: testes que falham**
  - `marcasDeComandos` com um fixture de 3 comandos (2 com label `passo:home` e `passo:toca-galeria`, com
    timestamps 1000 + 3200 e 1000 + 7450) e início 1000 → `[{t:3.2,passo:'home'},{t:7.45,passo:'toca-galeria'}]`.
  - `formatarMarcas` → `'00:03.2 home\n00:07.5 toca-galeria\n'`; `lerMarcas` faz a volta.
  - `gravar('x', { exec: falso })` com o bruto já presente → lança uma mensagem que contém `--regravar`, e o `exec`
    não é chamado.
- [ ] **Passo 2:** rodar e ver FALHAR.
- [ ] **Passo 3:** implementar, com todo `child_process` passando pelo `exec` injetável.
- [ ] **Passo 4:** `node --test` → PASSA.
- [ ] **Passo 5:** commit: `feat(videos): gravação no Simulador com marcas de tempo por passo`.

### Task 7: Backlog e README

**Arquivos:**
- Criar: `videos/_ferramentas/lib/backlog.mjs`, `videos/_ferramentas/backlog.mjs`, `videos/BACKLOG.md`, `videos/README.md`
- Teste: `videos/_ferramentas/test/backlog.test.mjs`

**Interfaces:**
- Consome: `lerPauta` e `caminhos`.
- Produz:
  - O `BACKLOG.md` tem uma tabela por perfil entre os marcadores `<!-- backlog:inicio -->` e `<!-- backlog:fim -->`,
    com as colunas `id | funcionalidade | tela/rota | perfil | vídeos | status | observação`.
  - `atualizarBacklog(md: string, videos: { funcionalidade, slug, temPauta, temBruto, temFinal }[]) => string`:
    reescreve só as colunas `vídeos` (quantidade de pastas por `id`) e `status` (`sem vídeo` → `pauta` → `gravado`
    → `pronto`, pelo estágio mais avançado). Se o status atual for `postado`, mantém. Um `id` que não está na
    tabela vira aviso no stderr, e a linha não é inventada.
  - CLI `node _ferramentas/backlog.mjs`: varre `videos/*/pauta_*.txt` e reescreve o `BACKLOG.md`.
- Lista inicial de `id` (perfil `usuário/aluno`): `home`, `chat-ia`, `treino-rotina`, `treino-ativo`,
  `diario-refeicao`, `agua`, `sanity-check`, `evolucao`, `anamnese`, `encontrar-professor`, `minhas-solicitacoes`,
  `notificacoes`, `perfil`, `exportar-dados`. Perfil `professor`: `painel-coach`, `alunos`, `aluno-novo`,
  `avaliacoes`, `templates`, `importar-treino`, `contratacoes`, `solicitacoes-coach`, `bloqueados`. A rota de cada um
  é conferida em `app/app/` na hora de preencher a coluna.
- O README explica, para um vídeo novo: a pasta, a pauta, o fluxo, `gravar`, o roteiro, `montar`, o `backlog` e
  como trocar a voz.

- [ ] **Passo 1: testes que falham**
  - Uma tabela com `sanity-check` em `sem vídeo` e um vídeo com `temFinal` → `| 1 | pronto |` na linha dele.
  - Uma linha em `postado` continua `postado` e a quantidade é atualizada.
  - Duas pastas com a mesma funcionalidade → `| 2 |`.
- [ ] **Passo 2:** rodar e ver FALHAR.
- [ ] **Passo 3:** implementar, preencher o `BACKLOG.md` inicial e escrever o `README.md`.
- [ ] **Passo 4:** `node --test` → PASSA. `node _ferramentas/backlog.mjs` roda sem erro.
- [ ] **Passo 5:** commit: `feat(videos): backlog de funcionalidades e README`.

### Task 8: Primeiro vídeo (sanity check), de ponta a ponta

**Arquivos:**
- Criar: `videos/_ferramentas/midia/prato-frango-arroz.jpg`, `videos/sanity_check/pauta_sanity_check.txt`,
  `videos/sanity_check/fluxo_sanity_check.yaml` e `videos/sanity_check/roteiro_narracao_sanity_check.txt`
- Gerados: `video_sanity_check.mp4`, `marcas_sanity_check.txt` e `video_final_sanity_check.mp4`

- [ ] **Passo 1 (dev):** escolher a voz. Mandar ao dev os 4 wavs de `_amostras/` (Task 4) e gravar a escolha em
  `config.json`. Pedir também a foto do prato (feita por ele ou de banco livre com licença comercial, como
  Unsplash ou Pexels) e salvar em `midia/`.
- [ ] **Passo 2:** conferir se o app instalado no simulador é Release (não pode ter overlay de dev). Se for Debug,
  gerar o build `-configuration Release` com `xcodebuild` (receita da memória "testar-no-simulador") e instalar.
- [ ] **Passo 3:** escrever a pauta (cabeçalho `funcionalidade: sanity-check`, `conta: aluno1@nutrion.test`,
  `midia: prato-frango-arroz.jpg`, e os passos da tabela do design) e o fluxo com
  `label: passo:home|abre-sanity|toca-galeria|descreve|analisa|resultado|salva`. Ensaiar o fluxo **sem gravar** até
  as partes antes do "Analisar refeição" passarem (o ensaio não gasta IA). Usar toques por coordenada onde o
  Maestro não acha placeholder, conforme as armadilhas do design.
- [ ] **Passo 4:** `node _ferramentas/gravar.mjs sanity_check` → bruto e marcas gerados. Extrair quadros
  (`ffmpeg -vf fps=2`) e **olhar com o Read** para confirmar que não há erro, paywall nem overlay.
- [ ] **Passo 5:** escrever o primeiro rascunho do `roteiro_narracao_sanity_check.txt` a partir das marcas e dos
  quadros (o gancho até 2,5 s, `{acelerar}` na espera da IA, `{cortar-depois}` depois do diário).
- [ ] **Passo 6:** `node _ferramentas/montar.mjs sanity_check`, corrigir os avisos de encaixe encurtando o texto e
  repetir até gerar o final. Conferir: `ffprobe` (1080×1920, 30 fps, 20 a 45 s) e quadros no gancho, no meio e no
  fechamento.
- [ ] **Passo 7:** `node _ferramentas/backlog.mjs` → `sanity-check` aparece com `| 1 | pronto |`.
- [ ] **Passo 8:** commit: `feat(videos): primeiro vídeo — sanity check`. Entregar ao dev o caminho do final para assistir.
