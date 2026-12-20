// Testes de aceite (pagamento de fatura de cartão × conciliação). Escritos ANTES da implementação:
// todos devem falhar hoje por comportamento, não por erro de importação.
// Os nomes de motivo ("evidencia_pagamento_cartao", "pagamento_cartao_ambiguo",
// "pagamento_cartao_valor_divergente") são propostas a aprovar junto com os testes.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { criarUsuario, limparBanco, prepararBanco, TEMPO_PREPARO_MS } from "../../../test/db";
import { PrismaService } from "../../common/prisma.service";
import { SincronizacaoCreditoService } from "../loans/sincronizacao-credito.service";
import { PreviaSincronizacaoService } from "./previa-sincronizacao.service";
import { SincronizacaoMovimentosService } from "./sincronizacao-movimentos.service";

const banco = new PrismaService();
const ITEM_BB = "550e8400-e29b-41d4-a716-446655440001";
const ITEM_MP = "550e8400-e29b-41d4-a716-446655440002";
const ITEM_AMEX = "550e8400-e29b-41d4-a716-446655440003";
const relogio = { hoje: () => "2026-12-20" };
const configuracao = ["PLUGGY_CLIENT_ID", "PLUGGY_CLIENT_SECRET", "PLUGGY_ITEM_IDS", "PLUGGY_MOVIMENTOS_DESDE"] as const;
const titular = { documentNumber: { value: "11122233344" } };

type Cenario = { contas: Record<string, unknown[]>; movimentos: Record<string, unknown[]>; faturas: Record<string, unknown[]> };
let cenario: Cenario;
let anterior: (readonly [string, string | undefined])[];
let fetchReal: typeof fetch;

beforeAll(prepararBanco, TEMPO_PREPARO_MS);
afterAll(() => banco.$disconnect());
beforeEach(() => {
  anterior = configuracao.map((chave) => [chave, process.env[chave]] as const);
  Object.assign(process.env, { PLUGGY_CLIENT_ID: "cliente-teste", PLUGGY_CLIENT_SECRET: "segredo-teste", PLUGGY_MOVIMENTOS_DESDE: "2026-11-01" });
  delete process.env.PLUGGY_ITEM_IDS;
  fetchReal = globalThis.fetch;
  globalThis.fetch = (async (entrada: string) => {
    const url = new URL(String(entrada));
    const chave = (nome: string) => url.searchParams.get(nome) ?? "";
    if (url.pathname === "/auth") return Response.json({ apiKey: "chave-teste" });
    if (url.pathname === "/accounts") return Response.json({ results: cenario.contas[chave("itemId")] ?? [] });
    if (url.pathname === "/v2/transactions") return Response.json({ results: cenario.movimentos[chave("accountId")] ?? [], next: null });
    if (url.pathname === "/bills") return Response.json({ results: cenario.faturas[chave("accountId")] ?? [], totalPages: 1 });
    throw new Error(`Caminho não previsto: ${url.pathname}`);
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = fetchReal;
  for (const [chave, valor] of anterior) {
    if (valor === undefined) delete process.env[chave];
    else process.env[chave] = valor;
  }
});

// ---- Fixtures anonimizadas no formato da Pluggy ----------------------------------------------
const contaBancaria = (id: string, nome: string) => ({ id, type: "BANK", name: nome, currencyCode: "BRL", balance: 602.39 });
const contaCartao = (id: string) => ({ id, type: "CREDIT", name: `Cartão ${id}`, currencyCode: "BRL" });
const base = { currencyCode: "BRL", status: "POSTED" };

const debitoBancario = (id: string, date: string, valor: number, description = "Pagto cartão crédito") =>
  ({ ...base, id, date, description, amount: -valor, type: "DEBIT" });
const compra = (id: string, date: string, valor: number, billId: string) =>
  ({ ...base, id, date, description: `Compra ${id}`, amount: valor, type: "DEBIT", creditCardMetadata: { billId } });
const pagamentoNoCartao = (id: string, date: string, valor: number, billId: string, status = "POSTED") =>
  ({ ...base, id, date, status, description: "Pagamento recebido", amount: -valor, type: "CREDIT", operationType: "PAGAMENTO_FATURA", creditCardMetadata: { billId } });

type Compras = { valores?: number[]; total?: number | null; fechamento?: string; vencimento?: string; pagamentos?: unknown[] };
/** Cartão com fatura de dezembro (fecha 03/12, vence 10/12) e compras de novembro; o total padrão é a soma das compras. */
function cartao(id: string, { valores = [500, 350.98, 200], total, fechamento = "2026-12-03", vencimento = "2026-12-10", pagamentos }: Compras = {}) {
  const fatura = `fatura-${id}`;
  const datas = ["2026-11-05", "2026-11-12", "2026-11-20"];
  return {
    compras: valores.map((valor, i) => compra(`${id}-c${i + 1}`, datas[i] ?? "2026-11-25", valor, fatura)),
    fatura: { id: fatura, totalAmount: total ?? Math.round(valores.reduce((a, b) => a + b, 0) * 100) / 100,
      totalAmountCurrencyCode: "BRL", billClosingDate: fechamento, dueDate: vencimento, ...(pagamentos && { payments: pagamentos }) },
  };
}

/** Banco do Brasil: uma conta, um cartão, e os movimentos pedidos em cada ponta. */
function cenarioBB(
  { bancarios = [], creditos = [], compras }: { bancarios?: unknown[]; creditos?: unknown[]; compras?: Compras },
  id = "cartao-bb",
): Cenario {
  const { compras: lista, fatura } = cartao(id, compras);
  return {
    contas: { [ITEM_BB]: [contaBancaria("conta-bb", "Conta Corrente BB"), contaCartao(id)] },
    movimentos: { "conta-bb": bancarios, [id]: [...lista, ...creditos] },
    faturas: { [id]: [fatura] },
  };
}

async function preparar(novo: Cenario, cartoes = ["cartao-bb"]) {
  cenario = novo;
  await limparBanco(banco);
  const userId = await criarUsuario(banco);
  for (const itemId of Object.keys(novo.contas)) await banco.pluggyConnection.create({ data: { userId, itemId, instituicao: "Banco de teste" } });
  for (const pluggyId of cartoes) {
    await banco.account.create({ data: { userId, nome: `Cartão ${pluggyId}`, tipo: "cartao",
      creditCard: { create: { diaFechamento: 3, diaVencimento: 10, limite: 500000, pluggyId } } } });
  }
  const previa = new PreviaSincronizacaoService(banco, relogio);
  return new SincronizacaoMovimentosService(banco, relogio, previa, new SincronizacaoCreditoService(banco));
}

/** Estado persistido sem datas de gravação, para comparar execuções. */
async function estado() {
  const [transacoes, faturas, movimentos] = await Promise.all([
    banco.transaction.findMany({ orderBy: { externalId: "asc" },
      select: { id: true, externalId: true, tipo: true, status: true, valorCentavos: true, accountId: true, contaDestinoId: true, invoiceId: true } }),
    banco.invoice.findMany({ orderBy: { mesReferencia: "asc" }, select: { id: true, accountId: true, mesReferencia: true, status: true } }),
    banco.pluggyMovimento.findMany({ orderBy: { externalId: "asc" }, select: { externalId: true, motivo: true, centavos: true } }),
  ]);
  return { transacoes, faturas, movimentos };
}
type Estado = Awaited<ReturnType<typeof estado>>;
const gastos = (e: Estado) => e.transacoes.filter(({ tipo }) => tipo === "gasto");
const somaGastos = (e: Estado) => gastos(e).reduce((soma, { valorCentavos }) => soma + valorCentavos, 0);
const transferencias = (e: Estado) => e.transacoes.filter(({ tipo }) => tipo === "transferencia");
const faturasPagas = (e: Estado) => e.faturas.filter(({ status }) => status === "paga");
const motivo = (e: Estado, id: string) => e.movimentos.find(({ externalId }) => externalId === id)?.motivo;
const virouGasto = (e: Estado, id: string) => e.transacoes.some(({ externalId, tipo }) => externalId === id && tipo === "gasto");

const DEBITO = debitoBancario("debito-bb", "2026-12-02", 1050.98);
const CREDITO_PENDENTE = pagamentoNoCartao("credito-cartao", "2026-12-01", 1050.98, "fatura-cartao-bb", "PENDING");

describe("(A) caso BB: débito bancário + crédito PENDING no cartão", () => {
  test("o débito vira transferência para o cartão, nunca gasto", async () => {
    const servico = await preparar(cenarioBB({ bancarios: [DEBITO], creditos: [CREDITO_PENDENTE] }));
    await servico.executar();
    const e = await estado();
    const cartaoConta = await banco.account.findFirstOrThrow({ where: { tipo: "cartao" } });
    expect(virouGasto(e, "debito-bb")).toBe(false);
    expect(e.transacoes.filter(({ externalId }) => externalId === "debito-bb"))
      .toMatchObject([{ tipo: "transferencia", valorCentavos: 105098, contaDestinoId: cartaoConta.id }]);
    // O crédito PENDING nunca vira lançamento próprio: a transferência é a única linha do pagamento.
    expect(e.transacoes.some(({ externalId }) => externalId === "credito-cartao")).toBe(false);
    expect(motivo(e, "debito-bb")).toBe("transferencia_vinculada");
    expect(motivo(e, "credito-cartao")).toBe("transferencia_vinculada");
  });

  test("crédito PENDING sozinho fica no staging como evidência e o débito que chega depois é pareado", async () => {
    const servico = await preparar(cenarioBB({ creditos: [CREDITO_PENDENTE] }));
    await servico.executar();
    let e = await estado();
    expect(motivo(e, "credito-cartao")).toBe("evidencia_pagamento_cartao");
    expect(e.transacoes.some(({ externalId }) => externalId === "credito-cartao")).toBe(false);
    expect(transferencias(e)).toEqual([]);

    cenario.movimentos["conta-bb"] = [DEBITO];
    await servico.executar();
    e = await estado();
    expect(transferencias(e)).toHaveLength(1);
    expect(virouGasto(e, "debito-bb")).toBe(false);
  });

  test("com a quitação informada em payments[] o débito continua transferência e nada é contado duas vezes", async () => {
    const pagamentos = [{ id: "pg1", amount: 1050.98, currencyCode: "BRL", valueType: "FULL_PAYMENT", paymentDate: "2026-12-04" }];
    const servico = await preparar(cenarioBB({ bancarios: [DEBITO], creditos: [CREDITO_PENDENTE], compras: { pagamentos } }));
    await servico.executar();
    const e = await estado();
    expect(virouGasto(e, "debito-bb")).toBe(false);
    expect(somaGastos(e)).toBe(105098); // só as compras do cartão
  });
});

describe("(B) fatura paga por conciliação exige evidência tripla, sem depender de payments[]", () => {
  test("débito BANK + crédito no cartão + valor = total: fatura paga e compras liberadas", async () => {
    const servico = await preparar(cenarioBB({ bancarios: [DEBITO], creditos: [CREDITO_PENDENTE] }));
    await servico.executar();
    const e = await estado();
    expect(e.faturas).toMatchObject([{ mesReferencia: "2026-12", status: "paga" }]);
    const compras = e.transacoes.filter(({ externalId }) => externalId?.startsWith("cartao-bb-c"));
    expect(compras).toHaveLength(3);
    expect(compras.every(({ tipo, invoiceId }) => tipo === "gasto" && invoiceId === e.faturas[0]?.id)).toBe(true);
    expect(somaGastos(e)).toBe(105098);
  });

  test("sem crédito no cartão a fatura não é paga: fica fechada com as compras", async () => {
    const servico = await preparar(cenarioBB({ bancarios: [DEBITO] }));
    await servico.executar();
    const e = await estado();
    expect(e.faturas).toMatchObject([{ mesReferencia: "2026-12", status: "fechada" }]);
    expect(transferencias(e)).toEqual([]);
  });

  test("crédito a 6 dias do débito não forma par: fatura continua fechada", async () => {
    const servico = await preparar(cenarioBB({ bancarios: [DEBITO], creditos: [pagamentoNoCartao("credito-cartao", "2026-11-26", 1050.98, "fatura-cartao-bb")] }));
    await servico.executar();
    const e = await estado();
    expect(e.faturas).toMatchObject([{ status: "fechada" }]);
    expect(transferencias(e)).toEqual([]);
  });

  test("crédito a exatamente 5 dias do débito ainda forma par", async () => {
    const servico = await preparar(cenarioBB({ bancarios: [DEBITO], creditos: [pagamentoNoCartao("credito-cartao", "2026-11-27", 1050.98, "fatura-cartao-bb")] }));
    await servico.executar();
    const e = await estado();
    expect(e.faturas).toMatchObject([{ status: "paga" }]);
    expect(transferencias(e)).toHaveLength(1);
  });

  test("valor igual à soma das compras vale mesmo quando o total da fatura difere (juros, encargos)", async () => {
    const servico = await preparar(cenarioBB({ bancarios: [DEBITO], creditos: [CREDITO_PENDENTE], compras: { total: 1100.5 } }));
    await servico.executar();
    const e = await estado();
    expect(e.faturas).toMatchObject([{ status: "paga" }]);
    expect(virouGasto(e, "debito-bb")).toBe(false);
  });
});

describe("(C) idempotência", () => {
  test("rodar de novo, e depois do crédito passar de PENDING a POSTED, não duplica nem altera nada", async () => {
    const servico = await preparar(cenarioBB({ bancarios: [DEBITO], creditos: [CREDITO_PENDENTE] }));
    await servico.executar();
    const primeiro = await estado();
    expect(transferencias(primeiro)).toHaveLength(1); // o resultado precisa estar certo, não só estável
    expect(faturasPagas(primeiro)).toHaveLength(1);

    expect(await servico.executar()).toMatchObject({ lancados: 0 });
    expect(await estado()).toEqual(primeiro);

    cenario.movimentos["cartao-bb"] = cenario.movimentos["cartao-bb"]!.map((m) =>
      (m as { id: string }).id === "credito-cartao" ? { ...(m as object), status: "POSTED" } : m);
    expect(await servico.executar()).toMatchObject({ lancados: 0 });
    const depois = await estado();
    expect(depois.transacoes).toEqual(primeiro.transacoes);
    expect(depois.faturas).toEqual(primeiro.faturas);
    expect(transferencias(depois)).toHaveLength(1);
    expect(somaGastos(depois)).toBe(105098);
  });
});

// Pagamento antecipado: o dinheiro sai de OUTRA instituição (PIX para o emissor do cartão) e casa com o
// crédito "Pagamento recebido" do cartão. Só a identificação do favorecido (CNPJ do emissor) permite conciliar.
const CNPJ_BRADESCO = "60746948000112";
const pixPara = (id: string, date: string, valor: number, descricao: string, documento: string) => ({
  ...base, id, date, description: descricao, amount: -valor, type: "DEBIT", operationType: "PIX",
  paymentData: { payer: titular, receiver: { documentNumber: { value: documento } } },
});
function cenarioAmex(pix: unknown[], creditos: unknown[], total = 1800): Cenario {
  const { compras, fatura } = cartao("cartao-amex", { valores: [1000, 800], total });
  return {
    contas: { [ITEM_MP]: [contaBancaria("conta-mp", "Conta Mercado Pago")],
      [ITEM_AMEX]: [{ ...contaCartao("cartao-amex"), name: "Cartão Amex Bradesco" }] },
    movimentos: { "conta-mp": pix, "cartao-amex": [...compras, ...creditos] },
    faturas: { "cartao-amex": [fatura] },
  };
}
const CREDITO_AMEX = pagamentoNoCartao("amex-pgto", "2026-12-05", 500, "fatura-cartao-amex");

describe("(D) pagamento do cartão feito por outra instituição", () => {
  test("D1 (alterado no Lote C): PIX de R$ 500 para um terceiro conhecido (CPF diferente do emissor) não é pagamento do cartão: segue gasto lançado, mesmo coincidindo com um crédito", async () => {
    const servico = await preparar(cenarioAmex([pixPara("pix-1", "2026-12-04", 500, "Pix enviado VOLNA", "22233344455")], [CREDITO_AMEX]), ["cartao-amex"]);
    await servico.executar();
    const e = await estado();
    expect(motivo(e, "pix-1")).toBe("lancado");
    expect(virouGasto(e, "pix-1")).toBe(true);
    expect(transferencias(e)).toEqual([]);
  });

  test("D2: PIX para o CNPJ do emissor (Bradesco) vira transferência para o cartão; fatura não é paga se o valor difere do total", async () => {
    const servico = await preparar(cenarioAmex([pixPara("pix-1", "2026-12-04", 500, "Pix enviado BANCO BRADESCO S.A.", CNPJ_BRADESCO)], [CREDITO_AMEX]), ["cartao-amex"]);
    await servico.executar();
    const e = await estado();
    const cartaoConta = await banco.account.findFirstOrThrow({ where: { tipo: "cartao" } });
    expect(virouGasto(e, "pix-1")).toBe(false);
    expect(transferencias(e)).toMatchObject([{ externalId: "pix-1", valorCentavos: 50000, contaDestinoId: cartaoConta.id }]);
    expect(faturasPagas(e)).toEqual([]);
    expect(e.faturas).toMatchObject([{ status: "fechada" }]);
  });

  test("D2b: PIX para o emissor com valor igual ao total da fatura também quita a fatura", async () => {
    const servico = await preparar(cenarioAmex([pixPara("pix-1", "2026-12-04", 1800, "Pix enviado BANCO BRADESCO S.A.", CNPJ_BRADESCO)],
      [pagamentoNoCartao("amex-pgto", "2026-12-05", 1800, "fatura-cartao-amex")]), ["cartao-amex"]);
    await servico.executar();
    const e = await estado();
    expect(transferencias(e)).toHaveLength(1);
    expect(e.faturas).toMatchObject([{ status: "paga" }]);
  });

  test("D3: três PIX iguais para dois créditos iguais: tudo em revisão ambígua, nada automático", async () => {
    const pix = ["2026-12-03", "2026-12-04", "2026-12-04"].map((data, i) =>
      pixPara(`pix-${i + 1}`, data, 500, "Pix enviado BANCO BRADESCO S.A.", CNPJ_BRADESCO));
    const servico = await preparar(cenarioAmex(pix, [CREDITO_AMEX, pagamentoNoCartao("amex-pgto-2", "2026-12-06", 500, "fatura-cartao-amex")]), ["cartao-amex"]);
    await servico.executar();
    const e = await estado();
    expect(["pix-1", "pix-2", "pix-3"].map((id) => motivo(e, id))).toEqual(Array(3).fill("pagamento_cartao_ambiguo"));
    expect(transferencias(e)).toEqual([]);
    expect(gastos(e).some(({ externalId }) => externalId?.startsWith("pix-"))).toBe(false);
  });

  test("D4: PIX de gateway (VOLNA, PAYPAG) de R$ 500 sem crédito de cartão correspondente segue como gasto [já passa hoje: protege contra regressão]", async () => {
    const servico = await preparar(cenarioAmex([
      pixPara("pix-1", "2026-12-04", 500, "Pix enviado VOLNA", "22233344455"),
      pixPara("pix-2", "2026-12-04", 500, "Pix enviado PAYPAG", "33344455566"),
    ], []), ["cartao-amex"]);
    await servico.executar();
    const e = await estado();
    expect(["pix-1", "pix-2"].map((id) => motivo(e, id))).toEqual(["lancado", "lancado"]);
    expect(["pix-1", "pix-2"].every((id) => virouGasto(e, id))).toBe(true);
  });
});

describe("(E) dois candidatos iguais vão para revisão, nunca para conciliação automática", () => {
  test("dois débitos iguais para um só crédito no cartão", async () => {
    const servico = await preparar(cenarioBB({
      bancarios: [debitoBancario("debito-1", "2026-12-02", 500), debitoBancario("debito-2", "2026-12-03", 500)],
      creditos: [pagamentoNoCartao("credito-cartao", "2026-12-01", 500, "fatura-cartao-bb")],
      compras: { valores: [500] },
    }));
    await servico.executar();
    const e = await estado();
    expect(transferencias(e)).toEqual([]);
    expect(faturasPagas(e)).toEqual([]);
    expect(["debito-1", "debito-2"].map((id) => motivo(e, id))).toEqual(["pagamento_cartao_ambiguo", "pagamento_cartao_ambiguo"]);
    expect(virouGasto(e, "debito-1") || virouGasto(e, "debito-2")).toBe(false);
  });

  test("um débito para dois cartões com crédito igual", async () => {
    const um = cartao("cartao-bb", { valores: [500] });
    const dois = cartao("cartao-bb2", { valores: [500] });
    const servico = await preparar({
      contas: { [ITEM_BB]: [contaBancaria("conta-bb", "Conta Corrente BB"), contaCartao("cartao-bb"), contaCartao("cartao-bb2")] },
      movimentos: {
        "conta-bb": [debitoBancario("debito-bb", "2026-12-02", 500)],
        "cartao-bb": [...um.compras, pagamentoNoCartao("credito-1", "2026-12-01", 500, um.fatura.id)],
        "cartao-bb2": [...dois.compras, pagamentoNoCartao("credito-2", "2026-12-01", 500, dois.fatura.id)],
      },
      faturas: { "cartao-bb": [um.fatura], "cartao-bb2": [dois.fatura] },
    }, ["cartao-bb", "cartao-bb2"]);
    await servico.executar();
    const e = await estado();
    expect(transferencias(e)).toEqual([]);
    expect(faturasPagas(e)).toEqual([]);
    expect(motivo(e, "debito-bb")).toBe("pagamento_cartao_ambiguo");
    expect(virouGasto(e, "debito-bb")).toBe(false);
  });
});

describe("(F) (alterado no Lote C) pagamento parcial e excedente viram transferência, sem quitar a fatura e sem virar gasto", () => {
  test.each([["parcial", 500], ["excedente", 1200]])("pagamento %s de R$ %d: transferência para o cartão e a fatura segue fechada", async (_nome, valor) => {
    const servico = await preparar(cenarioBB({
      bancarios: [debitoBancario("debito-bb", "2026-12-02", valor)],
      creditos: [pagamentoNoCartao("credito-cartao", "2026-12-01", valor, "fatura-cartao-bb")],
    }));
    await servico.executar();
    const e = await estado();
    expect(virouGasto(e, "debito-bb")).toBe(false);
    expect(transferencias(e)).toMatchObject([{ externalId: "debito-bb", valorCentavos: Math.round(valor * 100) }]);
    expect(motivo(e, "debito-bb")).toBe("transferencia_vinculada");
    expect(faturasPagas(e)).toEqual([]);
    expect(e.faturas).toMatchObject([{ status: "fechada" }]);
  });
});

describe("(G) compras de fatura não paga entram na invoice e não duplicam com o pagamento", () => {
  test("fatura fechada e ainda não paga: compras comprometem a projeção", async () => {
    const servico = await preparar(cenarioBB({}));
    await servico.executar();
    const e = await estado();
    expect(e.faturas).toMatchObject([{ mesReferencia: "2026-12", status: "fechada" }]);
    expect(gastos(e)).toHaveLength(3);
    expect(gastos(e).every(({ invoiceId }) => invoiceId === e.faturas[0]?.id)).toBe(true);
    expect(somaGastos(e)).toBe(105098);
  });

  test("fatura ainda aberta (fechamento futuro) fica com status aberta", async () => {
    const servico = await preparar(cenarioBB({ compras: { fechamento: "2026-12-26", vencimento: "2027-01-03" } }));
    await servico.executar();
    const e = await estado();
    expect(e.faturas).toMatchObject([{ mesReferencia: "2027-01", status: "aberta" }]);
    expect(somaGastos(e)).toBe(105098);
  });

  test("o pagamento que chega depois reaproveita as mesmas compras: total gasto não muda", async () => {
    const servico = await preparar(cenarioBB({}));
    await servico.executar();
    const antes = await estado();
    expect(somaGastos(antes)).toBe(105098);

    cenario.movimentos["conta-bb"] = [DEBITO];
    cenario.movimentos["cartao-bb"] = [...cenario.movimentos["cartao-bb"]!, CREDITO_PENDENTE];
    await servico.executar();
    const depois = await estado();
    expect(gastos(depois).map(({ id }) => id).sort()).toEqual(gastos(antes).map(({ id }) => id).sort());
    expect(somaGastos(depois)).toBe(105098);
    expect(faturasPagas(depois)).toHaveLength(1);
    expect(transferencias(depois)).toHaveLength(1);
  });
});

describe("(H) falhas ao marcar a fatura impedem a transferência", () => {
  test("fatura sem data de fechamento: o par fica em revisão com o motivo e nenhuma transferência é criada", async () => {
    const novo = cenarioBB({ bancarios: [DEBITO], creditos: [CREDITO_PENDENTE] });
    delete (novo.faturas["cartao-bb"]![0] as { billClosingDate?: string }).billClosingDate;
    const servico = await preparar(novo);
    await servico.executar();
    const e = await estado();
    expect(transferencias(e)).toEqual([]);
    expect(motivo(e, "debito-bb")).toBe("fatura_sem_datas_confirmadas");
    expect(motivo(e, "credito-cartao")).toBe("fatura_sem_datas_confirmadas");
    expect(virouGasto(e, "debito-bb")).toBe(false);
  });

  test("invoice local com lançamento manual: o par fica em revisão, a invoice não muda e nenhuma transferência é criada", async () => {
    const servico = await preparar(cenarioBB({ bancarios: [DEBITO], creditos: [CREDITO_PENDENTE] }));
    const conta = await banco.account.findFirstOrThrow({ where: { tipo: "cartao" } });
    const invoice = await banco.invoice.create({ data: { accountId: conta.id, mesReferencia: "2026-12", status: "fechada",
      dataFechamento: new Date("2026-12-03"), dataVencimento: new Date("2026-12-10") } });
    await banco.transaction.create({ data: { userId: conta.userId, accountId: conta.id, invoiceId: invoice.id, tipo: "gasto",
      valorCentavos: 1000, descricao: "Compra manual", dataCompra: new Date("2026-11-30"), mesCompetencia: "2026-12", status: "confirmada", origem: "web" } });
    await servico.executar();
    const e = await estado();
    expect(transferencias(e)).toEqual([]);
    expect(motivo(e, "debito-bb")).toBe("fatura_local_divergente");
    expect(motivo(e, "credito-cartao")).toBe("fatura_local_divergente");
    expect(e.faturas).toMatchObject([{ id: invoice.id, status: "fechada" }]);
    expect(virouGasto(e, "debito-bb")).toBe(false);
  });
});

describe("(I) ordem entre compras e pagamento, com a trilha gravada na invoice", () => {
  const trilha = { conciliacaoMotivo: expect.any(String), conciliacaoDebitoId: "debito-bb", conciliacaoCreditoId: "credito-cartao" };

  test("compras primeiro, pagamento depois [pode já passar hoje: protege contra regressão]", async () => {
    const servico = await preparar(cenarioBB({}));
    await servico.executar();
    const antes = await banco.invoice.findFirstOrThrow();
    cenario.movimentos["conta-bb"] = [DEBITO];
    cenario.movimentos["cartao-bb"] = [...cenario.movimentos["cartao-bb"]!, CREDITO_PENDENTE];
    await servico.executar();
    expect(await banco.invoice.findMany()).toMatchObject([{ id: antes.id, status: "paga", ...trilha }]);
    expect(somaGastos(await estado())).toBe(105098);
  });

  test("pagamento primeiro (fatura ainda sem compras no extrato), compras depois [pode já passar hoje]", async () => {
    const servico = await preparar(cenarioBB({ bancarios: [DEBITO], creditos: [CREDITO_PENDENTE], compras: { valores: [], total: 1050.98 } }));
    await servico.executar();
    const antes = await banco.invoice.findFirstOrThrow();
    expect(antes).toMatchObject({ status: "paga", ...trilha });
    cenario.movimentos["cartao-bb"] = [...cartao("cartao-bb").compras, CREDITO_PENDENTE];
    await servico.executar();
    const e = await estado();
    expect(e.faturas).toMatchObject([{ id: antes.id, status: "paga" }]);
    expect(gastos(e).every(({ invoiceId }) => invoiceId === antes.id)).toBe(true);
    expect(somaGastos(e)).toBe(105098);
    expect(transferencias(e)).toHaveLength(1);
  });
});

describe("(J) compras fora da janela PLUGGY_MOVIMENTOS_DESDE não podem fabricar um casamento por soma", () => {
  test("pagamento igual à soma só das compras visíveis (R$ 550,98) de uma fatura de R$ 1.050,98 não quita nem concilia", async () => {
    process.env.PLUGGY_MOVIMENTOS_DESDE = "2026-11-15"; // as compras anteriores (R$ 500) ficam fora do extrato lido
    const { fatura } = cartao("cartao-bb", { valores: [], total: 1050.98 });
    const servico = await preparar({
      contas: { [ITEM_BB]: [contaBancaria("conta-bb", "Conta Corrente BB"), contaCartao("cartao-bb")] },
      movimentos: {
        "conta-bb": [debitoBancario("debito-bb", "2026-12-02", 550.98)],
        "cartao-bb": [compra("w1", "2026-11-20", 350.98, fatura.id), compra("w2", "2026-11-25", 200, fatura.id),
          pagamentoNoCartao("credito-cartao", "2026-12-01", 550.98, fatura.id)],
      },
      faturas: { "cartao-bb": [fatura] },
    });
    await servico.executar();
    const e = await estado();
    expect(transferencias(e)).toMatchObject([{ externalId: "debito-bb", valorCentavos: 55098 }]); // alterado no Lote C: transfere, sem quitar
    expect(faturasPagas(e)).toEqual([]);
    expect(virouGasto(e, "debito-bb")).toBe(false);
  });
  test("fechamento em 31/03 com janela desde 01/03: o ciclo começou em fevereiro, então a soma visível não casa", async () => {
    process.env.PLUGGY_MOVIMENTOS_DESDE = "2026-03-01";
    const { fatura } = cartao("cartao-bb", { valores: [], total: 1050.98, fechamento: "2026-03-31", vencimento: "2026-04-07" });
    const servico = await preparar({
      contas: { [ITEM_BB]: [contaBancaria("conta-bb", "Conta Corrente BB"), contaCartao("cartao-bb")] },
      movimentos: {
        "conta-bb": [debitoBancario("debito-bb", "2026-04-02", 550.98)],
        "cartao-bb": [compra("w1", "2026-03-05", 350.98, fatura.id), compra("w2", "2026-03-10", 200, fatura.id),
          pagamentoNoCartao("credito-cartao", "2026-04-01", 550.98, fatura.id)],
      },
      faturas: { "cartao-bb": [fatura] },
    });
    await servico.executar();
    const e = await estado();
    expect(transferencias(e)).toMatchObject([{ externalId: "debito-bb", valorCentavos: 55098 }]); // alterado no Lote C: transfere, sem quitar
    expect(faturasPagas(e)).toEqual([]);
  });
});

// ---- Lote B: grupos de pagamento antecipado entre instituições -----------------------------------
const CNPJ_MERCADO_PAGO = "10573521000191";
const creditosAmex = (ids: string[], valor: number, datas: string[]) =>
  ids.map((id, i) => pagamentoNoCartao(id, datas[i] ?? "2026-12-05", valor, "fatura-cartao-amex"));
const pixBradesco = (id: string, date: string, valor: number) => pixPara(id, date, valor, "Pix enviado BANCO BRADESCO S.A.", CNPJ_BRADESCO);
const pixGateway = (id: string, date: string, valor: number, nome: string, doc: string) => pixPara(id, date, valor, `Pix enviado ${nome}`, doc);

function cenarioK1() {
  return cenarioAmex([
    pixGateway("gw-1", "2026-12-03", 500, "VOLNA", "22233344455"), pixGateway("gw-2", "2026-12-04", 500, "PAYPAG", "33344455566"),
    pixGateway("gw-3", "2026-12-04", 500, "VOLNA", "44455566677"),
    pixBradesco("br-1", "2026-12-03", 500), pixBradesco("br-2", "2026-12-04", 500), pixBradesco("br-3", "2026-12-04", 500),
  ], creditosAmex(["amex-1", "amex-2", "amex-3"], 500, ["2026-12-05", "2026-12-05", "2026-12-06"]));
}
const cenarioK2 = () => cenarioAmex(
  [pixBradesco("br-1", "2026-12-04", 1000), pixBradesco("br-2", "2026-12-04", 1000)],
  creditosAmex(["amex-1", "amex-2"], 1000, ["2026-12-05", "2026-12-05"]),
);
const idsTransferidos = (e: Estado) => transferencias(e).map(({ externalId }) => externalId).sort();

describe("(K) pagamento antecipado entre instituições: só o favorecido certo disputa o crédito do cartão", () => {
  test("K1: PIX de gateway não travam os pagamentos para o CNPJ do emissor (3 gateways + 3 Bradesco + 3 créditos)", async () => {
    const servico = await preparar(cenarioK1(), ["cartao-amex"]);
    await servico.executar();
    const e = await estado();
    const cartaoConta = await banco.account.findFirstOrThrow({ where: { tipo: "cartao" } });
    expect(idsTransferidos(e)).toEqual(["br-1", "br-2", "br-3"]);
    expect(transferencias(e).every(({ contaDestinoId, valorCentavos }) => contaDestinoId === cartaoConta.id && valorCentavos === 50000)).toBe(true);
    expect(faturasPagas(e)).toEqual([]); // antecipado: 500 não é o total da fatura
    for (const id of ["gw-1", "gw-2", "gw-3"]) { // alterado no Lote C: terceiro conhecido segue como gasto
      expect(motivo(e, id)).toBe("lancado");
      expect(virouGasto(e, id)).toBe(true);
    }
    expect(transferencias(e).some(({ externalId }) => externalId?.startsWith("gw-"))).toBe(false);
  });

  test("K2: débitos com CNPJ do emissor <= créditos iguais: todos pareados, em qualquer ordem (2 PIX de R$ 1.000, 2 créditos)", async () => {
    const servico = await preparar(cenarioK2(), ["cartao-amex"]);
    await servico.executar();
    const e = await estado();
    expect(idsTransferidos(e)).toEqual(["br-1", "br-2"]);
    expect(["br-1", "br-2", "amex-1", "amex-2"].map((id) => motivo(e, id))).toEqual(Array(4).fill("transferencia_vinculada"));
    expect(faturasPagas(e)).toEqual([]);
  });

  test("K2b: um PIX de R$ 1.000 para dois créditos iguais (menos débitos que créditos) também é pareado", async () => {
    const servico = await preparar(cenarioAmex([pixBradesco("br-1", "2026-12-04", 1000)], creditosAmex(["amex-1", "amex-2"], 1000, ["2026-12-05", "2026-12-05"])), ["cartao-amex"]);
    await servico.executar();
    const e = await estado();
    expect(idsTransferidos(e)).toEqual(["br-1"]);
    expect(virouGasto(e, "br-1")).toBe(false);
  });

  test("K2c: mais débitos com CNPJ do emissor que créditos iguais: todos em revisão ambígua, nada automático", async () => {
    const servico = await preparar(cenarioAmex(
      [pixBradesco("br-1", "2026-12-04", 1000), pixBradesco("br-2", "2026-12-04", 1000), pixBradesco("br-3", "2026-12-04", 1000)],
      creditosAmex(["amex-1", "amex-2"], 1000, ["2026-12-05", "2026-12-05"]),
    ), ["cartao-amex"]);
    await servico.executar();
    const e = await estado();
    expect(["br-1", "br-2", "br-3"].map((id) => motivo(e, id))).toEqual(Array(3).fill("pagamento_cartao_ambiguo"));
    expect(transferencias(e)).toEqual([]);
  });

  test("K3: Mercado Pago está no mapa de emissores: PIX do BB para o CNPJ do Mercado Pago quita a fatura do cartão Mercado Pago, com trilha", async () => {
    const { compras, fatura } = cartao("cartao-mp", { valores: [145.18] });
    const servico = await preparar({
      contas: { [ITEM_BB]: [contaBancaria("conta-bb", "Conta Corrente BB")],
        [ITEM_MP]: [{ ...contaCartao("cartao-mp"), name: "Cartão Mercado Pago" }] },
      movimentos: {
        "conta-bb": [pixPara("pix-mp", "2026-12-02", 145.18, "Pix enviado MERCADO PAGO", CNPJ_MERCADO_PAGO)],
        "cartao-mp": [...compras, pagamentoNoCartao("mp-pgto", "2026-12-01", 145.18, fatura.id)],
      },
      faturas: { "cartao-mp": [fatura] },
    }, ["cartao-mp"]);
    await servico.executar();
    const e = await estado();
    expect(idsTransferidos(e)).toEqual(["pix-mp"]);
    expect(virouGasto(e, "pix-mp")).toBe(false);
    expect(await banco.invoice.findMany()).toMatchObject([{ status: "paga", conciliacaoDebitoId: "pix-mp", conciliacaoCreditoId: "mp-pgto", conciliacaoMotivo: expect.any(String) }]);
  });

  test.each([["K1", cenarioK1, 3], ["K2", cenarioK2, 2]])("K4: %s é idempotente: a segunda execução não cria nem altera nada", async (_nome, cenarioDe, esperadas) => {
    const servico = await preparar(cenarioDe(), ["cartao-amex"]);
    await servico.executar();
    const primeiro = await estado();
    expect(transferencias(primeiro)).toHaveLength(esperadas); // estável e correto, não só estável
    expect(await servico.executar()).toMatchObject({ lancados: 0 });
    expect(await estado()).toEqual(primeiro);
  });
});

// ---- Lote C: terceiro conhecido, PIX sem documento na mesma instituição, pagamento parcial/antecipado ----
const CNPJ_GATEWAY = "12345678000195";
const cenarioC1 = () => cenarioAmex([pixGateway("gw-1", "2026-12-05", 500, "PAYPAG", CNPJ_GATEWAY)], [CREDITO_AMEX]);
const pixSemDocumento = (id: string, date: string, valor: number) => ({
  ...base, id, date, description: "PIX QR CODE DINAMICO RECEBTO PAGTO ANTECIPADO", amount: -valor, type: "DEBIT", operationType: "PIX",
});
/** Bradesco: conta e cartão no mesmo item; fatura fechada de R$ 3.726,33. */
function cenarioBradesco(debitos: unknown[], creditos: unknown[]): Cenario {
  const { compras, fatura } = cartao("cartao-br", { valores: [2000, 1726.33] });
  return {
    contas: { [ITEM_BB]: [contaBancaria("conta-br", "Conta Bradesco"), { ...contaCartao("cartao-br"), name: "Cartão Bradesco" }] },
    movimentos: { "conta-br": debitos, "cartao-br": [...compras, ...creditos] },
    faturas: { "cartao-br": [fatura] },
  };
}
const ANTECIPADO = pagamentoNoCartao("cr-ant", "2026-12-15", 3100, "fatura-cartao-br", "PENDING");
const cenarioC2 = () => cenarioBradesco([pixSemDocumento("pix-qr", "2026-12-15", 3100)], [ANTECIPADO]);
const cenarioC3 = () => cenarioBB({
  bancarios: [debitoBancario("debito-bb", "2026-12-02", 500)],
  creditos: [pagamentoNoCartao("credito-cartao", "2026-12-01", 500, "fatura-cartao-bb")],
});

describe("(L) Lote C", () => {
  test("C1: PIX de R$ 500 para o CNPJ de um gateway (PAYPAG) no mesmo dia de um crédito Amex de R$ 500: gasto lançado, nunca transferência", async () => {
    const servico = await preparar(cenarioC1(), ["cartao-amex"]);
    await servico.executar();
    const e = await estado();
    expect(motivo(e, "gw-1")).toBe("lancado");
    expect(virouGasto(e, "gw-1")).toBe(true);
    expect(transferencias(e)).toEqual([]);
  });

  test("C1b: débito sem favorecido identificado (não é PIX) que casa com um crédito de cartão de outra instituição continua em revisão [já passa hoje: guarda]", async () => {
    const servico = await preparar(cenarioAmex([debitoBancario("deb-1", "2026-12-04", 500, "Pagto cartão crédito")], [CREDITO_AMEX]), ["cartao-amex"]);
    await servico.executar();
    const e = await estado();
    expect(motivo(e, "deb-1")).toBe("pagamento_cartao_entre_instituicoes");
    expect(virouGasto(e, "deb-1")).toBe(false);
    expect(transferencias(e)).toEqual([]);
  });

  test("C2: PIX QR Code sem documentos na mesma instituição (R$ 3.100 em 15/12) + crédito PENDING igual no cartão: transferência, fatura de R$ 3.726,33 segue fechada", async () => {
    const servico = await preparar(cenarioC2(), ["cartao-br"]);
    await servico.executar();
    const e = await estado();
    const cartaoConta = await banco.account.findFirstOrThrow({ where: { tipo: "cartao" } });
    expect(transferencias(e)).toMatchObject([{ externalId: "pix-qr", valorCentavos: 310000, contaDestinoId: cartaoConta.id }]);
    expect(virouGasto(e, "pix-qr")).toBe(false);
    expect(motivo(e, "cr-ant")).toBe("transferencia_vinculada");
    expect(faturasPagas(e)).toEqual([]);
    expect(e.faturas).toMatchObject([{ status: "fechada" }]);
  });

  test("C2b: o mesmo PIX sem documentos e SEM crédito de cartão correspondente continua em revisão por natureza não confirmada [já passa hoje: guarda]", async () => {
    const servico = await preparar(cenarioBradesco([pixSemDocumento("pix-qr", "2026-12-15", 3100)], []), ["cartao-br"]);
    await servico.executar();
    const e = await estado();
    expect(motivo(e, "pix-qr")).toBe("natureza_nao_confirmada");
    expect(transferencias(e)).toEqual([]);
  });

  test("C2c: dois PIX sem documentos de R$ 3.100 para um só crédito: ambos em revisão ambígua, nada automático", async () => {
    const servico = await preparar(cenarioBradesco([pixSemDocumento("pix-1", "2026-12-15", 3100), pixSemDocumento("pix-2", "2026-12-16", 3100)], [ANTECIPADO]), ["cartao-br"]);
    await servico.executar();
    const e = await estado();
    expect(["pix-1", "pix-2"].map((id) => motivo(e, id))).toEqual(["pagamento_cartao_ambiguo", "pagamento_cartao_ambiguo"]);
    expect(transferencias(e)).toEqual([]);
  });

  test("C3: pagamento parcial único (R$ 500 contra fatura de R$ 1.050,98) vira transferência, sem despesa e sem marcar fatura paga", async () => {
    const servico = await preparar(cenarioC3());
    await servico.executar();
    const e = await estado();
    expect(transferencias(e)).toMatchObject([{ externalId: "debito-bb", valorCentavos: 50000 }]);
    expect(faturasPagas(e)).toEqual([]);
    expect(somaGastos(e)).toBe(105098); // só as compras do cartão
  });

  test.each([
    ["C1 (gasto)", cenarioC1, ["cartao-amex"], 0],
    ["C2 (PIX sem documento)", cenarioC2, ["cartao-br"], 1],
    ["C3 (pagamento parcial)", cenarioC3, ["cartao-bb"], 1],
  ])("C4: %s é idempotente: a segunda execução não cria nem altera nada", async (_nome, cenarioDe, cartoes, esperadas) => {
    const servico = await preparar(cenarioDe(), cartoes);
    await servico.executar();
    const primeiro = await estado();
    expect(transferencias(primeiro)).toHaveLength(esperadas);
    if (!esperadas) expect(virouGasto(primeiro, "gw-1")).toBe(true); // estável e correto, não só estável
    expect(await servico.executar()).toMatchObject({ lancados: 0 });
    expect(await estado()).toEqual(primeiro);
  });
});

// ---- Bloco M (aguardando aprovação): terceiro conhecido também na MESMA instituição, se o emissor está no mapa ----
describe("(M) PIX para terceiro conhecido na mesma instituição", () => {
  test("M1: conta Bradesco, PIX de R$ 3.100 para um terceiro identificado (CPF) + crédito igual no cartão Bradesco: gasto lançado, não transferência", async () => {
    const servico = await preparar(cenarioBradesco([pixPara("pix-loja", "2026-12-15", 3100, "Pix enviado LOJA ALFA", "22233344455")], [ANTECIPADO]), ["cartao-br"]);
    await servico.executar();
    const e = await estado();
    expect(motivo(e, "pix-loja")).toBe("lancado");
    expect(virouGasto(e, "pix-loja")).toBe(true);
    expect(transferencias(e)).toEqual([]);
  });

  test("M2: emissor fora do mapa (BB): o mesmo PIX para terceiro identificado, com crédito e valor da fatura, continua pareando e quitando [já passa hoje: guarda]", async () => {
    const pix = pixPara("pix-bb", "2026-12-02", 1050.98, "Pix enviado FULANO", "22233344455");
    const servico = await preparar(cenarioBB({ bancarios: [pix], creditos: [CREDITO_PENDENTE] }));
    await servico.executar();
    const e = await estado();
    expect(transferencias(e)).toMatchObject([{ externalId: "pix-bb", valorCentavos: 105098 }]);
    expect(virouGasto(e, "pix-bb")).toBe(false);
    expect(e.faturas).toMatchObject([{ status: "paga" }]);
  });
});

// ---- Lote D (aguardando aprovação): desempate por evidência de vínculo ---------------------------------
// Só vale quando valor, data (±5 dias) e cartão já batem; o horário vem do campo date do movimento.
const MARCADOR = "PIX QR CODE DINAMICO - DES  RECEBTO PAGTO ANTEC G";
const pixLivre = (id: string, date: string, valor: number, descricao: string) =>
  ({ ...base, id, date, description: descricao, amount: -valor, type: "DEBIT", operationType: "PIX" });
const creditoCartao = (id: string, date: string, valor: number, status = "POSTED") =>
  pagamentoNoCartao(id, date, valor, "fatura-cartao-br", status);
const cenarioDa = () => cenarioBradesco(
  [pixLivre("deb-ant", "2026-11-02T10:00:00.000Z", 500, MARCADOR), pixLivre("deb-den", "2026-11-02T14:30:00.000Z", 500, "PIX ENVIADO - DES DENISON ALVES CARVALH")],
  [creditoCartao("cred", "2026-11-02T03:00:00.000Z", 500)],
);
const cenarioDd = () => cenarioBradesco(
  [pixLivre("deb-a", "2026-12-15T23:23:44.000Z", 3100, "PIX ENVIADO - DES FULANO"), pixLivre("deb-b", "2026-12-15T14:10:02.000Z", 3100, "PIX ENVIADO - DES CICLANO")],
  [creditoCartao("cred", "2026-12-15T23:23:44.058Z", 3100, "PENDING")],
);

describe("(N) Lote D: desempate por marcador de pagamento antecipado e por horário", () => {
  test("D-a: dois débitos de R$ 500 no mesmo dia e um crédito: só o débito com 'PAGTO ANTEC' pareia; o outro não vira transferência", async () => {
    const servico = await preparar(cenarioDa(), ["cartao-br"]);
    await servico.executar();
    const e = await estado();
    expect(transferencias(e)).toMatchObject([{ externalId: "deb-ant", valorCentavos: 50000 }]);
    expect(motivo(e, "deb-den")).toBe("natureza_nao_confirmada");
    expect(virouGasto(e, "deb-den")).toBe(false);
  });

  test("D-b: dois débitos, AMBOS com 'PAGTO ANTEC', para um só crédito: ambos ambíguos [já passa hoje: guarda]", async () => {
    const servico = await preparar(cenarioBradesco(
      [pixLivre("deb-1", "2026-11-02T10:00:00.000Z", 500, MARCADOR), pixLivre("deb-2", "2026-11-02T14:30:00.000Z", 500, `${MARCADOR} 2`)],
      [creditoCartao("cred", "2026-11-02T03:00:00.000Z", 500)],
    ), ["cartao-br"]);
    await servico.executar();
    const e = await estado();
    expect(["deb-1", "deb-2"].map((id) => motivo(e, id))).toEqual(["pagamento_cartao_ambiguo", "pagamento_cartao_ambiguo"]);
    expect(transferencias(e)).toEqual([]);
  });

  test.each([
    ["valor diferente do crédito", [creditoCartao("cred", "2026-11-02T03:00:00.000Z", 600)]],
    ["crédito fora de ±5 dias", [creditoCartao("cred", "2026-11-10T03:00:00.000Z", 500)]],
    ["sem nenhum crédito", []],
  ])("D-c: o marcador sozinho nunca pareia (%s) [já passa hoje: guarda]", async (_nome, creditos) => {
    const servico = await preparar(cenarioBradesco([pixLivre("deb-ant", "2026-11-02T10:00:00.000Z", 500, MARCADOR)], creditos), ["cartao-br"]);
    await servico.executar();
    const e = await estado();
    expect(transferencias(e)).toEqual([]);
    expect(motivo(e, "deb-ant")).toBe("natureza_nao_confirmada");
  });

  test("D-d: crédito com horário real e dois débitos iguais: só o que está a 60 s do crédito (23:23:44) pareia", async () => {
    const servico = await preparar(cenarioDd(), ["cartao-br"]);
    await servico.executar();
    const e = await estado();
    expect(transferencias(e)).toMatchObject([{ externalId: "deb-a", valorCentavos: 310000 }]);
    expect(motivo(e, "deb-b")).toBe("natureza_nao_confirmada");
  });

  test.each([
    ["nenhum débito dentro de 60 s", "2026-12-15T23:20:00.000Z", "2026-12-15T14:10:02.000Z", "2026-12-15T23:23:44.058Z"],
    ["os dois dentro de 60 s", "2026-12-15T23:23:40.000Z", "2026-12-15T23:24:10.000Z", "2026-12-15T23:23:44.058Z"],
    ["crédito só com data (03:00Z) ignora o horário, mesmo com um débito a 10 s", "2026-12-15T03:00:10.000Z", "2026-12-15T14:10:02.000Z", "2026-12-15T03:00:00.000Z"],
    ["crédito só com data (00:00Z) ignora o horário", "2026-12-15T00:00:10.000Z", "2026-12-15T14:10:02.000Z", "2026-12-15T00:00:00.000Z"],
  ])("D-d: %s => volta à regra anterior: ambos ambíguos [já passa hoje: guarda]", async (_nome, horaA, horaB, horaCredito) => {
    const servico = await preparar(cenarioBradesco(
      [pixLivre("deb-a", horaA, 3100, "PIX ENVIADO - DES FULANO"), pixLivre("deb-b", horaB, 3100, "PIX ENVIADO - DES CICLANO")],
      [creditoCartao("cred", horaCredito, 3100, "PENDING")],
    ), ["cartao-br"]);
    await servico.executar();
    const e = await estado();
    expect(["deb-a", "deb-b"].map((id) => motivo(e, id))).toEqual(["pagamento_cartao_ambiguo", "pagamento_cartao_ambiguo"]);
    expect(transferencias(e)).toEqual([]);
  });

  test.each([["marcador (02/11)", cenarioDa, "deb-ant"], ["horário (15/12)", cenarioDd, "deb-a"]])(
    "D-e: desempate por %s é idempotente: a segunda execução não cria nem altera nada", async (_nome, cenarioDe, transferido) => {
      const servico = await preparar(cenarioDe(), ["cartao-br"]);
      await servico.executar();
      const primeiro = await estado();
      expect(transferencias(primeiro)).toMatchObject([{ externalId: transferido }]); // estável e correto
      expect(await servico.executar()).toMatchObject({ lancados: 0 });
      expect(await estado()).toEqual(primeiro);
    });
});

// ---- Lote E (aguardando aprovação): PIX entre contas do próprio usuário não disputam crédito de cartão ----
// Contrapartida de conta: crédito em OUTRA conta BANK, mesmo valor, ±5 dias, e (proposta) horário real a até 60 s do
// débito, par único dos dois lados. Os documentos e o referenceNumber não existem nesses PIX, então a regra atual de
// transferência (referenceNumber ou documentos do titular) não os pareia hoje.
const pixProprio = (id: string, date: string, valor: number) => pixLivre(id, date, valor, "PIX ENVIADO - DES  Juan Ramalho Nascim");
const pixRecebido = (id: string, date: string, valor: number) =>
  ({ ...base, id, date, description: "Pix recebido JUAN RAMALHO", amount: valor, type: "CREDIT", operationType: "PIX" });
function cenarioE(debitosBradesco: unknown[], creditosMp: unknown[], creditosCartao: unknown[]): Cenario {
  const c = cenarioBradesco(debitosBradesco, creditosCartao);
  c.contas[ITEM_MP] = [contaBancaria("conta-mp", "Conta Mercado Pago")];
  c.movimentos["conta-mp"] = creditosMp;
  return c;
}
const CREDITO_CARTAO_E = creditoCartao("cred", "2026-12-12T12:00:00.000Z", 500);
const proprios = [
  ["own-1", "2026-12-10T10:00:00.000Z", "2026-12-10T10:00:00.900Z"],
  ["own-2", "2026-12-12T15:30:10.000Z", "2026-12-12T15:30:10.400Z"],
  ["own-3", "2026-12-14T21:45:30.000Z", "2026-12-14T21:45:31.100Z"],
] as const;
const debitosProprios = () => proprios.map(([id, hora]) => pixProprio(id, hora, 500));
const creditosMpProprios = () => proprios.map(([id, , hora]) => pixRecebido(`mp-${id}`, hora, 500));
const QR_ANTEC = pixLivre("qr-antec", "2026-12-12T12:00:00.000Z", 500, MARCADOR);
const contaMp = () => banco.account.findFirstOrThrow({ where: { pluggyContaId: "conta-mp" } });

describe("(O) Lote E: transferência entre contas próprias x pagamento de cartão", () => {
  test("O1: débito com contrapartida única de conta E candidato único de cartão (evidência concorrente): não escolhe, fica ambíguo", async () => {
    const servico = await preparar(cenarioE([pixProprio("own-1", "2026-12-15T23:23:44.000Z", 500)],
      [pixRecebido("mp-own-1", "2026-12-15T23:23:44.900Z", 500)], [creditoCartao("cred", "2026-12-15T10:00:00.000Z", 500)]), ["cartao-br"]);
    await servico.executar();
    const e = await estado();
    expect(motivo(e, "own-1")).toBe("pagamento_cartao_ambiguo");
    expect(transferencias(e)).toEqual([]);
    expect(virouGasto(e, "own-1")).toBe(false);
  });

  test("O2: o mesmo PIX próprio SEM crédito de cartão vira transferência entre contas (Bradesco -> Mercado Pago)", async () => {
    const servico = await preparar(cenarioE([pixProprio("own-1", "2026-12-15T23:23:44.000Z", 500)],
      [pixRecebido("mp-own-1", "2026-12-15T23:23:44.900Z", 500)], []), ["cartao-br"]);
    await servico.executar();
    const e = await estado();
    expect(transferencias(e)).toMatchObject([{ externalId: "own-1", valorCentavos: 50000, contaDestinoId: (await contaMp()).id }]);
    expect(motivo(e, "mp-own-1")).toBe("transferencia_vinculada");
    expect(virouGasto(e, "own-1")).toBe(false);
  });

  test("O3: 3 PIX próprios (cada um com sua contrapartida) + 1 PIX QR 'PAGTO ANTEC' + 1 crédito de cartão: os 3 viram transferência entre contas e o QR pareia com o cartão", async () => {
    const servico = await preparar(cenarioE([...debitosProprios(), QR_ANTEC], creditosMpProprios(), [CREDITO_CARTAO_E]), ["cartao-br"]);
    await servico.executar();
    const e = await estado();
    const cartaoConta = await banco.account.findFirstOrThrow({ where: { tipo: "cartao" } });
    const mp = await contaMp();
    expect(transferencias(e).map(({ externalId, contaDestinoId }) => `${externalId}>${contaDestinoId}`).sort()).toEqual(
      [`own-1>${mp.id}`, `own-2>${mp.id}`, `own-3>${mp.id}`, `qr-antec>${cartaoConta.id}`].sort());
    expect(faturasPagas(e)).toEqual([]);
  });

  test("O3b: 3 PIX próprios, cada um com contrapartida, e 1 crédito de cartão (sem QR): os 3 saem da disputa e viram transferência entre contas, não ambíguos", async () => {
    const servico = await preparar(cenarioE(debitosProprios(), creditosMpProprios(), [CREDITO_CARTAO_E]), ["cartao-br"]);
    await servico.executar();
    const e = await estado();
    const mp = await contaMp();
    expect(idsTransferidos(e)).toEqual(["own-1", "own-2", "own-3"]);
    expect(transferencias(e).every(({ contaDestinoId }) => contaDestinoId === mp.id)).toBe(true);
    expect(motivo(e, "cred")).not.toBe("transferencia_vinculada"); // o crédito do cartão fica sem par
  });

  test("O3c: PIX sem contrapartida de conta (ou contrapartida a mais de 60 s) continua competindo por crédito de cartão como hoje [já passa hoje: guarda]", async () => {
    const servico = await preparar(cenarioE([pixProprio("own-1", "2026-12-12T12:00:00.000Z", 500)],
      [pixRecebido("mp-own-1", "2026-12-12T18:00:00.000Z", 500)], [CREDITO_CARTAO_E]), ["cartao-br"]);
    await servico.executar();
    const e = await estado();
    expect(transferencias(e)).toMatchObject([{ externalId: "own-1" }]); // pareia com o cartão (único dos dois lados)
    expect(transferencias(e)[0]?.contaDestinoId).toBe((await banco.account.findFirstOrThrow({ where: { tipo: "cartao" } })).id);
  });

  test.each([
    ["O2 (só contas)", () => cenarioE([pixProprio("own-1", "2026-12-15T23:23:44.000Z", 500)], [pixRecebido("mp-own-1", "2026-12-15T23:23:44.900Z", 500)], []), 1],
    ["O3 (contas + QR de cartão)", () => cenarioE([...debitosProprios(), QR_ANTEC], creditosMpProprios(), [CREDITO_CARTAO_E]), 4],
  ])("O4: %s é idempotente: a segunda execução não cria nem altera nada", async (_nome, cenarioDe, esperadas) => {
    const servico = await preparar(cenarioDe(), ["cartao-br"]);
    await servico.executar();
    const primeiro = await estado();
    expect(transferencias(primeiro)).toHaveLength(esperadas); // estável e correto
    expect(await servico.executar()).toMatchObject({ lancados: 0 });
    expect(await estado()).toEqual(primeiro);
  });
});

// ---- Lote F (aguardando aprovação): dados reais do Mercado Pago, crédito COM pagador igual ao do débito ----
// Débito Bradesco: payer = CPF do titular, receiver vazio. Crédito Mercado Pago: payer = mesmo CPF, receiver = titular.
const debitoReal = (id: string, hora: string) => ({
  ...base, id, date: hora, description: "PIX ENVIADO - DES  Juan Ramalho Nascim", amount: -500, type: "DEBIT", operationType: "PIX",
  paymentData: { payer: titular },
});
const creditoMpReal = (id: string, hora: string, pagador: typeof titular = titular) => ({
  ...base, id, date: hora, description: "Pix recebido JUAN RAMALHO NASCIMENTO E SILVA", amount: 500, type: "CREDIT", operationType: "PIX",
  paymentData: { payer: pagador, receiver: titular },
});
const volnaMp = (id: string, hora: string) => ({
  ...base, id, date: hora, description: "Pagamento com Pix VOLNA PAGAMENTOS DIG", amount: -500, type: "DEBIT", operationType: "PIX",
  paymentData: { payer: titular, receiver: { documentNumber: { value: CNPJ_GATEWAY } } },
});
const PAR_A = ["own-a", "2026-11-15T16:29:59.000Z", "2026-11-15T16:30:00.000Z"] as const; // 1 s
const PAR_B = ["own-b", "2026-11-15T15:58:00.000Z", "2026-11-15T15:58:00.000Z"] as const; // 0 s
const PAR_C = ["own-c", "2026-11-14T20:13:25.000Z", "2026-11-14T20:13:25.000Z"] as const; // 0 s
const reais = (pares: (readonly [string, string, string])[]) => ({
  debitos: pares.map(([id, hora]) => debitoReal(id, hora)),
  creditosMp: pares.map(([id, , hora]) => creditoMpReal(`mp-${id}`, hora)),
});
function cenarioP(pares: (readonly [string, string, string])[], creditosCartao: unknown[], extrasMp: unknown[] = []) {
  const { debitos, creditosMp } = reais(pares);
  return cenarioE(debitos, [...creditosMp, ...extrasMp], creditosCartao);
}
const CARTAO_15 = creditoCartao("cred-15", "2026-11-15T18:00:00.000Z", 500);
const CARTAO_14 = creditoCartao("cred-14", "2026-11-14T22:00:00.000Z", 500);
const cenarioP1 = () => cenarioP([PAR_A, PAR_B], [CARTAO_15], [volnaMp("volna", "2026-11-15T16:30:30.000Z")]);
const cenarioP2 = () => cenarioP([PAR_C, PAR_B, PAR_A], [CARTAO_14, CARTAO_15], [volnaMp("volna", "2026-11-15T16:30:30.000Z")]);

describe("(P) Lote F: contrapartida com crédito COM pagador igual ao do débito (dados reais do Mercado Pago)", () => {
  test("P1: dois PIX próprios do dia 15/11 (16:29:59->16:30:00 e 15:58:00->15:58:00), VOLNA 30 s depois e 1 crédito de cartão: viram transferência entre contas; VOLNA segue gasto; o cartão fica sem par", async () => {
    const servico = await preparar(cenarioP1(), ["cartao-br"]);
    await servico.executar();
    const e = await estado();
    const mp = await contaMp();
    expect(transferencias(e).map(({ externalId, contaDestinoId }) => `${externalId}>${contaDestinoId}`).sort()).toEqual([`own-a>${mp.id}`, `own-b>${mp.id}`]);
    expect(motivo(e, "volna")).toBe("lancado");
    expect(virouGasto(e, "volna")).toBe(true);
    expect(motivo(e, "cred-15")).not.toBe("transferencia_vinculada");
    expect(e.movimentos.filter(({ motivo: m }) => m === "pagamento_cartao_ambiguo")).toEqual([]);
  });

  test("P2: três PIX próprios (14/11 e 15/11 x2) com dois créditos de cartão de R$ 500: três transferências entre contas, nenhum ambíguo", async () => {
    const servico = await preparar(cenarioP2(), ["cartao-br"]);
    await servico.executar();
    const e = await estado();
    const mp = await contaMp();
    expect(idsTransferidos(e)).toEqual(["own-a", "own-b", "own-c"]);
    expect(transferencias(e).every(({ contaDestinoId }) => contaDestinoId === mp.id)).toBe(true);
    expect(e.movimentos.filter(({ motivo: m }) => m === "pagamento_cartao_ambiguo")).toEqual([]);
    expect(virouGasto(e, "volna")).toBe(true);
  });

  test("P3: crédito de um pagador DIFERENTE (terceiro) a 1 s não é contrapartida: o débito segue a regra anterior (pareia com o cartão) [já passa hoje: guarda]", async () => {
    const terceiroPagador = { documentNumber: { value: "22233344455" } };
    const { debitos } = reais([PAR_A]);
    const servico = await preparar(cenarioE(debitos, [creditoMpReal("mp-own-a", PAR_A[2], terceiroPagador)], [CARTAO_15]), ["cartao-br"]);
    await servico.executar();
    const e = await estado();
    const cartaoConta = await banco.account.findFirstOrThrow({ where: { tipo: "cartao" } });
    expect(transferencias(e)).toMatchObject([{ externalId: "own-a", contaDestinoId: cartaoConta.id }]);
    expect(motivo(e, "mp-own-a")).toBe("lancado"); // entrada de terceiro: receita
  });

  test.each([["P1", cenarioP1, 2], ["P2", cenarioP2, 3]])("P4: %s é idempotente: a segunda execução não cria nem altera nada", async (_nome, cenarioDe, esperadas) => {
    const servico = await preparar(cenarioDe(), ["cartao-br"]);
    await servico.executar();
    const primeiro = await estado();
    expect(transferencias(primeiro)).toHaveLength(esperadas); // estável e correto
    expect(await servico.executar()).toMatchObject({ lancados: 0 });
    expect(await estado()).toEqual(primeiro);
  });
});
