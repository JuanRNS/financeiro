import "reflect-metadata";
import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { Logger } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { TestingModule } from "@nestjs/testing";
import { TEMPO_PREPARO_MS, criarUsuario, limparBanco, prepararBanco } from "../../../test/db";
import { criarCategoria, criarCorrente, criarNubank, relogioFixo } from "../../../test/fixtures";
import { PrismaModule } from "../../common/prisma.module";
import { PrismaService } from "../../common/prisma.service";
import { Relogio } from "../../common/relogio";
import { RelogioModule } from "../../common/relogio.module";
import { InstallmentsModule } from "../installments/installments.module";
import { InstallmentsService } from "../installments/installments.service";
import { RecurrencesService } from "../recurrences/recurrences.service";
import { TransactionsService } from "../transactions/transactions.service";
import { DailyJob } from "./daily-job";
import { JobsModule } from "./jobs.module";

let modulo: TestingModule;
let prisma: PrismaService;
let job: DailyJob;
let parcelamentos: InstallmentsService;
let recorrencias: RecurrencesService;
let lancamentos: TransactionsService;
let userId: string;
let corrente: string;
let inter: string;
let mercado: string;
let salario: string;

beforeAll(async () => {
  await prepararBanco();
  modulo = await Test.createTestingModule({ imports: [PrismaModule, RelogioModule, JobsModule, InstallmentsModule] })
    .overrideProvider(Relogio)
    .useValue(relogioFixo)
    .compile();
  await modulo.init();
  prisma = modulo.get(PrismaService);
  job = modulo.get(DailyJob);
  parcelamentos = modulo.get(InstallmentsService);
  recorrencias = modulo.get(RecurrencesService);
  lancamentos = modulo.get(TransactionsService);
}, TEMPO_PREPARO_MS);

afterAll(() => modulo.close());

beforeEach(async () => {
  await limparBanco(prisma);
  userId = await criarUsuario(prisma);
  corrente = await criarCorrente(prisma, userId);
  // Inter fecha dia 25 e vence dia 5: a fatura 2026-11 fecha em 2026-10-25.
  inter = (
    await prisma.account.create({
      data: { userId, nome: "Inter", tipo: "cartao", creditCard: { create: { diaFechamento: 25, diaVencimento: 5, limite: 500000 } } },
    })
  ).id;
  mercado = await criarCategoria(prisma, userId);
  salario = await criarCategoria(prisma, userId, "receita");
});

const gasto = (accountId: string, dataCompra: string) =>
  ({ tipo: "gasto", accountId, categoryId: mercado, valorCentavos: 1000, descricao: "Mercado", dataCompra }) as const;

async function statusDe(id: string): Promise<string> {
  return (await prisma.transaction.findUniqueOrThrow({ where: { id } })).status;
}

async function montarCenario(): Promise<{ cartao: string; debito: string; parcelamento: string; receita: string }> {
  const cartao = await lancamentos.criar(gasto(inter, "2026-10-20"), "web");
  const debito = await lancamentos.criar(gasto(corrente, "2026-10-25"), "web");
  const parcelamento = await parcelamentos.criar(
    { accountId: inter, categoryId: mercado, descricao: "TV", totalCentavos: 30000, qtdParcelas: 3, parcelasPagas: 0, dataCompra: "2026-10-20" },
    "web",
  );
  const receita = await recorrencias.criar({ accountId: corrente, categoryId: salario, descricao: "Salário", valorCentavos: 500000, diaDoMes: 20, inicio: "2026-10-01" });
  return { cartao: cartao.id, debito: debito.id, parcelamento: parcelamento.id, receita: receita.id };
}

test("executar duas vezes no mesmo dia não duplica nada", async () => {
  await montarCenario();
  await job.executar("2026-10-18");
  const linhas = await prisma.transaction.count();
  const faturas = await prisma.invoice.count();
  const segunda = await job.executar("2026-10-18");
  expect(await prisma.transaction.count()).toBe(linhas);
  expect(await prisma.invoice.count()).toBe(faturas);
  expect(segunda).toEqual({ previstasGeradas: 0, faturasFechadas: 0, lancamentosConfirmados: 0, comprasQuitadas: 0 });
});

test("executar dias depois recupera os dias perdidos", async () => {
  const cenario = await montarCenario();
  await job.executar("2026-10-18");
  expect(await statusDe(cenario.debito)).toBe("prevista");
  const resumo = await job.executar("2026-10-28");
  expect(resumo.faturasFechadas).toBe(1);
  const fatura = await prisma.invoice.findUniqueOrThrow({ where: { accountId_mesReferencia: { accountId: inter, mesReferencia: "2026-11" } } });
  expect(fatura.status).toBe("fechada");
  expect(await statusDe(cenario.cartao)).toBe("confirmada");
  expect(await statusDe(cenario.debito)).toBe("prevista");
  const parcelas = await prisma.transaction.findMany({ where: { installmentPurchaseId: cenario.parcelamento }, orderBy: { parcelaNumero: "asc" } });
  expect(parcelas.map((p) => p.status)).toEqual(["confirmada", "prevista", "prevista"]);
});

test("receita recorrente continua prevista depois do dia", async () => {
  const { receita } = await montarCenario();
  await job.executar("2026-10-28");
  const linhas = await prisma.transaction.findMany({ where: { recurrenceId: receita }, orderBy: { dataCompra: "asc" } });
  expect(linhas.map((l) => [l.mesCompetencia, l.status])).toEqual([
    ["2026-10", "prevista"],
    ["2026-11", "prevista"],
  ]);
});

test("gasto recorrente continua pendente depois da data e o mês seguinte é gerado", async () => {
  const aluguel = await recorrencias.criar({ accountId: corrente, categoryId: mercado, descricao: "Aluguel", valorCentavos: 150000, diaDoMes: 20, inicio: "2026-10-01" });
  await job.executar("2026-11-01");
  const linhas = await prisma.transaction.findMany({ where: { recurrenceId: aluguel.id }, orderBy: { dataCompra: "asc" } });
  expect(linhas.map((l) => [l.mesCompetencia, l.status])).toEqual([
    ["2026-10", "prevista"],
    ["2026-11", "prevista"],
    ["2026-12", "prevista"],
  ]);
});

test("compra vira quitada quando todas as parcelas restantes estão em faturas pagas", async () => {
  const { id, parcelas } = await parcelamentos.criar(
    { accountId: inter, categoryId: mercado, descricao: "Fone", totalCentavos: 20000, qtdParcelas: 2, parcelasPagas: 0, dataCompra: "2026-10-20" },
    "web",
  );
  await prisma.invoice.updateMany({ where: { id: parcelas[0]?.invoiceId ?? "" }, data: { status: "paga" } });
  expect((await job.executar("2026-10-28")).comprasQuitadas).toBe(0);
  await prisma.invoice.updateMany({ where: { id: parcelas[1]?.invoiceId ?? "" }, data: { status: "paga" } });
  expect((await job.executar("2026-10-28")).comprasQuitadas).toBe(1);
  expect((await prisma.installmentPurchase.findUniqueOrThrow({ where: { id } })).status).toBe("quitada");
});

test("gasto de data futura em fatura paga antecipadamente espera o seu dia", async () => {
  const nubank = await criarNubank(prisma, userId);
  const compra = await lancamentos.criar(gasto(nubank, "2026-10-25"), "web");
  await prisma.invoice.update({ where: { id: compra.invoiceId ?? "" }, data: { status: "paga" } });
  await job.executar("2026-10-20");
  expect(await statusDe(compra.id)).toBe("prevista");
  await job.executar("2026-10-25");
  expect(await statusDe(compra.id)).toBe("confirmada");
});

test("falha em uma recorrência é registrada e não impede as demais nem os outros passos", async () => {
  const erros = spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
  try {
    const boa = await recorrencias.criar({ accountId: corrente, categoryId: mercado, descricao: "Aluguel", valorCentavos: 150000, diaDoMes: 20, inicio: "2026-10-01" });
    const debito = await lancamentos.criar(gasto(corrente, "2026-10-25"), "web");
    // Dia 0 é um dado corrompido (a API não aceita): a data da ocorrência fica inválida e o Prisma recusa.
    const quebrada = await prisma.recurrence.create({
      data: { userId, accountId: corrente, categoryId: mercado, descricao: "Quebrada", valorCentavos: 100, diaDoMes: 0, inicio: new Date("2026-10-01") },
    });
    const resumo = await job.executar("2026-11-01");
    expect(resumo.previstasGeradas).toBe(1);
    expect(await prisma.transaction.count({ where: { recurrenceId: boa.id } })).toBe(3);
    expect(await statusDe(debito.id)).toBe("prevista");
    expect(erros).toHaveBeenCalledWith(expect.stringContaining(quebrada.id), expect.anything());
  } finally {
    erros.mockRestore();
  }
});
