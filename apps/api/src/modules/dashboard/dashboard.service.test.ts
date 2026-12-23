import "reflect-metadata";
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { Test } from "@nestjs/testing";
import type { TestingModule } from "@nestjs/testing";
import { TEMPO_PREPARO_MS, criarUsuario, limparBanco, prepararBanco } from "../../../test/db";
import { criarCategoria, criarCorrente, criarNubank, relogioFixo } from "../../../test/fixtures";
import { PrismaModule } from "../../common/prisma.module";
import { PrismaService } from "../../common/prisma.service";
import { Relogio } from "../../common/relogio";
import { RelogioModule } from "../../common/relogio.module";
import { paraDate } from "../transactions/datas";
import { DashboardModule } from "./dashboard.module";
import { DashboardService } from "./dashboard.service";

let modulo: TestingModule;
let prisma: PrismaService;
let painel: DashboardService;
let userId: string;
let corrente: string;
let nubank: string;
let gastoId: string;
let receitaId: string;
let hoje = relogioFixo.hoje();

beforeAll(async () => {
  await prepararBanco();
  modulo = await Test.createTestingModule({ imports: [PrismaModule, RelogioModule, DashboardModule] })
    .overrideProvider(Relogio)
    .useValue({ hoje: () => hoje })
    .compile();
  await modulo.init();
  prisma = modulo.get(PrismaService);
  painel = modulo.get(DashboardService);
}, TEMPO_PREPARO_MS);

afterAll(() => modulo.close());

beforeEach(async () => {
  hoje = relogioFixo.hoje();
  await limparBanco(prisma);
  userId = await criarUsuario(prisma);
  corrente = await criarCorrente(prisma, userId);
  nubank = await criarNubank(prisma, userId);
  gastoId = await criarCategoria(prisma, userId, "gasto");
  receitaId = await criarCategoria(prisma, userId, "receita");
});

type Linha = {
  tipo: "gasto" | "receita" | "transferencia";
  valor: number;
  status: "prevista" | "confirmada" | "cancelada";
  mes?: string;
  extra?: { installmentPurchaseId?: string; recurrenceId?: string; accountId?: string; invoiceId?: string; contaDestinoId?: string };
};

async function lancar({ tipo, valor, status, mes = "2026-10", extra }: Linha): Promise<void> {
  await prisma.transaction.create({
    data: {
      userId,
      accountId: corrente,
      categoryId: tipo === "transferencia" ? null : tipo === "gasto" ? gastoId : receitaId,
      tipo,
      valorCentavos: valor,
      descricao: "Teste",
      dataCompra: paraDate(`${mes}-05`),
      mesCompetencia: mes,
      status,
      origem: "web",
      ...extra,
    },
  });
}

async function semearMes(): Promise<void> {
  const parcelamento = await prisma.installmentPurchase.create({
    data: { userId, accountId: corrente, categoryId: gastoId, descricao: "TV", valorTotalCentavos: 24000, qtdParcelas: 2, dataCompra: paraDate("2026-10-01") },
  });
  const recorrencia = await prisma.recurrence.create({
    data: { userId, accountId: corrente, categoryId: gastoId, descricao: "Internet", valorCentavos: 5000, diaDoMes: 5, inicio: paraDate("2026-01-05") },
  });
  await lancar({ tipo: "receita", valor: 500000, status: "prevista" });
  await lancar({ tipo: "receita", valor: 100000, status: "confirmada" });
  await lancar({ tipo: "gasto", valor: 20000, status: "confirmada" });
  await lancar({ tipo: "gasto", valor: 12000, status: "prevista", extra: { installmentPurchaseId: parcelamento.id } });
  await lancar({ tipo: "gasto", valor: 5000, status: "prevista", extra: { recurrenceId: recorrencia.id } });
  await lancar({ tipo: "gasto", valor: 9999, status: "cancelada" });
  await lancar({ tipo: "transferencia", valor: 77777, status: "confirmada" });
  await lancar({ tipo: "gasto", valor: 31111, status: "confirmada", mes: "2026-11" });
}

test("soma o mês ignorando cancelados, transferências e outros meses", async () => {
  await semearMes();
  const resultado = await painel.painel("2026-10");
  expect(resultado.mes).toBe("2026-10");
  expect(resultado.receitas).toEqual({ previstasCentavos: 500000, recebidasCentavos: 100000 });
  expect(resultado.gastos).toEqual({ previstosCentavos: 17000, confirmadosCentavos: 20000 });
  expect(resultado.parcelasDoMesCentavos).toBe(12000);
  expect(resultado.recorrenciasDoMesCentavos).toBe(5000);
  expect(resultado.saldoProjetadoCentavos).toBe(563000);
  expect(resultado.gastosPorCategoria).toEqual([{ categoria: "Categoria de gasto", cor: "#6b7280", totalCentavos: 37000 }]);
});

test("mês vazio devolve zeros", async () => {
  const resultado = await painel.painel("2026-10");
  expect(resultado.saldoProjetadoCentavos).toBe(0);
  expect(resultado.faturasAbertas).toEqual([]);
  expect(resultado.gastosPorCategoria).toEqual([]);
});

test("lista as faturas a pagar (fechadas e a aberta do ciclo atual), por vencimento, com o total", async () => {
  const nova = (mesReferencia: string, dia: string, status: "aberta" | "fechada" | "paga") =>
    prisma.invoice.create({
      data: { accountId: nubank, mesReferencia, dataFechamento: paraDate(`${mesReferencia}-03`), dataVencimento: paraDate(`${mesReferencia}-${dia}`), status },
    });
  const dezembro = await nova("2026-12", "10", "aberta");
  const novembro = await nova("2026-11", "10", "aberta");
  await nova("2026-10", "10", "paga");
  const setembro = await nova("2026-09", "10", "fechada");
  await lancar({ tipo: "gasto", valor: 8000, status: "prevista", mes: "2026-11", extra: { accountId: nubank, invoiceId: novembro.id } });
  await lancar({ tipo: "gasto", valor: 1000, status: "cancelada", mes: "2026-11", extra: { accountId: nubank, invoiceId: novembro.id } });
  const { faturasAbertas } = await painel.painel("2026-10");
  expect(faturasAbertas).toEqual([
    { invoiceId: setembro.id, conta: "Nubank", mesReferencia: "2026-09", dataVencimento: "2026-09-10", totalCentavos: 0, status: "fechada" },
    { invoiceId: novembro.id, conta: "Nubank", mesReferencia: "2026-11", dataVencimento: "2026-11-10", totalCentavos: 8000, status: "aberta" },
  ]);
  expect(faturasAbertas.map((f) => f.invoiceId)).not.toContain(dezembro.id);
});

const FATURAS_SEM_DETALHAMENTO = "Faturas sem detalhamento";
const DEZEMBRO = "2026-12";

function importarFatura({
  id = "fatura-banco", vencimento = "2026-12-17", fechamento = "2026-12-10",
  total = 372633, pagoCentavos = 373000,
}: { id?: string; vencimento?: string; fechamento?: string | null; total?: number; pagoCentavos?: number | null } = {}) {
  return prisma.pluggyBill.create({
    data: {
      accountId: nubank, pluggyId: id, vencimento: paraDate(vencimento),
      fechamento: fechamento ? paraDate(fechamento) : null, totalCentavos: total, pagoCentavos,
    },
  });
}

function faturaLocal(fechamento = "2026-12-10", vencimento = "2026-12-17") {
  return prisma.invoice.create({
    data: {
      accountId: nubank, mesReferencia: DEZEMBRO, status: "paga",
      dataFechamento: paraDate(fechamento), dataVencimento: paraDate(vencimento),
    },
  });
}

test("inclui a fatura do Amex sem detalhamento, sem somar seus dois pagamentos", async () => {
  hoje = "2026-12-21";
  await importarFatura();
  for (const valor of [310000, 63000]) {
    await lancar({ tipo: "transferencia", valor, status: "confirmada", mes: DEZEMBRO, extra: { contaDestinoId: nubank } });
  }

  const resultado = await painel.painel(DEZEMBRO);
  expect(resultado.gastos).toEqual({ previstosCentavos: 0, confirmadosCentavos: 372633 });
  expect(resultado.saldoProjetadoCentavos).toBe(-372633);
  expect(resultado.gastosPorCategoria).toMatchObject([{ categoria: FATURAS_SEM_DETALHAMENTO, totalCentavos: 372633 }]);
  expect(await prisma.transaction.count()).toBe(2);
});

test("o complemento diminui com os detalhes da fatura, inclusive gastos manuais, e desaparece quando o total bate", async () => {
  hoje = "2026-12-21";
  await importarFatura();
  const local = await faturaLocal();
  const extra = { accountId: nubank, invoiceId: local.id };
  await lancar({ tipo: "gasto", valor: 120000, status: "confirmada", mes: DEZEMBRO, extra });
  await lancar({ tipo: "gasto", valor: 5000, status: "cancelada", mes: DEZEMBRO, extra });

  const parcial = await painel.painel(DEZEMBRO);
  expect(parcial.gastos.confirmadosCentavos).toBe(372633);
  expect(parcial.gastosPorCategoria).toMatchObject([
    { categoria: FATURAS_SEM_DETALHAMENTO, totalCentavos: 252633 },
    { categoria: "Categoria de gasto", totalCentavos: 120000 },
  ]);

  await lancar({ tipo: "gasto", valor: 252633, status: "confirmada", mes: DEZEMBRO, extra });
  const completa = await painel.painel(DEZEMBRO);
  expect(completa.gastos.confirmadosCentavos).toBe(372633);
  expect(completa.gastosPorCategoria).toMatchObject([{ categoria: "Categoria de gasto", totalCentavos: 372633 }]);
});

test("respeita a competência do vencimento e o corte de faturas sem data de fechamento", async () => {
  hoje = "2026-12-09";
  await importarFatura({ fechamento: null, pagoCentavos: null });
  expect((await painel.painel(DEZEMBRO)).gastos.confirmadosCentavos).toBe(0);
  hoje = "2026-12-17";
  expect((await painel.painel("2026-11")).gastos.confirmadosCentavos).toBe(0);
  expect((await painel.painel(DEZEMBRO)).gastos.confirmadosCentavos).toBe(372633);
});

test("ignora fatura ainda aberta e não escolhe entre dois ciclos bancários do mesmo cartão", async () => {
  hoje = "2026-12-09";
  await importarFatura();
  expect((await painel.painel(DEZEMBRO)).gastos.confirmadosCentavos).toBe(0);
  hoje = "2026-12-21";
  await importarFatura({ id: "outra-fatura" });
  expect((await painel.painel(DEZEMBRO)).gastos.confirmadosCentavos).toBe(0);
});

test("não acrescenta o total do banco quando o ciclo local tem fechamento diferente", async () => {
  hoje = "2026-12-21";
  await importarFatura();
  const local = await faturaLocal("2026-12-11");
  await lancar({ tipo: "gasto", valor: 250000, status: "confirmada", mes: DEZEMBRO, extra: { accountId: nubank, invoiceId: local.id } });
  const resultado = await painel.painel(DEZEMBRO);
  expect(resultado.gastos.confirmadosCentavos).toBe(250000);
  expect(resultado.gastosPorCategoria).toMatchObject([{ categoria: "Categoria de gasto", totalCentavos: 250000 }]);
});

test("créditos indevidos no PAN não viram complemento de uma fatura com compras detalhadas", async () => {
  hoje = "2026-12-21";
  await importarFatura({ fechamento: "2026-12-03", vencimento: "2026-12-13", total: 202816, pagoCentavos: null });
  const local = await faturaLocal("2026-12-03", "2026-12-13");
  for (const valor of [203713, -897, -75000, -695274]) {
    await lancar({ tipo: "gasto", valor, status: "confirmada", mes: DEZEMBRO, extra: { accountId: nubank, invoiceId: local.id } });
  }
  const resultado = await painel.painel(DEZEMBRO);
  expect(resultado.gastos.confirmadosCentavos).toBe(-567458);
  expect(resultado.gastosPorCategoria).toMatchObject([{ categoria: "Categoria de gasto", totalCentavos: -567458 }]);
});
