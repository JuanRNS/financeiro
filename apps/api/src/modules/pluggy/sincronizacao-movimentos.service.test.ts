import { afterAll, beforeAll, expect, setSystemTime, spyOn, test } from "bun:test";
import { Logger } from "@nestjs/common";
import { criarUsuario, limparBanco, prepararBanco, TEMPO_PREPARO_MS } from "../../../test/db";
import { relogioFixo } from "../../../test/fixtures";
import { PrismaService } from "../../common/prisma.service";
import { SincronizacaoCreditoService } from "../loans/sincronizacao-credito.service";
import { PluggyErro } from "./pluggy.client";
import { PreviaSincronizacaoService } from "./previa-sincronizacao.service";
import { SincronizacaoMovimentosService } from "./sincronizacao-movimentos.service";

const banco = new PrismaService();
const ITEM_ID = "550e8400-e29b-41d4-a716-446655440000";
const configuracao = ["PLUGGY_CLIENT_ID", "PLUGGY_CLIENT_SECRET", "PLUGGY_ITEM_IDS", "PLUGGY_MOVIMENTOS_DESDE"] as const;

beforeAll(prepararBanco, TEMPO_PREPARO_MS);
afterAll(() => banco.$disconnect());

test("reconstitui movimentos confirmados sem repetir transferências e preserva pendências fora do extrato", async () => {
  await limparBanco(banco);
  const userId = await criarUsuario(banco);
  await banco.pluggyConnection.create({ data: { userId, itemId: ITEM_ID, instituicao: "Banco de teste" } });

  const anterior = configuracao.map((chave) => [chave, process.env[chave]] as const);
  process.env.PLUGGY_CLIENT_ID = "cliente-teste";
  process.env.PLUGGY_CLIENT_SECRET = "segredo-teste";
  process.env.PLUGGY_MOVIMENTOS_DESDE = "2026-10-01";
  delete process.env.PLUGGY_ITEM_IDS;

  const fetchReal = globalThis.fetch;
  const titular = { documentNumber: { value: "11122233344" } };
  let entradaClassificada = false;
  const credito = { status: "POSTED", type: "CREDIT", currencyCode: "BRL", date: "2026-10-15", amount: 11.57 };
  globalThis.fetch = (async (entrada: string) => {
    const url = new URL(entrada);
    if (url.pathname === "/auth") return Response.json({ apiKey: "chave-teste" });
    if (url.pathname === "/accounts") return Response.json({ results: [
      { id: "conta-1", type: "BANK", name: "Conta 1", currencyCode: "BRL", balance: 100 },
      { id: "conta-2", type: "BANK", name: "Conta 2", currencyCode: "BRL", balance: 50 },
    ] });
    if (url.pathname === "/v2/transactions") {
      const propria = { paymentData: { payer: titular, receiver: titular }, operationType: "PIX" };
      const results = url.searchParams.get("accountId") === "conta-1" ? [
        { ...credito, id: "salario", operationType: "FOLHA_PAGAMENTO" },
        { ...credito, id: "pix-debito", ...propria, type: "DEBIT", amount: -11.57 },
        { ...credito, id: "pix-ambiguo", operationType: entradaClassificada ? "FOLHA_PAGAMENTO" : "PIX" },
        { ...credito, id: "nao-confirmado", status: "PENDING" },
        { ...credito, id: "antes-do-recorte", date: "2026-09-30", operationType: "FOLHA_PAGAMENTO" },
        { ...credito, id: "depois-do-recorte", date: "2026-10-19", operationType: "FOLHA_PAGAMENTO" },
      ] : [{ ...credito, id: "pix-credito", ...propria }];
      return Response.json({ results, next: null });
    }
    throw new Error(`Caminho não previsto: ${url.pathname}`);
  }) as typeof fetch;

  try {
    const previa = new PreviaSincronizacaoService(banco, relogioFixo);
    const servico = new SincronizacaoMovimentosService(banco, relogioFixo, previa, new SincronizacaoCreditoService(banco));
    expect(await servico.executar()).toEqual({ lancados: 2, pendentes: 1, falhas: 0, coletaIncompleta: false });
    expect(await servico.executar()).toEqual({ lancados: 0, pendentes: 1, falhas: 0, coletaIncompleta: false });
    const locais = await banco.transaction.findMany({ orderBy: { tipo: "asc" } });
    expect(locais).toMatchObject([
      { tipo: "receita", externalId: "salario", valorCentavos: 1157 },
      { tipo: "transferencia", externalId: "pix-debito", valorCentavos: 1157, contaDestinoId: expect.any(String) },
    ]);
    expect(await banco.pluggyMovimento.count()).toBe(4);
    expect((await servico.pendentes(1)).itens).toMatchObject([{ externalId: "pix-ambiguo", motivo: "natureza_nao_confirmada" }]);

    expect(await banco.pluggyMovimento.count({ where: { externalId: { in: ["antes-do-recorte", "depois-do-recorte"] } } })).toBe(0);

    // Uma contraparte já conciliada continua fechada mesmo se a próxima coleta a classificar isoladamente.
    await banco.pluggyMovimento.update({
      where: { userId_externalId: { userId, externalId: "pix-ambiguo" } },
      data: { motivo: "transferencia_vinculada" },
    });
    entradaClassificada = true;
    expect(await servico.executar()).toEqual({ lancados: 0, pendentes: 0, falhas: 0, coletaIncompleta: false });
    expect(await banco.transaction.count()).toBe(2);
  } finally {
    globalThis.fetch = fetchReal;
    for (const [chave, valor] of anterior) {
      if (valor === undefined) delete process.env[chave];
      else process.env[chave] = valor;
    }
  }
});

// ---- Achados da revisão independente (base em produção) ----------------------------------------------------
type Roteiro = { contas: unknown[]; movimentos: Record<string, unknown[]>; faturas?: Record<string, unknown[]> };

/** Roda `corpo` com a Pluggy simulada (o roteiro pode ser alterado entre execuções) e restaura o ambiente. */
async function comPluggy<T>(roteiro: Roteiro, desde: string, corpo: () => Promise<T>): Promise<T> {
  const anterior = configuracao.map((chave) => [chave, process.env[chave]] as const);
  Object.assign(process.env, { PLUGGY_CLIENT_ID: "cliente-teste", PLUGGY_CLIENT_SECRET: "segredo-teste", PLUGGY_MOVIMENTOS_DESDE: desde });
  delete process.env.PLUGGY_ITEM_IDS;
  const fetchReal = globalThis.fetch;
  globalThis.fetch = (async (entrada: string) => {
    const url = new URL(String(entrada));
    const conta = url.searchParams.get("accountId") ?? "";
    if (url.pathname === "/auth") return Response.json({ apiKey: "chave-teste" });
    if (url.pathname === "/accounts") return Response.json({ results: roteiro.contas });
    if (url.pathname === "/v2/transactions") return Response.json({ results: roteiro.movimentos[conta] ?? [], next: null });
    if (url.pathname === "/bills") return Response.json({ results: roteiro.faturas?.[conta] ?? [], totalPages: 1 });
    throw new Error(`Caminho não previsto: ${url.pathname}`);
  }) as typeof fetch;
  try {
    return await corpo();
  } finally {
    globalThis.fetch = fetchReal;
    for (const [chave, valor] of anterior) {
      if (valor === undefined) delete process.env[chave];
      else process.env[chave] = valor;
    }
  }
}

async function iniciar(relogio: { hoje: () => string } = relogioFixo) {
  await limparBanco(banco);
  const userId = await criarUsuario(banco);
  await banco.pluggyConnection.create({ data: { userId, itemId: ITEM_ID, instituicao: "Banco de teste" } });
  const previa = new PreviaSincronizacaoService(banco, relogio);
  return { userId, servico: new SincronizacaoMovimentosService(banco, relogio, previa, new SincronizacaoCreditoService(banco)) };
}

const bruto = { status: "POSTED", currencyCode: "BRL", date: "2026-10-15" };

test("(1) movimento que já tem lançamento local de origem Pluggy sai do staging como resolvido, não como pendente", async () => {
  const { userId, servico } = await iniciar();
  const conta = await banco.account.create({ data: { userId, nome: "Conta 1", tipo: "corrente", pluggyContaId: "conta-1" } });
  const destino = await banco.account.create({ data: { userId, nome: "Destino", tipo: "corrente" } });
  const local = { userId, accountId: conta.id, valorCentavos: 1157, dataCompra: new Date("2026-10-15"), mesCompetencia: "2026-10", status: "confirmada" as const, origem: "pluggy" as const };
  await banco.transaction.createMany({ data: [
    { ...local, tipo: "receita", descricao: "Entrada importada", externalId: "pix-in" },
    { ...local, tipo: "transferencia", contaDestinoId: destino.id, descricao: "Transferência importada", externalId: "pix-out" },
  ] });
  const roteiro: Roteiro = {
    contas: [{ id: "conta-1", type: "BANK", name: "Conta 1", currencyCode: "BRL", balance: 100 }],
    movimentos: { "conta-1": [
      { ...bruto, id: "pix-in", type: "CREDIT", amount: 11.57, operationType: "PIX" },
      { ...bruto, id: "pix-out", type: "DEBIT", amount: -11.57, operationType: "PIX" },
    ] },
  };
  await comPluggy(roteiro, "2026-10-01", async () => {
    expect(await servico.executar()).toMatchObject({ lancados: 0, pendentes: 0 });
  });
  const motivos = Object.fromEntries((await banco.pluggyMovimento.findMany()).map(({ externalId, motivo }) => [externalId, motivo]));
  expect(motivos).toEqual({ "pix-in": "lancado", "pix-out": "transferencia_vinculada" });
  expect((await servico.pendentes(1)).itens).toEqual([]);
  expect(await banco.transaction.count()).toBe(2);
});

test("(2) compras de cartão: fatura paga entra na invoice pelo mês do vencimento, estorno vira gasto negativo e compra de fatura não paga entra na fatura fechada até a quitação", async () => {
  const relogio = { hoje: () => "2026-12-20" };
  const { userId, servico } = await iniciar(relogio);
  await banco.account.create({ data: { userId, nome: "Cartão 1", tipo: "cartao",
    creditCard: { create: { diaFechamento: 3, diaVencimento: 10, limite: 500000, pluggyId: "cartao-1" } } } });
  const pagamento = (id: string, valor: number, paymentDate: string) => ({ id, amount: valor, currencyCode: "BRL", valueType: "FULL_PAYMENT", paymentDate });
  const novembro = { id: "fat-nov", totalAmount: 100, totalAmountCurrencyCode: "BRL", billClosingDate: "2026-11-03", dueDate: "2026-11-10", payments: [pagamento("p1", 100, "2026-11-08")] };
  const dezembro: Record<string, unknown> = { id: "fat-dez", totalAmount: 50, totalAmountCurrencyCode: "BRL", billClosingDate: "2026-12-03", dueDate: "2026-12-10" };
  const compra = (id: string, date: string, amount: number, type: string, billId: string) =>
    ({ ...bruto, id, date, amount, type, creditCardMetadata: { billId } });
  const roteiro: Roteiro = {
    contas: [{ id: "cartao-1", type: "CREDIT", name: "Cartão 1", currencyCode: "BRL" }],
    movimentos: { "cartao-1": [
      compra("compra-nov", "2026-10-20", 100, "DEBIT", "fat-nov"),
      compra("estorno-nov", "2026-10-25", -30, "CREDIT", "fat-nov"),
      compra("compra-dez", "2026-11-20", 50, "DEBIT", "fat-dez"),
    ] },
    faturas: { "cartao-1": [novembro, dezembro] },
  };
  await comPluggy(roteiro, "2026-10-01", async () => {
    await servico.executar();
    const fatura = (mesReferencia: string) => banco.invoice.findFirstOrThrow({ where: { mesReferencia } });
    const invoiceNov = await fatura("2026-11");
    expect(invoiceNov.status).toBe("paga");
    // Lote A: compra de fatura ainda não quitada entra como gasto na fatura fechada (nunca fica retida).
    const invoiceDez = await fatura("2026-12");
    expect(invoiceDez.status).toBe("fechada");
    const lancamentos = await banco.transaction.findMany({ orderBy: { externalId: "asc" } });
    expect(lancamentos).toMatchObject([
      { externalId: "compra-dez", tipo: "gasto", valorCentavos: 5000, mesCompetencia: "2026-12", invoiceId: invoiceDez.id },
      { externalId: "compra-nov", tipo: "gasto", valorCentavos: 10000, mesCompetencia: "2026-11", invoiceId: invoiceNov.id },
      { externalId: "estorno-nov", tipo: "gasto", valorCentavos: -3000, mesCompetencia: "2026-11", invoiceId: invoiceNov.id },
    ]);

    dezembro.payments = [pagamento("p2", 50, "2026-12-15")];
    expect(await servico.executar()).toMatchObject({ lancados: 0, pendentes: 0 });
    expect((await fatura("2026-12")).status).toBe("paga");
    expect(await banco.transaction.count({ where: { externalId: "compra-dez" } })).toBe(1);
  });
});

test("(3) as falhas do job agendado são registradas com um resumo seguro, sem a mensagem original", async () => {
  const { servico } = await iniciar();
  const credito = (servico as unknown as { credito: SincronizacaoCreditoService }).credito;
  const aviso = spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
  const erro = spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
  const executar = spyOn(servico, "executar");
  const executarCredito = spyOn(credito, "executar");
  const registrado = (espiao: typeof aviso) => espiao.mock.calls.map((chamada) => String(chamada[0])).join("\n");
  try {
    await comPluggy({ contas: [], movimentos: {} }, "2026-10-01", async () => {
      executarCredito.mockRejectedValue(new TypeError("token=segredo-123"));
      executar.mockRejectedValue(new PluggyErro("Bearer segredo-123", 503));
      await servico.agendar();
      expect(registrado(aviso)).toContain("TypeError");
      expect(registrado(erro)).toContain("HTTP 503");
      expect(`${registrado(aviso)}${registrado(erro)}`).not.toContain("segredo-123");

      aviso.mockClear(); erro.mockClear();
      executarCredito.mockRejectedValue("texto solto segredo-123");
      executar.mockRejectedValue(new RangeError("payload segredo-123"));
      await servico.agendar();
      expect(registrado(aviso)).toContain("desconhecido");
      expect(registrado(erro)).toContain("RangeError");
    });
    expect(`${registrado(aviso)}${registrado(erro)}`).not.toContain("segredo-123");
  } finally {
    aviso.mockRestore(); erro.mockRestore(); executar.mockRestore(); executarCredito.mockRestore();
  }
});

test("o corte salvo no painel substitui o ambiente sem apagar os movimentos anteriores", async () => {
  const { userId, servico } = await iniciar();
  const roteiro: Roteiro = {
    contas: [{ id: "conta-1", type: "BANK", name: "Conta 1", currencyCode: "BRL", balance: 100 }],
    movimentos: { "conta-1": [
      { ...bruto, id: "primeira-entrada", type: "CREDIT", amount: 11.57, operationType: "FOLHA_PAGAMENTO" },
      { ...bruto, date: "2026-10-16", id: "segunda-entrada", type: "CREDIT", amount: 20, operationType: "FOLHA_PAGAMENTO" },
    ] },
  };
  await comPluggy(roteiro, "2026-10-16", async () => {
    expect(await servico.executar()).toMatchObject({ lancados: 1 });
    expect(await banco.transaction.count({ where: { externalId: "primeira-entrada" } })).toBe(0);
    await banco.pluggyConfiguracao.create({
      data: { userId, inicioHistorico: new Date("2026-10-15"), horariosMovimentos: ["08:15"], horariosFaturas: [] },
    });
    expect(await servico.executar()).toMatchObject({ lancados: 1 });
    expect((await servico.pendentes(1)).inicio).toBe("2026-10-15");
    await banco.pluggyConfiguracao.update({ where: { userId }, data: { inicioHistorico: null } });
    await expect(servico.executar()).rejects.toThrow("defina a data inicial");
    expect((await servico.pendentes(1)).inicio).toBeNull();
    expect(await banco.transaction.count()).toBe(2);
  });
});

test("agenda de movimentos respeita o horário salvo e a pausa", async () => {
  const { userId, servico } = await iniciar();
  await banco.pluggyConfiguracao.create({
    data: { userId, inicioHistorico: new Date("2026-10-01"), horariosMovimentos: ["08:15"], horariosFaturas: [] },
  });
  const agendar = spyOn(servico, "agendar").mockResolvedValue();
  try {
    setSystemTime(new Date("2026-12-20T11:14:00Z"));
    await servico.verificarAgenda();
    expect(agendar).not.toHaveBeenCalled();

    setSystemTime(new Date("2026-12-20T11:15:00Z"));
    await servico.verificarAgenda();
    expect(agendar).toHaveBeenCalledTimes(1);

    await banco.pluggyConfiguracao.update({ where: { userId }, data: { horariosMovimentos: [] } });
    await servico.verificarAgenda();
    expect(agendar).toHaveBeenCalledTimes(1);
  } finally {
    setSystemTime();
    agendar.mockRestore();
  }
});
