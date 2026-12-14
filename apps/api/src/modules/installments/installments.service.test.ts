import "reflect-metadata";
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { BadRequestException, ConflictException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { TestingModule } from "@nestjs/testing";
import { TEMPO_PREPARO_MS, criarUsuario, limparBanco, prepararBanco } from "../../../test/db";
import { criarCategoria, criarCorrente, criarNubank, relogioFixo } from "../../../test/fixtures";
import { PrismaModule } from "../../common/prisma.module";
import { PrismaService } from "../../common/prisma.service";
import { Relogio } from "../../common/relogio";
import { RelogioModule } from "../../common/relogio.module";
import { TransactionsService } from "../transactions/transactions.service";
import { InstallmentsModule } from "./installments.module";
import { InstallmentsService } from "./installments.service";

let modulo: TestingModule;
let prisma: PrismaService;
let parcelamentos: InstallmentsService;
let lancamentos: TransactionsService;
let userId: string;
let nubank: string;
let celular: string;

beforeAll(async () => {
  await prepararBanco();
  modulo = await Test.createTestingModule({ imports: [PrismaModule, RelogioModule, InstallmentsModule] })
    .overrideProvider(Relogio)
    .useValue(relogioFixo)
    .compile();
  await modulo.init();
  prisma = modulo.get(PrismaService);
  parcelamentos = modulo.get(InstallmentsService);
  lancamentos = modulo.get(TransactionsService);
}, TEMPO_PREPARO_MS);

afterAll(() => modulo.close());

beforeEach(async () => {
  await limparBanco(prisma);
  userId = await criarUsuario(prisma);
  nubank = await criarNubank(prisma, userId);
  celular = await criarCategoria(prisma, userId);
});

const compra = (dataCompra: string, totalCentavos = 36000, qtdParcelas = 3, parcelasPagas = 0) => ({
  accountId: nubank,
  categoryId: celular,
  descricao: "Celular",
  totalCentavos,
  qtdParcelas,
  parcelasPagas,
  dataCompra,
});

async function mesDaFatura(invoiceId: string): Promise<string> {
  return (await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } })).mesReferencia;
}

test("36000 em 3x a partir de 2026-11-04 gera 3 parcelas de 12000 em faturas consecutivas", async () => {
  const parcelamento = await parcelamentos.criar(compra("2026-11-04"), "bot");
  expect(parcelamento).toMatchObject({ status: "ativa", valorTotalCentavos: 36000, qtdParcelas: 3, dataCompra: "2026-11-04" });
  expect(parcelamento.parcelas.map((p) => [p.numero, p.valorCentavos, p.mesCompetencia, p.status])).toEqual([
    [1, 12000, "2026-12", "prevista"],
    [2, 12000, "2027-01", "prevista"],
    [3, 12000, "2027-02", "prevista"],
  ]);
  expect(await Promise.all(parcelamento.parcelas.map((p) => mesDaFatura(p.invoiceId)))).toEqual(["2026-12", "2027-01", "2027-02"]);
  const linhas = await prisma.transaction.findMany({ where: { installmentPurchaseId: parcelamento.id }, orderBy: { parcelaNumero: "asc" } });
  expect(linhas.map((l) => l.descricao)).toEqual(["Celular (1/3)", "Celular (2/3)", "Celular (3/3)"]);
  expect(linhas.every((l) => l.tipo === "gasto" && l.origem === "bot" && l.categoryId === celular)).toBe(true);
});

test("5 de 10 já pagas gera só as 5 restantes a partir da fatura aberta", async () => {
  const parcelamento = await parcelamentos.criar(compra("2026-05-01", 100000, 10, 5), "web");
  expect(parcelamento.parcelas.map((p) => p.numero)).toEqual([6, 7, 8, 9, 10]);
  expect(parcelamento.parcelas.map((p) => p.mesCompetencia)).toEqual(["2026-11", "2026-12", "2027-01", "2027-02", "2027-03"]);
});

test("parcelamento fora do cartão responde 400", async () => {
  const corrente = await criarCorrente(prisma, userId);
  const erro = await parcelamentos.criar({ ...compra("2026-11-04"), accountId: corrente }, "web").catch((e: unknown) => e);
  expect(erro).toBeInstanceOf(BadRequestException);
});

test("categoria de receita responde 400", async () => {
  const salario = await criarCategoria(prisma, userId, "receita");
  const erro = await parcelamentos.criar({ ...compra("2026-11-04"), categoryId: salario }, "web").catch((e: unknown) => e);
  expect(erro).toBeInstanceOf(BadRequestException);
});

test("parcela que cairia em fatura paga responde 409 e nada é criado", async () => {
  const fatura = await prisma.invoice.create({
    data: { accountId: nubank, mesReferencia: "2027-01", dataFechamento: new Date("2027-01-03"), dataVencimento: new Date("2027-01-10"), status: "paga" },
  });
  expect(await parcelamentos.criar(compra("2026-11-04"), "web").catch((e: unknown) => e)).toBeInstanceOf(ConflictException);
  expect(await prisma.installmentPurchase.count()).toBe(0);
  expect(await prisma.transaction.count({ where: { invoiceId: fatura.id } })).toBe(0);
});

test("antecipar a parcela 3 move para a fatura atual", async () => {
  const { id, parcelas } = await parcelamentos.criar(compra("2026-11-04"), "web");
  const terceira = parcelas[2]?.id ?? "";
  const antecipado = await parcelamentos.antecipar(id, [terceira]);
  const movida = antecipado.parcelas.find((p) => p.id === terceira);
  expect(movida?.mesCompetencia).toBe("2026-11");
  expect(await mesDaFatura(movida?.invoiceId ?? "")).toBe("2026-11");
  expect(antecipado.parcelas.map((p) => p.mesCompetencia)).toEqual(["2026-12", "2027-01", "2026-11"]);
});

test("antecipar parcela em fatura fechada responde 409", async () => {
  const { id, parcelas } = await parcelamentos.criar(compra("2026-10-01"), "web");
  const primeira = parcelas[0];
  expect(await mesDaFatura(primeira?.invoiceId ?? "")).toBe("2026-10");
  expect(await parcelamentos.antecipar(id, [primeira?.id ?? ""]).catch((e: unknown) => e)).toBeInstanceOf(ConflictException);
});

test("cancelar mantém a parcela da fatura fechada e cancela as demais", async () => {
  const { id } = await parcelamentos.criar(compra("2026-10-01"), "web");
  const cancelado = await parcelamentos.cancelar(id);
  expect(cancelado.status).toBe("cancelada");
  expect(cancelado.parcelas.map((p) => p.status)).toEqual(["confirmada", "cancelada", "cancelada"]);
  expect(await parcelamentos.cancelar(id).catch((e: unknown) => e)).toBeInstanceOf(ConflictException);
});

test("parcela não pode ser editada nem cancelada pela rota de lançamentos", async () => {
  const { parcelas } = await parcelamentos.criar(compra("2026-11-04"), "web");
  const parcela = parcelas[0]?.id ?? "";
  const erro = await lancamentos.atualizar(parcela, { valorCentavos: 1 }).catch((e: unknown) => e);
  expect(erro).toBeInstanceOf(ConflictException);
  expect((erro as ConflictException).message).toBe("Altere pelo parcelamento");
  expect(await lancamentos.cancelar(parcela).catch((e: unknown) => e)).toBeInstanceOf(ConflictException);
});

test("listar devolve os parcelamentos com as parcelas", async () => {
  await parcelamentos.criar(compra("2026-11-04"), "web");
  const lista = await parcelamentos.listar();
  expect(lista).toHaveLength(1);
  expect(lista[0]?.parcelas).toHaveLength(3);
});
