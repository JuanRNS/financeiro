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

beforeAll(async () => {
  await prepararBanco();
  modulo = await Test.createTestingModule({ imports: [PrismaModule, RelogioModule, DashboardModule] })
    .overrideProvider(Relogio)
    .useValue(relogioFixo)
    .compile();
  await modulo.init();
  prisma = modulo.get(PrismaService);
  painel = modulo.get(DashboardService);
}, TEMPO_PREPARO_MS);

afterAll(() => modulo.close());

beforeEach(async () => {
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
  extra?: { installmentPurchaseId?: string; recurrenceId?: string; accountId?: string; invoiceId?: string };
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
