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
import { paraDataISO } from "./datas";
import { InvoicesService } from "./invoices.service";
import { TransactionsModule } from "./transactions.module";
import { TransactionsService } from "./transactions.service";

let modulo: TestingModule;
let prisma: PrismaService;
let lancamentos: TransactionsService;
let faturas: InvoicesService;
let userId: string;
let nubank: string;
let corrente: string;
let mercado: string;

beforeAll(async () => {
  await prepararBanco();
  modulo = await Test.createTestingModule({ imports: [PrismaModule, RelogioModule, TransactionsModule] })
    .overrideProvider(Relogio)
    .useValue(relogioFixo)
    .compile();
  await modulo.init();
  prisma = modulo.get(PrismaService);
  lancamentos = modulo.get(TransactionsService);
  faturas = modulo.get(InvoicesService);
}, TEMPO_PREPARO_MS);

afterAll(() => modulo.close());

beforeEach(async () => {
  await limparBanco(prisma);
  userId = await criarUsuario(prisma);
  nubank = await criarNubank(prisma, userId);
  corrente = await criarCorrente(prisma, userId);
  mercado = await criarCategoria(prisma, userId);
});

const gasto = (accountId: string, dataCompra: string, valorCentavos = 1000) =>
  ({ tipo: "gasto", accountId, categoryId: mercado, valorCentavos, descricao: "Mercado", dataCompra }) as const;

async function faturaDe(invoiceId: string | null): Promise<{ mesReferencia: string; status: string }> {
  return prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId ?? "" }, select: { mesReferencia: true, status: true } });
}

test("compra no Nubank no dia do fechamento cai na fatura do mês", async () => {
  const lancamento = await lancamentos.criar(gasto(nubank, "2026-11-03"), "web");
  expect(lancamento.mesCompetencia).toBe("2026-11");
  expect(await faturaDe(lancamento.invoiceId)).toEqual({ mesReferencia: "2026-11", status: "aberta" });
});

test("compra no Nubank depois do fechamento cai na fatura seguinte", async () => {
  const lancamento = await lancamentos.criar(gasto(nubank, "2026-11-04"), "bot");
  expect(lancamento.mesCompetencia).toBe("2026-12");
  expect((await faturaDe(lancamento.invoiceId)).mesReferencia).toBe("2026-12");
  expect(lancamento.origem).toBe("bot");
});

test("compra no débito usa o mês da compra e não tem fatura", async () => {
  const lancamento = await lancamentos.criar(gasto(corrente, "2026-10-10"), "web");
  expect(lancamento.mesCompetencia).toBe("2026-10");
  expect(lancamento.invoiceId).toBeNull();
  expect(lancamento.status).toBe("confirmada");
});

test("data futura fica prevista; hoje e passado ficam confirmados", async () => {
  expect((await lancamentos.criar(gasto(corrente, "2026-10-19"), "web")).status).toBe("prevista");
  expect((await lancamentos.criar(gasto(corrente, "2026-10-18"), "web")).status).toBe("confirmada");
  expect((await lancamentos.criar(gasto(nubank, "2026-10-01"), "web")).status).toBe("confirmada");
});

test("compra retroativa em fatura fechada é aceita e entra no total", async () => {
  const primeira = await lancamentos.criar(gasto(nubank, "2026-10-01", 1000), "web");
  expect(await faturaDe(primeira.invoiceId)).toEqual({ mesReferencia: "2026-10", status: "fechada" });
  const retroativa = await lancamentos.criar(gasto(nubank, "2026-09-20", 2500), "web");
  expect(retroativa.invoiceId).toBe(primeira.invoiceId);
  expect((await faturas.detalhar(primeira.invoiceId ?? "")).totalCentavos).toBe(3500);
});

test("compra em fatura paga responde 409 com o mês da fatura", async () => {
  const primeira = await lancamentos.criar(gasto(nubank, "2026-10-01"), "web");
  await prisma.invoice.update({ where: { id: primeira.invoiceId ?? "" }, data: { status: "paga" } });
  const erro = await lancamentos.criar(gasto(nubank, "2026-09-30"), "web").catch((e: unknown) => e);
  expect(erro).toBeInstanceOf(ConflictException);
  expect((erro as ConflictException).message).toBe("Fatura de 10/2026 já está paga");
});

test("editar ou cancelar lançamento de fatura fechada responde 409", async () => {
  const lancamento = await lancamentos.criar(gasto(nubank, "2026-10-01"), "web");
  expect(await lancamentos.atualizar(lancamento.id, { valorCentavos: 50 }).catch((e: unknown) => e)).toBeInstanceOf(ConflictException);
  expect(await lancamentos.cancelar(lancamento.id).catch((e: unknown) => e)).toBeInstanceOf(ConflictException);
});

test("editar a data de compra no cartão move para outra fatura e recalcula competência", async () => {
  const lancamento = await lancamentos.criar(gasto(nubank, "2026-11-03"), "web");
  const editado = await lancamentos.atualizar(lancamento.id, { dataCompra: "2026-11-04", valorCentavos: 4200 });
  expect(editado.mesCompetencia).toBe("2026-12");
  expect(editado.valorCentavos).toBe(4200);
  expect((await faturaDe(editado.invoiceId)).mesReferencia).toBe("2026-12");
});

test("editar a data de compra no débito recalcula competência e status", async () => {
  const lancamento = await lancamentos.criar(gasto(corrente, "2026-10-10"), "web");
  const editado = await lancamentos.atualizar(lancamento.id, { dataCompra: "2026-11-05" });
  expect(editado).toMatchObject({ mesCompetencia: "2026-11", status: "prevista", invoiceId: null });
});

test("cancelar marca o lançamento como cancelado e tira do total da fatura", async () => {
  const lancamento = await lancamentos.criar(gasto(nubank, "2026-11-03"), "web");
  expect((await lancamentos.cancelar(lancamento.id)).status).toBe("cancelada");
  expect((await faturas.detalhar(lancamento.invoiceId ?? "")).totalCentavos).toBe(0);
});

test("categoria de outro tipo, conta inativa e receita no cartão respondem 400", async () => {
  const salario = await criarCategoria(prisma, userId, "receita");
  expect(await lancamentos.criar({ ...gasto(corrente, "2026-10-10"), categoryId: salario }, "web").catch((e: unknown) => e)).toBeInstanceOf(
    BadRequestException,
  );
  await prisma.account.update({ where: { id: corrente }, data: { ativo: false } });
  expect(await lancamentos.criar(gasto(corrente, "2026-10-10"), "web").catch((e: unknown) => e)).toBeInstanceOf(BadRequestException);
  const receita = { tipo: "receita", accountId: nubank, categoryId: salario, valorCentavos: 100, descricao: "Estorno", dataCompra: "2026-10-10" } as const;
  expect(await lancamentos.criar(receita, "web").catch((e: unknown) => e)).toBeInstanceOf(BadRequestException);
});

test("transferência entre contas comuns é aceita; para cartão responde 400", async () => {
  const carteira = await criarCorrente(prisma, userId, "Carteira");
  const base = { tipo: "transferencia", accountId: corrente, valorCentavos: 300, descricao: "Saque", dataCompra: "2026-10-10" } as const;
  const transferencia = await lancamentos.criar({ ...base, contaDestinoId: carteira }, "web");
  expect(transferencia).toMatchObject({ contaDestinoId: carteira, categoryId: null, invoiceId: null, mesCompetencia: "2026-10" });
  const erro = await lancamentos.criar({ ...base, contaDestinoId: nubank }, "web").catch((e: unknown) => e);
  expect(erro).toBeInstanceOf(BadRequestException);
  expect((erro as BadRequestException).message).toBe("Use o pagamento de fatura para transferir para cartão");
});

test("listar filtra por competência e conta, do mais recente ao mais antigo", async () => {
  await lancamentos.criar(gasto(corrente, "2026-10-05"), "web");
  await lancamentos.criar(gasto(corrente, "2026-10-12"), "web");
  await lancamentos.criar(gasto(nubank, "2026-10-02"), "web");
  await lancamentos.criar(gasto(corrente, "2026-11-01"), "web");
  const doMes = await lancamentos.listar({ mes: "2026-10", accountId: corrente });
  expect(doMes.map((l) => paraDataISO(l.dataCompra))).toEqual(["2026-10-12", "2026-10-05"]);
  expect(await lancamentos.listar({ mes: "2026-10" })).toHaveLength(3);
});
