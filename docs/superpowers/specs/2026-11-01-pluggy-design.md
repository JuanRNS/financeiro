# Integração com a Pluggy — design

Data: 2026-11-01. Adianta a Fase 3 de `docs/financeiro.md`; a Fase 2 fica para depois.

Decisões marcadas com **(dono)** vieram do dono do projeto. As marcadas com **(minha)** foram tomadas por quem escreveu este documento e estão abertas a correção.

## Por que

Lançar gasto à mão é o trabalho que o dono quer eliminar. Os gastos dos bancos devem entrar sozinhos no sistema. O bot e a web continuam para o que o banco não mostra.

## Objetivos

- Puxar sozinho os lançamentos de Bradesco, Banco do Brasil e Mercado Pago de uma pessoa **(dono)**.
- O lançamento entra direto, sem revisão **(dono)**.
- Em caso de possível repetição, o bot pergunta com botões; é a única interrupção aceita **(dono)**.
- Zerar os dados e reconstruir a partir de 2026-10-01 **(dono)**.
- O dono nunca fica sem saber que a importação parou.

## Fora do escopo

- Segunda pessoa e Banco Pan: seguem à mão ou pelo bot **(dono)**. O desenho não pode impedir que entrem depois, mas nada é construído para isso agora.
- Credenciais criptografadas por usuário, login e permissões: ficam para a Fase 4 **(minha)**. Com uma pessoa só, as credenciais ficam no `.env`, como os outros segredos.
- Tela de bancos conectados, sincronização pela web e regras de categorização editáveis **(minha)**.
- Plano pago da Pluggy e Pluggy Connect.

## O que seria um fracasso

- Um gasto contado duas vezes sem ninguém notar.
- A importação parar em silêncio, com o painel parecendo normal.
- Perder dados no reset sem backup.

## Fatos da Pluggy que limitam o desenho

Fonte: [uso pessoal](https://docs.pluggy.ai/en/docs/guides/meu-pluggy-personal-use.md), [itens](https://docs.pluggy.ai/en/docs/connections/item), [transações](https://docs.pluggy.ai/en/docs/products/transactions), [parcelas](https://docs.pluggy.ai/en/docs/products/credit-card-installments).

- Meu Pluggy é gratuito para uso pessoal, com até 5 conexões. Cada banco é autorizado separadamente, e aqui são 3.
- Os itens atualizam a cada 24h e não aceitam atualização pela API. `GET /v2/items` não existe nesse modo, então os ids precisam ser guardados.
- A autorização dura 1 ano e só é renovada à mão. Depois disso, a leitura volta vazia. O vencimento está em `consentExpiresAt` de `GET /items/{id}`.
- `POST /auth` devolve uma chave válida por 2h. Limite: 360 requisições por minuto, por IP.
- Transações: `id`, `date`, `description`, `amount`, `status` (`PENDING`/`POSTED`), `type`, `operationType`, `creditCardMetadata` (`installmentNumber`, `totalInstallments`, `billId`).
- No cartão, valor positivo é compra e negativo é crédito. `totalAmount` não vem por Open Finance. `date` pode ser a data da compra ou a de lançamento, conforme o banco.
- `category` e `merchant` são documentados como dependentes do plano Pro. É preciso verificar o que chega no Meu Pluggy.

## Configuração

O dono faz a parte que exige identidade: conecta os bancos em meu.pluggy.ai, adiciona o conector MeuPluggy no painel da Pluggy e copia Client ID, Client Secret e item ids. Um guia no README descreve os passos.

- `.env`: `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`, `PLUGGY_ITEM_IDS` (separados por vírgula, como os chats do Telegram) e `PLUGGY_CHAT_ID` (o chat que recebe perguntas e avisos). Variável vazia desliga a integração com um aviso no log, como o token do Telegram.
- O vínculo entre conta da Pluggy e conta local fica em uma tabela nova, preenchida por um comando que lista as contas de cada item (nome e últimos dígitos) e grava a associação escolhida pelo dono. Conta sem vínculo é ignorada, e o aviso diz qual é. **(minha)**

## Sincronização

- Roda uma vez por dia e também ao subir a API, se a última execução bem-sucedida tiver mais de 24h, porque a máquina pode ter ficado desligada. Fica no `AgendaModule`, em um horário próprio. Uma falha não derruba a API. **(minha)**
- Usa `fetch`, sem SDK, como o interpretador do Gemini. **(minha)**
- Janela: da última sincronização bem-sucedida menos 7 dias, para pegar lançamentos atrasados. A primeira começa em 2026-10-01. **(minha)**
- Importa só `POSTED`. `PENDING` entra quando confirmar, porque pode mudar antes disso. Moeda da conta: `amountInAccountCurrency` quando existir. **(minha)**
- Não importar duas vezes: `external_id` passa a ser único. Um lançamento importado e depois cancelado pelo dono continua cancelado, sem voltar na sincronização seguinte.
- Lançamento já importado não tem seus dados reescritos pelo que vier do banco depois. A única exceção é a conversão em transferência ou pagamento, descrita abaixo.
- Toda linha lida do banco é registrada em uma tabela própria (id da Pluggy único → lançamento local, ou nenhum), mesmo quando não gera lançamento. É essa tabela que impede a reimportação, e não só o `external_id`, porque uma transferência consome duas linhas do banco. **(minha)**
- Duas passagens **(minha)**: primeiro cada conta é importada em sua própria transação de banco; depois, uma passagem cruza as contas para formar pares. Como os itens atualizam em horários diferentes, a saída pode chegar um dia antes da entrada. Nesse caso, o gasto já importado é convertido em transferência quando a outra ponta chegar, dentro do limite de 3 dias entre as datas das duas linhas.
- A integração só importa depois de ativada pelo script de reset. Antes disso, o comando de vínculo faz leituras reais sem gravar lançamentos. **(minha)**

## Como cada lançamento é classificado

| O que chega | Vira |
| --- | --- |
| Compra no cartão à vista | gasto, na fatura calculada pelo fechamento do cartão (`faturaDaCompra`) |
| Compra no cartão `k/n` | parcela (ver abaixo) |
| Saída da conta corrente | gasto |
| Entrada na conta corrente | receita `confirmada` **(minha)** |
| Crédito no cartão com `operationType` de pagamento | pagamento de fatura (ver abaixo) |
| Outro crédito no cartão (estorno, cashback) | gasto de valor negativo, para reduzir a fatura e o painel **(minha)** |
| Saída e entrada de mesmo valor entre contas vinculadas, em até 3 dias | uma `transferencia` |

**Categoria.** A importação não pergunta **(dono)**. Ordem **(minha)**: a mesma categoria que o dono já deu a uma descrição igual; depois a `category` da Pluggy, mapeada para as categorias locais, se chegar nesse plano; depois o provedor de IA já configurado, recebendo só a descrição; por fim "Outros". Falha da IA nunca impede a importação. O dono corrige pela web.

**Data confiável.** A primeira tarefa do plano é ler dados reais dos 3 bancos, sem gravar lançamentos, e registrar para cada um se `date` é a da compra ou a do lançamento, como as parcelas chegam e se `billId` e `category` vêm preenchidos. A regra de fatura por banco e a janela de leitura dos cartões saem dessa leitura. Enquanto ela não existir, o padrão é `faturaDaCompra(date)` e ler os cartões desde 2026-10-01, sempre: a tabela de importadas elimina a repetição. **(minha)**

**Parcelas.** Na primeira vez que uma compra `k/n` aparece, o importador cria um `InstallmentPurchase` com total = valor × `n`, marca `k − 1` como já pagas e gera as futuras como `prevista`, para o painel mostrar os compromissos. Parcelas seguintes (mesma conta, mesmo `n`, mesmo valor, descrição equivalente, número seguinte) assumem a linha já gerada, em qualquer status não cancelado, e recebem o `external_id`. Sem um parcelamento compatível, cria-se um novo. A diferença de centavos da primeira parcela aparece como pequena divergência e é aceita. **(minha)**

**Fatura paga.** O crédito no cartão aponta para a fatura mais antiga não paga daquele cartão com vencimento próximo à data do crédito; o valor não serve para achar a fatura, porque a primeira é incompleta por construção. **(minha)**

- Crédito maior ou igual ao total calculado: a fatura vira `paga`.
- Crédito menor (pagamento parcial ou mínimo): a fatura fica como está, o crédito reduz o total como um estorno e o log registra.
- Nenhuma fatura candidata (pagamento de um ciclo anterior a outubro): só registra a linha na tabela de importadas, sem lançamento, e a saída na conta corrente vira transferência para o cartão.
- A transferência usa o valor do banco, não o total calculado. Ela sai da saída de mesmo valor na conta corrente vinculada, se houver; a saída convertida é a exceção à regra de não reescrever.
- Sem essa saída, a fatura segue a regra acima e nenhuma transferência é criada.

A saída para pagar uma fatura do Banco Pan, que não está conectado, vira gasto comum e pode ser cancelada pelo dono.

**Importação em fatura paga.** Os serviços atuais recusam lançamentos em fatura paga (409), mas o banco é a fonte da verdade: o importador grava mesmo assim, diretamente, sem mudar o status da fatura. **(minha)**

## Saldo das contas

Os saldos só fecham se o saldo inicial for coerente, pois o histórico começa em outubro. Depois da primeira sincronização, para cada conta corrente vinculada: `saldoInicial = saldo atual da Pluggy − soma do que foi importado`. Só nessa primeira vez. **(minha)**

## Repetição e conciliação

Vale para qualquer linha não cancelada e sem `external_id` (lançamento manual, parcela ou recorrência) que coincida com o que chega do banco. O status não entra no filtro, porque o job diário já confirma recorrências no dia e parcelas no fechamento da fatura, antes de o banco informar. O job diário continua como está. **(minha)** Usa a pontuação de `docs/financeiro.md`: mesma conta (obrigatório), valor igual 50, data em até 3 dias 30 (decrescente), descrição parecida 20.

- Pontuação ≥ 85 e um único candidato: junta sozinho. A linha existente fica e recebe o `external_id`.
- Pontuação entre 50 e 84, ou vários candidatos: o lançamento do banco entra normalmente **(dono)** e o bot pergunta em `PLUGGY_CHAT_ID`, com botões "É o mesmo" e "São diferentes". **(minha)**
- "É o mesmo" cancela a linha manual e mantém a do banco; se a linha for de parcela ou recorrência, o `external_id` passa para ela e a importada é apagada. "São diferentes" fica gravado em `reconciliation_matches` para não perguntar de novo.
- Sem resposta, os dois lançamentos continuam contando. Essa contagem é o risco aceito, e o bot pode reapresentar perguntas pendentes com um comando `/pendencias`. **(minha)**
- Sem candidato: lançamento novo, sem pergunta.

Só compara com linhas de até 7 dias antes da data do lançamento. **(minha)**

## Avisos pelo bot

Em `PLUGGY_CHAT_ID`, no máximo uma vez por dia por motivo:

- autorização vencendo em 30, 7 e 1 dias, e já vencida ou item em erro;
- sincronização falhando há mais de 48h;
- conta da Pluggy sem vínculo.

Um resumo diário de sucesso **não** é enviado, porque o dono pediu para não precisar fazer nada. **(minha)**

## Reset e virada

Script único, documentado no README, executado à mão depois de uma leitura real da Pluggy ter dado certo **(dono aprovou o recorte)**:

1. Roda o backup e confere que o arquivo existe e não está vazio.
2. Apaga em transação: lançamentos, faturas, parcelamentos, recorrências e `bot_messages`, além de qualquer estado da Pluggy (importadas, conciliações e sincronização), para a primeira leitura partir de 2026-10-01 e recalcular os saldos.
3. Mantém usuário, contas, cartões (fechamento e vencimento), categorias e o vínculo de contas. Chats ficam no `.env`.
4. Recusa rodar se o vínculo de contas estiver vazio ou sem a confirmação explícita por argumento.
5. Ativa a integração e dispara a primeira sincronização.

As contas que ficam fora da Pluggy (Banco Pan e Dinheiro) não têm lançamentos nem saldo inicial em 2026-11-01, então o reset não muda nada nelas. O script recusa rodar se isso tiver mudado. **(minha)**

O dono recadastra as recorrências depois **(dono)**. Limite conhecido: compras feitas antes de 01/10 que caem numa fatura de outubro não entram, exceto parcelas com cobrança dentro do período, então a primeira fatura pode ser menor que a real.

## Testes

- Testes automáticos com respostas falsas da Pluggy: sinal por tipo de conta, `POSTED` e `PENDING`, importação repetida, parcelas, pagamento de fatura, transferência, estorno, cada faixa de conciliação, autorização vencida (leitura vazia não pode parecer "nada novo") e falha parcial.
- Validação final com dados reais, feita junto com o dono, antes do reset.
- O dinheiro é sempre inteiro em centavos, com arredondamento explícito ao converter de `number`.

## Restrições para quem constrói

- Execução por camada, um subagente para cada: shared, banco, back-end, bot, docs. Web só se algo mudar lá. Revisão final de tudo. Commit com aprovação do dono.
- Migrations novas, sem alterar as anteriores: vínculo de contas, `pluggy_sync` (estado da sincronização e dos avisos), `reconciliation_matches` e `external_id` único.
- Nenhum segredo em log ou URL. Seguir `~/.claude/OBSERVABILITY.md` para a chamada HTTP e o job.
- Atualizar `docs/financeiro.md` (ordem das fases, escopo do reset), `docs/decisions.md`, `.env.example` e README.

## Fica a cargo de quem constrói

- Nomes de módulos e tabelas, dentro do padrão existente.
- Horário do job.
- Formato exato do comando de vínculo.
- Como comparar descrições parecidas.
