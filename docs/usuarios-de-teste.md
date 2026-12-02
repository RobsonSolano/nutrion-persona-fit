# Usuários de teste

Contas fixas para testar o app, tirar prints e validar fluxos. Existem no Supabase
do projeto (`lqmxsp…`), que é o mesmo banco usado pelo app publicado. Por isso:
nunca use essas contas para nada além de teste e nunca troque a senha delas.

**Senha de todas:** `123456789`

| Perfil | E-mail | Papel (`profiles.role`) | Observação |
|---|---|---|---|
| Professor | `coach@nutrion.test` | `professor` | Nome "Rafael Lima". Tem linha em `coaches` (CREF 045821-G/SP); único aluno: `aluno1@` |
| Aluno | `aluno1@nutrion.test` | `aluno` | Nome "Lucas Andrade". Vinculado ao `coach@`; histórico completo (ver abaixo) |
| Usuário comum | `comum@nutrion.test` | `comum` | Sem professor; tem 1 rotina |

Todas já passaram do onboarding (`onboarding_completed_at` preenchido), então o
login cai direto nas abas. Os nomes são realistas de propósito (30/11/2026): as
telas dessas contas viram prints de divulgação e anúncio.

Contas das lojas, **não apagar**: `rsolanoodev+revisaoapple@gmail.com` (revisão da
Apple) e `rsolanoodev+review@gmail.com` (revisão da Google Play).

Em 01/12/2026 as contas de teste antigas (`aluno2` a `aluno5`, `novo@`, alunos
avulsos do `coach@`, `johndoe@example.com`, contas de vídeo e os robôs
`@cloudtestlabaccounts.com` da Play) foram excluídas. Para testar o onboarding de
novo, crie uma conta `@nutrion.test` na hora e apague depois.

## Como recriar ou reparar

```bash
npm run seed:test-users
```

O script (`scripts/seed-test-users.mjs`) é idempotente: se a conta existe, ele
redefine a senha, o papel e o vínculo com o professor. Ele **não** cria histórico
(refeições, água, treinos feitos), só as contas. Atenção: ele também recria o
`aluno2@` e volta os nomes para "Aluno Um" e "Coach Teste"; depois de rodar,
apague o `aluno2@` e ajuste os nomes se for tirar prints.

## Histórico do aluno (para prints e demos)

```bash
npm run seed:aluno-historico
```

O script (`scripts/seed-historico-aluno.mjs`) apaga e recria o histórico do
`aluno1@`: perfil físico, 4 rotinas (Treino A a D), 21 dias de refeições e
água, treinos com progressão de carga, anotações de evolução e 2 avaliações
físicas feitas pelo `coach@`. As datas são relativas a hoje, então rode de
novo antes de tirar prints para o painel mostrar o dia atual. Ele recusa
qualquer e-mail que não seja `@nutrion.test`.

## Usuário avulso com histórico

Para um usuário com histórico completo de refeições, água e treinos, existe o
`npm run seed:user` (`scripts/seed-user.mjs`), que cria o Gabriel Silva
(`gabriel.silva@gmail.com`, mesma senha).
