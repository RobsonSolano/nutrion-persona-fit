import type { ExpoConfig } from 'expo/config';

// Quando rodando em Expo Go (npm run start:go), o Expo injeta EXPO_PUBLIC_PROJECT_EXPO_GO.
// Mais confiável: o argv contém "--go".
const IS_EXPO_GO =
  process.argv.includes('--go') || process.env.EXPO_GO === '1';

const plugins: ExpoConfig['plugins'] = [
  'expo-router',
  'expo-secure-store',
  [
    'expo-image-picker',
    {
      photosPermission:
        'O Persona Fit precisa acessar suas fotos para analisar refeições.',
      cameraPermission:
        'O Persona Fit precisa da câmera para registrar pratos em tempo real.',
    },
  ],
  // R8 no release: o Play Console exige otimização de DEX (ofuscação ≥ 25%)
  // a partir de fev/2027. O .aab de produção leva o mapeamento, então a Play
  // desofusca os crashes sozinha; APKs de preview não — guardar o mapping.txt
  // se precisar ler stack nativo deles. Crash nativo no Sentry fica ofuscado
  // enquanto o plugin dele (abaixo) seguir desligado — JS não é afetado (Hermes).
  [
    'expo-build-properties',
    {
      android: {
        enableMinifyInReleaseBuilds: true,
        enableShrinkResourcesInReleaseBuilds: true,
      },
    },
  ],
  './plugins/withUnlockedScannerOrientation',
  // Podfile do iOS: modular headers do Google Sign-In e alvo mínimo 15.1 (Xcode 27).
  './plugins/withIosPodfileFixes',
  // Push no iOS: entitlement aps-environment de produção (a chave APNs fica na EAS).
  ['expo-notifications', { mode: 'production' }],
  // Cárdio com GPS: só pedimos "durante o uso" (nunca "sempre"). A gravação com a
  // tela bloqueada vem do foreground service (Android, tipo location) e do
  // UIBackgroundModes: location (iOS). As strings de "always" existem só porque a
  // Apple pode cobrá-las na validação do binário (ITMS-90683); o app nunca pede essa permissão.
  [
    'expo-location',
    {
      locationWhenInUsePermission:
        'O Persona Fit usa sua localização para desenhar o trajeto e medir distância e ritmo das suas corridas, caminhadas e pedaladas enquanto você registra a atividade.',
      locationAlwaysAndWhenInUsePermission:
        'O Persona Fit usa sua localização apenas durante uma atividade que você iniciou, inclusive com a tela bloqueada, para registrar o trajeto.',
      locationAlwaysPermission:
        'O Persona Fit usa sua localização apenas durante uma atividade que você iniciou.',
      isIosBackgroundLocationEnabled: true,
      isAndroidBackgroundLocationEnabled: false,
      isAndroidForegroundServiceEnabled: true,
    },
  ],
  // Cadência (passos por minuto) da Fase 3 do cárdio. Negar a permissão de movimento
  // não impede o cárdio: só esconde a cadência.
  [
    'expo-sensors',
    {
      motionPermission:
        'O Persona Fit usa o sensor de movimento do aparelho para contar seus passos e mostrar a cadência (passos por minuto) das suas corridas e caminhadas.',
    },
  ],
  // Sentry plugin desabilitado temporariamente — upload de source maps
  // estava falhando no build EAS (sentry-cli exit 1). SDK do Sentry no JS
  // (src/lib/sentry.ts) continua funcionando e capturando exceptions; só
  // perdemos source map mapping de stack traces nativos. Reativar quando
  // o token tiver escopo correto (project:releases + org:read).
  // [
  //   '@sentry/react-native/expo',
  //   {
  //     organization: 'solanusdev',
  //     project: 'nutrion',
  //   },
  // ],
];

// @react-native-google-signin tem código nativo customizado: só entra
// em builds customizadas (dev build / preview / production), nunca em Expo Go.
if (!IS_EXPO_GO) {
  plugins.push('@react-native-google-signin/google-signin');
}

const config: ExpoConfig = {
  name: 'Persona Fit',
  slug: 'nutrion',
  scheme: 'nutrion',
  // 1.6.0: módulos nativos novos (expo-location, expo-task-manager, react-native-maps,
  // expo-sqlite) = runtime novo. Fase 3 do cárdio: react-native-view-shot,
  // expo-sharing e expo-sensors. view-shot e sharing não têm plugin; o expo-sensors
  // está configurado em `plugins`. O binário 1.5.0 não recebe este JS por OTA.
  version: '1.6.0',
  // Destravado por recomendação do Play Console (telas grandes): app travado
  // em portrait é tratado como não-adaptativo em tablet e foldable. Nada no
  // app declara `resizeableActivity=false` — a trava de orientação era a
  // única coisa restringindo.
  orientation: 'default',
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  newArchEnabled: true,
  splash: {
    image: './assets/splash-icon.png',
    resizeMode: 'contain',
    backgroundColor: '#000000',
  },
  android: {
    package: 'br.com.nutrion',
    versionCode: 1,
    googleServicesFile: './google-services.json',
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      backgroundColor: '#000000',
    },
    edgeToEdgeEnabled: true,
    predictiveBackGestureEnabled: false,
    // Defesa: nenhuma lib pode trazer a localização em segundo plano por tabela.
    blockedPermissions: ['android.permission.ACCESS_BACKGROUND_LOCATION'],
    // "Atividade física" (pedômetro/cadência): pedida em tempo de execução só ao
    // iniciar corrida ou caminhada com GPS.
    permissions: ['android.permission.ACTIVITY_RECOGNITION'],
    // Chave do Google Maps (só Android; o iOS usa Apple Maps). Vem da variável do EAS,
    // restrita por pacote e SHA-1. Sem a variável o build passa e o mapa fica em branco.
    ...(process.env.GOOGLE_MAPS_ANDROID_KEY
      ? { config: { googleMaps: { apiKey: process.env.GOOGLE_MAPS_ANDROID_KEY } } }
      : {}),
  },
  ios: {
    bundleIdentifier: 'br.com.personafit',
    // Só iPhone (decisão sem volta: manual §14.1).
    supportsTablet: false,
    // 1024×1024 sem canal alfa (a Apple recusa transparência).
    icon: './assets/icon-ios.png',
    // Pula o questionário de criptografia do TestFlight.
    config: { usesNonExemptEncryption: false },
    infoPlist: {
      // O <StatusBar> do RN usa a API global; com true o app pode fechar ao abrir.
      UIViewControllerBasedStatusBarAppearance: false,
      CFBundleDevelopmentRegion: 'pt-BR',
      CFBundleLocalizations: ['pt-BR'],
      // Retrato travado só no iOS; vence o `orientation: 'default'` global (Android).
      UISupportedInterfaceOrientations: ['UIInterfaceOrientationPortrait'],
    },
  },
  plugins,
  experiments: {
    typedRoutes: true,
  },
  // OTA updates via EAS Update.
  // runtimeVersion=appVersion: updates só atingem builds da mesma version.
  // Quando subir version (ex: 1.0.0 -> 1.1.0) é porque mudou algo nativo,
  // o APK velho fica preso no último JS compatível dele.
  runtimeVersion: {
    policy: 'appVersion',
  },
  updates: {
    url: 'https://u.expo.dev/6aed6bd3-078e-4424-b7e1-5d4afbd9d624',
    fallbackToCacheTimeout: 0,
  },
  extra: {
    eas: {
      projectId: '6aed6bd3-078e-4424-b7e1-5d4afbd9d624',
    },
    // URL pública da Política de Privacidade (exigida pela Google Play / App Store).
    // Deve casar com legal_documents.privacidade (seed em 20260622020000_legal_docs.sql).
    privacyPolicyUrl: 'https://apppersonafit.vercel.app/legal/privacidade',
    // "O que há de novo" exibido no modal de OTA. ATUALIZAR ANTES DE CADA
    // `eas update` — o texto viaja no manifest daquela publicação. Se ficar
    // desatualizado ou vazio, o modal cai no aviso genérico (sem erro).
    // Viajam no manifest deste update e são exibidas pelo bundle que JÁ está
    // no aparelho. Ou seja: quem estiver num bundle sem a feature de notas
    // (tudo publicado antes de 2026-08-26) vê o modal genérico — as notas
    // aparecem do update seguinte em diante.
    // 2026-12-19: "Gerar novo treino" (spec 2026-12-18-gerar-novo-treino).
    // A migration 20261218120000 e a edge generate-workout já estão em
    // produção (publicadas e testadas em 19/12) — pode publicar o OTA.
    releaseNotes: {
      // Trocar A CADA OTA (vai no manifest e aparece no modal de atualização).
      // Sem novidade real, deixar as três listas vazias: o modal usa o texto genérico.
      novidades: [],
      melhorias: [
        'Cárdio no Android: aviso quando o celular pausa o GPS com a tela bloqueada, com atalho para ajustar a bateria.',
      ],
      ajustes: [
        'Trajeto do cárdio: quando o sinal do GPS cai, a linha não liga mais pontos distantes em reta.',
      ],
    },
  },
};

export default config;
