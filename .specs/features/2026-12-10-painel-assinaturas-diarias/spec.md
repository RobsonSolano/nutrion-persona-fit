# Painel — topo em 2 cards + gráfico de assinaturas por dia

Escopo: Medium. Repos: `app` (migration) e `painel` (UI). Data: 2026-12-10.

## Contexto

O dashboard tinha 6 cards no topo (Total, Pagantes, Parcerias, Trials, Receita, Inadimplentes).
O pedido é enxugar para 2 cards e ganhar um gráfico em linha de assinaturas por dia, com o
filtro de período (padrão últimos 30 dias; "Personalizado" já permite data início e fim).

O banco não guarda histórico de plano: `subscriptions` tem só o estado atual de cada pessoa.

## Decisões (dev, 2026-12-10)

- **Histórico por foto diária**: tabela nova com a situação de plano de cada pessoa no dia,
  gravada por pg_cron às 23:55 (SP).
- **Passado estimado (revisto no mesmo dia)**: os dias antes de 2026-12-10 são preenchidos com uma
  estimativa a partir do estado atual. Assinatura de loja conta desde a criação da conta
  ("a pessoa criou conta e assinou"). O gráfico avisa "estimado antes de 10/12".
- **Separação do card de usuários**: assinantes · trial · parceria (o resto, grátis, fica implícito).
- **Inadimplentes**: vira linha dentro do card de receita.

## Requisitos

- **SUBS-01** Card "Total de usuários": total + cadastros no período e, abaixo de um separador,
  `X assinantes · Y trial · Z parceria` (mesmos números de `plans.paying`, `by_kind.trial`, `by_kind.partner`).
- **SUBS-02** Card "Receita estimada/mês": valor, origem (Play + por fora) e, abaixo de um separador,
  inadimplentes (quantidade e valor mensal em aberto).
- **SUBS-03** Tabela `admin_plan_snapshots` (dia × pessoa: tier, plan_kind, paga sem bloqueio, conta de teste)
  e função `admin_take_plan_snapshot(dia)` idempotente (refazer o dia substitui a foto).
- **SUBS-04** pg_cron diário 23:55 SP chamando a foto; migration tira a foto de hoje.
- **SUBS-05** `admin_subscription_series(from, to, tier, include_test)`: um item por dia do período com
  `paying`, `trial`, `partner`, só com fotos de dias anteriores a hoje; dias sem foto saem `null`.
  Respeita filtro de plano e contas de teste. Só admin. O ponto de hoje o painel monta com
  `admin_metrics` (`withToday`), pra bater com os cards sem recalcular o entitlement de todo mundo.
  De quebra, `_admin_users_base.paying` deixa de sair `null` (vira `false`).
- **SUBS-07** Migration de passado estimado (`20261210130000`): loja desde a criação da conta; pago por fora
  desde `external_since` até o bloqueio; parceria e trial desde `updated_at` até `period_end`/`trial_end`;
  quem não tem plano entra como free. Não sobrescreve foto real.
- **SUBS-06** Gráfico em linha "Assinaturas" (Assinantes, Trial, Parceria) logo abaixo dos cards, usando o
  filtro global. Dias sem foto ficam em branco e o cabeçalho diz desde quando há registro.

## Critérios de aceite

- QUANDO a pessoa é pagante bloqueada por falta de pagamento ENTÃO a foto grava `paying = false`.
- QUANDO a foto do mesmo dia roda duas vezes ENTÃO fica uma linha por pessoa.
- QUANDO `include_test = false` ENTÃO contas de teste ficam fora da série.
- QUANDO o período inclui dias sem foto ENTÃO esses dias vêm com `null`.
- QUANDO o período inclui hoje ENTÃO a série do banco traz hoje `null` e o painel preenche com os números dos cards.
- QUANDO a foto de hoje é tirada ENTÃO os totais dela batem com `admin_metrics` (paridade da regra "bloqueado não paga").
- QUANDO quem chama não é admin ENTÃO `forbidden`.
