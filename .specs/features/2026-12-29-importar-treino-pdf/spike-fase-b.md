# Spike T15b — `unpdf` na edge, CPU, payload e plano B

Data: 2026-12-30. Nada publicado, nada alterado em produção, nenhuma chamada à Groq. Scripts e PDFs de teste ficaram no scratchpad da sessão (descartáveis).

## Decisões (o que as outras tarefas leem)

| Item | Valor |
|---|---|
| Biblioteca | `unpdf` **1.8.1** (versão exata, sem `^`) |
| Na edge | `await import('npm:unpdf@1.8.1')` |
| No app/testes (T15a) | `unpdf@1.8.1` em `devDependencies` |
| `PDF_MAX_PAGES` | **12** (mantido) |
| Modo do payload | **`base64`** (a T24 não entra) |
| Plano B (`pdf-lib`) | não acionado (a T15a aprovou `react-native-pdf-to-image` 4.0.0; ver `spike-fase-b-nativo.md`) |

## unpdf

### Versão: 1.8.1, e não a mais recente

O projeto usa Node **20.19.4** (`.nvmrc`), onde o vitest roda. Teste de abrir um PDF no Node 20:

| Versão | Node 20.19.4 |
|---|---|
| 1.0.6, 1.4.0, 1.6.2, 1.7.0, 1.8.1 | funciona |
| 1.9.0, 1.9.1, 2.0.0, 2.0.1, 2.2.3, 3.0.0, 3.1.0 | falha: `ReferenceError: Iterator is not defined` (exige Node 22 ou mais novo) |

A 3.1.0 roda na edge (Deno 2.1.4), mas não nos testes. Para atualizar o `unpdf` é preciso subir o Node do projeto antes. A 1.8.1 não depende de outro pacote (`@napi-rs/canvas` é peer opcional, só para renderizar).

A própria 1.8.1 declara `engines.node >=22`: o aviso `EBADENGINE` no `npm install` com Node 20 é esperado, e a extração foi testada no Node 20.19.4 e funciona.

### Import na edge

Testado em `public.ecr.aws/supabase/edge-runtime:v1.83.0` (Deno 2.1.4) com `await import('npm:unpdf@1.8.1')`: abre, extrai e reconhece os erros. A versão do edge-runtime em produção não foi conferida. Nenhuma mudança no `deno.json` é necessária.

### API usada (formato cru do PDF.js)

**Não usar `extractTextItems`:** ele devolve `{ str, x, y, width, height, fontSize, fontFamily, dir, hasEOL }`, que não casa com o `RawPdfTextItem` do Contrato. Usar:

```ts
const unpdf = await import('npm:unpdf@1.8.1');
const pdf = await unpdf.getDocumentProxy(bytes, { verbosity: 0 }); // verbosity 0: PDF.js sem avisos no log (CA-26)
const total = pdf.numPages;
const page = await pdf.getPage(n); // n a partir de 1
const { width, height } = page.getViewport({ scale: 1 });
const { items } = await page.getTextContent();
await pdf.loadingTask.destroy();
```

`getDocumentProxy` pode tomar posse do `Uint8Array`: se os bytes forem usados depois, passar uma cópia.

### Formato do item

Casa com `RawPdfTextItem`, sem adaptador (só tem campos a mais, `dir` e `fontName`):

```json
{"str":"1. Agachamento livre","dir":"ltr","width":93.39,"height":10,"transform":[10,0,0,10,40,770],"fontName":"g_d0_f1","hasEOL":false}
```

Atenção para a T16/T17: há muitos itens só de espaço (154 de 363 na página de teste), com `height: 0` e às vezes `width` grande (o vão entre colunas). Página A4 de teste: viewport 595 x 842; texto com acento sai correto.

### Erros

| Caso | `err.name` | Resposta esperada (Contrato) |
|---|---|---|
| Senha de abertura | `PasswordException` (`code: 1`) | 422 `pdf_protegido` |
| Arquivo que não é PDF | `InvalidPDFException` | 422 `pdf_invalido` |
| Só senha de dono (restrição de permissão) | abre normalmente | segue o fluxo |

Os erros saem do `getDocumentProxy`. Mesmos nomes no Node e na edge.

## CPU

PDFs gerados com CoreGraphics. O de texto tem 50 linhas em 4 colunas por página (4.362 itens em 12 páginas), mais denso que uma ficha comum. O de 10 MB tem 13,6 MB (acima do limite), 12 páginas só de imagem.

"Frio" = primeira execução do processo, incluindo a carga do PDF.js. Na edge o valor é o consumo de CPU do contêiner inteiro durante a requisição (`cpu.stat` do cgroup).

Máquina com pouca carga (load ~6):

| Medição | 1 página | 12 páginas |
|---|---|---|
| Node 20, CPU frio | 61–63 ms | 162–190 ms |
| Node 20, extração quente (relógio) | 6–7 ms | 27–31 ms |
| Edge local, CPU da requisição | 59–62 ms | 122–145 ms |
| Edge local, extração (relógio) | 38–40 ms | 69–73 ms |

Com a máquina muito carregada (load 40–60, outros builds rodando) os mesmos testes subiram para até 562 ms (Node) e 720 ms (edge) em 12 páginas; é o pior caso observado, não o normal.

Considerando a edge 2x mais lenta: 12 páginas ≈ 0,4 s no normal, abaixo do orçamento de ~1 s. **`PDF_MAX_PAGES = 12`.**

### PDF de 10 MB: parse do corpo, base64 e extração

| Decodificação | CPU da requisição | Memória (pico do contêiner) |
|---|---|---|
| `decodeBase64` de `std/encoding/base64.ts` | 120–131 ms | 143–144 MiB |
| `atob` + laço | 126–129 ms | 178 MiB |

Sob carga alta o `atob` chegou a 990 ms e o `decodeBase64` a 393 ms. **Recomendação para a T19:** `decodeBase64` de `std/encoding/base64.ts` (`std/` já está no import map) e não guardar cópias extras do base64 nem dos bytes. O limite da edge é 256 MB.

Memória nos PDFs de texto: 51–70 MiB (pico do contêiner).

### Tamanho do pacote

`unpdf@1.8.1`: 2,1 MB descompactado. Bundle eszip de uma function só com o `unpdf`: **2,16 MB** (vazia: 584 bytes). Folga nos limites de 20 MB (CLI) e 5 MB (bundle no servidor). Não somado ao bundle atual da `coach-import-workout-ai`.

## Payload

**Fonte:** [Edge Functions limits](https://supabase.com/docs/guides/functions/limits), consultada em 2026-12-30. Não publica limite de corpo da requisição (só memória 256 MB, CPU 2 s, duração 150/400 s e tamanho da function). Vale o teste real.

**Teste:** `POST` na `coach-import-workout-ai` publicada, professor `coach@nutrion.test`, corpo `{"text":"","images":[],"lixo":"<base64 de 10 MiB aleatórios>"}` com `--data-binary`.

| Campo | Valor |
|---|---|
| Código | **400** `empty_input` |
| `Content-Length` (tamanho do arquivo do corpo) | 13.981.049 |
| `size_upload` | 13.981.049 |
| Tempo total | 1,35 s |
| Região / request id | `sa-east-1` / `01a2c747-7993-7afb-b461-9253ffc995d2` |

O corpo inteiro subiu e foi lido pelo `req.json()`, antes da cota e sem IA nem `ai_usage_log`. **Modo: `base64`.**

## Plano B

**Não acionado** (a T15a aprovou `react-native-pdf-to-image` 4.0.0; ver `spike-fase-b-nativo.md`). O `pdf-lib` não foi testado nem instalado.
