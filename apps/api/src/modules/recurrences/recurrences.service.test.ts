import "reflect-metadata";
import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { BadRequestException, ConflictException, Logger } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { TestingModule } from "@nestjs/testing";
import { TEMPO_PREPARO_MS, criarUsuario, limparBanco, prepararBanco } from "../../../test/db";
import { criarCategoria, criarCorrente, criarNubank, relogioFixo } from "../../../test/fixtures";
import { PrismaModule } from "../../common/prisma.module";
import { PrismaService } from "../../common/prisma.service";
import { Relogio } from "../../common/relogio";
import { RelogioModule } from "../../common/relogio.module";
import { paraDataISO } from "../transactions/datas";
import { TransactionsService } from "../transactions/transactions.service";
import { RecurrencesModule } from "./recurrences.module";
import { RecurrencesService } from "./recurrences.service";

let modulo: TestingModule;
let prisma: PrismaService;
let recorrencias: RecurrencesService;
let lancamentos: TransactionsService;
let userId: string;
let corrente: string;
let nubank: string;
let aluguel: string;

beforeAll(async () => {
  await prepararBanco();
  modulo = await Test.createTestingModule({ imports: [PrismaModule, RelogioModule, RecurrencesModule] })
    .overrideProvider(Relogio)
    .useValue(relogioFixo)
    .compile();
  await modulo.init();
  prisma = modulo.get(PrismaService);
  recorrencias = modulo.get(RecurrencesService);
  lancamentos = modulo.get(TransactionsService);
}, TEMPO_PREPARO_MS);

afterAll(() => modulo.close());

// Ocorrências puladas em fatura paga geram aviso; o espião mantém a saída dos testes limpa.
const avisos = spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

beforeEach(async () => {
  avisos.mockClear();
  await limparBanco(prisma);
  userId = await criarUsuario(prisma);
  corrente = await criarCorrente(prisma, userId);
  nubank = await criarNubank(prisma, userId);
  aluguel = await criarCategoria(prisma, userId);
});

const recorrencia = (diaDoMes: number, accountId = corrente, categoryId = aluguel) => ({
  accountId,
  categoryId,
  descricao: "Aluguel",
  valorCentavos: 150000,
  diaDoMes,
  inicio: "2026-09-01",
});

async function linhas(recurrenceId: string): Promise<{ data: string; mes: string; status: string; valor: number }[]> {
  const transacoes = await prisma.transaction.findMany({ where: { recurrenceId }, orderBy: { dataCompra: "asc" } });
  return transacoes.map((t) => ({ data: paraDataISO(t.dataCompra), mes: t.mesCompetencia, status: t.status, valor: t.valorCentavos }));
}

test("criar gera as previstas do mês atual e do próximo", async () => {
  const criada = await recorrencias.criar(recorrencia(20));
  expect(criada).toMatchObject({ status: "ativa", inicio: "2026-09-01", fim: null, diaDoMes: 20 });
  expect(await linhas(criada.id)).toEqual([
    { data: "2026-10-20", mes: "2026-10", status: "prevista", valor: 150000 },
    { data: "2026-11-20", mes: "2026-11", status: "prevista", valor: 150000 },
  ]);
});

test("gerarPrevistas é idempotente e avança com o mês", async () => {
  const criada = await recorrencias.criar(recorrencia(20));
  expect(await recorrencias.gerarPrevistas("2026-10-18")).toBe(0);
  expect(await recorrencias.gerarPrevistas("2026-11-02")).toBe(1);
  expect((await linhas(criada.id)).map((l) => l.mes)).toEqual(["2026-10", "2026-11", "2026-12"]);
});

test("no cartão a ocorrência entra na fatura da data e pula fatura paga", async () => {
  await prisma.invoice.create({
    data: { accountId: nubank, mesReferencia: "2026-12", dataFechamento: new Date("2026-12-03"), dataVencimento: new Date("2026-12-10"), status: "paga" },
  });
  const criada = await recorrencias.criar(recorrencia(20, nubank));
  const geradas = await prisma.transaction.findMany({ where: { recurrenceId: criada.id }, include: { invoice: true } });
  expect(geradas.map((g) => [paraDataISO(g.dataCompra), g.mesCompetencia, g.invoice?.mesReferencia])).toEqual([["2026-10-20", "2026-11", "2026-11"]]);
  expect(avisos).toHaveBeenCalledTimes(1);
  expect(avisos.mock.calls[0]?.[0]).toBe(`recorrência ${criada.id}: ocorrência de 2026-11-20 pulada, a fatura 2026-12 já está paga`);
});

test("receita recorrente em cartão responde 400", async () => {
  const salario = await criarCategoria(prisma, userId, "receita");
  expect(await recorrencias.criar(recorrencia(5, nubank, salario)).catch((e: unknown) => e)).toBeInstanceOf(BadRequestException);
});

test("receita recorrente gera linhas de receita", async () => {
  const salario = await criarCategoria(prisma, userId, "receita");
  const criada = await recorrencias.criar(recorrencia(5, corrente, salario));
  const geradas = await prisma.transaction.findMany({ where: { recurrenceId: criada.id } });
  expect(geradas.map((g) => g.tipo)).toEqual(["receita", "receita"]);
});

test("mudar o valor altera só a prevista futura", async () => {
  const criada = await recorrencias.criar(recorrencia(5));
  await prisma.transaction.updateMany({ where: { recurrenceId: criada.id, mesCompetencia: "2026-10" }, data: { status: "confirmada" } });
  const atualizada = await recorrencias.atualizar(criada.id, { valorCentavos: 160000, descricao: "Aluguel novo" });
  expect(atualizada.valorCentavos).toBe(160000);
  expect(await linhas(criada.id)).toEqual([
    { data: "2026-10-05", mes: "2026-10", status: "confirmada", valor: 150000 },
    { data: "2026-11-05", mes: "2026-11", status: "prevista", valor: 160000 },
  ]);
});

test("mudar o dia do mês refaz as previstas futuras", async () => {
  const criada = await recorrencias.criar(recorrencia(20));
  await recorrencias.atualizar(criada.id, { diaDoMes: 25 });
  expect((await linhas(criada.id)).map((l) => [l.data, l.status])).toEqual([
    ["2026-10-25", "prevista"],
    ["2026-11-25", "prevista"],
  ]);
});

test("novo fim remove as previstas depois dele; fim antes do início responde 400", async () => {
  const criada = await recorrencias.criar(recorrencia(20));
  expect(await recorrencias.atualizar(criada.id, { fim: "2026-08-31" }).catch((e: unknown) => e)).toBeInstanceOf(BadRequestException);
  await recorrencias.atualizar(criada.id, { fim: "2026-10-31" });
  expect((await linhas(criada.id)).map((l) => l.data)).toEqual(["2026-10-20"]);
  await recorrencias.atualizar(criada.id, { fim: null });
  expect((await linhas(criada.id)).map((l) => l.data)).toEqual(["2026-10-20", "2026-11-20"]);
});

test("categoria de outro tipo na edição responde 400", async () => {
  const criada = await recorrencias.criar(recorrencia(20));
  const salario = await criarCategoria(prisma, userId, "receita");
  expect(await recorrencias.atualizar(criada.id, { categoryId: salario }).catch((e: unknown) => e)).toBeInstanceOf(BadRequestException);
});

test("cancelar marca a recorrência e as previstas futuras como canceladas", async () => {
  const criada = await recorrencias.criar(recorrencia(20));
  expect((await recorrencias.cancelar(criada.id)).status).toBe("cancelada");
  expect((await linhas(criada.id)).map((l) => l.status)).toEqual(["cancelada", "cancelada"]);
  expect(await recorrencias.cancelar(criada.id).catch((e: unknown) => e)).toBeInstanceOf(ConflictException);
  expect(await recorrencias.gerarPrevistas("2026-11-02")).toBe(0);
});

test("linha de recorrência não pode ser alterada pela rota de lançamentos", async () => {
  const criada = await recorrencias.criar(recorrencia(20));
  const [linha] = await prisma.transaction.findMany({ where: { recurrenceId: criada.id } });
  const erro = await lancamentos.cancelar(linha?.id ?? "").catch((e: unknown) => e);
  expect(erro).toBeInstanceOf(ConflictException);
  expect((erro as ConflictException).message).toBe("Altere pela recorrência");
});

test("no cartão, duas ocorrências na mesma fatura geram as duas linhas e repetir não duplica", async () => {
  // Fecha dia 28 e vence dia 5: 2027-01-30 e 2027-02-28 caem ambas na fatura 2027-03.
  const cartao = await prisma.account.create({
    data: { userId, nome: "Fecha 28", tipo: "cartao", creditCard: { create: { diaFechamento: 28, diaVencimento: 5, limite: 500000 } } },
  });
  const criada = await recorrencias.criar(recorrencia(30, cartao.id));
  await recorrencias.gerarPrevistas("2027-01-15");
  const total = await prisma.transaction.count({ where: { recurrenceId: criada.id } });
  expect(await recorrencias.gerarPrevistas("2027-01-15")).toBe(0);
  expect(await prisma.transaction.count({ where: { recurrenceId: criada.id } })).toBe(total);
  const doAno = await prisma.transaction.findMany({
    where: { recurrenceId: criada.id, dataCompra: { gte: new Date("2027-01-01") } },
    include: { invoice: true },
    orderBy: { dataCompra: "asc" },
  });
  expect(doAno.map((t) => [paraDataISO(t.dataCompra), t.invoice?.mesReferencia])).toEqual([
    ["2027-01-30", "2027-03"],
    ["2027-02-28", "2027-03"],
  ]);
});

test("mudar o dia depois da linha do mês confirmada não cria segunda cobrança no mês", async () => {
  const criada = await recorrencias.criar(recorrencia(10));
  await prisma.transaction.updateMany({ where: { recurrenceId: criada.id, mesCompetencia: "2026-10" }, data: { status: "confirmada" } });
  await recorrencias.atualizar(criada.id, { diaDoMes: 27 });
  expect((await linhas(criada.id)).map((l) => [l.data, l.status])).toEqual([
    ["2026-10-10", "confirmada"],
    ["2026-11-27", "prevista"],
  ]);
});

test("prevista em fatura paga não muda ao editar nem ao cancelar a recorrência", async () => {
  const criada = await recorrencias.criar(recorrencia(20, nubank));
  const [linha] = await prisma.transaction.findMany({ where: { recurrenceId: criada.id } });
  await prisma.invoice.update({ where: { id: linha?.invoiceId ?? "" }, data: { status: "paga" } });
  await recorrencias.atualizar(criada.id, { valorCentavos: 99000 });
  await recorrencias.atualizar(criada.id, { diaDoMes: 21 });
  await recorrencias.cancelar(criada.id);
  expect(await prisma.transaction.findUniqueOrThrow({ where: { id: linha?.id ?? "" } })).toMatchObject({ valorCentavos: 150000, status: "prevista" });
});
