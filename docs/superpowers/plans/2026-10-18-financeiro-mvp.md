# Sistema Financeiro — Fase 0 + Fase 1 (MVP) — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar a Fase 0 e a Fase 1 de `docs/financeiro.md`: monorepo, banco, regras de fatura/parcelas/recorrência, API NestJS, bot do Telegram com Claude e PWA, tudo em containers locais.

**Architecture:** Monorepo Bun (workspaces). `packages/shared` contém enums, schemas Zod e as regras puras (sem banco). `apps/api` (NestJS) persiste via Prisma, expõe REST protegido por chave e hospeda o bot e os jobs. `apps/web` (Next.js) fala com a API por um proxy server-side que injeta a chave. Tudo sobe pelo `docker-compose.yml`.

**Tech Stack:** Bun 1.3 (pacotes, workspaces, `bun test`), Node 24 (runtime da API e da web), TypeScript strict, NestJS 12, Prisma 7 + `@prisma/adapter-pg`, PostgreSQL, grammY, `@anthropic-ai/sdk`, Next.js 16 (App Router), React 19, TanStack Query 5, shadcn/ui, Recharts 3, Serwist, Zod 4, `date-fns` + `@date-fns/tz`.

**Spec:** `docs/superpowers/specs/2026-10-18-financeiro-mvp-design.md` (decisões deste ciclo) + `docs/financeiro.md` (produto). Todo executor lê os dois antes de começar.

## Global Constraints

- Textos de interface, comentários e mensagens em **português**.
- Dinheiro sempre em **centavos inteiros** (`Int` no Prisma, `number` inteiro no TS). Nunca `float` para dinheiro.
- Datas como string `YYYY-MM-DD` (`@db.Date` no Prisma); competência e mês de referência como `YYYY-MM`. "Hoje" sempre no fuso **America/Sao_Paulo**.
- TypeScript `strict: true` em todos os pacotes; nada de `any` nem `@ts-ignore`.
- Entrada validada com os schemas Zod de `packages/shared`.
- Regras de fatura, parcela e recorrência só em `packages/shared/src/rules/`, puras e sem I/O.
- Operações que geram ou alteram várias linhas rodam em `prisma.$transaction`.
- Máximo de **600 linhas por arquivo**. Sem TODO, placeholder ou código comentado.
- Dependências na última versão **estável**, verificada com `npm view <pkg> dist-tags` (a tag `latest` do Prisma aponta para RC: use a maior versão 7.x estável, hoje `7.10.1`). Se o NestJS não compilar com TypeScript 7, fixe a última 6.x estável e registre o motivo em `docs/decisions.md`.
- Consultar o Context7 (`npx ctx7@latest library|docs`) antes de configurar Prisma 7, NestJS 12, Next.js 16, Serwist, grammY e o SDK da Anthropic.
- Nenhum item das Fases 2 a 4. Nenhuma tabela dessas fases.
- **Nenhum `git commit` sem aprovação do dono.** Subagentes nunca commitam; o orquestrador pede aprovação ao fim de cada camada.
- Cada subagente toca **somente** os arquivos listados na sua tarefa.

## Review Focus

1. Cartão com fechamento ou vencimento no dia 29–31 em fevereiro e em meses de 30 dias: a data deve cair no último dia do mês, sem erro (teste na Tarefa 3).
2. Compra exatamente no dia de fechamento, no dia seguinte e em dezembro com vencimento em janeiro: fatura e competência corretas, com virada de ano (teste na Tarefa 3).
3. Valor vindo do bot como `19.99`, `"19,99"`, `"1.234,56"` ou `"R$ 50"`: centavos exatos (`1999`, `1999`, `123456`, `5000`), sem erro de float (teste na Tarefa 2).
4. Job diário executado duas vezes no mesmo dia ou depois de 10 dias com o PC desligado: nenhuma prevista duplicada, todas as confirmações pendentes aplicadas (teste na Tarefa 9).
5. Às 22h em São Paulo (01h UTC do dia seguinte), "hoje" deve ser a data de São Paulo (teste na Tarefa 2).

---

## Mapa de arquivos

```
package.json, tsconfig.base.json, bunfig.toml, docker-compose.yml, docs/decisions.md
packages/shared/src/
  index.ts                 # barrel público do pacote
  enums.ts
  money.ts                 # reaisParaCentavos, formatarCentavos
  dates.ts                 # hojeSP, mesDe, somarMeses, dataNoMes, compararDatas
  rules/fatura.ts          # datasDaFatura, mesReferenciaDaCompra, mesCompetencia
  rules/parcelas.ts        # dividirParcelas, planejarParcelas
  rules/recorrencia.ts     # ocorrenciasDevidas
  schemas/*.ts             # um arquivo por domínio
  **/*.test.ts
apps/api/
  prisma/schema.prisma, prisma/migrations/, prisma/seed.ts, prisma.config.ts
  Dockerfile
  src/main.ts, src/app.module.ts
  src/common/              # prisma.service, api-key.guard, zod.pipe, errors
  src/modules/{accounts,categories,transactions,installments,recurrences,incomes,dashboard,jobs,bot}/
  test/                    # helpers de banco de teste
apps/web/
  Dockerfile, next.config.ts, src/app/..., src/app/api/[...path]/route.ts, src/lib/api.ts
scripts/backup/backup.sh
```

## Contrato compartilhado (fixado aqui, usado por todas as camadas)

Nomes no TS/JSON em **camelCase**; colunas no banco em snake_case via `@map`/`@@map`. O JSON do bot mantém o snake_case de `docs/financeiro.md`.

**Enums** (`packages/shared/src/enums.ts`, `as const` + tipo derivado):
`TipoConta = corrente|cartao|dinheiro|vr_va` · `TipoCategoria = gasto|receita` · `TipoTransacao = gasto|receita|transferencia` · `StatusTransacao = prevista|confirmada|cancelada` · `Origem = bot|web|pluggy` · `StatusFatura = aberta|fechada|paga` · `StatusParcelamento = ativa|quitada|cancelada` · `StatusRecorrencia = ativa|cancelada` · `StatusBotMessage = aguardando|confirmada|descartada` · `Forma = a_vista|parcelado|recorrente`.

**Tipos de regra:**
```ts
type DataISO = string;  // YYYY-MM-DD
type Mes = string;      // YYYY-MM
interface DiasCartao { diaFechamento: number; diaVencimento: number }
interface ParcelaPlanejada { numero: number; valorCentavos: number; mesReferencia: Mes }
interface Ocorrencia { data: DataISO; mesCompetencia: Mes }
```

**Rotas REST** (todas exigem header `x-api-key: <API_STATIC_KEY>`; prefixo `/api`; erros como `{ mensagem: string }` com 400/404/409):

| Método e rota | Corpo/query (schema Zod) | Resposta |
|---|---|---|
| `GET /accounts` · `POST /accounts` · `PATCH /accounts/:id` | `contaCriarSchema` / `contaAtualizarSchema` (cartão traz `cartao: { diaFechamento, diaVencimento, limiteCentavos }`) | conta com `cartao?` e `saldoCentavos` (não cartão) |
| `GET /categories` · `POST /categories` · `PATCH /categories/:id` · `DELETE /categories/:id` | `categoriaCriarSchema` / `categoriaAtualizarSchema`; DELETE com lançamentos → 409 | categoria |
| `GET /transactions?mes=&accountId=` · `POST /transactions` · `PATCH /transactions/:id` · `DELETE /transactions/:id` | `lancamentoCriarSchema` (gasto, receita ou transferência à vista) / `lancamentoAtualizarSchema`; DELETE marca `cancelada` | lançamento |
| `GET /invoices?accountId=` · `GET /invoices/:id` · `POST /invoices/:id/pay` | `faturaPagarSchema { contaOrigemId, data }` | fatura com `totalCentavos` e `itens` (no GET por id) |
| `GET /installments` · `POST /installments` · `POST /installments/:id/anticipate` · `POST /installments/:id/cancel` | `parcelamentoCriarSchema` (inclui `parcelasPagas`, padrão 0) / `anteciparSchema { parcelaIds }` | parcelamento com parcelas |
| `GET /recurrences` · `POST /recurrences` · `PATCH /recurrences/:id` · `POST /recurrences/:id/cancel` | `recorrenciaCriarSchema` / `recorrenciaAtualizarSchema` | recorrência |
| `GET /incomes?status=prevista` · `POST /incomes/:id/confirm` | — | receitas (lançamentos `tipo=receita`) |
| `GET /dashboard?mes=` | `mes` padrão = mês atual SP | `PainelMes` (Tarefa 10) |

---

## Camada 1 — Fundação (1 subagente)

### Tarefa 1: Monorepo Bun

**Files:** Create `package.json`, `tsconfig.base.json`, `bunfig.toml`, `docs/decisions.md`, `packages/shared/{package.json,tsconfig.json,src/index.ts,src/index.test.ts}`, `apps/api/package.json`.

**Interfaces:**
- Produces: workspace `@financeiro/shared` (entrada `src/index.ts`, consumido como fonte TS, sem build); `apps/api` como `@financeiro/api`; scripts raiz `test` (`bun test`), `typecheck` (`tsc -b` ou `tsc --noEmit` por pacote), `lint` = typecheck.

- [ ] **Step 1:** `package.json` raiz com `"private": true`, `"workspaces": ["apps/*", "packages/*"]` e scripts `test`, `typecheck`. `tsconfig.base.json` com `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `module/moduleResolution` adequados a Bun+Node 24, `experimentalDecorators` e `emitDecoratorMetadata` (exigidos pelo Nest; pacotes que não usam podem herdar sem efeito).
- [ ] **Step 2:** Teste `packages/shared/src/index.test.ts`: `test("pacote carrega", () => expect(typeof shared).toBe("object"))` importando `* as shared from "./index"`.
- [ ] **Step 3:** Run `bun install && bun test && bun run typecheck` — Expected: 1 pass, typecheck exit 0, `bun.lock` criado.
- [ ] **Step 4:** `docs/decisions.md` com o cabeçalho "Decisões técnicas" (registro de desvios das versões e escolhas futuras).

**Checkpoint:** orquestrador pede ao dono aprovação para o commit da fundação.

---

## Camada 2 — Shared e Banco (2 subagentes em paralelo)

### Tarefa 2 (Shared): enums, dinheiro e datas

**Files:** Create `packages/shared/src/{enums.ts,money.ts,dates.ts,money.test.ts,dates.test.ts}`; Modify `packages/shared/src/index.ts`; adicionar deps `date-fns`, `@date-fns/tz`, `zod` em `packages/shared/package.json`.

**Interfaces — Produces:**
- `reaisParaCentavos(valor: number | string): number` — aceita número ou texto pt-BR; lança `Error("valor inválido")` se não parsear ou se for ≤ 0.
- `formatarCentavos(centavos: number): string` → `"R$ 1.234,56"` (Intl pt-BR).
- `hojeSP(agora?: Date): DataISO`, `mesDe(data: DataISO): Mes`, `somarMeses(mes: Mes, n: number): Mes`, `dataNoMes(mes: Mes, dia: number): DataISO` (limita ao último dia), `compararDatas(a: DataISO, b: DataISO): number`.

- [ ] **Step 1: testes que falham**
```ts
test("reais para centavos", () => {
  expect(reaisParaCentavos(19.99)).toBe(1999);
  expect(reaisParaCentavos("19,99")).toBe(1999);
  expect(reaisParaCentavos("1.234,56")).toBe(123456);
  expect(reaisParaCentavos("R$ 50")).toBe(5000);
  expect(reaisParaCentavos(0.1 + 0.2)).toBe(30);
  expect(() => reaisParaCentavos("abc")).toThrow("valor inválido");
  expect(() => reaisParaCentavos(0)).toThrow("valor inválido");
});
test("formatar", () => expect(formatarCentavos(123456)).toBe("R$ 1.234,56"));
test("hoje em SP às 22h", () => expect(hojeSP(new Date("2026-10-19T01:00:00Z"))).toBe("2026-10-18"));
test("somar meses vira o ano", () => expect(somarMeses("2026-12", 1)).toBe("2027-01"));
test("dia 31 em fevereiro", () => {
  expect(dataNoMes("2027-02", 31)).toBe("2027-02-28");
  expect(dataNoMes("2028-02", 30)).toBe("2028-02-29");
  expect(dataNoMes("2026-11", 31)).toBe("2026-11-30");
});
```
(Normaliza o espaço não separável do Intl na asserção de `formatarCentavos` se necessário.)
- [ ] **Step 2:** `bun test packages/shared` — Expected: FAIL (funções não existem).
- [ ] **Step 3:** Implementar. `reaisParaCentavos`: número → `Math.round(valor * 100)`; texto → remover `R$`/espaços, remover `.` de milhar, trocar `,` por `.`, depois o mesmo arredondamento.
- [ ] **Step 4:** `bun test packages/shared` — Expected: PASS.

### Tarefa 3 (Shared): regra de fatura e competência

**Files:** Create `packages/shared/src/rules/{fatura.ts,fatura.test.ts}`; Modify `index.ts`.

**Interfaces — Produces:**
- `datasDaFatura(mesReferencia: Mes, dias: DiasCartao): { dataFechamento: DataISO; dataVencimento: DataISO }` — vencimento = `dataNoMes(mesReferencia, diaVencimento)`; fechamento = `dataNoMes(mesReferencia, diaFechamento)` se `diaFechamento < diaVencimento`, senão `dataNoMes(somarMeses(mesReferencia, -1), diaFechamento)`.
- `mesReferenciaDaCompra(dataCompra: DataISO, dias: DiasCartao): Mes` — a menor fatura cujo `dataFechamento >= dataCompra` (inclusivo).
- `mesCompetencia(tipoConta: TipoConta, data: DataISO, dias?: DiasCartao): Mes` — cartão → `mesReferenciaDaCompra`; demais → `mesDe(data)`.

- [ ] **Step 1: testes que falham**
```ts
const nubank = { diaFechamento: 3, diaVencimento: 10 };
const virada = { diaFechamento: 25, diaVencimento: 5 };
test("datas com fechamento antes do vencimento no mesmo mês", () =>
  expect(datasDaFatura("2026-11", nubank)).toEqual({ dataFechamento: "2026-11-03", dataVencimento: "2026-11-10" }));
test("fechamento no mês anterior", () =>
  expect(datasDaFatura("2027-01", virada)).toEqual({ dataFechamento: "2026-12-25", dataVencimento: "2027-01-05" }));
test("compra no dia do fechamento entra na fatura atual", () =>
  expect(mesReferenciaDaCompra("2026-11-03", nubank)).toBe("2026-11"));
test("compra no dia seguinte vai para a próxima", () =>
  expect(mesReferenciaDaCompra("2026-11-04", nubank)).toBe("2026-12"));
test("dezembro após fechamento vence em fevereiro", () =>
  expect(mesReferenciaDaCompra("2026-12-26", virada)).toBe("2027-02"));
test("fechamento dia 31 em fevereiro", () =>
  expect(datasDaFatura("2027-03", { diaFechamento: 31, diaVencimento: 10 }).dataFechamento).toBe("2027-02-28"));
test("competência: cartão usa vencimento; débito usa mês da compra", () => {
  expect(mesCompetencia("cartao", "2026-11-04", nubank)).toBe("2026-12");
  expect(mesCompetencia("corrente", "2026-11-04")).toBe("2026-11");
});
```
- [ ] **Step 2:** `bun test packages/shared/src/rules/fatura.test.ts` — FAIL.
- [ ] **Step 3:** Implementar (laço partindo de `mesDe(dataCompra)` e avançando até 2 meses).
- [ ] **Step 4:** Mesmo comando — PASS.

### Tarefa 4 (Shared): parcelas

**Files:** Create `packages/shared/src/rules/{parcelas.ts,parcelas.test.ts}`; Modify `index.ts`.

**Interfaces — Produces:**
- `dividirParcelas(totalCentavos: number, n: number): number[]`
- `planejarParcelas(e: { totalCentavos: number; qtdParcelas: number; parcelasPagas: number; dataCompra: DataISO; hoje: DataISO; dias: DiasCartao }): ParcelaPlanejada[]` — retorna só as parcelas `parcelasPagas+1..n`. Fatura da primeira gerada: `mesReferenciaDaCompra(dataCompra)` se `parcelasPagas = 0`; senão `mesReferenciaDaCompra(hoje)`. Demais: meses consecutivos. Lança erro se `parcelasPagas >= qtdParcelas`, `qtdParcelas < 1` ou `parcelasPagas < 0`.

- [ ] **Step 1: testes que falham**
```ts
test("10000 em 3x", () => expect(dividirParcelas(10000, 3)).toEqual([3334, 3333, 3333]));
test("soma sempre fecha", () => expect(dividirParcelas(9999, 7).reduce((a, b) => a + b)).toBe(9999));
test("compra nova: uma parcela por fatura consecutiva", () =>
  expect(planejarParcelas({ totalCentavos: 36000, qtdParcelas: 3, parcelasPagas: 0, dataCompra: "2026-11-04", hoje: "2026-11-04", dias: nubank }))
    .toEqual([{ numero: 1, valorCentavos: 12000, mesReferencia: "2026-12" }, { numero: 2, valorCentavos: 12000, mesReferencia: "2027-01" }, { numero: 3, valorCentavos: 12000, mesReferencia: "2027-02" }]));
test("em andamento: 5 de 10 pagas começa na fatura aberta", () => {
  const p = planejarParcelas({ totalCentavos: 100000, qtdParcelas: 10, parcelasPagas: 5, dataCompra: "2026-05-01", hoje: "2026-10-18", dias: nubank });
  expect(p.map((x) => x.numero)).toEqual([6, 7, 8, 9, 10]);
  expect(p[0]?.mesReferencia).toBe("2026-11");
  expect(p.every((x) => x.valorCentavos === 10000)).toBe(true);
});
test("parcelas pagas inválidas", () =>
  expect(() => planejarParcelas({ totalCentavos: 1000, qtdParcelas: 2, parcelasPagas: 2, dataCompra: "2026-10-01", hoje: "2026-10-18", dias: nubank })).toThrow());
```
- [ ] **Step 2:** `bun test packages/shared/src/rules/parcelas.test.ts` — FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** PASS.

### Tarefa 5 (Shared): recorrência e schemas Zod

**Files:** Create `packages/shared/src/rules/{recorrencia.ts,recorrencia.test.ts}`, `packages/shared/src/schemas/{contas.ts,categorias.ts,lancamentos.ts,faturas.ts,parcelamentos.ts,recorrencias.ts,bot.ts,schemas.test.ts}`; Modify `index.ts`.

**Interfaces — Produces:**
- `ocorrenciasDevidas(r: { diaDoMes: number; inicio: DataISO; fim?: DataISO | null }, hoje: DataISO): Ocorrencia[]` — para o mês de `hoje` e o seguinte, `data = dataNoMes(mes, diaDoMes)`, mantendo só `inicio <= data <= fim`. `mesCompetencia` aqui é o mês da data; para cartão a API recalcula com `mesCompetencia("cartao", data, dias)`.
- Schemas (cada um exporta o schema e o tipo `z.infer`): `contaCriarSchema`, `contaAtualizarSchema`, `categoriaCriarSchema`, `categoriaAtualizarSchema`, `lancamentoCriarSchema` (discriminado por `tipo`; transferência exige `contaDestinoId` diferente de `accountId`; gasto/receita exigem `categoryId`), `lancamentoAtualizarSchema`, `faturaPagarSchema`, `parcelamentoCriarSchema` (`accountId, categoryId, descricao, totalCentavos, qtdParcelas 1..48, parcelasPagas 0..qtd-1, dataCompra`), `anteciparSchema`, `recorrenciaCriarSchema` (`accountId, categoryId, descricao, valorCentavos, diaDoMes 1..31, inicio, fim?`), `recorrenciaAtualizarSchema`, `interpretacaoBotSchema` (o JSON de `docs/financeiro.md` mais `parcelas_pagas?: number`, `conta`/`categoria` nulos quando ausentes, `forma` enum `Forma`, `confianca` 0..1, `campos_faltando: string[]`). Centavos: `z.number().int().positive()`. Datas: regex `YYYY-MM-DD` válida.

- [ ] **Step 1: testes que falham**
```ts
test("recorrência gera mês atual e próximo", () =>
  expect(ocorrenciasDevidas({ diaDoMes: 31, inicio: "2026-01-01" }, "2026-10-18"))
    .toEqual([{ data: "2026-10-31", mesCompetencia: "2026-10" }, { data: "2026-11-30", mesCompetencia: "2026-11" }]));
test("respeita início e fim", () => {
  expect(ocorrenciasDevidas({ diaDoMes: 5, inicio: "2026-11-01" }, "2026-10-18")).toEqual([{ data: "2026-11-05", mesCompetencia: "2026-11" }]);
  expect(ocorrenciasDevidas({ diaDoMes: 5, inicio: "2026-01-01", fim: "2026-10-31" }, "2026-10-18")).toEqual([{ data: "2026-10-05", mesCompetencia: "2026-10" }]);
});
test("transferência para a mesma conta é inválida", () =>
  expect(lancamentoCriarSchema.safeParse({ tipo: "transferencia", accountId: "a", contaDestinoId: "a", valorCentavos: 100, descricao: "x", dataCompra: "2026-10-18" }).success).toBe(false));
test("centavos não aceitam fração", () =>
  expect(recorrenciaCriarSchema.safeParse({ accountId: "a", categoryId: "c", descricao: "x", valorCentavos: 10.5, diaDoMes: 5, inicio: "2026-10-01" }).success).toBe(false));
test("interpretação do exemplo do documento é válida", () =>
  expect(interpretacaoBotSchema.safeParse({ tipo: "gasto", valor_total: 360, descricao: "Mercado", categoria: "Alimentação", conta: "Nubank", forma: "parcelado", parcelas: 3, recorrente: false, grupo: null, data: "2026-10-18", confianca: 0.92, campos_faltando: [] }).success).toBe(true));
```
- [ ] **Step 2:** `bun test packages/shared` — FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `bun test packages/shared && bun run typecheck` — PASS.

### Tarefa 6 (Banco): Postgres, schema Prisma, seed e backup

**Files:** Create `docker-compose.yml` (serviços `db` e `backup`), `apps/api/prisma/{schema.prisma,seed.ts}`, `apps/api/prisma.config.ts`, `apps/api/prisma/migrations/*` (gerado), `scripts/backup/backup.sh`; Modify `apps/api/package.json` (deps `prisma`, `@prisma/client`, `@prisma/adapter-pg`, `pg`; scripts `db:migrate`, `db:deploy`, `db:seed`, `db:generate`).

**Interfaces — Produces:**
- Modelos Prisma (nomes em PascalCase singular, campos camelCase, tabelas e colunas snake_case como em `docs/financeiro.md`): `User`, `Account`, `CreditCard` (1:1 com `Account`, PK `accountId`), `Invoice` (`@@unique([accountId, mesReferencia])`), `Category`, `Transaction` (inclui `contaDestinoId?`, `parcelaNumero?`, `installmentPurchaseId?`, `recurrenceId?`, `invoiceId?`, `externalId?`; `@@unique([recurrenceId, mesCompetencia])`; índices em `(userId, mesCompetencia)` e `invoiceId`), `InstallmentPurchase` (acrescenta `descricao`, `categoryId`, `parcelasPagas` — necessários para gerar as linhas), `Recurrence` (acrescenta `descricao`), `BotMessage`. Enums Prisma com os valores da seção Contrato. Datas `@db.Date`, `createdAt/updatedAt` em todas.
- Cliente gerado acessível pela API como `import { PrismaClient } from "<output configurado>"`; registrar o caminho em `docs/decisions.md`.
- Banco de teste: `financeiro_test` no mesmo container, criado por script de init do compose.

- [ ] **Step 1:** `docker-compose.yml`: `db` (imagem `postgres` major estável atual, volume nomeado, healthcheck `pg_isready`, porta `127.0.0.1:5432:5432`, usuário/senha/base `financeiro` como no `DATABASE_URL` do `.env.example`, init script que cria `financeiro_test`); `backup` (mesma imagem, laço que roda `scripts/backup/backup.sh` a cada 24h, grava em `./backups/financeiro-YYYYMMDD.sql.gz`, mantém os 14 mais recentes). Ambos `restart: unless-stopped`.
- [ ] **Step 2:** `docker compose up -d db` — Expected: `docker compose ps` mostra `db` healthy. (Se o Docker Desktop estiver fechado, parar e reportar `blocked`.)
- [ ] **Step 3:** Escrever `schema.prisma` e `prisma.config.ts` seguindo a doc do Prisma 7 (Context7). `bun run db:migrate --name inicial` — Expected: migration criada e aplicada sem erro.
- [ ] **Step 4:** `seed.ts` idempotente (upsert): 1 usuário, contas "Conta Corrente" (`corrente`), "Nubank" (`cartao`, fechamento 3, vencimento 10, limite 500000), "Dinheiro" (`dinheiro`); categorias de gasto Alimentação, Mercado, Transporte, Moradia, Saúde, Lazer, Educação, Assinaturas, Outros; de receita Salário, Freelance, Outros. `bun run db:seed` duas vezes — Expected: sem erro e sem duplicatas (`SELECT count(*) FROM categories` = 12).
- [ ] **Step 5:** `docker compose up -d backup && docker compose exec backup sh /scripts/backup.sh` — Expected: um arquivo `.sql.gz` não vazio em `./backups/`.

**Checkpoint (fim da Camada 2):** orquestrador roda `bun test && bun run typecheck`, confere o schema contra o contrato e pede aprovação de commit.

---

## Camada 3 — Back-end (1 subagente por tarefa, em sequência)

Testes da API: `bun test apps/api`, contra `financeiro_test` (o helper em `apps/api/test/db.ts` aplica `prisma migrate deploy` uma vez e trunca as tabelas entre testes). Cada teste de serviço monta o módulo Nest com `Test.createTestingModule`.

### Tarefa 7: Esqueleto da API, contas e categorias

**Files:** Create `apps/api/src/{main.ts,app.module.ts}`, `apps/api/src/common/{prisma.service.ts,api-key.guard.ts,zod.pipe.ts,current-user.ts}`, `apps/api/src/modules/accounts/*`, `apps/api/src/modules/categories/*`, `apps/api/test/db.ts`, `apps/api/Dockerfile`, `apps/api/tsconfig.json`; Modify `apps/api/package.json`, `docker-compose.yml` (só o serviço `api`).

**Interfaces — Produces:**
- `PrismaService` (estende o client gerado, `onModuleInit` conecta), global.
- `ApiKeyGuard` global: compara `x-api-key` com `API_STATIC_KEY` em tempo constante (`crypto.timingSafeEqual`); falta ou divergência → 401.
- `ZodPipe(schema)` → 400 `{ mensagem }` com o primeiro erro em português.
- `usuarioAtualId(prisma): Promise<string>` — MVP: o único usuário do seed (lança se não existir).
- `AccountsService.saldoCentavos(accountId): Promise<number>` conforme a regra de saldo do design.
- Serviço `api` no compose: build de `apps/api/Dockerfile` (contexto raiz para enxergar `packages/shared`), `env_file: .env`, `DATABASE_URL` sobrescrito para o host `db`, `depends_on: db (healthy)`, porta `127.0.0.1:3001:3001`, comando que roda `prisma migrate deploy` e inicia a API.

- [ ] **Step 1: testes que falham** em `accounts.service.test.ts` e `categories.service.test.ts`: criar cartão sem `cartao` → erro 400; criar cartão com dias → retorna `cartao.diaFechamento`; saldo de conta corrente = saldo inicial + receita confirmada − gasto confirmado − transferência de saída + transferência de entrada (valores: 100000 + 5000 − 2000 − 30000 + 0 = 73000), ignorando `prevista` e `cancelada`; DELETE de categoria com lançamento → 409; sem `x-api-key` → 401 (teste e2e com `supertest` ou `fetch` no app iniciado).
- [ ] **Step 2:** `bun test apps/api` — FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `bun test apps/api` — PASS. `docker compose up -d --build api` e `curl -s -H "x-api-key: $API_STATIC_KEY" http://127.0.0.1:3001/api/accounts` — Expected: JSON com as 3 contas do seed.

### Tarefa 8: Faturas e lançamentos à vista

**Files:** Create `apps/api/src/modules/transactions/{transactions.module.ts,transactions.controller.ts,transactions.service.ts,invoices.service.ts,invoices.controller.ts,*.test.ts}`.

**Interfaces — Produces:**
- `InvoicesService.buscarOuCriar(tx: Prisma.TransactionClient, accountId: string, mesReferencia: Mes): Promise<Invoice>` (usa `datasDaFatura`).
- `InvoicesService.garantirNaoPaga(invoice)` → 409 `"Fatura de MM/AAAA já está paga"`.
- `InvoicesService.pagar(invoiceId, { contaOrigemId, data })` — cria `transferencia` origem→cartão com `invoiceId`, marca `paga`, numa transação.
- `TransactionsService.criar(input: LancamentoCriar, origem: Origem): Promise<Transaction>` — usado também pelo bot. Calcula `mesCompetencia`; em cartão vincula a fatura; status `prevista` se `dataCompra > hojeSP()`, senão `confirmada`.
- `TransactionsService.atualizar`/`cancelar` → 409 se o lançamento estiver em fatura `fechada` ou `paga`.

- [ ] **Step 1: testes que falham:** compra no Nubank em `2026-11-03` → fatura `2026-11`, competência `2026-11`; em `2026-11-04` → `2026-12`; compra no débito → competência do mês da compra e sem fatura; compra retroativa numa fatura `fechada` → aceita e entra no total; numa fatura `paga` → 409; pagar fatura cria transferência e marca `paga`; editar lançamento de fatura fechada → 409; data futura → `prevista`.
- [ ] **Step 2–4:** FAIL → implementar → `bun test apps/api` PASS.

### Tarefa 9: Parcelamentos, recorrências, receitas e job diário

**Files:** Create `apps/api/src/modules/{installments,recurrences,incomes,jobs}/*` (módulo, controller, service, testes).

**Interfaces — Produces:**
- `InstallmentsService.criar(input: ParcelamentoCriar, origem: Origem)` — só `cartao` (senão 400); usa `planejarParcelas`; cria compra-mãe + faturas + linhas `prevista` numa transação.
- `InstallmentsService.antecipar(id, parcelaIds)` — move para `mesReferenciaDaCompra(hojeSP())`, atualiza `invoiceId`/`mesCompetencia`; parcela em fatura não aberta → 409.
- `InstallmentsService.cancelar(id)` — parcelas em faturas `aberta` → `cancelada`; compra-mãe `cancelada`.
- `RecurrencesService.criar/atualizar/cancelar` e `RecurrencesService.gerarPrevistas(hoje: DataISO)` — idempotente por `@@unique([recurrenceId, mesCompetencia])` (upsert ou `skipDuplicates`); atualizar valor muda só `prevista` com `dataCompra >= hoje`.
- `IncomesService.listarPrevistas()`, `IncomesService.confirmar(id)`.
- `DailyJob.executar(hoje: DataISO)` — em ordem: gera previstas; fecha faturas com `dataFechamento < hoje` e confirma suas parcelas; confirma gastos `prevista` não parcelados com `dataCompra <= hoje`; marca compras `quitada` quando todas as parcelas restantes estão em faturas pagas. Agendado com `@Cron("5 0 * * *", { timeZone: "America/Sao_Paulo" })` e chamado em `onApplicationBootstrap`.

- [ ] **Step 1: testes que falham:** criar 36000 em 3x a partir de `2026-11-04` → 3 linhas 12000 em faturas `2026-12`, `2027-01`, `2027-02`; 5 de 10 pagas → 5 linhas a partir de `2026-11` (com hoje `2026-10-18`); parcelamento em conta corrente → 400; antecipar parcela 3 → fatura atual; cancelar com parcela 1 em fatura fechada → parcela 1 permanece, 2 e 3 `cancelada`; `executar("2026-10-18")` duas vezes → mesmo número de linhas; `executar("2026-10-28")` após `executar("2026-10-18")` sem execuções intermediárias → faturas vencidas fechadas e gastos do período confirmados; receita recorrente continua `prevista` após o dia; mudar valor da recorrência altera só a prevista futura.
- [ ] **Step 2–4:** FAIL → implementar → PASS.

### Tarefa 10: Painel do mês

**Files:** Create `apps/api/src/modules/dashboard/*` e `packages/shared/src/schemas/painel.ts` (único arquivo do shared que esta tarefa pode tocar, para a web consumir o tipo); Modify `packages/shared/src/index.ts` (só exportar `PainelMes`).

**Interfaces — Produces:**
```ts
interface PainelMes {
  mes: Mes;
  receitas: { previstasCentavos: number; recebidasCentavos: number };
  gastos: { previstosCentavos: number; confirmadosCentavos: number };
  parcelasDoMesCentavos: number;
  recorrenciasDoMesCentavos: number;
  faturasAbertas: { invoiceId: string; conta: string; mesReferencia: Mes; dataVencimento: DataISO; totalCentavos: number }[];
  gastosPorCategoria: { categoria: string; cor: string; totalCentavos: number }[];
  saldoProjetadoCentavos: number; // receitas (previstas+recebidas) − gastos (previstos+confirmados)
}
```
- [ ] **Step 1–4:** teste com um mês semeado (1 receita prevista 500000, 1 recebida 100000, gasto confirmado 20000, parcela 12000, recorrência 5000, 1 cancelado 9999) → `saldoProjetadoCentavos = 563000`, cancelado ignorado, transferências ignoradas. FAIL → implementar → PASS.

**Checkpoint (fim da Camada 3):** `bun test && bun run typecheck`, `docker compose up -d --build api` saudável; aprovação de commit.

---

## Camada 4 — Bot e Front (2 subagentes em paralelo)

### Tarefa 11 (Bot): interpretação, rascunho, confirmação e comandos

**Files:** Create `apps/api/src/modules/bot/{bot.module.ts,telegram.service.ts,interpreter.service.ts,drafts.service.ts,commands.service.ts,messages.ts,*.test.ts}`; Modify `apps/api/src/app.module.ts` (só importar `BotModule`), `apps/api/package.json` (deps `grammy`, `@anthropic-ai/sdk`).

**Interfaces:**
- Consumes: `TransactionsService.criar`, `InstallmentsService.criar/cancelar`, `RecurrencesService.criar/cancelar`, `TransactionsService.cancelar`, `DashboardService.painel(mes)`, `InvoicesService` (listagem de abertas), schemas de `@financeiro/shared`.
- Produces: `InterpreterService.interpretar(texto: string, contexto: { contas: string[]; categorias: string[]; hoje: DataISO; rascunhoAnterior?: InterpretacaoBot }): Promise<InterpretacaoBot | null>` — Claude Haiku mais recente (verifique o id exato no Context7/claude-api; preferido `claude-haiku-5-5`) com `tool_choice` forçando a tool `registrar_lancamento`; saída validada por `interpretacaoBotSchema`; inválido → `null`. Constante do modelo em `messages.ts` ou config, não inline.

Fluxo (`telegram.service.ts`, long polling, iniciado em `onApplicationBootstrap`, desligado em `onModuleDestroy`):
1. `chat.id !== TELEGRAM_ALLOWED_CHAT_ID` → ignora sem responder.
2. Foto/áudio → "Ainda não consigo ler fotos ou áudios nesta versão."
3. Texto → interpretar → `null`: "Não entendi. Pode reformular? Ex.: 'mercado 120 no Nubank'".
4. `campos_faltando` não vazio ou conta/categoria fora das cadastradas → pergunta pelo campo (lista as opções existentes); a resposta reinterpreta com `rascunhoAnterior`. Nunca cadastra conta ou categoria.
5. Completo → grava `BotMessage` `aguardando` e responde com resumo (`formatarCentavos`, conta, categoria, forma, parcelas, data) + botões inline **Confirmar / Editar / Cancelar** (callback data com o id do `BotMessage`).
6. Confirmar → cria via o serviço certo (`a_vista` → transação, `parcelado` → parcelamento com `parcelas_pagas`, `recorrente` → recorrência), `origem: bot`, marca `confirmada`; erro 409 (fatura paga) → mostra a mensagem. Cancelar → `descartada`. Editar → "Me diga o que corrigir" e a próxima mensagem reinterpreta com o rascunho.
7. Comandos: `/resumo` (painel do mês atual), `/fatura` (faturas abertas por cartão: total e vencimento), `/recorrentes` (ativas com valor e dia), `/desfazer` (cancela o último `BotMessage` confirmado ainda não desfeito: transação, parcelamento inteiro ou recorrência; nada a desfazer → avisa).

- [ ] **Step 1: testes que falham** (Anthropic e Telegram com dublês injetados; serviços reais contra o banco de teste): chat não autorizado não chama o interpretador; interpretação inválida responde pedido de reformulação; conta desconhecida pergunta e não cria conta; rascunho só vira transação após confirmar; `parcelas_pagas: 5` gera 5 parcelas; `/desfazer` após parcelamento cancela a compra; resposta do `/resumo` usa os valores do `DashboardService`.
- [ ] **Step 2–4:** FAIL → implementar → `bun test apps/api` PASS.
- [ ] **Step 5 (manual, com o dono):** `docker compose up -d --build api`, mandar "mercado 120 no Nubank" ao bot — Expected: resumo com botões; Confirmar grava; `/desfazer` cancela.

### Tarefa 12 (Front): esqueleto, proxy, PWA e telas

**Files:** Create `apps/web/` inteiro (via `bun create next-app` com TypeScript, App Router, Tailwind, `src/`), `apps/web/src/app/api/[...path]/route.ts`, `apps/web/src/lib/api.ts`, `apps/web/src/app/manifest.ts`, service worker Serwist, `apps/web/Dockerfile`; Modify `docker-compose.yml` (só o serviço `web`).

**Interfaces:**
- Consumes: rotas REST da seção Contrato; tipos e schemas de `@financeiro/shared` (incluindo `PainelMes`).
- Proxy: repassa método, query e corpo para `${API_URL}/api/<path>` adicionando `x-api-key` do ambiente do servidor; `API_STATIC_KEY` e `API_URL` **nunca** com prefixo `NEXT_PUBLIC_`. Acrescentar `API_URL` ao `.env.example` (`http://api:3001` no compose).
- Serviço `web` no compose: `output: "standalone"`, porta `127.0.0.1:3000:3000`, `depends_on: api`.

Telas (shadcn/ui, TanStack Query, formulários validados com os schemas do shared, valores exibidos com `formatarCentavos`, entrada de valor em reais convertida com `reaisParaCentavos`):
`/` painel do mês (seletor de mês, cartões de totais, faturas abertas, gráfico por categoria com Recharts) · `/lancamentos` · `/contas` (contas e cartões) · `/categorias` · `/faturas` e `/faturas/[id]` (itens, pagar) · `/parcelamentos` (criar com "parcelas já pagas", antecipar, cancelar) · `/recorrencias` · `/receitas` (previstas, marcar recebida). Erros 409 da API aparecem como mensagem ao usuário.

- [ ] **Step 1:** Teste do proxy (`route.test.ts`): requisição sem chave no navegador chega à API com `x-api-key`; o corpo de resposta e o status são repassados.
- [ ] **Step 2–4:** FAIL → implementar → `bun test apps/web` PASS.
- [ ] **Step 5:** `cd apps/web && bun run build` (typecheck + build) — Expected: exit 0. `docker compose up -d --build web`, abrir `http://localhost:3000` — Expected: painel carrega com dados do seed; DevTools → Application mostra manifest válido e service worker ativo; o navegador oferece "Instalar app". Nenhuma ocorrência da `API_STATIC_KEY` no JS do cliente (`grep -r "$API_STATIC_KEY" apps/web/.next/static` vazio).

**Checkpoint (fim da Camada 4):** suíte completa, `docker compose up -d --build` com os 4 serviços saudáveis; aprovação de commit.

---

## Camada 5 — Revisão final (1 subagente, somente leitura)

### Tarefa 13: Revisão completa

- [ ] **Step 1:** Revisor independente lê `docs/financeiro.md`, o design e todo o código; verifica cada regra de negócio da Fase 1 e cada decisão "minha decisão" do design, os itens da Review Focus, os antiobjetivos, o limite de 600 linhas, `strict`, ausência de `any`/TODO, e que nada das Fases 2–4 entrou.
- [ ] **Step 2:** Orquestrador roda `bun test && bun run typecheck && docker compose up -d --build` e um fluxo manual de ponta a ponta (bot + web).
- [ ] **Step 3:** Correções viram tarefas pela camada dona do arquivo; nova revisão só do que mudou. Commit final com aprovação do dono.
