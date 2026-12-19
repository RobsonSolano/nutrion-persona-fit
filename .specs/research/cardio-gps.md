# Pesquisa: "Adicionar cárdio" com lançamento manual e rastreio por GPS

> Pesquisa técnica de como implementar, na aba **Treinos**, o registro de cárdio
> (corrida, caminhada, bike, esteira...) por **lançamento manual** ou por
> **geolocalização em tempo real** com mapa, resumo, imagem compartilhável e
> gravação como treino na categoria cárdio — já pensando nos **Desafios**
> (estilo GymRats) que vão consumir esses registros.
>
> Data da pesquisa: 2026-12-18. Stack alvo: Expo SDK 54 (`expo ~54.0.37`),
> React Native 0.81.5 com New Architecture, expo-router 6, Supabase, React
> Query, zustand. Fontes citadas inline. O que não foi possível confirmar está
> marcado `[não confirmado]`; opinião/inferência está marcada `[recomendação]`.
>
> **Fato verificado no código-fonte** = li o arquivo na branch `sdk-54` do
> repositório `expo/expo` (não só a doc, que hoje redireciona para a versão
> mais nova do SDK).

---

## 0. Resumo executivo

| Pergunta | Resposta curta |
|---|---|
| Dá para rastrear com a tela bloqueada **sem** a permissão "sempre"? | **Sim, nas duas plataformas.** Android: foreground service tipo `location` + permissão "durante o uso". iOS: `UIBackgroundModes: location` + permissão "Ao usar o app", iniciando com o app aberto. Verificado no código do `expo-location` 19.0.8 (seção 2). |
| Precisa da declaração de "localização em segundo plano" do Play Console? | **Não**, se não declararmos `ACCESS_BACKGROUND_LOCATION`. Precisa, sim, da declaração de **foreground service** (com vídeo). |
| Mapa | `react-native-maps` (Apple Maps no iOS sem chave; Google Maps no Android com API key). `expo-maps` está em **alpha** no SDK 54 e exige iOS 17. |
| "RPM estimado" | Para **corrida/caminhada** dá para mostrar **cadência em passos/min** (pedômetro). Para **bike na rua**, RPM **não é estimável com honestidade** sem sensor de cadência — mostrar velocidade (km/h). RPM fica só como campo **manual** (bike ergométrica). |
| Imagem compartilhável | MVP: rota desenhada em **SVG** (já temos `react-native-svg`) num card capturado com `react-native-view-shot`. Versão com mapa de fundo: `MapView.takeSnapshot()` → imagem → card. **Não** usar `captureRef` direto no `MapView` (sai preto no Android). |
| Onde salvar | Linha em `workout_sessions` (mantém sequência, atividade semanal, crons e visão do professor funcionando) + tabela nova `cardio_activities` 1:1 com a sessão, rota como **encoded polyline simplificada** (sem PostGIS). |
| Dá via OTA? | **Não.** Entram 4–6 módulos nativos e permissões novas → build nativo novo e bump de `version` (o `runtimeVersion` segue `appVersion`). |
| Esforço total | ~12–17 dias de dev, em 4 fases. Fase 1 (manual) não precisa de build nativo. |

---

## 1. O que já existe no app (ponto de partida)

- **`src/lib/cardioMetrics.ts`** — lógica pura (testada) de métricas de cárdio
  **prescritas** pelo professor: distância min/max em **metros inteiros**,
  `duration_min` (minutos), `cadence_rpm`; formatação pt-BR (`formatDuracao`,
  "2,5 km", chips), validação com tetos (1.000 km, 300 RPM, 24 h) e helpers
  `horaMinParaMinutos`/`minutosParaHoraMin`. **Reaproveitável** no formulário
  manual e no resumo.
- **Spec `.specs/features/2026-08-25-cardio-metricas/`** — deixou explícito como
  fora de escopo: *"Pace/ritmo calculado"* e *"Registrar execução de cárdio pelo
  aluno com essas métricas (`workout_sessions` guarda a duração da sessão
  inteira — semântica diferente, não confundir)"*. Esta pesquisa é exatamente
  esse próximo passo.
- **Grupo `cardio`** no catálogo (10 exercícios: esteira corrida/caminhada,
  bike ergométrica, bike ao ar livre, elíptico, escada, remo, pular corda,
  natação, HIIT). Modalidades de rotina: `musculacao, calistenia, crossfit,
  corrida, generico`.
- **`workout_sessions`** (`20260422120000_workout_routines.sql`): `user_id`,
  `routine_id` (nullable, `on delete set null`), `routine_name` (snapshot),
  `day`, `duration_min`, `notes`. É a tabela que alimenta **sequência/streak**,
  `useWeeklyActivity`, `cron-streak-*`, `cron-daily-workout-check`,
  `cron-inactivity-reminders`, o painel admin, `chat-ai`, `dataExport` e a
  visão do professor (`sessions_select_coach` via `profiles.coach_id`).
  → **Toda atividade de cárdio precisa gerar uma linha aqui**, senão "não conta
  como treino" em nenhum desses lugares.
- **Treino ativo** (`useActiveWorkoutStore` + `workoutTimer.ts` +
  `services/activeWorkout` + `usePendingWorkout` + `treino-ativo.tsx`):
  cronômetro baseado em timestamps, espelhado no AsyncStorage, notificação
  "em andamento", e no cold start um treino persistido vira **pendente** (não
  timer vivo). **O fluxo de cárdio GPS deve copiar esse modelo** (lógica pura
  testável + store + persistência + tela), com uma diferença: os pontos de GPS
  continuam chegando com o app em segundo plano.
- **`profiles.weight_kg`** existe → dá para estimar calorias.
- **Config nativa hoje** (`app.config.ts`): nenhum módulo de localização,
  mapa, sensores, captura ou compartilhamento. Já tem `react-native-svg
  15.12.1`, `expo-notifications`, `expo-file-system`, `expo-haptics`,
  `expo-build-properties` (R8 ligado no release).

---

## 2. Localização — `expo-location` + `expo-task-manager`

### 2.1 Versões para o SDK 54

Do `bundledNativeModules.json` da branch `sdk-54` (é o que `npx expo install`
escolhe):

| Pacote | Versão |
|---|---|
| `expo-location` | `~19.0.8` |
| `expo-task-manager` | `~14.0.9` |
| `expo-sensors` | `~15.0.8` |
| `expo-sqlite` | `~16.0.10` |
| `expo-sharing` | `~14.0.8` |
| `expo-keep-awake` | `~15.0.8` |
| `expo-media-library` | `~18.2.1` (opcional) |
| `react-native-maps` | `1.20.1` |
| `expo-maps` | `~0.12.10` (alpha) |
| `react-native-view-shot` | `4.0.3` |

Fonte: https://github.com/expo/expo/blob/sdk-54/packages/expo/bundledNativeModules.json

### 2.2 Foreground x background: qual API usar

- `watchPositionAsync` — *"Updates will only occur while the application is in
  the foreground."* Serve para mostrar o ponto azul antes de começar, **não**
  para gravar a corrida (a pessoa bloqueia a tela e o rastreio para).
- `startLocationUpdatesAsync(taskName, options)` + `TaskManager.defineTask` —
  continua recebendo pontos com o app em segundo plano / tela bloqueada. A
  task tem de ser definida **no escopo de módulo** (top-level), importada no
  entry do app. É a API certa para gravar.

Fonte: https://docs.expo.dev/versions/latest/sdk/location/ (seções
"Background location" e "Background location methods"; texto igual na doc da
branch `sdk-54`: https://github.com/expo/expo/blob/sdk-54/docs/pages/versions/v54.0.0/sdk/location.mdx)

### 2.3 O ponto principal: **dá para fazer sem a permissão "sempre"**

A doc genérica diz que *"On Android, you must request both foreground and
background permissions"* e que no iOS *"it must be granted with the Always
option"* — mas isso vale para o modo "background puro". O código nativo do
SDK 54 trata o caso de **atividade iniciada pelo usuário com o app aberto**:

**Android** — `LocationModule.kt` (sdk-54), `startLocationUpdatesAsync`:

```kotlin
// There are two ways of starting this service.
// 1. As a background location service, this requires the background location permission.
// 2. As a user-initiated foreground service with notification, this does NOT require the background location permission.
if (!shouldUseForegroundService && isMissingBackgroundPermissions()) {
  throw LocationBackgroundUnauthorizedException()
}
if (!AppForegroundedSingleton.isForegrounded && options.foregroundService != null) {
  throw ForegroundServiceStartNotAllowedException()
}
```

Ou seja: passando `foregroundService` nas opções, basta a permissão de
primeiro plano — mas **tem de iniciar com o app visível** (regra do Android
14+). O manifesto do `expo-location` já declara o serviço com
`android:foregroundServiceType="location"`.
Fonte: https://github.com/expo/expo/blob/sdk-54/packages/expo-location/android/src/main/java/expo/modules/location/LocationModule.kt
e https://github.com/expo/expo/blob/sdk-54/packages/expo-location/android/src/main/AndroidManifest.xml

Isso bate com a doc oficial do Android: *"The system considers your app to be
using foreground location if [...] Your app is running a foreground service.
[...] Your app retains access when it's placed in the background, such as when
the user presses the Home button on their device or turns their device's
display off."* — https://developer.android.com/develop/sensors-and-location/location/permissions
E com a de tipos de FGS: o tipo `location` exige `ACCESS_COARSE_LOCATION` ou
`ACCESS_FINE_LOCATION`; `ACCESS_BACKGROUND_LOCATION` só é necessário para
**criar** o serviço estando em segundo plano.
— https://developer.android.com/develop/background-work/services/fgs/service-types

**iOS** — `LocationModule.swift` (sdk-54):

```swift
// 2. As a user-initiated foreground service, this does NOT require the background location permission.
// Unfortunately, we cannot distinguish between those cases.
// So we only check foreground permission which needs to be granted in both cases.
try ensureForegroundLocationPermissions(appContext)
...
guard try taskManager.hasBackgroundModeEnabled("location") else { throw ... }
```

E o `EXLocationTaskConsumer.m` liga `allowsBackgroundLocationUpdates = YES`.
Com permissão "Ao usar o app" + `UIBackgroundModes: location`, o iOS mantém
as atualizações depois que o app vai para segundo plano **se elas começaram
com o app em primeiro plano**, mostrando o indicador azul na barra de status.
Fonte: https://github.com/expo/expo/blob/sdk-54/packages/expo-location/ios/LocationModule.swift
e https://github.com/expo/expo/blob/sdk-54/packages/expo-location/ios/TaskConsumers/EXLocationTaskConsumer.m

> ⚠️ **Armadilha do iOS:** no `EXLocationTaskConsumer`, o default de
> `pausesUpdatesAutomatically` é **`true`**. Com isso o iOS pode pausar o GPS
> quando a pessoa para no semáforo — e com permissão "Ao usar" o app em
> segundo plano **não consegue retomar**. Passar sempre
> `pausesUpdatesAutomatically: false` e `showsBackgroundLocationIndicator: true`.

### 2.4 Configuração recomendada `[recomendação]`

`app.config.ts`:

```ts
[
  'expo-location',
  {
    locationWhenInUsePermission:
      'O Persona Fit usa sua localização para desenhar o trajeto e medir distância e ritmo das suas corridas, caminhadas e pedaladas enquanto você registra a atividade.',
    // Nunca pedimos "sempre", mas o binário do expo-location referencia a API
    // de "always" e a Apple pode cobrar a purpose string (ITMS-90683). Texto
    // honesto em pt-BR em vez do default em inglês do plugin.
    locationAlwaysAndWhenInUsePermission:
      'O Persona Fit usa sua localização apenas durante uma atividade que você iniciou, inclusive com a tela bloqueada, para registrar o trajeto.',
    locationAlwaysPermission:
      'O Persona Fit usa sua localização apenas durante uma atividade que você iniciou.',
    isIosBackgroundLocationEnabled: true,       // UIBackgroundModes: location
    isAndroidBackgroundLocationEnabled: false,  // NÃO adiciona ACCESS_BACKGROUND_LOCATION
    isAndroidForegroundServiceEnabled: true,    // FOREGROUND_SERVICE + FOREGROUND_SERVICE_LOCATION
  },
],
```

(Opções conferidas no plugin `withLocation.ts` da sdk-54: se a string não for
passada, o plugin grava o default em inglês *"Allow $(PRODUCT_NAME) to access
your location"*.
https://github.com/expo/expo/blob/sdk-54/packages/expo-location/plugin/src/withLocation.ts)

Chamada ao iniciar:

```ts
await Location.startLocationUpdatesAsync(CARDIO_TASK, {
  accuracy: Location.Accuracy.BestForNavigation,
  timeInterval: 2000,        // Android: alvo de ~1 ponto a cada 2 s
  distanceInterval: 5,       // m — corta jitter parado e economiza bateria
  activityType: Location.ActivityType.Fitness,   // iOS
  pausesUpdatesAutomatically: false,             // iOS — ver armadilha acima
  showsBackgroundLocationIndicator: true,        // iOS
  foregroundService: {                            // Android — obrigatório p/ não pedir "sempre"
    notificationTitle: 'Corrida em andamento',
    notificationBody: 'Registrando seu trajeto. Toque para voltar.',
    notificationColor: '#…',
    killServiceOnDestroy: false,
  },
});
```

Fluxo de permissão: `requestForegroundPermissionsAsync()` **só ao tocar em
"Iniciar com GPS"** (contexto claro), checar `granted` e a precisão
(`android.accuracy === 'fine'`; iOS 14+ "localização precisa" desligada →
avisar que distância vai ficar ruim). **Nunca** chamar
`requestBackgroundPermissionsAsync()`. No Android 13+ a notificação do FGS só
aparece se `POST_NOTIFICATIONS` estiver concedida — o app já pede isso pelo
`expo-notifications`; sem ela o serviço roda, mas a notificação fica oculta.

### 2.5 O que acontece em cada situação

| Situação | Android (FGS + "durante o uso") | iOS ("Ao usar" + background mode) |
|---|---|---|
| Tela bloqueada / app em 2º plano | Continua (notificação fixa) | Continua (indicador azul) |
| Usuário fecha o app pelo multitarefa | Para — e em alguns fabricantes "fechar" = matar processo (https://dontkillmyapp.com) | Para |
| SO mata o app por memória | FGS raramente é morto; OEMs agressivos (Xiaomi, Samsung, Huawei) podem matar | Raro com location ativo |
| Reabrir depois de morto | Não reinicia sozinho; app precisa detectar atividade aberta e oferecer "continuar/salvar" | Idem |
| Iniciar com app em 2º plano | **Proibido** (exceção `ForegroundServiceStartNotAllowedException`) | Não se aplica (só inicia pela UI) |

Doc do Expo: *"Background location will stop if the user terminates the app."*
e *"On Android, the result of removing an app from the recent apps list varies
by device vendor."* — https://github.com/expo/expo/blob/sdk-54/docs/pages/versions/v54.0.0/sdk/location.mdx

### 2.6 Bateria

- GPS de alta precisão contínuo é o maior consumidor: ordem de grandeza
  **5–10 % por hora** num aparelho médio `[não confirmado — referência de
  mercado, não medida]`. Medir na fase 2 em 1 Android médio + 1 iPhone.
- O que ajuda: `distanceInterval: 5`, `timeInterval: 2000` (não 1000), mapa
  **sem** re-render a cada ponto (atualizar polyline a cada 3–5 s ou a cada N
  pontos), desligar o mapa quando a tela de mapa não está visível (aba
  "métricas" sem mapa), não usar `expo-keep-awake` por padrão.
- Apple 2.4.2: *"Apps should not rapidly drain battery, generate excessive
  heat..."* — parar o rastreio **sempre** no Stop/Descartar e ter um teto de
  segurança (ex.: auto-parar após 6 h sem confirmação).

### 2.7 Lojas

**Google Play**
- **Sem `ACCESS_BACKGROUND_LOCATION` → sem a declaração de localização em
  segundo plano** (a exigente, com revisão manual). A política de localização
  restringe background a apps que precisam disso no núcleo:
  https://support.google.com/googleplay/android-developer/answer/9799150
- **Com FGS tipo `location` (alvo Android 14+) → declaração de "Foreground
  service permissions" em Política > Conteúdo do app**: descrever a função,
  impacto se for interrompida, escolher o caso de uso e **link de vídeo**
  mostrando o usuário iniciando o recurso. Casos listados para `location`:
  "User-initiated location sharing" e "Navigation (… ride tracking)".
  https://support.google.com/googleplay/android-developer/answer/13392821
  `[recomendação]` escolher "Navigation / ride tracking" e gravar o vídeo
  Iniciar → bloquear tela → notificação → Parar. Dá para reaproveitar o
  pipeline de vídeos do projeto (memória: `personafit/videos`).
- **Data safety**: passa a coletar "Localização precisa", vinculada ao
  usuário, finalidade "Funcionalidade do app", não compartilhada (a não ser
  que Desafios exponham rota — ver 6.5).
- Fique atento: a partir do alvo Android 17 a Play passa a exigir o *location
  button* para apps cujas funções só precisam de acesso pontual por sessão —
  não é nosso caso (rastreio contínuo), mas vale reler quando subirmos o
  `targetSdk`. https://developer.android.com/develop/sensors-and-location/location/permissions

**App Store**
- 2.5.4: background services só para o propósito pretendido — *"location"* é
  um deles. 5.1.1(ii)/(iii) e 5.1.5: purpose string clara e completa, pedir só
  o necessário, explicar no app. https://developer.apple.com/app-store/review/guidelines/
- Riscos práticos: revisor sem conseguir testar (incluir nas notas de revisão
  "Treinos → Adicionar cárdio → Corrida → Iniciar com GPS"; a conta de revisão
  já existe — memória `apple-developer-conta`), e purpose string genérica.
- Atualizar o rótulo de privacidade (Precise Location, linked to user, App
  Functionality) e a **Política de Privacidade** (`legal_documents.privacidade`)
  — LGPD: trajeto revela endereço de casa/trabalho.

---

## 3. Mapa

### 3.1 Opções

| | `react-native-maps` | `expo-maps` | MapLibre (`@maplibre/maplibre-react-native`) |
|---|---|---|---|
| Versão p/ SDK 54 | `1.20.1` (bundled) | `~0.12.10` | 11.x (sem versão "bundled") |
| Maturidade | Estável, base enorme de uso | **Alpha**: *"will frequently experience breaking changes"* | Estável, mas config mais pesada |
| iOS | Apple Maps sem chave (Google opcional) | Apple Maps, **exige iOS 17+** | Tiles próprios (precisa provedor de estilo/tiles) |
| Android | Google Maps, **precisa API key** | Google Maps, precisa API key | Sem Google; precisa servidor de tiles (MapTiler, Stadia, etc. — pago acima da cota) |
| Polyline em tempo real | `<Polyline coordinates>` | prop `polylines` | `ShapeSource` + `LineLayer` |
| Snapshot nativo | `mapRef.takeSnapshot()` | `[não confirmado]` | `takeSnap()` |
| Config plugin Expo | Sim (`android.config.googleMaps.apiKey` no SDK 54) | Sim | Sim |

Fontes: doc SDK 54 de `expo-maps` (`isAlpha: true`) —
https://github.com/expo/expo/blob/sdk-54/docs/pages/versions/v54.0.0/sdk/maps.mdx ;
doc SDK 54 de `react-native-maps` (chave em `android.config.googleMaps.apiKey`
e `ios.config.googleMapsApiKey`) —
https://github.com/expo/expo/blob/sdk-54/docs/pages/versions/v54.0.0/sdk/map-view.mdx ;
expo-maps iOS 17 — https://docs.expo.dev/versions/latest/sdk/maps/

**Recomendação: `react-native-maps`.** Apple Maps no iOS (zero custo e zero
chave), Google no Android. O app suporta iOS 15.1+ (`withIosPodfileFixes`), o
que já descarta `expo-maps` (iOS 17). MapLibre só se um dia quisermos estilo
de mapa próprio/escuro idêntico nas duas plataformas.

### 3.2 Atenção à New Architecture `[risco]`

- O README da 1.20.1 diz que ela funciona no Fabric **via camada de interop**
  (`unstable_reactLegacyComponentNames`) — https://unpkg.com/react-native-maps@1.20.1/README.md
- Suporte **nativo** a Fabric veio na **1.21.0** (abril/2025: *"Major release
  for react-native-maps – now with Fabric Support!"*, exige RN 0.76+) —
  https://newreleases.io/project/npm/react-native-maps/release/1.21.0
- Hoje `latest` é 1.29.x; a partir da 1.26.1 a lib exige RN ≥ 0.81.1 para
  Fabric — temos 0.81.5, então dá.
- **Spike obrigatório no início da fase 2:** testar 1.20.1 (o que o Expo fixa)
  e, se houver problema de Polyline/takeSnapshot, subir para a 1.2x mais
  recente compatível (`npx expo install` vai avisar que está fora do
  esperado — aceitável, documentar).

### 3.3 Chave do Google Maps (Android)

- O projeto já tem `google-services.json` (Firebase/Google Sign-In) → dá para
  habilitar o **Maps SDK for Android** no mesmo projeto do Google Cloud.
- Restringir a chave por **pacote `br.com.nutrion` + SHA-1** (assinatura da
  Play, upload key do EAS e debug do dev client). Passar por variável de
  ambiente do EAS em `app.config.ts` (`process.env.GOOGLE_MAPS_ANDROID_KEY`),
  nunca no repositório.
- Custo: a doc de cobrança diz que o uso mobile do Maps SDK é ilimitado, e o
  SKU "Mobile Native Dynamic Maps" (mapa sem *map ID*) aparece com preço zero
  em algumas versões da página, mas há versões localizadas conflitantes
  `[não confirmado — conferir a tabela em inglês antes de ligar]`.
  https://developers.google.com/maps/documentation/android-sdk/usage-and-billing
  `[recomendação]` não usar *map ID*/cloud styling (estilo via JSON
  `customMapStyle` resolve o tema escuro) e pôr alerta de orçamento no Cloud.

### 3.4 Desenho em tempo real

- Polyline com os pontos **filtrados** (seção 4), não os brutos.
- Atualizar a polyline com *throttle* (≈ a cada 3 s) e manter no estado uma
  lista já simplificada para a tela (ex.: tolerância 2 m) — polyline com
  milhares de vértices re-renderizada a cada ponto pesa no Android.
- Câmera: seguir o usuário (`followsUserLocation`/`animateCamera`) com botão
  "recentrar"; no resumo, `fitToCoordinates` com padding.
- Tema escuro do app: `userInterfaceStyle="dark"` (iOS) e `customMapStyle`
  (Android).

---

## 4. Cálculo das métricas (lógica pura, testável com vitest)

`[recomendação]` criar `src/lib/cardioGps.ts` (+ `cardioGps.test.ts`) no
padrão de `cardioMetrics.ts`/`workoutTimer.ts`: funções puras que recebem
pontos e `now`, sem I/O. Sem dependência externa — cada algoritmo cabe em
20–60 linhas (alternativas prontas: `@mapbox/polyline` 1.2.1 e `simplify-js`
1.2.4, ambas JS puro).

### 4.1 Filtro de ruído (ordem de aplicação)

1. **Precisão**: descartar `coords.accuracy > 25 m` (configurável; no
   primeiro fix aceitar até 50 m só para centrar o mapa, sem contar distância).
   Aguardar "GPS pronto" (accuracy ≤ 20 m) antes de liberar o "Iniciar" — é o
   que Strava/NRC fazem.
2. **Tempo**: descartar timestamp repetido ou fora de ordem (`dt <= 0`) — o
   Android às vezes entrega lote atrasado.
3. **Velocidade impossível**: `dist/dt` acima do teto da modalidade →
   descartar (caminhada 4 m/s, corrida 8 m/s ≈ 29 km/h, bike 25 m/s ≈ 90 km/h).
   Protege contra "teletransporte" ao sair de túnel/prédio.
4. **Jitter parado**: só somar distância se `d > max(3 m, accuracyMédia/2)`;
   caso contrário o ponto não move o acumulado (evita "andar" 300 m parado no
   semáforo).
5. Opcional fase 3: **Kalman 1D** simples em lat/lng ponderado por accuracy
   para suavizar a linha desenhada (não a distância).

### 4.2 Distância

Haversine (raio 6.371.008,8 m) entre pontos consecutivos aceitos. Para
trechos de corrida a diferença para Vincenty é desprezível. Distância **sempre
calculada no app a partir dos pontos filtrados** — não confiar em
`coords.speed` para somar distância (é útil só para ritmo instantâneo).

### 4.3 Tempo, pausa e auto-pausa

- Reaproveitar o modelo de `workoutTimer.ts`: `accumulatedMs +
  runningSince`. Guardar **tempo total** (`elapsed_s`) e **tempo em
  movimento** (`moving_s`).
- **Pausa manual**: botão Pausar; pontos que chegam pausado são gravados com
  `segment` novo (não ligar a linha entre a pausa e a retomada, não somar
  distância).
- **Auto-pausa** (opcional, liga/desliga nas preferências): velocidade
  suavizada (média móvel de ~10 s) abaixo de 0,6 m/s (caminhada) / 1,0 m/s
  (corrida) / 1,5 m/s (bike) por ≥ 8 s → pausa; acima do limiar por ≥ 3 s →
  retoma. Haptic + aviso na tela.

### 4.4 Ritmo, velocidade e splits

- Ritmo médio = `moving_s / (distance_m/1000)` → "5'32\"/km" (corrida e
  caminhada). Bike mostra **km/h**.
- Ritmo atual = média dos últimos ~30 s / 100 m (ritmo instantâneo de GPS é
  muito ruidoso).
- **Splits por km**: ao cruzar cada múltiplo de 1000 m, interpolar
  linearmente o instante exato do cruzamento entre os dois pontos. Guardar
  `[{ km: 1, duration_s: 331, elevation_delta_m: 4 }, …]`. Opcional: aviso
  sonoro/haptic a cada km.
- Ganho de elevação: `coords.altitude` de GPS é ruidoso (±10–15 m); só somar
  subidas acima de um limiar de histerese (~3 m) `[recomendação]`; marcar
  como "aproximado" na UI.

### 4.5 Simplificação da rota para salvar

- **Ramer–Douglas–Peucker** com tolerância **~3–5 m** (projeção
  equiretangular local para metros antes de simplificar). Corrida de 10 km com
  pontos a cada 5 m (~2.000 pontos) cai tipicamente para algumas centenas
  `[não confirmado — medir]`.
- Serializar com **Google Encoded Polyline** (precisão 1e5 ≈ 1,1 m) → poucos
  KB de texto. Mesmo formato aceito por Google Static Maps e Mapbox Static, se
  algum dia quisermos mapa estático no servidor.
  Spec: https://developers.google.com/maps/documentation/utilities/polylinealgorithm
- Pontos **brutos** não vão para o banco no MVP (ficam só no SQLite local até
  o envio dar certo). Fase 4 opcional: JSON gzip no Storage privado para
  reprocessar.

### 4.6 Calorias (o app ainda não tem cálculo por MET)

`cardioMetrics.ts` não tem nada de calorias. `[recomendação]`:

- **Corrida/caminhada com GPS** — equações metabólicas do ACSM (terreno plano,
  velocidade `v` em m/min):
  - caminhada (v < ~100 m/min): `VO2 = 0,1·v + 3,5` ml/kg/min
  - corrida: `VO2 = 0,2·v + 3,5` ml/kg/min
  - `MET = VO2 / 3,5`; `kcal = MET × peso_kg × horas_em_movimento`.
- **Bike, esteira, elíptico, remo, manual sem distância** — MET fixo por
  modalidade/intensidade do **Compendium of Physical Activities** (versão
  2024: https://pacompendium.com). Ex.: bike lazer ~6,8, bike moderada ~8,0,
  elíptico moderado ~5,0, remo moderado ~7,0 `[conferir códigos exatos no
  Compendium ao implementar]`.
- Peso: `profiles.weight_kg`; sem peso → mostrar "—" e pedir para completar o
  perfil (não inventar 70 kg silenciosamente).
- Mostrar como **"≈ 412 kcal (estimativa)"** e permitir editar no manual —
  coerente com o cuidado que o app já tem com `macros_source`.

---

## 5. Cadência / "RPM estimado"

O dono pediu "RPM estimado". O que dá para entregar com honestidade:

| Modalidade | Métrica honesta | Como |
|---|---|---|
| Corrida / caminhada (GPS) | **Cadência em passos/min (spm)** e total de passos | Pedômetro do aparelho |
| Bike na rua (GPS) | **Velocidade (km/h)**; RPM **não** | RPM de pedal exige sensor de cadência BLE (fora de escopo). Derivar RPM de velocidade exigiria marcha/roda — chute, não estimativa |
| Bike ergométrica / spinning / elíptico | **RPM manual** (o painel do aparelho mostra) | Campo `avg_rpm`, já existe a validação até 300 RPM em `cardioMetrics.ts` |
| Esteira | Distância e tempo manuais (painel da esteira) | Manual; GPS não serve em ambiente fechado |

**`expo-sensors` Pedometer (`~15.0.8`)** — conferido no código sdk-54:
- `watchStepCount(cb)`: passos desde a inscrição; *"Pedometer updates will not
  be delivered while the app is in the background."*
- `getStepCountAsync(start, end)`: **só iOS** (Core Motion guarda histórico) →
  no fim da atividade dá para pegar o **total exato de passos** da janela,
  mesmo com a tela bloqueada o tempo todo.
- Android: usa o sensor de passos do hardware; o manifesto do pacote declara
  `ACTIVITY_RECOGNITION` (permissão de runtime no Android 10+, pedir com
  `Pedometer.requestPermissionsAsync()`); sem histórico por intervalo → só
  conta enquanto o app está em primeiro plano. Alternativa "certa" no Android
  é Health Connect (a própria doc sugere) — fora de escopo.
- iOS: precisa `NSMotionUsageDescription` (plugin `expo-sensors`,
  `motionPermission`).
Fontes: https://github.com/expo/expo/blob/sdk-54/packages/expo-sensors/src/Pedometer.ts ,
https://github.com/expo/expo/blob/sdk-54/packages/expo-sensors/android/src/main/AndroidManifest.xml ,
https://github.com/expo/expo/blob/sdk-54/docs/pages/versions/v54.0.0/sdk/pedometer.mdx

`[recomendação]` cadência é **"bom ter", fase 3**:
- iOS: `getStepCountAsync(início, fim)` → `cadência média = passos / moving_s × 60`.
  Confiável.
- Android: mostrar cadência **ao vivo só com a tela ligada** e, no resumo, só
  se houver cobertura ≥ 80 % do tempo; caso contrário omitir. Não estimar
  passos a partir de distância/altura (seria número inventado).
- Exibir como "Cadência 168 passos/min", nunca "RPM", em corrida.
- Custo: mais uma permissão no Android (Atividade física) e mais um item no
  Data Safety. Se o dono preferir menos atrito, cortar cadência do Android.

---

## 6. Persistência resiliente e schema

### 6.1 Durante a atividade (no aparelho)

- A task do `TaskManager` recebe `{ locations: [...] }` em lotes, num contexto
  JS que pode rodar sem a UI montada. Ela deve **só**: filtrar
  minimamente, **anexar no armazenamento local** e atualizar o store se
  houver UI.
- **`expo-sqlite` (`~16.0.10`) em vez de AsyncStorage** `[recomendação]`:
  AsyncStorage obriga a reescrever o array inteiro a cada lote (O(n²) numa
  corrida de 1 h com ~1.800 pontos) e não é transacional. Com SQLite:
  `cardio_draft(id, type, started_at, state_json)` +
  `cardio_draft_points(draft_id, seq, ts, lat, lng, alt, acc, speed, segment)`.
  Insert em lote dentro de transação. Alternativa sem módulo novo:
  AsyncStorage com uma chave por lote (`cardio:pts:<draftId>:<n>`).
- Estado do cronômetro/pausa no mesmo padrão de `services/activeWorkout`
  (`saveActiveWorkout`) — mas para cárdio GPS a atividade **segue viva** em
  segundo plano (diferente da decisão D5/D8 do treino de musculação, em que
  fechar o app vira "pendente").
- **Cold start**: no boot, se existir `cardio_draft` aberto:
  - `Location.hasStartedLocationUpdatesAsync(CARDIO_TASK)` = true → reabrir a
    tela ativa direto (o rastreio continuou).
  - = false (app foi morto) → modal "Você tem uma corrida não finalizada
    (3,2 km · 18 min)": **Continuar** (reinicia o rastreio; o buraco vira um
    segmento novo), **Finalizar e salvar** ou **Descartar**. Mesmo espírito do
    `usePendingWorkout`.
- **Envio**: só ao tocar "Salvar". Se falhar (sem internet no meio do parque),
  o rascunho fica marcado `pending_upload` e uma fila re-tenta ao voltar a
  rede/abrir o app. Idempotência por `client_id` (uuid gerado no aparelho,
  `unique` no banco) para nunca duplicar.

### 6.2 Schema proposto (Supabase)

```sql
create table public.cardio_activities (
  id               uuid primary key default gen_random_uuid(),
  client_id        uuid not null unique,              -- idempotência do envio offline
  user_id          uuid not null references public.profiles(id) on delete cascade,
  session_id       uuid not null unique
                   references public.workout_sessions(id) on delete cascade,
  activity_type    text not null check (activity_type in (
                     'corrida','caminhada','bike','esteira','bike_ergometrica',
                     'eliptico','remo','natacao','outro')),
  source           text not null check (source in ('manual','gps')),
  started_at       timestamptz not null,
  ended_at         timestamptz,
  day              date not null,                     -- mesmo "dia" da workout_session
  elapsed_s        int  not null check (elapsed_s >= 0),
  moving_s         int  check (moving_s >= 0),
  distance_m       int  check (distance_m between 0 and 1000000),
  avg_speed_mps    numeric(6,3),
  max_speed_mps    numeric(6,3),
  avg_pace_s_km    int,                               -- derivado, guardado p/ ranking/consulta
  elevation_gain_m int,
  calories_kcal    int check (calories_kcal >= 0),
  calories_source  text check (calories_source in ('estimated','user')),
  steps            int,
  avg_cadence_spm  int,
  avg_rpm          int check (avg_rpm between 0 and 300), -- só manual (ergométrica)
  route_polyline   text,                              -- encoded polyline simplificada (null no manual)
  route_bbox       jsonb,                             -- {minLat,minLng,maxLat,maxLng} p/ card/thumbnail
  start_lat        double precision,                  -- p/ futuro "zona de privacidade"
  start_lng        double precision,
  splits           jsonb,                             -- [{km,duration_s,elev_m}]
  gps_quality      jsonb,                             -- {points, discarded, avg_accuracy_m}
  device_platform  text,
  app_version      text,
  notes            text,
  created_at       timestamptz not null default now()
);
create index cardio_activities_user_day_idx on public.cardio_activities (user_id, day desc);
```

**Por que 1:1 com `workout_sessions` e não uma tabela solta:** a sessão
continua sendo "o treino do dia" para sequência, atividade semanal, crons de
push, painel admin e `chat-ai`, sem mexer em nenhum deles. `routine_id` fica
null e `routine_name` vira o snapshot legível ("Corrida · 5,2 km").
`duration_min` da sessão = `round(elapsed_s/60)`.

**Gravação atômica:** RPC `log_cardio_activity(p jsonb)` (`security invoker`,
RLS vale) que insere a `workout_session` e a `cardio_activity` na mesma
transação e devolve as duas; em conflito de `client_id`, devolve a existente
(`on conflict do nothing` + select). Evita sessão órfã se a 2ª insert falhar.

**Por que encoded polyline e não PostGIS:** não há consulta espacial no
horizonte (ninguém vai perguntar "quem correu perto de X"). PostGIS traria
extensão, tipos e tamanho maior por algo que só é desenhado. Se um dia
precisar, uma coluna `geography(LineString)` gerada a partir do polyline
resolve sem migrar dados.

### 6.3 RLS

No padrão das migrations existentes:
- `select/insert/update/delete` do dono: `auth.uid() = user_id`.
- Professor lê do aluno: `user_id in (select id from profiles where coach_id = auth.uid())`
  (igual `sessions_select_coach` em `20260509000000_coach_view_student_logs.sql`).
- Insert também exige que `session_id` seja do próprio usuário (check com
  `exists` em `workout_sessions`), ou fica garantido pela RPC.
- `delete` em cascata pela sessão: apagar o treino no histórico apaga o
  cárdio.

### 6.4 Outros pontos de integração

- `src/services/dataExport.ts` (LGPD) — incluir `cardio_activities`.
- `delete-my-account` — coberto pela cascata de `profiles`, conferir.
- `chat-ai` e prompts de IA — opcional: dar ao coach IA os últimos cárdios
  ("correu 3x essa semana, 14 km").
- Histórico/progresso: card de cárdio com mini-rota (SVG do polyline),
  distância total da semana/mês.
- Treino ativo de musculação x cárdio GPS simultâneos: **decisão do dono**
  (seção 10). Sugestão: não permitir os dois ao mesmo tempo no MVP.
- `metric_type='cardio'` das rotinas prescritas (spec de 2026-08-25): quando o
  aluno executa uma rotina com "Bicicleta (ao ar livre)", poder abrir o
  rastreio a partir dali e ligar a atividade à sessão da rotina — fase 4.

### 6.5 Preparando para os Desafios (estilo GymRats)

- Desafios devem consumir **`workout_sessions`** como "lançamento" (qualquer
  treino conta) e, quando houver, ler as métricas de `cardio_activities`
  (distância, minutos, kcal) para regras de pontuação por distância/tempo.
- `source = 'gps' | 'manual'` + `gps_quality` permitem ao organizador pontuar
  diferente "verificado por GPS" x "lançado à mão" (antifraude simples).
- **Privacidade:** participantes de desafio **não** devem ler
  `route_polyline` (endereço de casa). Expor para o desafio só agregados via
  view/RPC (`challenge_feed`) — sem rota, ou rota com os primeiros/últimos
  ~200 m cortados (zona de privacidade, como o Strava).
- Futuro `challenge_entries(challenge_id, user_id, workout_session_id, points,
  …)` referencia a sessão; nada precisa mudar no schema acima.

---

## 7. Imagem compartilhável (estilo Strava / Nike Run Club)

### 7.1 Opções

| Abordagem | Prós | Contras |
|---|---|---|
| **A. Rota em SVG sem mapa** (`react-native-svg` já instalado) num card com os dados, capturado com `react-native-view-shot` | Sem rede, sem chave, sem custo, 100 % previsível nas duas plataformas, visual "fitness" (o NRC usa muito), não revela ruas | Sem contexto geográfico |
| **B. `MapView.takeSnapshot()`** → `<Image>` de fundo + rota + dados por cima → `captureRef` do card | Mapa de verdade, sem custo extra (usa o SDK nativo) | Precisa do mapa montado (fora da tela/escondido) e esperar os tiles; risco de compatibilidade com Fabric na 1.20.1 (spike); revela o local |
| **C. Mapa estático do servidor** (Google Static Maps / Mapbox Static Images) com `path=enc:<polyline>` | Imagem limpa, gerada também fora do app (ex.: relatório de desafio) | Custo por requisição, chave exposta ou proxy numa edge function, depende de rede `[preços não verificados]` |
| ~~`captureRef` direto no `MapView`~~ | — | **Não funciona no Android**: a tabela de compatibilidade do `react-native-view-shot` marca react-native-maps como não suportado e manda usar o snapshot da própria lib. https://unpkg.com/react-native-view-shot@4.0.3/README.md |

`[recomendação]` **A no MVP de compartilhamento**, com tema da marca
Persona Fit (fundo escuro, rota com gradiente, logo, distância grande, tempo,
ritmo, data). **B como opção "com mapa"** num segundo momento, com toggle
"esconder início/fim". C só se os Desafios precisarem gerar imagem no
servidor.

### 7.2 Captura e compartilhamento

- `react-native-view-shot` `4.0.3`: `captureRef(ref, { format: 'png',
  quality: 1, result: 'tmpfile', width: 1080/PixelRatio.get(), height:
  1920/PixelRatio.get() })` → arte 1080×1920 (Stories) ou 1080×1350 (feed). O
  card pode ser renderizado fora da tela (`position: absolute, left: -9999`,
  `collapsable={false}`). Doc: https://github.com/expo/expo/blob/sdk-54/docs/pages/versions/v54.0.0/sdk/captureRef.mdx
- `expo-sharing` `~14.0.8`: `Sharing.shareAsync(uri, { mimeType: 'image/png',
  dialogTitle: 'Compartilhar atividade' })` → menu nativo (Instagram,
  WhatsApp...). Compartilhamento direto para Stories do Instagram com sticker
  exige SDK/URL scheme específico — fora do MVP.
- Salvar na galeria (`expo-media-library`) é opcional e adiciona permissão de
  fotos — deixar para depois; o menu de compartilhar já tem "Salvar imagem" no
  iOS.

---

## 8. Impacto em build e configuração

- **Não dá via OTA.** Módulos nativos novos: `expo-location`,
  `expo-task-manager`, `react-native-maps`, `react-native-view-shot`,
  `expo-sharing`, `expo-sqlite` (se escolhido), `expo-sensors` (fase 3).
  Com `runtimeVersion: { policy: 'appVersion' }`, o build novo precisa de
  **bump de `version`** — os binários antigos nunca recebem o JS novo, então
  não é preciso "feature flag de módulo ausente", mas a feature só chega a quem
  atualizar pela loja. (O `expo-dev-client` local também precisa ser
  regerado.)
- `app.config.ts`:
  - plugin `expo-location` (seção 2.4);
  - `android.config.googleMaps.apiKey: process.env.GOOGLE_MAPS_ANDROID_KEY`
    (+ secret no EAS para preview e production);
  - plugin `expo-sensors` com `motionPermission` em pt-BR (fase 3);
  - nada de `ACCESS_BACKGROUND_LOCATION`. Conferir no `AndroidManifest.xml`
    gerado (`npx expo prebuild --platform android --clean` numa pasta
    descartável) que nenhuma lib trouxe essa permissão por tabela.
- **TaskManager.defineTask** precisa ser importado no entry antes do
  `expo-router` montar (ex.: `import '@/tasks/cardioLocationTask'` no
  `app/_layout.tsx` ou num `index.js` próprio).
- **R8/minify ligado** (`enableMinifyInReleaseBuilds`): rodar um build de
  release real cedo — libs com reflection (maps) às vezes precisam de regra
  ProGuard. `[não confirmado se react-native-maps 1.20.1 precisa]`
- iOS: purpose strings em pt-BR; `UIBackgroundModes` passa a ter `location`
  (hoje provavelmente só `remote-notification`). Notas de revisão da App Store
  explicando como chegar ao recurso.
- Testes: simulador iOS aceita rota simulada (Features → Location → City
  Run/Freeway Drive) e GPX — ver memória `testar-no-simulador`; emulador
  Android aceita rota por GPX/KML no Extended Controls. Mas **teste de campo
  em aparelho real é obrigatório** (tela bloqueada 30 min, Xiaomi/Samsung).

---

## 9. Fases sugeridas e esforço

Estimativas para 1 dev já familiarizado com o código, incluindo testes
unitários da lógica pura; não incluem espera de revisão das lojas.

### Fase 1 — Cárdio manual (sem build nativo) · ~2–3 dias
- Botão **"Adicionar cárdio"** na aba Treinos → sheet de tipo → formulário:
  data, duração (h/min, reaproveita `horaMinParaMinutos`), distância (km),
  RPM (só ergométrica), calorias estimadas editáveis, notas.
- Migration `cardio_activities` + RPC `log_cardio_activity` + RLS + export.
- `src/lib/cardioCalories.ts` (MET/ACSM) com testes.
- Exibição no histórico (card com distância/tempo/ritmo).
- **Sai por OTA** (só JS + migration). Já entrega valor e já alimenta
  sequência e (no futuro) Desafios.

### Fase 2 — GPS em primeiro plano + tela bloqueada · ~5–7 dias
- Spike de 0,5–1 dia: `react-native-maps` 1.20.1 x New Arch (Polyline,
  câmera, takeSnapshot) e `startLocationUpdatesAsync` com FGS em Android 14+
  e iOS com "Ao usar".
- `src/lib/cardioGps.ts` (filtro, haversine, auto-pausa, splits, RDP,
  encoded polyline) com testes.
- Task de localização + SQLite de rascunho + store zustand + recuperação no
  cold start + fila de envio.
- Tela `app/cardio-ativo.tsx`: "aguardando GPS", mapa, tempo, distância,
  ritmo/velocidade, pausar/retomar/parar (parar com toque longo), resumo com
  mapa e splits, salvar/descartar.
- Config nativa, chave do Maps, **build novo**, declaração de FGS no Play
  Console (vídeo), Data Safety, rótulo de privacidade iOS, política de
  privacidade.

### Fase 3 — Compartilhamento + cadência · ~3–4 dias
- Card SVG 1080×1920/1080×1350, `view-shot` + `expo-sharing`.
- Opção "com mapa" via `takeSnapshot` (se o spike passou) e "esconder
  início/fim".
- Pedômetro: total de passos e cadência média no iOS; cadência ao vivo no
  Android com tela ligada (ou cortar Android).
- Avisos a cada km (haptic/voz opcional com `expo-speech` — mais um módulo).

### Fase 4 — Robustez e integrações · ~2–3 dias
- Guia "seu Android pode matar o app" (link dontkillmyapp / pedir exclusão
  de otimização de bateria só se detectar fabricante agressivo).
- Iniciar rastreio a partir de um exercício de cárdio de rotina prescrita.
- Pontos brutos no Storage (opcional), zona de privacidade configurável.
- Exposição para Desafios (view/RPC sem rota).

**Total: ~12–17 dias.** Caminho crítico: spike de mapa/FGS e aprovação das
lojas (declaração de FGS da Play pode levar alguns dias e pedir novo vídeo).

---

## 10. Riscos e decisões para o dono do produto

### Riscos

1. **Android de fabricante agressivo** (Xiaomi/Redmi, Samsung com economia
   de bateria, Huawei) pode matar o serviço no meio da corrida → trajeto com
   buraco. Mitigação: recuperação no cold start + guia de configuração. É o
   problema nº 1 de qualquer app de corrida.
2. **Declaração de foreground service na Play** — exige vídeo e pode ser
   recusada se a descrição não bater com o vídeo; atrasa o release Android.
3. **`react-native-maps` + New Architecture** na versão fixada pelo Expo
   (1.20.1 via interop). Mitigação: spike primeiro; subir de versão se
   preciso.
4. **Qualidade do GPS** em cidade com prédios / parque com árvores: distância
   pode variar 2–5 % para mais ou para menos em relação a relógio GPS
   `[não confirmado — faixa usual de mercado]`. Comunicar como "medido pelo
   GPS do celular".
5. **Privacidade/LGPD**: rota expõe endereço. Precisa de texto na política,
   rota nunca pública por padrão, e cuidado com Desafios.
6. **Bateria/aquecimento** em atividades longas (> 2 h) — testar e ter teto
   de segurança.
7. **Revisão da Apple** se a purpose string for vaga ou o revisor não achar o
   recurso.
8. Custo do Google Maps no Android — provavelmente zero no uso mobile sem map
   ID, mas `[não confirmado]`; configurar alerta de orçamento.

### Decisões que o dono precisa tomar

1. **Quem pode usar**: todos os planos (free/trial/pro/premium) e alunos?
   Sugestão: manual liberado para todos; GPS também (é diferencial de
   retenção e não tem custo por uso), compartilhamento com marca d'água
   Persona Fit para todos.
2. **Cadência no Android**: aceitar mais uma permissão ("Atividade física")
   ou mostrar cadência só no iOS?
3. **Imagem com mapa real ou só a rota estilizada** no primeiro lançamento?
   (Sugestão: só a rota — mais rápido, sem risco, sem expor endereço.)
4. **Auto-pausa** ligada por padrão? (Strava: desligada; NRC: ligada.)
5. **Cárdio e musculação ao mesmo tempo**: permitir rastrear corrida durante
   um treino de musculação ativo, ou bloquear? (Sugestão: bloquear no MVP.)
6. **Professor**: vê a rota do aluno ou só os números? (Sugestão: vê tudo —
   já vê sessões; mas deixar explícito na política.)
7. **Desafios**: atividade lançada à mão vale o mesmo que GPS? O schema já
   distingue (`source`), a regra fica para a frente de Desafios.
8. **Lista de modalidades**: confirmar a lista de `activity_type` (corrida,
   caminhada, bike, esteira, bike ergométrica, elíptico, remo, natação,
   outro) — trilha/hiking, patins, remo na água entram?

---

## 11. Fontes

- Expo Location (SDK 54, doc na branch): https://github.com/expo/expo/blob/sdk-54/docs/pages/versions/v54.0.0/sdk/location.mdx
- Expo Location (doc atual): https://docs.expo.dev/versions/latest/sdk/location/
- `LocationModule.kt` (sdk-54): https://github.com/expo/expo/blob/sdk-54/packages/expo-location/android/src/main/java/expo/modules/location/LocationModule.kt
- `LocationModule.swift` (sdk-54): https://github.com/expo/expo/blob/sdk-54/packages/expo-location/ios/LocationModule.swift
- `EXLocationTaskConsumer.m` (sdk-54): https://github.com/expo/expo/blob/sdk-54/packages/expo-location/ios/TaskConsumers/EXLocationTaskConsumer.m
- Plugin `withLocation.ts` (sdk-54): https://github.com/expo/expo/blob/sdk-54/packages/expo-location/plugin/src/withLocation.ts
- Versões bundled do SDK 54: https://github.com/expo/expo/blob/sdk-54/packages/expo/bundledNativeModules.json
- Android — permissões de localização: https://developer.android.com/develop/sensors-and-location/location/permissions
- Android — tipos de foreground service: https://developer.android.com/develop/background-work/services/fgs/service-types
- Play — declaração de foreground service: https://support.google.com/googleplay/android-developer/answer/13392821
- Play — política de localização: https://support.google.com/googleplay/android-developer/answer/9799150
- App Store Review Guidelines (2.4.2, 2.5.4, 5.1.1, 5.1.5): https://developer.apple.com/app-store/review/guidelines/
- Expo Maps (SDK 54, alpha): https://github.com/expo/expo/blob/sdk-54/docs/pages/versions/v54.0.0/sdk/maps.mdx
- Expo MapView / react-native-maps (SDK 54): https://github.com/expo/expo/blob/sdk-54/docs/pages/versions/v54.0.0/sdk/map-view.mdx
- react-native-maps 1.20.1 README (Fabric via interop, takeSnapshot): https://unpkg.com/react-native-maps@1.20.1/README.md
- react-native-maps 1.21.0 (Fabric nativo): https://newreleases.io/project/npm/react-native-maps/release/1.21.0
- Maps SDK for Android — cobrança: https://developers.google.com/maps/documentation/android-sdk/usage-and-billing
- Pedometer (SDK 54): https://github.com/expo/expo/blob/sdk-54/docs/pages/versions/v54.0.0/sdk/pedometer.mdx e https://github.com/expo/expo/blob/sdk-54/packages/expo-sensors/src/Pedometer.ts
- react-native-view-shot (Expo SDK 54): https://github.com/expo/expo/blob/sdk-54/docs/pages/versions/v54.0.0/sdk/captureRef.mdx
- react-native-view-shot 4.0.3 README (tabela de compatibilidade): https://unpkg.com/react-native-view-shot@4.0.3/README.md
- Encoded Polyline: https://developers.google.com/maps/documentation/utilities/polylinealgorithm
- Compendium of Physical Activities: https://pacompendium.com
- Don't kill my app: https://dontkillmyapp.com
