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
import { FaturasPluggyService } from "../pluggy/faturas-pluggy.service";
import { MOTIVO_CONCILIACAO_TRIPLA } from "../pluggy/pagamento-fatura-conciliacao";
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
  expect(resultado.saldoProjetadoCentavos).toBeNull();
  expect(resultado.caixa.limitacoes).toContain("sem_contas_elegiveis");
  expect(resultado.gastosPorCategoria).toEqual([{ categoria: "Categoria de gasto", cor: "#6b7280", totalCentavos: 37000 }]);
});

test("mês vazio não inventa disponibilidade bancária", async () => {
  const resultado = await painel.painel("2026-10");
  expect(resultado.saldoProjetadoCentavos).toBeNull();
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
  expect(resultado.saldoProjetadoCentavos).toBeNull();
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

test("saldo do fim de novembro financia dezembro sem repetir o crédito e segue negativo na virada", async () => {
  hoje = "2026-12-20";
  const referencia = new Date("2026-12-20T14:00:00Z");
  await prisma.account.update({
    where: { id: corrente },
    data: { pluggyContaId: "conta-caixa", saldoPluggyCentavos: 500000, saldoPluggyAtualizadoEm: referencia },
  });
  await prisma.saldoBancarioSnapshot.create({
    data: { accountId: corrente, atualizadoEm: referencia, observadoEm: referencia, subtipo: "CHECKING_ACCOUNT", centavos: 500000 },
  });
  await prisma.transaction.create({
    data: { userId, accountId: corrente, tipo: "receita", valorCentavos: 500000, descricao: "Crédito",
      dataCompra: paraDate("2026-11-30"), mesCompetencia: "2026-11", status: "confirmada", origem: "pluggy", externalId: "credito" },
  });
  await lancar({ tipo: "receita", valor: 700000, status: "prevista", mes: "2026-12" });
  await lancar({ tipo: "gasto", valor: 1300000, status: "prevista", mes: "2026-12" });
  await lancar({ tipo: "receita", valor: 250000, status: "prevista", mes: "2027-01" });
  const novembro = await painel.painel("2026-11");
  expect(novembro.caixa).toMatchObject({
    receitasRecebidasCentavos: 500000,
    saldoBancarioAtualCentavos: null,
    saldoFinalCentavos: null,
  });
  const dezembro = await painel.painel("2026-12");
  expect(dezembro.caixa).toMatchObject({
    saldoBancarioAtualCentavos: 500000,
    receitasRecebidasCentavos: 0,
    receitasPendentesCentavos: 700000,
    despesasPendentesCentavos: 1300000,
    saldoFinalCentavos: -100000,
  });
  const janeiro = await painel.painel("2027-01");
  expect(janeiro.caixa).toMatchObject({
    saldoInicialCentavos: -100000,
    saldoFinalCentavos: 150000,
  });
});

test("a ocorrência recebida parcialmente em novembro prevê só o restante em dezembro", async () => {
  hoje = "2026-12-20";
  const previsto = await prisma.transaction.create({
    data: { userId, accountId: corrente, tipo: "receita", valorCentavos: 800000, descricao: "Receita prevista",
      status: "prevista", origem: "web", dataCompra: paraDate("2026-12-25"), mesCompetencia: "2026-12" },
  });
  const recebido = await prisma.transaction.create({
    data: { userId, accountId: corrente, tipo: "receita", valorCentavos: 450000, descricao: "Entrada antecipada",
      status: "confirmada", origem: "pluggy", externalId: "pagamento-parcial",
      dataCompra: paraDate("2026-11-30"), mesCompetencia: "2026-11" },
  });
  await prisma.liquidacaoOcorrencia.create({
    data: { ocorrenciaId: previsto.id, movimentoId: recebido.id, data: recebido.dataCompra, centavos: 450000 },
  });
  expect((await painel.painel("2026-11")).caixa.receitasRecebidasCentavos).toBe(450000);
  expect((await painel.painel("2026-12")).caixa).toMatchObject({
    receitasRecebidasCentavos: 0, receitasPendentesCentavos: 350000,
  });
});

test("o caixa considera a fatura oficial, desconta o parcial vinculado e não repete compras nem estornos", async () => {
  hoje = "2026-12-21";
  await importarFatura({ total: 100000, pagoCentavos: 35000 });
  const fatura = await prisma.invoice.create({
    data: { accountId: nubank, mesReferencia: DEZEMBRO, status: "fechada",
      dataFechamento: paraDate("2026-12-10"), dataVencimento: paraDate("2026-12-17") },
  });
  for (const valor of [110000, -10000]) {
    await lancar({ tipo: "gasto", valor, status: "confirmada", mes: DEZEMBRO, extra: { invoiceId: fatura.id, accountId: nubank } });
  }
  await prisma.transaction.create({
    data: { userId, accountId: corrente, contaDestinoId: nubank, invoiceId: fatura.id,
      tipo: "transferencia", valorCentavos: 35000, descricao: "Pagamento parcial",
      origem: "pluggy", externalId: "pagamento-fatura", status: "confirmada",
      dataCompra: paraDate("2026-12-17"), mesCompetencia: DEZEMBRO },
  });
  const { caixa, gastos } = await painel.painel(DEZEMBRO);
  expect(gastos.confirmadosCentavos).toBe(100000);
  expect(caixa).toMatchObject({
    despesasPagasCentavos: 35000, despesasPendentesCentavos: 65000, despesasVencidasCentavos: 65000,
  });
});

test("fatura oficial sem compras fica na projeção pelo saldo realmente em aberto", async () => {
  hoje = "2026-12-16";
  await importarFatura({ total: 100000, pagoCentavos: 35000 });
  const { caixa } = await painel.painel(DEZEMBRO);
  expect(caixa.despesasPendentesCentavos).toBe(65000);
  expect(caixa.despesasPagasCentavos).toBe(0);
  expect(caixa.limitacoes).toContain("movimentos_em_revisao");
});

test("a baixa manual no dia depois da amostra não deixa o saldo projetado parecer maior", async () => {
  hoje = "2026-12-20";
  const referencia = new Date("2026-12-20T10:00:00Z");
  await prisma.account.update({ where: { id: corrente }, data: {
    pluggyContaId: "conta-com-baixa", saldoPluggyCentavos: 500000, saldoPluggyAtualizadoEm: referencia,
  } });
  await prisma.saldoBancarioSnapshot.create({ data: {
    accountId: corrente, atualizadoEm: referencia, observadoEm: referencia, subtipo: "CHECKING_ACCOUNT", centavos: 500000,
  } });
  const compra = await prisma.transaction.create({ data: {
    userId, accountId: corrente, tipo: "gasto", valorCentavos: 100000, descricao: "Conta paga",
    status: "confirmada", origem: "web", dataCompra: paraDate(hoje), mesCompetencia: DEZEMBRO,
  } });
  await prisma.liquidacaoOcorrencia.create({ data: {
    ocorrenciaId: compra.id, data: paraDate(hoje), criadoEm: new Date("2026-12-20T15:00:00Z"),
    centavos: 100000, quitaRestante: true,
  } });
  const { caixa } = await painel.painel(DEZEMBRO);
  expect(caixa).toMatchObject({
    saldoBancarioAtualCentavos: 500000, despesasPagasCentavos: 100000, despesasPendentesCentavos: 0, saldoFinalCentavos: null,
  });
  expect(caixa.limitacoes).toContain("movimentos_em_revisao");
});

test("faturas antigas ficam na competência original e não reduzem a projeção de dezembro ou janeiro", async () => {
  hoje = "2026-12-21";
  await importarFatura({ id: "novembro", vencimento: "2026-11-17", fechamento: "2026-11-10", total: 208250, pagoCentavos: null });
  await importarFatura({ id: "dezembro", total: 100000, pagoCentavos: 100000 });
  const referencia = new Date("2026-12-21T15:00:00Z");
  await prisma.account.update({ where: { id: corrente }, data: {
    pluggyContaId: "corrente-faturas", saldoPluggyCentavos: 12450, saldoPluggyAtualizadoEm: referencia,
  } });
  await lancar({ tipo: "gasto", valor: 4200, status: "prevista", mes: "2026-11" });
  await lancar({ tipo: "receita", valor: 413700, status: "prevista", mes: "2027-01" });
  expect((await painel.painel("2026-11")).gastos.confirmadosCentavos).toBe(208250);
  expect((await painel.painel("2026-12")).caixa).toMatchObject({
    despesasPendentesCentavos: 4200, saldoFinalCentavos: 8250,
  });
  expect((await painel.painel("2027-01")).caixa.saldoFinalCentavos).toBe(421950);
});

test("fatura sem confirmação direta distingue conciliação Pluggy de quitação manual", async () => {
  hoje = "2026-12-21";
  await prisma.creditCard.update({ where: { accountId: nubank }, data: { pluggyId: "cartao-fatura" } });
  await importarFatura({ total: 125600, pagoCentavos: null });
  const local = await faturaLocal();
  const servico = new FaturasPluggyService(prisma, { hoje: () => hoje });
  const situacao = async () => (await servico.listar()).cartoes[0]?.faturas[0];
  expect(await situacao()).toMatchObject({ situacaoPagamento: "sem_confirmacao" });
  await prisma.invoice.update({ where: { id: local.id }, data: {
    conciliacaoMotivo: MOTIVO_CONCILIACAO_TRIPLA, conciliacaoDebitoId: "debito", conciliacaoCreditoId: "credito",
  } });
  expect(await situacao()).toMatchObject({ situacaoPagamento: "paga", fontePagamento: "conciliacao_pluggy" });
  await prisma.pluggyBill.updateMany({ where: { accountId: nubank }, data: { pagoCentavos: 125600 } });
  expect(await situacao()).toMatchObject({ situacaoPagamento: "paga", fontePagamento: "fatura_pluggy" });
});
