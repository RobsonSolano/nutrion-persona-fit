# Lançamento da 1.7.0 — importar treino por PDF

Roteiro para o chat principal, com aprovação do dev em cada passo que toca produção. Nada daqui foi executado.

- **Versão:** 1.7.0 (`runtimeVersion = appVersion`, então é um runtime novo).
- **Por que build de loja:** entram dois módulos nativos, `expo-document-picker` e o local `modules/pdf-pages` (`PdfPages`). Sem plugin e sem regra de R8 no `app.config.ts`.
- **Banco:** a Fase B não tem migration (a T24 foi dispensada: o PDF vai em base64).

## Antes de começar

- [ ] T20 e T22 concluídas; `npm test` e `npx tsc --noEmit` limpos; tudo commitado (o EAS monta o build a partir do git, inclusive `modules/pdf-pages`).
- [ ] P-1 (dono): a política de privacidade diz que fichas importadas (imagem ou PDF) são enviadas a um provedor de IA para extração e não são guardadas. Se o texto atual não cobrir, atualizar também o Data Safety (Play) e o rótulo de privacidade (Apple). Precisa estar pronto antes do envio às lojas.
- [ ] P-2 (dono): conferida a política de retenção de dados do Groq para a conta (se guarda entrada ou saída).
- [ ] P-3: conferido o secret `GROQ_VISION_MODEL` em produção.
- [ ] `eas whoami` mostra uma conta com acesso ao projeto na `solanusdev-organization`.

## Passos, na ordem

### 1. Publicar a Edge Function

```sh
supabase functions deploy coach-import-workout-ai
```

A function nova leva o `unpdf` (`npm:unpdf@1.8.1`, carregado só quando chega PDF). Ela atende as duas versões do app: os campos foram só acrescentados.

- [ ] No app 1.6.0 (o das lojas), importar por texto e por foto: o resultado continua igual.
- [ ] Se a 1.6.0 quebrar, publicar de novo a function a partir do commit anterior e parar o lançamento.

O deploy vem antes de qualquer build 1.7.0 chegar a um usuário: sem ele, o botão "Importar PDF" não funciona.

### 2. Build interno (preview) e teste em aparelho real

```sh
eas build --profile preview --platform android
```

- O APK de preview passa pelo R8, como o de produção. Para instalar, pode ser preciso desinstalar o app da Play (assinatura diferente).
- No iPhone, o preview interno exige o aparelho registrado (`eas device:create`). A alternativa é testar pelo TestFlight o build de produção do passo 3, antes de enviar para revisão.
- Conferir que o build aponta para o Supabase certo antes de testar.

Testar em aparelho:

- [ ] PDF com texto: prévia com os treinos e a página de cada um.
- [ ] PDF escaneado: "Convertendo as páginas escaneadas…", depois a prévia.
- [ ] PDF com senha, PDF com mais de 12 páginas e PDF com mais de 10 MB: aviso certo, sem o app fechar.
- [ ] Importação por foto e por texto continuam funcionando.

### 3. Build de produção

```sh
eas build --profile production --platform android
eas build --profile production --platform ios
```

O número do build (`versionCode` e `buildNumber`) sobe sozinho (`autoIncrement`, `appVersionSource: remote`).

### 4. Envio às lojas

```sh
eas submit --profile production --platform android
eas submit --profile production --platform ios
```

- **Android:** o envio entra como rascunho na produção (`releaseStatus: draft`). Lançar a versão no Play Console.
- **iOS:** o envio chega ao App Store Connect. Criar a versão 1.7.0, escolher o build, preencher o "O que há de novo" e enviar para revisão. Informar a conta de revisão (professor) nas notas, se ainda não estiver lá, e dizer onde fica o "Importar PDF".

### 5. Avisar quem está na versão antiga

**Só depois que as duas lojas mostrarem a 1.7.0 disponível.** A linha de `app_config` vale para Android e iOS ao mesmo tempo: se uma loja atrasar, o aviso leva a uma versão que não existe lá.

```sql
update public.app_config set recommended_version = '1.7.0' where id;
```

- [ ] Antes, conferir que `android_store_url` e `ios_store_url` da mesma linha apontam para as lojas certas.
- [ ] Depois, num aparelho com a 1.6.0: aparece o aviso com "Depois" e o botão leva à atualização (pode levar duas aberturas).

`min_version` não muda agora. Só dias depois, se o dono quiser forçar a atualização:

```sql
update public.app_config set min_version = '1.7.0' where id;
```

## Texto "O que há de novo" (lojas)

```text
Novidade para professores: agora dá para importar a ficha do aluno em PDF.

• Escolha o PDF no aparelho e revise os treinos antes de salvar.
• Fichas escaneadas também são aceitas.
• Limite de 10 MB e 12 páginas por arquivo.

Fotos e texto continuam funcionando como antes.
```

## OTA depois da troca de versão

- OTA publicado com `version: '1.7.0'` **não chega à 1.6.0**.
- Se a 1.6.0 precisar de correção, o OTA sai de um commit anterior à troca de versão (com `version: '1.6.0'`), por exemplo a ponta de `main` ou `develop` antes do merge desta branch, numa branch de correção. Conferir com `grep "version:" app.config.ts` antes de `npm run update:production`.
- Trocar `releaseNotes` no `app.config.ts` a cada OTA, e testar no canal preview antes. As notas atuais são as da 1.7.0.
