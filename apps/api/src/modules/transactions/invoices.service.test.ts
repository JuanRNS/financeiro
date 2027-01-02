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
import { AccountsModule } from "../accounts/accounts.module";
import { AccountsService } from "../accounts/accounts.service";
import { InvoicesService } from "./invoices.service";
import { TransactionsModule } from "./transactions.module";
import { TransactionsService } from "./transactions.service";

let modulo: TestingModule;
let prisma: PrismaService;
let lancamentos: TransactionsService;
let faturas: InvoicesService;
let contas: AccountsService;
let userId: string;
let nubank: string;
let corrente: string;
let mercado: string;

beforeAll(async () => {
  await prepararBanco();
  modulo = await Test.createTestingModule({ imports: [PrismaModule, RelogioModule, TransactionsModule, AccountsModule] })
    .overrideProvider(Relogio)
    .useValue(relogioFixo)
    .compile();
  await modulo.init();
  prisma = modulo.get(PrismaService);
  lancamentos = modulo.get(TransactionsService);
  faturas = modulo.get(InvoicesService);
  contas = modulo.get(AccountsService);
}, TEMPO_PREPARO_MS);

afterAll(() => modulo.close());

beforeEach(async () => {
  await limparBanco(prisma);
  userId = await criarUsuario(prisma);
  nubank = await criarNubank(prisma, userId);
  corrente = await criarCorrente(prisma, userId);
  mercado = await criarCategoria(prisma, userId);
});

async function comprarNoNubank(dataCompra: string, valorCentavos: number): Promise<string> {
  const lancamento = await lancamentos.criar(
    { tipo: "gasto", accountId: nubank, categoryId: mercado, valorCentavos, descricao: "Mercado", dataCompra },
    "web",
  );
  return lancamento.invoiceId ?? "";
}

test("buscarOuCriar devolve a mesma fatura e usa as datas do cartão", async () => {
  const [criada, encontrada] = await prisma.$transaction(async (tx) => [
    await faturas.buscarOuCriar(tx, nubank, "2026-11"),
    await faturas.buscarOuCriar(tx, nubank, "2026-11"),
  ]);
  expect(encontrada.id).toBe(criada.id);
  const detalhe = await faturas.detalhar(criada.id);
  expect(detalhe).toMatchObject({ dataFechamento: "2026-11-03", dataVencimento: "2026-11-10", status: "aberta", totalCentavos: 0, itens: [] });
});

test("pagar fatura cria a transferência da corrente para o cartão e marca paga", async () => {
  const invoiceId = await comprarNoNubank("2026-10-01", 1500);
  await comprarNoNubank("2026-09-28", 2500);
  const paga = await faturas.pagar(invoiceId, { contaOrigemId: corrente, data: "2026-10-10" });
  expect(paga).toMatchObject({ status: "paga", totalCentavos: 4000 });
  expect(paga.itens).toHaveLength(2);
  const pagamento = await prisma.transaction.findFirstOrThrow({ where: { tipo: "transferencia" } });
  expect(pagamento).toMatchObject({
    accountId: corrente,
    contaDestinoId: nubank,
    invoiceId,
    valorCentavos: 4000,
    status: "confirmada",
    mesCompetencia: "2026-10",
  });
});

test("pagamento com data futura fica previsto", async () => {
  const invoiceId = await comprarNoNubank("2026-11-01", 1000);
  await faturas.pagar(invoiceId, { contaOrigemId: corrente, data: "2026-11-10" });
  const pagamento = await prisma.transaction.findFirstOrThrow({ where: { tipo: "transferencia" } });
  expect(pagamento).toMatchObject({ status: "prevista", mesCompetencia: "2026-11" });
});

test("pagar fatura já paga responde 409", async () => {
  const invoiceId = await comprarNoNubank("2026-10-01", 1000);
  await faturas.pagar(invoiceId, { contaOrigemId: corrente, data: "2026-10-10" });
  const erro = await faturas.pagar(invoiceId, { contaOrigemId: corrente, data: "2026-10-10" }).catch((e: unknown) => e);
  expect(erro).toBeInstanceOf(ConflictException);
  expect((erro as ConflictException).message).toBe("Fatura de 10/2026 já está paga");
});

test("pagar com um cartão como origem ou fatura sem valor responde 400", async () => {
  const invoiceId = await comprarNoNubank("2026-10-01", 1000);
  expect(await faturas.pagar(invoiceId, { contaOrigemId: nubank, data: "2026-10-10" }).catch((e: unknown) => e)).toBeInstanceOf(
    BadRequestException,
  );
  const vazia = await prisma.$transaction((tx) => faturas.buscarOuCriar(tx, nubank, "2026-11"));
  expect(await faturas.pagar(vazia.id, { contaOrigemId: corrente, data: "2026-10-10" }).catch((e: unknown) => e)).toBeInstanceOf(
    BadRequestException,
  );
  expect((await faturas.detalhar(vazia.id)).status).toBe("aberta");
});

test("listar traz o total só dos gastos não cancelados, filtrando por conta", async () => {
  const outubro = await comprarNoNubank("2026-10-01", 1000);
  await comprarNoNubank("2026-11-02", 700);
  await faturas.pagar(outubro, { contaOrigemId: corrente, data: "2026-10-10" });
  const lista = await faturas.listar(nubank);
  expect(lista.map((f) => [f.mesReferencia, f.totalCentavos, f.status])).toEqual([
    ["2026-11", 700, "aberta"],
    ["2026-10", 1000, "paga"],
  ]);
  expect(await faturas.listar(corrente)).toEqual([]);
});

test("paga a fatura aberta do ciclo atual e recusa a de um ciclo futuro com 409", async () => {
  const atual = await comprarNoNubank("2026-10-20", 1000);
  expect((await faturas.pagar(atual, { contaOrigemId: corrente, data: "2026-10-18" })).status).toBe("paga");
  const futura = await comprarNoNubank("2026-11-10", 1000);
  const erro = await faturas.pagar(futura, { contaOrigemId: corrente, data: "2026-10-18" }).catch((e: unknown) => e);
  expect(erro).toBeInstanceOf(ConflictException);
  expect((erro as ConflictException).message).toBe("Só é possível pagar a fatura fechada ou a do ciclo atual");
  expect((await faturas.detalhar(futura)).status).toBe("aberta");
});

test("cancelar pagamento de fatura fechada volta a fechada, cancela a transferência e devolve o saldo", async () => {
  const invoiceId = await comprarNoNubank("2026-10-01", 1500);
  await faturas.pagar(invoiceId, { contaOrigemId: corrente, data: "2026-10-10" });
  expect(await contas.saldoCentavos(corrente)).toBe(-1500);
  expect(await comprarNoNubank("2026-10-02", 500).catch((e: unknown) => e)).toBeInstanceOf(ConflictException);
  const detalhe = await faturas.cancelarPagamento(invoiceId);
  expect(detalhe).toMatchObject({ status: "fechada", totalCentavos: 1500 });
  const pagamento = await prisma.transaction.findFirstOrThrow({ where: { tipo: "transferencia" } });
  expect(pagamento.status).toBe("cancelada");
  expect(await contas.saldoCentavos(corrente)).toBe(0);
  expect(await comprarNoNubank("2026-10-02", 500)).toBe(invoiceId);
});

test("cancelar pagamento da fatura do ciclo atual volta a aberta", async () => {
  const invoiceId = await comprarNoNubank("2026-10-20", 1000);
  await faturas.pagar(invoiceId, { contaOrigemId: corrente, data: "2026-10-18" });
  expect((await faturas.cancelarPagamento(invoiceId)).status).toBe("aberta");
});

test("cancelar pagamento de fatura não paga responde 409", async () => {
  const invoiceId = await comprarNoNubank("2026-10-01", 1000);
  const erro = await faturas.cancelarPagamento(invoiceId).catch((e: unknown) => e);
  expect(erro).toBeInstanceOf(ConflictException);
  expect((erro as ConflictException).message).toBe("Fatura de 10/2026 não está paga");
});

test("liquida fatura em duas partes e conserva os valores efetivamente pagos", async () => {
  const invoiceId = await comprarNoNubank("2026-10-01", 4000);
  const parcial = await faturas.pagar(invoiceId, { contaOrigemId: corrente, data: "2026-10-10", valorCentavos: 1350 });
  expect(parcial.status).toBe("fechada");
  expect(parcial.pagamentos.map((p) => p.valorCentavos)).toEqual([1350]);
  const integral = await faturas.pagar(invoiceId, { contaOrigemId: corrente, data: "2026-10-12" });
  expect(integral.status).toBe("paga");
  expect(integral.pagamentos.map((p) => p.valorCentavos)).toEqual([1350, 2650]);
});

test("agendamento de fatura não é um pagamento efetivo", async () => {
  const invoiceId = await comprarNoNubank("2026-10-01", 4000);
  const agendamento = await faturas.pagar(invoiceId, { contaOrigemId: corrente, data: "2026-10-18" });
  expect(agendamento.pagamentos[0]?.status).toBe("confirmada");
  const outroId = await comprarNoNubank("2026-10-12", 2500);
  const previsto = await faturas.pagar(outroId, { contaOrigemId: corrente, data: "2026-10-19" });
  expect(previsto.status).not.toBe("paga");
  expect(previsto.pagamentos[0]?.status).toBe("prevista");
});
