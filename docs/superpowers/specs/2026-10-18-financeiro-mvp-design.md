# Design — Sistema Financeiro Familiar: Fase 0 + Fase 1 (MVP)

Documento-fonte do produto: `docs/financeiro.md` (regras de negócio, modelo de dados, stack, fases). Este design **não repete** aquele documento: registra o escopo deste ciclo, as decisões tomadas na conversa e as decisões que ficaram por minha conta. Em conflito, este documento vence para o que está aqui; o resto segue `docs/financeiro.md`.

## Intenção

Controle financeiro familiar rodando localmente, com lançamentos por bot do Telegram (texto livre interpretado pelo Claude) e por uma PWA. O MVP precisa responder com precisão, todo mês: quanto entra, quanto sai, quanto já está comprometido em faturas e parcelas, e qual o saldo projetado.

## Objetivos deste ciclo

- Fase 0 inteira e Fase 1 inteira de `docs/financeiro.md`.
- Regras de fatura, competência, parcelamento e recorrência corretas e cobertas por testes.

## Não-objetivos

- Qualquer item das Fases 2, 3 e 4: orçamento e alertas, foto, áudio, NFC-e, perguntas livres no bot, avisos e resumo semanal, grupos, Pluggy, login, multiusuário.
- Tabelas dessas fases (`budgets`, `groups`, `group_members`, `attachments`, `pluggy_items`, `reconciliation_matches`) **não** entram no schema agora; chegam com migrations próprias na fase delas. *(minha decisão)*

## Antiobjetivos (falhou mesmo que "funcione")

- Qualquer valor monetário em `float` ou calculado pelo modelo de IA.
- Transação gravada pelo bot sem o usuário apertar **Confirmar**.
- Conta ou categoria criada automaticamente pelo bot.
- Operação multilinha (parcelas, antecipação, cancelamento) parcialmente aplicada.
- `.env` ou chaves no repositório, ou a `API_STATIC_KEY` exposta no navegador.

## Decisões tomadas com o dono

- **Recorrências futuras são gravadas no banco como `prevista`**, cobrindo **o mês atual e o próximo**. Não são apenas projetadas na tela.
- **Bun** como gerenciador de pacotes, de workspaces e test runner (`bun test`). Node continua sendo o runtime do NestJS e do Next.js. pnpm/Turborepo não são usados.
- Trabalho executado por **subagentes separados por camada**; nenhum subagente mexe em front, back e banco ao mesmo tempo. Revisão completa no final.
- O dono tem token do Telegram e chave da Anthropic; o `.env` já existe na raiz (fora do git) e o `.env.example` está pronto.
- **Web só no computador**, por enquanto: acessada em `localhost`, sem HTTPS nem exposição na rede local. No celular, os lançamentos são feitos pelo bot.
- **Tudo roda em containers**: Postgres, backup, API (com bot e jobs) e web no `docker-compose`, com `restart: unless-stopped`. API e web precisam de Dockerfile e build de produção (Next.js standalone, Prisma gerado na imagem, migrations aplicadas na subida da API). As portas da web e da API ficam publicadas só em `127.0.0.1`.
- **Carga inicial**: o dono começa lançando os gastos a partir do mês atual e do próximo. Não lança meses anteriores. Parcelamentos em andamento entram informando quantas parcelas já foram pagas, e só as restantes são geradas.

## Ambiente encontrado

Windows 11, Node 24.16, Bun 1.3.14 (`~/.bun/bin`, adicionado ao PATH do usuário), Docker 29 + Compose v5 (Docker Desktop precisa estar aberto), Git 2.54. Repositório git iniciado em `main`, sem commits.

## Estrutura do monorepo

```
package.json            # workspaces: apps/*, packages/*; scripts raiz
bun.lock
tsconfig.base.json      # strict: true, compartilhado
docker-compose.yml      # postgres + backup
.env / .env.example
apps/api/               # NestJS
  prisma/               # schema, migrations, seed (dono: camada Banco)
  src/modules/...       # um módulo por domínio, como em docs/financeiro.md
apps/web/               # Next.js App Router, PWA
packages/shared/        # enums, schemas Zod, regras puras
scripts/backup/         # rotina de pg_dump
```

Prisma fica em `apps/api/prisma` porque só a API acessa o banco. *(minha decisão)*

## Decisões de comportamento que ficaram por minha conta

Cada uma é marcada para o dono revisar.

### Fatura e competência
- Fatura é identificada por `mes_referencia = YYYY-MM do vencimento`. `data_vencimento` = `dia_vencimento` desse mês; `data_fechamento` = a ocorrência de `dia_fechamento` imediatamente anterior ao vencimento (mesmo mês ou mês anterior). Dia inexistente no mês (29–31) vira o último dia do mês.
- "Até o dia de fechamento" é **inclusivo**: compra no próprio dia do fechamento entra na fatura atual.
- Status `fechada` é aplicado pelo job diário quando a data de hoje passa de `data_fechamento`; `paga` quando o pagamento é registrado.
- **Pagamento de fatura**: ação "pagar fatura" cria uma `transferencia` da conta corrente escolhida para o cartão, com `invoice_id`, e marca a fatura como `paga`. Pagamento parcial fica fora do MVP.
- O modelo de dados não tem conta de destino para transferência. Acrescento **`conta_destino_id?`** em `transactions`, usado só quando `tipo = transferencia`.
- **Compra retroativa** (aprovado pelo dono): entra na fatura correta pela data da compra, mesmo que ela esteja `fechada`, e o total é atualizado. Em fatura `paga`, a compra é recusada com uma mensagem clara (web e bot).
- Lançamento em fatura `fechada` ou `paga` não pode ser editado nem excluído. *(minha decisão)*
- Mudar `dia_fechamento` ou `dia_vencimento` de um cartão só afeta faturas criadas dali em diante; as existentes e suas parcelas não mudam. *(minha decisão)*
- Estornos no cartão ficam fora do MVP. *(minha decisão)*
- Lançamento à vista com data futura fica `prevista` e vira `confirmada` no dia (job). *(minha decisão)*

### Parcelamento
- Só permitido em contas do tipo `cartao`.
- **Parcelamento em andamento** (aprovado pelo dono): entrada aceita `parcelas_pagas` (padrão 0). Com `parcelas_pagas = k > 0`, só são geradas as parcelas `k+1..n`, a primeira delas na fatura aberta atual e as demais nas consecutivas. Os valores seguem a divisão do total original (a diferença de centavos fica na parcela 1, que já está paga). O bot também extrai "já paguei k" ou "parcela k+1 de n".
- Parcela 1 cai na fatura da data da compra; as demais, uma por fatura consecutiva. Cada parcela tem `mes_competencia` igual ao mês de vencimento da sua fatura.
- Parcelas cujo vencimento ainda não chegou ficam `prevista`; viram `confirmada` quando a fatura delas fecha (job diário).
- **Antecipar** move as parcelas escolhidas para a fatura aberta atual (onde cairia uma compra feita hoje) e atualiza `invoice_id` e `mes_competencia`.
- **Cancelar** marca `cancelada` as parcelas em faturas `aberta`; as que estão em fatura `fechada` ou `paga` permanecem. A compra-mãe vira `cancelada`.
- A compra vira `quitada` quando todas as parcelas não canceladas estão em faturas pagas.

### Recorrências
- O job diário (e a criação ou edição de uma recorrência) garante linhas `prevista` para o mês atual e o próximo, de forma idempotente: no máximo uma linha por recorrência por mês da ocorrência (unique `(recurrence_id, data_compra)` + checagem do mês no serviço). No cartão, duas ocorrências podem cair na mesma fatura; isso é válido.
- Previstas de recorrência em fatura `fechada` ou `paga` não são alteradas nem canceladas ao editar ou cancelar a recorrência.
- **Gasto recorrente** vira `confirmada` automaticamente no dia. **Receita recorrente** continua `prevista` até o usuário marcar o recebimento, como manda a regra de receitas futuras.
- Recorrência em cartão: a transação gerada entra na fatura correspondente à data da ocorrência.
- O tipo (gasto ou receita) vem do `tipo` da categoria.
- **Mudança de valor** atualiza só as linhas `prevista` futuras; linhas `confirmada` nunca mudam. **Cancelar** marca `cancelada` as `prevista` futuras.
- `dia_do_mes` maior que o último dia do mês cai no último dia.

### Saldo
- Saldo de conta (não cartão) = `saldo_inicial` + receitas confirmadas − gastos confirmados ± transferências confirmadas.
- Saldo projetado do painel = receitas do mês (previstas + confirmadas) − gastos do mês (previstos + confirmados), por `mes_competencia`, ignorando canceladas e transferências.

### Bot (Fase 1)
- Só texto. Foto e áudio respondem "ainda não suportado nesta versão".
- Modelo: o Haiku mais recente (`claude-haiku-5-5`), com uma tool `registrar_lancamento` cujo input é o JSON de `docs/financeiro.md`, validado pelo schema Zod de `packages/shared`. JSON inválido ou mensagem que não é lançamento → responde pedindo reformulação, sem rascunho.
- Converte `valor_total` para centavos com aritmética segura (string/inteiro), nunca multiplicando float sem arredondamento.
- **Editar**: o usuário manda a correção em texto; o bot reinterpreta com o rascunho anterior no contexto e substitui o rascunho.
- `forma = recorrente` cria uma recorrência (não uma transação avulsa) após Confirmar.
- `/desfazer` cancela o último lançamento confirmado pelo bot; se for parcelamento, cancela a compra inteira pelas regras de cancelamento; se for recorrência, cancela a recorrência.
- `/resumo`: totais do mês atual vindos do banco. `/fatura`: faturas abertas por cartão, com total e vencimento. `/recorrentes`: recorrências ativas.
- Long polling; mensagens de `chat_id` diferente de `TELEGRAM_ALLOWED_CHAT_ID` são ignoradas sem resposta.

### API e web
- Toda rota da API exige o header com `API_STATIC_KEY`.
- A web **não** envia a chave pelo navegador: o Next.js tem uma rota proxy (`/api/[...path]`) que repassa as chamadas para a API adicionando a chave no servidor. O TanStack Query chama esse proxy.
- Telas da Fase 1: painel do mês, lançamentos (lista, filtro por mês, criar/editar à vista), contas e cartões (CRUD), categorias (CRUD), faturas (lista, itens, pagar), parcelamentos (criar, antecipar, cancelar), recorrências (CRUD, cancelar), receitas futuras (lista, marcar recebida).
- PWA instalável (manifest + Serwist). Funcionamento offline fica fora do MVP; basta instalar e abrir.

### Jobs
- O job diário roda às 00:05 (America/Sao_Paulo) **e na subida da API**. É idempotente e recupera os dias perdidos com o computador desligado: fecha faturas vencidas, confirma o que já chegou no dia e gera as previstas.

### Backup
- Serviço no `docker-compose` que roda `pg_dump` uma vez por dia em `./backups/` (no `.gitignore`), mantendo os 14 mais recentes.

## Restrições técnicas

- As regras de `docs/financeiro.md` → Convenções valem integralmente (TS strict, Zod, fuso America/Sao_Paulo, `YYYY-MM`, regras puras sem banco, transação de banco em operações multilinha).
- Dependências na última versão estável, verificada via `bun info <pkg> version`. Documentação de bibliotecas consultada pelo Context7 antes de usar (Prisma, NestJS, Next.js, grammY, Serwist, Anthropic SDK em especial, porque as APIs mudaram nas versões recentes).
- Máximo de 600 linhas por arquivo; código modular, sem TODOs nem placeholders.
- Nenhum commit sem aprovação explícita do dono.

## Divisão em subagentes (ordem de execução)

| # | Camada | Escopo | Pode tocar |
|---|--------|--------|------------|
| 1 | Fundação | `package.json` raiz, workspaces, `tsconfig.base.json`, esqueletos vazios dos três pacotes | raiz + `package.json`/`tsconfig` dos pacotes |
| 2a | Banco | compose (serviços db e backup), schema Prisma, migration inicial, seed, backup | `docker-compose.yml`, `apps/api/prisma/`, `scripts/backup/` |
| 2b | Shared | enums, schemas Zod, regras puras + testes | `packages/shared/` |
| 3 | Back-end | módulos NestJS da Fase 1, jobs, auth por chave, Dockerfile da API, serviço `api` no compose | `apps/api/src/`, `apps/api/Dockerfile`, serviço `api` em `docker-compose.yml` |
| 4a | Bot | módulo Telegram + Claude | `apps/api/src/modules/bot/` |
| 4b | Front | Next.js PWA, Dockerfile da web, serviço `web` no compose | `apps/web/`, serviço `web` em `docker-compose.yml` |
| 5 | Revisão | revisão independente contra os dois documentos | somente leitura |

2a e 2b rodam em paralelo; 4a e 4b também. O orquestrador confere cada entrega, roda a suíte completa ao fim de cada etapa e só então libera a seguinte.

## Deixado para o construtor

- Versões exatas das dependências, organização interna dos módulos, componentes shadcn usados, layout e visual das telas.
- Formato exato das rotas REST e dos DTOs, desde que validados com Zod compartilhado.
- Conteúdo do seed além do mínimo: um usuário, uma conta corrente, um cartão, uma conta dinheiro e categorias comuns de gasto e receita.
