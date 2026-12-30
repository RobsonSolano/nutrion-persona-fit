# Spike T15a — módulos nativos (seletor de PDF e renderizador de páginas)

Data: 2026-12-30. Só builds locais (emulador `Pixel_8_API_36`, Android 36; Simulador iPhone 17, iOS 26.5). Nenhum `eas`, nada publicado. A tela temporária e os PDFs de teste (`*-onda1.pdf`) foram apagados.

## Decisões (o que as outras tarefas leem)

| Item | Valor |
|---|---|
| Seletor | `expo-document-picker` `~14.0.8` |
| Renderizador | módulo local **`modules/pdf-pages`** (`PdfPages`), sem pacote npm (D6, T25) |
| Plano B (`pdf-lib`) | **não acionado**; `pdf-lib` não foi instalado |
| `app.config.ts` | sem mudança (sem plugin e sem regra de R8) |
| `devDependencies` | `unpdf` 1.8.1 (versão da T15b) |

## Picker

- Pacote `expo-document-picker` 14.0.8 (SDK 54). Módulo nativo `ExpoDocumentPicker`: `requireOptionalNativeModule('ExpoDocumentPicker')` devolve o módulo no build novo e **null, sem erro,** no dev build sem ele.
- `getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true, multiple: false })` devolve `{ canceled, assets: [{ uri, name, size, mimeType }] }` nos dois sistemas (`mimeType: 'application/pdf'`, `size` em bytes).
- A cópia fica em `<cache>/DocumentPicker/<uuid>.pdf` (`Caches/` no iOS). Apagar no fim (CA-26).
- Testado em Debug (Android e iOS) e em Release (Android e iOS). Sem plugin (sem iCloud).

## Renderizador

### Reprovados

| Pacote | Evidência |
|---|---|
| `react-native-pdf-to-image` 4.0.0 | Aprovado na T15a e descartado depois (D6, T25): só entrega PNG, não renderiza página específica e ignora `/Rotate` no iOS. |
| `react-native-pdf-thumbnail` 2.0.0 | Funciona (Debug e Release Android, Debug iOS, senha `PASSWORD_PROTECTED`), mas **nunca amplia**: A4 sai com 595x842 px mesmo com `maxWidth: 1280`. A 1.3.2 também desenha em 1x (lido no código). Não atende à largura de 1280. |
| `react-native-pdf-page-image` 0.2.1 | Android funciona, mas no iOS o `pod install` falha: `Unable to find a specification for "RCT-Folly"` (React Native pré-compilado). O código Swift também não aplica a escala ao desenho (lido no código). |
| `expo-pdf-to-image` 1.0.0 | Descartado pela leitura do código: só 1x. |
| `react-native-pdf-jsi` | Descartado: exige `react-native-nitro-modules` (pacote a mais). |

## Módulo próprio `PdfPages` (T25, D6)

`modules/pdf-pages` (Expo Modules API, autolink de `modules/`, sem dependência npm, sem JS na pasta, sem plugin, sem regra de R8, sem `AndroidManifest.xml`). iOS: PDFKit; Android: `android.graphics.pdf.PdfRenderer`.

**Detecção:** `requireOptionalNativeModule('PdfPages')`. No dev build sem o módulo (o da T15a) devolveu **null sem lançar**, nos dois sistemas.

**API:** a do Contrato (`getPageCount(uri)` e `renderPages(uri, { maxWidth, format: 'jpeg', quality, pages? })`). Só aceita `file://`. Devolve na ordem pedida; `width`/`height` são os do JPEG. Limites: `maxWidth` de 1 a 4096; página desproporcional é reduzida para caber em 16 milhões de pixels (a largura fica menor que `maxWidth`).

**Erros (`err.code`, iguais nos dois; a mensagem não leva caminho):**

| Caso | Código |
|---|---|
| Exige senha para abrir (senha só de dono abre normal) | `ERR_PDF_PASSWORD` |
| Não é PDF, arquivo inexistente ou sem páginas | `ERR_PDF_CORRUPT` |
| Página fora do intervalo (conferido antes de desenhar: nada é gravado) | `ERR_PDF_PAGE` |
| Falha ao desenhar ou gravar, falta de memória, opção inválida | `ERR_PDF_RENDER` (apaga os JPEGs já gravados na chamada) |

**Arquivos:** `<cache>/PdfPages/<uuid>-p<n>.jpg`. Quem chama apaga (CA-26); o módulo não cria cópia do PDF.

**`/Rotate`:** 90 e 270 saem como no leitor (A4 vira 1280x905) nos dois sistemas. CropBox com origem deslocada também sai certa. Fundo branco.

**Tempos (ms, emulador `Pixel_8_API_36` / Simulador iPhone 17):**

| Caso | Android Debug | Android Release (R8) | iOS Debug | iOS Release |
|---|---|---|---|---|
| 3 páginas | 42 | 127 | 18 | 27 |
| 12 páginas | 86 | 299 | 43 | 74 |
| 2 páginas escaneadas (fixture 08) | 53 | 192 | 28 | 47 |

Página A4 em 1280x1811; JPEG 0,8 de texto: 30 a 100 KB; escaneado: ~110 KB (Android) e ~390 KB (iOS) na 1ª página. Aparelho fraco será mais lento.

**Não provocado em teste:** falha no meio do desenho (a limpeza dos JPEGs parciais foi só revisada no código).

**Comandos:** os da seção "Dev build", sem `prebuild`. No iOS, `pod install` é obrigatório depois de trazer o módulo. Os dev builds **Debug** com o `PdfPages` ficaram instalados no Simulador iPhone 17 e no AVD (no emulador, reinstalar a cada boot).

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
