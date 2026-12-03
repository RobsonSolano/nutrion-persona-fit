# Bloqueio de acesso por falta de pagamento

**Data:** 2026-12-03 · **Escopo:** Medium · **Branch:** `feature/bloqueio-falta-pagamento`

## Contexto

Professor que paga por fora (Pix) e deixa de pagar precisa perder o acesso, ele e os alunos dele,
sem perder nada: quitando, tudo volta como estava. Caso que motivou: um professor premium
"pago por fora" com 11 alunos, duas mensalidades em atraso (25/10 e 25/11).

A suspensão existente (`profiles.suspended_at`) não serve: é a reconciliação de limite de alunos
do plano e se desfaz sozinha (`sync_coach_student_access`), e não cobre o professor.

## Requisitos

| ID | Requisito |
|---|---|
| BLQ-01 | O bloqueio vive em `access_blocks` (fora de `profiles`, que o próprio usuário edita). Só admin escreve e lê a tabela. |
| BLQ-02 | `my_access_gate()` é a única pergunta do app (layouts e push): `payment` para quem está bloqueado, `coach` para aluno cujo professor está bloqueado, `suspended` para aluno suspenso por limite do plano, `null` para os demais. Bloqueio vence suspensão. A regra de bloqueio vive em `_access_block(uid)` (interna). |
| BLQ-03 | `check_and_sync_my_suspension()` devolve `true` para aluno de professor bloqueado (bloqueia também quem roda JS antigo, sem o OTA). |
| BLQ-04 | `admin_block_access(uid, nota)` e `admin_unblock_access(uid)` só para admin. `admin_access_block(uid)` mostra o estado atual. Bloquear de novo é idempotente. |
| BLQ-05 | Desbloquear não mexe em mais nada: alunos, treinos, histórico e assinatura ficam como estavam. |
| BLQ-06 | No app, o professor bloqueado vê **"Acesso bloqueado por falta de pagamento. Regularize e tente novamente."** e o aluno vê **"Acesso indisponível. Procure seu professor."**. Só há "Tentar novamente" e "Sair". |
| BLQ-07 | Fail-open: erro ou ausência da RPC nunca bloqueia ninguém. Usuário não bloqueado não vê nada novo (nem tela de carregamento extra para professor). |
| BLQ-08 | Painel admin: botão "Bloquear por falta de pagamento" / "Desbloquear" no detalhe do usuário. |

## Critérios de aceite

- QUANDO admin bloqueia um professor ENTÃO `my_access_gate()` do professor = `payment` e de cada aluno = `coach`.
- QUANDO o professor está bloqueado ENTÃO `check_and_sync_my_suspension()` do aluno = `true`, sem gravar `suspended_at`.
- QUANDO admin desbloqueia ENTÃO os dois voltam a `null` e `check_and_sync_my_suspension()` = `false`.
- QUANDO um não-admin chama as RPCs admin ENTÃO erro `forbidden`.
- QUANDO um usuário comum faz `select`/`insert` em `access_blocks` ENTÃO não vê nada / é negado.
- QUANDO a RPC falha no app ENTÃO o app segue normal.

## Fora do escopo

- Bloqueio no servidor de cada tabela/edge function (o bloqueio é de app, como a suspensão).
- Cobrança automática/aviso de vencimento.

## Decisões

- **Gate único no servidor** (`my_access_gate`) em vez de duas checagens no app: uma ida ao servidor por abertura, prioridade num lugar só, e o roteador de push usa a mesma decisão (antes o professor bloqueado furava o gate tocando num push de suporte/log). Saíram `useStudentSuspension` e `checkMySuspension`; `check_and_sync_my_suspension` fica só para o JS antigo.
- `/blocked` e `/suspended` compartilham `AccessGateScreen`.
- Painel: o bloqueio tem RPC própria (`admin_access_block`) em vez de entrar no `admin_user_detail`, para não redefinir aquela função grande numa entrega urgente.
- **OTA:** todo OTA faz o JS instalado mostrar o modal "Atualizar agora" (exceto 1ª execução/dispensado há <24h). Não dá para silenciar para esta publicação; o mínimo é publicar sem `releaseNotes` (modal genérico).
