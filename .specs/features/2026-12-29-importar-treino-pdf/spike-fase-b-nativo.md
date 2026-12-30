# Spike T15a — módulos nativos (seletor de PDF e renderizador de páginas)

Data: 2026-12-30. Só builds locais (emulador `Pixel_8_API_36`, Android 36; Simulador iPhone 17, iOS 26.5). Nenhum `eas`, nada publicado. A tela temporária e os PDFs de teste (`*-onda1.pdf`) foram apagados.

## Decisões (o que as outras tarefas leem)

| Item | Valor |
|---|---|
| Seletor | `expo-document-picker` `~14.0.8` |
| Renderizador | **`react-native-pdf-to-image` 4.0.0** (versão exata) |
| Plano B (`pdf-lib`) | **não acionado**; `pdf-lib` não foi instalado |
| `app.config.ts` | sem mudança (sem plugin e sem regra de R8) |
| `devDependencies` | `unpdf` 1.8.1 (versão da T15b) |

## Picker

- Pacote `expo-document-picker` 14.0.8 (SDK 54). Módulo nativo `ExpoDocumentPicker`: `requireOptionalNativeModule('ExpoDocumentPicker')` devolve o módulo no build novo e **null, sem erro,** no dev build sem ele.
- `getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true, multiple: false })` devolve `{ canceled, assets: [{ uri, name, size, mimeType }] }` nos dois sistemas (`mimeType: 'application/pdf'`, `size` em bytes).
- A cópia fica em `<cache>/DocumentPicker/<uuid>.pdf` (`Caches/` no iOS). Apagar no fim (CA-26).
- Testado em Debug (Android e iOS) e em Release (Android e iOS). Sem plugin (sem iCloud).

## Renderizador

### Aprovado: `react-native-pdf-to-image` 4.0.0

**Detecção (sem `require`):** não é módulo Expo, é módulo antigo servido pela camada de compatibilidade da nova arquitetura. Usar `NativeModules.PdfToImage != null` (do `react-native`). `requireOptionalNativeModule` não serve aqui. Só depois de detectar, `require('react-native-pdf-to-image')`. O retorno falso para módulo antigo ausente foi conferido no dev build sem módulos com outro módulo do mesmo tipo (`NativeModules.PdfPageImage`), não com este nome.

**API:**

```ts
const { convertB64 } = require('react-native-pdf-to-image');
const base64 = await readFileAsBase64(uri); // de src/lib/uploadFile.ts; recebe o PDF em base64
const largura = Platform.OS === 'ios' ? 1280 / PixelRatio.get() : 1280;       // obrigatório
const { outputFiles } = await convertB64(base64, largura);                      // todas as páginas, em ordem
```

- **Largura:** o 2º parâmetro se chama `dpi`, mas é a largura de saída. No Android é em pixels; no iOS é em pontos (multiplicado pela escala da tela), por isso a divisão por `PixelRatio`. Resultado nos dois: PNG com **1280 px de largura** (A4: 1280x1811/1812).
- **Saída:** **PNG**, caminhos **sem** `file://` (prefixar). Converter para JPEG com `expo-image-manipulator` (`resize: { width: 1280 }`, `compress: 0.8`, `base64: true`), como o Contrato pede. O `pickImage` de `app/(coach)/import-workout.tsx` já faz essa compressão (1280, JPEG 0,8, `readFileAsBase64`): a T20 deve extraí-la para um helper em `src/lib/`, usado por `pickImage` e por `renderPdfPages`, em vez de criar uma segunda cópia. Base64 do JPEG de teste: ~100 a 170 KB por página.
- **Não usar** `convert(uri)` (renderiza em 1x, ~595 px) nem `printPDF` (envia o arquivo por socket a uma impressora).
- **Página específica:** não existe. Renderiza o PDF inteiro; `renderPdfPages(uri, pages)` filtra `outputFiles[n - 1]` e apaga todos os PNGs.
- **Número de páginas:** não há função própria (só o tamanho de `outputFiles`, depois de renderizar). `getPdfPageCount` devolve **null**; o limite de páginas fica por conta da edge.
- **Tempo:** 3 páginas 0,1 a 0,3 s; 12 páginas 0,8 s (Android) e 0,4 s (iOS), em emulador/simulador. Aparelho fraco será mais lento.
- **Onde grava:** PNGs na raiz do cache (Android `<millis>_pdf.png`, iOS `<millis>-<n>_pdf.png`). O PDF temporário que o módulo cria a partir do base64 é apagado por ele. **Atenção (CA-26):** se a conversão falhar no meio, os PNGs das páginas anteriores ficam sem referência; a limpeza da T20 deve também apagar `*_pdf.png` do cache (lido no código do módulo, não provocado no teste).

**Erros (rejeitam a promise, `code: 'E_CONVERT_ERROR'`, sem derrubar o app):**

| Caso | Android | iOS |
|---|---|---|
| Com senha | `Password required to access document` | `Unable to load PDF page 1.` |
| Corrompido / não é PDF | `Unable to load the document!` | `Unable to open the PDF document.` |

As mensagens não distinguem senha de forma confiável no iOS; a mensagem de senha ao usuário deve vir da edge (422 `pdf_protegido`), no 1º envio.

**Limitação conhecida (iOS):** o módulo ignora o `/Rotate` da página. Um PDF de teste girado 90° saiu 1280x1812 (sem o giro) no iOS e 1280x904 (girado, como no leitor) no Android. Em escaneado real que usa `/Rotate` para endireitar a página, o iOS entrega a imagem de lado.

**R8 e plugin:** nada. `assembleRelease` com R8 ligado renderizou normalmente; iOS Release também. Android, iOS (`pod install`) e autolinking sem configuração extra.

### Reprovados

| Pacote | Evidência |
|---|---|
| `react-native-pdf-thumbnail` 2.0.0 | Funciona (Debug e Release Android, Debug iOS, senha `PASSWORD_PROTECTED`), mas **nunca amplia**: A4 sai com 595x842 px mesmo com `maxWidth: 1280`. A 1.3.2 também desenha em 1x (lido no código). Não atende à largura de 1280. |
| `react-native-pdf-page-image` 0.2.1 | Android funciona, mas no iOS o `pod install` falha: `Unable to find a specification for "RCT-Folly"` (React Native pré-compilado). O código Swift também não aplica a escala ao desenho (lido no código). |
| `expo-pdf-to-image` 1.0.0 | Descartado pela leitura do código: só 1x. |
| `react-native-pdf-jsi` | Descartado: exige `react-native-nitro-modules` (pacote a mais). |

## Dev build (comandos que funcionaram)

Sem `prebuild`: as pastas `android/` e `ios/` já existiam e o autolinking pega os módulos.

**Android**

```sh
cd android && ./gradlew assembleDebug          # ou: NODE_ENV=production ./gradlew assembleRelease
emulator -avd Pixel_8_API_36
adb install -r -d android/app/build/outputs/apk/debug/app-debug.apk   # repetir a cada boot: o AVD volta à 1.5.0
CI=1 npx expo start --dev-client --port 8081    # CI=1 não observa arquivos: reiniciar após editar
adb reverse tcp:8081 tcp:8081
adb shell am start -a android.intent.action.VIEW -d "nutrion://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081"
```

PDF de teste: `adb push arquivo.pdf /sdcard/Download/` e, no seletor, menu > Downloads.

**iOS**

```sh
cd ios && LANG=en_US.UTF-8 pod install
xcodebuild -workspace ios/PersonaFit.xcworkspace -scheme PersonaFit -configuration Debug -sdk iphonesimulator \
  -destination id=4F2AD7EC-B110-4BC5-9850-3153D0F85ED8 -derivedDataPath ios/build build
xcrun simctl install 4F2AD7EC-B110-4BC5-9850-3153D0F85ED8 ios/build/Build/Products/Debug-iphonesimulator/PersonaFit.app
xcrun simctl openurl 4F2AD7EC-B110-4BC5-9850-3153D0F85ED8 "nutrion://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081"
```

PDF de teste: copiar para `.../data/Containers/Shared/AppGroup/<id de group.com.apple.FileProvider.LocalStorage>/File Provider Storage/`; no seletor, Explorar > No Meu iPhone (tocar na miniatura, não no nome).

O dev build **Debug** com os módulos ficou instalado no Simulador iPhone 17. No emulador ele precisa ser reinstalado a cada boot (APK em `android/app/build/outputs/apk/debug/`).
