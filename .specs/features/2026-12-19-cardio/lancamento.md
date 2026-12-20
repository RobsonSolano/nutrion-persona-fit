# Lançamento do Cárdio (versão 1.6.0): textos prontos

## 1. Notas para o revisor da Apple

Onde colar: App Store Connect → Persona Fit → versão 1.6.0 → **Informações para a revisão do app** → campo **Notas**.
O revisor lê em inglês; abaixo está o texto para colar e, depois, a tradução para você conferir.

### Texto para colar (inglês)

```
What's new in 1.6.0: Cardio tracking (walking, running, cycling) with GPS route, plus manual logging.

Location: the app requests "While Using the App" permission only. Location is used exclusively while the
user is actively recording a cardio activity (after tapping "Iniciar cárdio" and choosing GPS), to draw the
route and measure distance, pace and time. Recording continues when the screen is locked during that
activity (UIBackgroundModes: location), and iOS shows the blue location indicator the whole time. Tracking
stops as soon as the user ends the activity. The app never requests "Always" permission and never tracks
location outside an active recording.

Motion & Fitness: used only to show steps per minute (cadence) during running and walking. If denied,
the activity still records normally without cadence.

How to test: sign in with the review account below → "Treino" tab → "Iniciar cárdio" → "Caminhada" →
"GPS" → allow location → walk a few meters (or simulate) → hold the stop button → summary → save.
Manual logging: "Iniciar cárdio" → "Lançar manualmente".

The route is stored as a simplified line linked to the user's account, visible only to the user and, when
the user is a student linked to a coach in the app, to that coach. Share images are generated on the
device and are not uploaded to our servers.
```

Antes de enviar, confira se os dados da **conta de revisão** já estão preenchidos nos campos de login da mesma
tela (ela já existe: `rsolanoodev+revisaoapple@gmail.com`).

### Tradução (para conferência)

> Novidade da 1.6.0: registro de cárdio (caminhada, corrida, bike) com rota por GPS, além do lançamento manual.
>
> Localização: o app pede só a permissão "Durante o uso do app". A localização é usada exclusivamente enquanto a
> pessoa está gravando uma atividade de cárdio (depois de tocar em "Iniciar cárdio" e escolher GPS), para desenhar
> a rota e medir distância, ritmo e tempo. A gravação continua com a tela bloqueada durante essa atividade, e o iOS
> mostra o indicador azul de localização o tempo todo. O rastreio para assim que a pessoa encerra a atividade. O app
> nunca pede a permissão "Sempre" e nunca rastreia fora de uma gravação ativa.
>
> Movimento e preparo físico: usado só para mostrar passos por minuto (cadência) em corrida e caminhada. Se negado,
> a atividade grava normalmente, sem cadência.
>
> Como testar: entre com a conta de revisão → aba "Treino" → "Iniciar cárdio" → "Caminhada" → "GPS" → permitir a
> localização → andar alguns metros → segurar o botão de parar → resumo → salvar.
>
> A rota é guardada como uma linha simplificada ligada à conta, visível só para a própria pessoa e, se ela for aluna
> de um professor no app, para esse professor. As imagens de compartilhar são geradas no aparelho e não sobem para
> nossos servidores.

---

## 2. Política de privacidade (hotsite)

Arquivo: `hotsite/public/legal/privacidade.html`. A política não exige novo aceite no app
(`legal_documents.requires_acceptance = false`), então basta publicar o hotsite. São 6 trechos.

### 2.1. Data no topo (linha ~35)

Trocar as duas datas `21 de julho de 2026` pela data da publicação (ex.: `20 de dezembro de 2026`).

### 2.2. Seção 2.2: incluir o cárdio (linha ~106)

Trocar:

```html
<p>Dados biométricos, de objetivos, de treino, de nutrição, de hidratação, de evolução, e, para Alunos, anamnese clínica e avaliação física.</p>
```

por:

```html
<p>Dados biométricos, de objetivos, de treino (inclusive atividades de cárdio, ver 2.6), de nutrição, de hidratação, de evolução, e, para Alunos, anamnese clínica e avaliação física.</p>
```

### 2.3. Seção 2.5 Permissões: substituir a lista e o parágrafo (linhas ~119 a ~124)

Trocar a lista e o parágrafo que termina em "O aplicativo não acessa sua localização nem sua agenda de contatos." por:

```html
<ul>
  <li><strong>Câmera e galeria de fotos:</strong> para registrar refeições, foto de perfil e, no caso de Profissionais, fotos de avaliação física;</li>
  <li><strong>Notificações:</strong> para lembretes e comunicações do serviço;</li>
  <li><strong>Localização (somente durante o uso):</strong> apenas enquanto você grava uma atividade de cárdio com GPS, para desenhar o trajeto e medir distância, tempo e ritmo. A gravação continua com a tela bloqueada até você encerrar a atividade; no Android, uma notificação fixa indica que ela está em andamento. Não pedimos a permissão de localização "o tempo todo" e não acessamos sua localização fora de uma atividade em gravação;</li>
  <li><strong>Movimento / atividade física (sensor de passos):</strong> para mostrar os passos por minuto (cadência) em corridas e caminhadas. Se você negar, a atividade é registrada normalmente, sem a cadência.</li>
</ul>
<p>Essas permissões são solicitadas no momento do uso e podem ser revogadas nas configurações do seu dispositivo. O aplicativo não acessa sua agenda de contatos.</p>
```

### 2.4. Nova seção 2.6 (logo depois do bloco da 2.5, antes do `</section>`)

```html
<h3>2.6. Atividades de cárdio</h3>
<p>Quando você registra um cárdio (manualmente ou com GPS), guardamos: modalidade, data e hora, duração e tempo em movimento, distância, ritmo ou velocidade, calorias estimadas, passos e cadência (quando disponíveis) e, nas atividades com GPS, o <strong>trajeto percorrido</strong>.</p>
<ul>
  <li>Durante a gravação, os pontos de localização ficam <strong>apenas no seu aparelho</strong>. Ao salvar, o trajeto é simplificado e enviado como uma linha compacta; os pontos brutos e imagens de mapa não são enviados aos nossos servidores.</li>
  <li>O trajeto pode revelar locais que você frequenta. Ele é visível <strong>somente para você</strong> e, se você for Aluno, para o <strong>Profissional vinculado</strong>, enquanto durar o vínculo. Você pode excluir qualquer atividade pelo app.</li>
  <li>As imagens de compartilhamento (com foto ou mapa) são geradas no seu aparelho e enviadas apenas para onde você escolher compartilhar; não as armazenamos.</li>
</ul>
```

### 2.5. Seção 3 Dados sensíveis: lista "Registros de rotina" (linha ~140)

Trocar:

```html
<li><strong>Registros de rotina:</strong> diário alimentar (inclusive fotos de refeições), consumo de água, registros e sessões de treino, e anotações de evolução;</li>
```

por:

```html
<li><strong>Registros de rotina:</strong> diário alimentar (inclusive fotos de refeições), consumo de água, registros e sessões de treino, atividades de cárdio (com trajeto, quando gravadas com GPS) e anotações de evolução;</li>
```

### 2.6. Seção 6 Compartilhamento: nova linha na tabela de operadores (depois da linha "Google / Firebase")

```html
<tr>
  <td>Google (Maps SDK, Android) e Apple (Mapas, iOS)</td>
  <td>Exibir o mapa nas atividades de cárdio</td>
  <td>Região do mapa exibida na tela e dados técnicos do dispositivo; o trajeto salvo não é enviado a eles</td>
</tr>
```

### 2.7. Seção 9 Retenção: acrescentar ao fim da seção

```html
<p>
  As atividades de cárdio, incluindo o trajeto, são mantidas enquanto sua conta estiver ativa ou até você
  excluí-las, e são eliminadas junto com a conta. Atividades interrompidas que ainda não foram salvas ficam
  apenas no seu aparelho até você salvá-las ou descartá-las.
</p>
```
