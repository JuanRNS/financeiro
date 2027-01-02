# Projeção de caixa

## Auditoria da base

A linha de base foi a `main` em `16b024e`. A API NestJS usa Prisma e PostgreSQL. A web Next.js consome os contratos TypeScript do pacote `shared`. O painel também alimenta o bot e a consulta mensal do MCP, que continua de leitura.

| Área | Comportamento da base | Estrutura aproveitada |
| --- | --- | --- |
| Painel | O saldo projetado era o resultado mensal de lançamentos por competência. Valores pagos e previstos entravam na mesma fórmula. | Serviço central, categorias, competência e contrato do painel |
| Pluggy | A coleta identifica contas BRL, grava movimentos realizados, coloca casos incertos em revisão e guarda o último saldo disponível por conta. | Conexões, conta local, importação idempotente e trilha de conciliação |
| Saldos | A conta guardava apenas o valor mais recente. O saldo inicial inferido na criação da conta dependia da janela do extrato. | Última observação disponível por conta |
| Recorrências | Cada série gera ocorrências no mês atual e no seguinte. O job confirmava gastos à vista pelo calendário. Receitas aguardavam confirmação, sem valor ou data de recebimento separados. | Série, calendário, ocorrências, frequência, vigência e cancelamento |
| Cartões | Compras compõem a fatura. O pagamento integral era uma transferência. O provedor podia mostrar pagamento parcial ou uma fatura sem compras detalhadas. | Ciclo, fatura, parcelas, estornos, pagamentos e evidências do provedor |
| Transferências | A conciliação pode reunir as duas pernas em um só lançamento. O caixa consolidado não trata o par como receita e gasto. | Identificadores externos, evidência de vínculo e revisão manual |

A documentação da Pluggy distingue o saldo disponível da conta, o saldo contábil com bloqueios e o limite contratado de cheque especial. Também distingue as transações liquidadas das pendentes. As datas da fonte permanecem disponíveis para auditoria. [Contas](https://v2.docs.pluggy.ai/en/docs/products/accounts) · [Transações](https://v2.docs.pluggy.ai/en/docs/products/transactions)

## Contrato e cálculo

`GET /api/dashboard?mes=AAAA-MM` retorna os totais por competência que sustentam categorias, parcelas e recorrências. `caixa` contém saldos, fluxo realizado, pendências e limitações. `saldoProjetadoCentavos` passa a apontar para `caixa.saldoFinalCentavos` e pode ser nulo. O cálculo roda na API, dentro da leitura consistente que alimenta o dashboard.

- Atual. Parte da disponibilidade bancária e considera apenas o valor em aberto a receber e a pagar. Obrigações vencidas entram uma vez, no mês atual.
- Futuro. O saldo final do mês anterior inicia o mês seguinte, inclusive com valor negativo e na virada de ano.
- Histórico. Os valores realizados seguem a data de caixa e os saldos históricos dependem de evidência suficiente. O painel indica lacunas.
- Ocorrência. Uma baixa de receita ou despesa tem data e valor próprios. O vínculo a um lançamento bancário preserva a movimentação original e evita contar a baixa e o crédito ou débito como duas movimentações.
- Cartão. O vencimento da fatura determina o mês do compromisso de caixa. Faturas de meses encerrados permanecem nas consultas do período e de faturas, fora da projeção de caixa dos meses seguintes. A tela distingue o pagamento informado na fatura da quitação por conciliação entre débito bancário e crédito do cartão. Uma baixa apenas local conserva sua identificação. Compras e estornos entram no valor líquido da fatura. O dinheiro que sai para pagá-la aparece na data da liquidação.
- Transferência própria. O par vinculado não gera receita nem despesa. Contas com referências de sincronização diferentes podem exigir revisão de cobertura para consolidar o saldo.

A migração `20261226000000_caixa_continuo` acrescenta observações de saldo e evidências de liquidação. O estado anterior permanece disponível e confirmações antigas sem evidência identificável aparecem para revisão. O saldo histórico exige uma observação na virada ou observações anterior e posterior cujo saldo reconcile com o extrato. Desativar uma conta conserva o histórico. Ocultar uma conta a exclui dos totais conforme a configuração do Financeiro.

O consolidado atual fica indisponível se faltar saldo elegível, se a última observação for anterior ao dia anterior ou se o extrato não sustentar alinhar as contas a uma referência comum. O painel mostra as observações individuais. Uma baixa manual na mesma data da amostra fica em revisão quando foi registrada depois da amostra e a ordem temporal é incerta. O caixa mostra a baixa realizada e aguarda confirmação para restabelecer a projeção.

O histórico anterior à coleta de evidências pode ficar incompleto. Valores antigos marcados pelo calendário podem ser revisados nos lançamentos. Um ciclo de recorrência inteiramente ausente em mês já encerrado não é recriado com o valor atual da série. A competência de uma entrada ambígua é definida pelo usuário ao vincular o movimento.

## Exemplo de transporte

| Indicador | Novembro | Dezembro | Janeiro |
| --- | ---: | ---: | ---: |
| Saldo inicial | R$ 0 | R$ 5.000 | R$ 2.000 |
| Receitas | R$ 5.000 | R$ 7.000 | R$ 7.000 |
| Despesas | R$ 0 | R$ 10.000 | R$ 6.000 |
| Saldo final | R$ 5.000 | R$ 2.000 | R$ 3.000 |

No painel anterior, os resultados mensais de dezembro e janeiro seriam, respectivamente, −R$ 3.000 e R$ 1.000. O crédito de novembro permanece no extrato de novembro. Seu saldo remanescente financia dezembro.

## Validação local

Use uma instância PostgreSQL descartável e informe `DATABASE_URL` em `.env`. O helper de testes aplica as migrações em `financeiro_test` e recusa a limpeza de outro banco.

```sh
bun install --frozen-lockfile
bun run --cwd apps/api db:generate
bun run typecheck
bun test
```

Confira o painel em um mês encerrado, no mês atual e em um mês futuro. Use dados sintéticos com crédito no fim do mês, baixa parcial, fatura sem compras importadas, pagamento agendado e saldo bancário indisponível. Confira os mesmos valores em `consultar_resumo_mensal` e alterne os temas em uma janela móvel.


## Revisão independente

A revisão apontou duas situações que alteravam valores. Uma baixa manual podia cair entre o saldo observado e a consulta, e desativar uma conta podia retirar seu histórico do consolidado retroativamente. Ambas têm testes de regressão. A revisão também conferiu os cortes de transferências, a ausência de saldo, os pagamentos parciais e as receitas antecipadas.

O código está na branch `feat/projecao-financeira`. A migração foi validada em PostgreSQL descartável. O navegador foi exercitado com dados sintéticos em 320 px e 1280 px, com temas claro e escuro e privacidade financeira.
