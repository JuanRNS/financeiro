import "reflect-metadata";
import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { Controller, Post } from "@nestjs/common";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import type { App } from "supertest/types";
import { COOKIE_SESSAO, sessaoAssinada } from "../src/modules/auth/auth.service";
import { AppModule } from "../src/app.module";
import { configurarApp } from "../src/common/configurar-app";
import { PrismaService } from "../src/common/prisma.service";
import { Relogio } from "../src/common/relogio";
import { TelegramService } from "../src/modules/bot/telegram.service";
import { AgendaDoJob } from "../src/modules/jobs/agenda";
import { AgendaFaturasPluggy } from "../src/modules/pluggy/agenda-faturas-pluggy";
import { TEMPO_PREPARO_MS, criarUsuario, limparBanco, prepararBanco } from "./db";
import { criarCategoria, criarCorrente, criarNubank, relogioFixo } from "./fixtures";

const CHAVE = "chave-de-teste";

/** Rotas só de teste que provocam erros reais do Prisma para verificar a tradução do filtro. */
@Controller("teste-erros")
class ErrosDoPrismaController {
  constructor(private readonly prisma: PrismaService) {}

  @Post("referencia")
  async referenciaInvalida(): Promise<void> {
    await this.prisma.creditCard.create({ data: { accountId: "nao-existe", diaFechamento: 1, diaVencimento: 10, limite: 1 } });
  }

  @Post("registro")
  async registroInexistente(): Promise<void> {
    await this.prisma.account.update({ where: { id: "nao-existe" }, data: { ativo: false } });
  }
}

let app: INestApplication<App>;
let prisma: PrismaService;
let userId: string;
let cookieAutenticado: string;

beforeAll(async () => {
  process.env.API_STATIC_KEY = CHAVE;
  process.env.SESSION_SECRET = "segredo-de-sessao-para-testes-com-mais-de-32-caracteres";
  await prepararBanco();
  const modulo = await Test.createTestingModule({ imports: [AppModule], controllers: [ErrosDoPrismaController] })
    .overrideProvider(Relogio)
    .useValue(relogioFixo)
    // Sem cron nem execução na subida: o job não pode rodar sozinho contra o banco de teste.
    .overrideProvider(AgendaDoJob)
    .useValue({})
    .overrideProvider(AgendaFaturasPluggy)
    .useValue({})
    // Sem long polling: o teste não pode conectar ao Telegram, mesmo com TELEGRAM_BOT_TOKEN no .env.
    .overrideProvider(TelegramService)
    .useValue({})
    .compile();
  app = modulo.createNestApplication({ logger: false });
  configurarApp(app);
  await app.init();
  prisma = app.get(PrismaService);
}, TEMPO_PREPARO_MS);

afterAll(() => app.close());

beforeEach(async () => {
  await limparBanco(prisma);
  userId = await criarUsuario(prisma);
  await prisma.user.update({ where: { id: userId }, data: { totpSecret: "JBSWY3DPEHPK3PXP" } });
  cookieAutenticado = `${COOKIE_SESSAO}=${sessaoAssinada({ userId, etapa: "autenticado", versao: 0, exp: Date.now() + 60_000 })}`;
});

test("sem x-api-key responde 401 com mensagem", async () => {
  const resposta = await request(app.getHttpServer()).get("/api/accounts");
  expect(resposta.status).toBe(401);
  expect(resposta.body).toEqual({ mensagem: expect.any(String) });
});

test("x-api-key errada responde 401", async () => {
  const resposta = await request(app.getHttpServer()).get("/api/accounts").set("x-api-key", "outra");
  expect(resposta.status).toBe(401);
});

test("criar cartão sem dados do cartão responde 400 com mensagem", async () => {
  const resposta = await request(app.getHttpServer())
    .post("/api/accounts")
    .set("x-api-key", CHAVE).set("Cookie", cookieAutenticado)
    .send({ nome: "Nubank", tipo: "cartao" });
  expect(resposta.status).toBe(400);
  expect(resposta.body).toEqual({ mensagem: expect.stringContaining("cartão exige") });
});

test("conta criada aparece na listagem com saldo", async () => {
  const servidor = app.getHttpServer();
  const criada = await request(servidor)
    .post("/api/accounts")
    .set("x-api-key", CHAVE).set("Cookie", cookieAutenticado)
    .send({ nome: "Corrente", tipo: "corrente", saldoInicialCentavos: 1500 });
  expect(criada.status).toBe(201);
  const lista = await request(servidor).get("/api/accounts").set("x-api-key", CHAVE).set("Cookie", cookieAutenticado);
  expect(lista.status).toBe(200);
  expect(lista.body).toEqual([expect.objectContaining({ nome: "Corrente", saldoInicialCentavos: 1500, saldoCentavos: 1500 })]);
});

test("nome de conta repetido responde 409 com mensagem", async () => {
  const servidor = app.getHttpServer();
  const corpo = { nome: "Corrente", tipo: "corrente" };
  await request(servidor).post("/api/accounts").set("x-api-key", CHAVE).set("Cookie", cookieAutenticado).send(corpo);
  const repetida = await request(servidor).post("/api/accounts").set("x-api-key", CHAVE).set("Cookie", cookieAutenticado).send(corpo);
  expect(repetida.status).toBe(409);
  expect(repetida.body).toEqual({ mensagem: expect.any(String) });
});

test("rota inexistente responde 404 com mensagem", async () => {
  const resposta = await request(app.getHttpServer()).get("/api/nada").set("x-api-key", CHAVE).set("Cookie", cookieAutenticado);
  expect(resposta.status).toBe(404);
  expect(resposta.body).toEqual({ mensagem: "rota não encontrada" });
});

test("JSON malformado responde 400 com mensagem em português", async () => {
  const resposta = await request(app.getHttpServer())
    .post("/api/accounts")
    .set("x-api-key", CHAVE).set("Cookie", cookieAutenticado)
    .set("content-type", "application/json")
    .send('{"nome": ');
  expect(resposta.status).toBe(400);
  expect(resposta.body).toEqual({ mensagem: "requisição malformada: JSON ou URL inválidos" });
});

test("referência inválida do Prisma responde 400 e registro inexistente responde 404", async () => {
  const servidor = app.getHttpServer();
  const referencia = await request(servidor).post("/api/teste-erros/referencia").set("x-api-key", CHAVE).set("Cookie", cookieAutenticado);
  expect(referencia.status).toBe(400);
  expect(referencia.body).toEqual({ mensagem: "referência inválida" });
  const registro = await request(servidor).post("/api/teste-erros/registro").set("x-api-key", CHAVE).set("Cookie", cookieAutenticado);
  expect(registro.status).toBe(404);
  expect(registro.body).toEqual({ mensagem: "registro não encontrado" });
});

test("gasto no cartão aparece na fatura listada com o total", async () => {
  const servidor = app.getHttpServer();
  const nubank = await criarNubank(prisma, userId);
  const categoryId = await criarCategoria(prisma, userId);
  const criado = await request(servidor)
    .post("/api/transactions")
    .set("x-api-key", CHAVE).set("Cookie", cookieAutenticado)
    .send({ tipo: "gasto", accountId: nubank, categoryId, valorCentavos: 12345, descricao: "Mercado", dataCompra: "2026-11-04" });
  expect(criado.status).toBe(201);
  expect(criado.body).toMatchObject({ dataCompra: "2026-11-04", mesCompetencia: "2026-12", status: "prevista" });
  const faturas = await request(servidor).get(`/api/invoices?accountId=${nubank}`).set("x-api-key", CHAVE).set("Cookie", cookieAutenticado);
  expect(faturas.status).toBe(200);
  expect(faturas.body).toEqual([
    expect.objectContaining({ mesReferencia: "2026-12", dataFechamento: "2026-12-03", dataVencimento: "2026-12-10", totalCentavos: 12345 }),
  ]);
  const detalhe = await request(servidor).get(`/api/invoices/${criado.body.invoiceId}`).set("x-api-key", CHAVE).set("Cookie", cookieAutenticado);
  expect(detalhe.body.itens).toEqual([expect.objectContaining({ descricao: "Mercado", dataCompra: "2026-11-04" })]);
  const doMes = await request(servidor).get("/api/transactions?mes=2026-12").set("x-api-key", CHAVE).set("Cookie", cookieAutenticado);
  expect(doMes.body).toEqual([expect.objectContaining({ id: criado.body.id })]);
});

test("mês inválido na listagem e pagamento de fatura inexistente respondem com mensagem", async () => {
  const servidor = app.getHttpServer();
  const mes = await request(servidor).get("/api/transactions?mes=2026-13").set("x-api-key", CHAVE).set("Cookie", cookieAutenticado);
  expect(mes.status).toBe(400);
  expect(mes.body).toEqual({ mensagem: expect.stringContaining("mes") });
  const pagar = await request(servidor)
    .post("/api/invoices/nao-existe/pay")
    .set("x-api-key", CHAVE).set("Cookie", cookieAutenticado)
    .send({ contaOrigemId: "x", data: "2026-10-10" });
  expect(pagar.status).toBe(404);
  expect(pagar.body).toEqual({ mensagem: "fatura não encontrada" });
});

test("parcelamento criado pela API aparece na listagem com as parcelas e pode ser cancelado", async () => {
  const servidor = app.getHttpServer();
  const nubank = await criarNubank(prisma, userId);
  const categoryId = await criarCategoria(prisma, userId);
  const criado = await request(servidor)
    .post("/api/installments")
    .set("x-api-key", CHAVE).set("Cookie", cookieAutenticado)
    .send({ accountId: nubank, categoryId, descricao: "Celular", totalCentavos: 36000, qtdParcelas: 3, dataCompra: "2026-11-04" });
  expect(criado.status).toBe(201);
  expect(criado.body).toMatchObject({ dataCompra: "2026-11-04", parcelasPagas: 0, status: "ativa" });
  expect(criado.body.parcelas).toEqual([
    expect.objectContaining({ numero: 1, valorCentavos: 12000, mesCompetencia: "2026-12", status: "prevista" }),
    expect.objectContaining({ numero: 2, mesCompetencia: "2027-01" }),
    expect.objectContaining({ numero: 3, mesCompetencia: "2027-02" }),
  ]);
  const lista = await request(servidor).get("/api/installments").set("x-api-key", CHAVE).set("Cookie", cookieAutenticado);
  expect(lista.body).toEqual([expect.objectContaining({ id: criado.body.id })]);
  const cancelado = await request(servidor).post(`/api/installments/${criado.body.id}/cancel`).set("x-api-key", CHAVE).set("Cookie", cookieAutenticado);
  expect(cancelado.status).toBe(200);
  expect(cancelado.body.status).toBe("cancelada");
});

test("receita recorrente criada pela API aparece em receitas previstas e é confirmada", async () => {
  const servidor = app.getHttpServer();
  const corrente = await criarCorrente(prisma, userId);
  const categoryId = await criarCategoria(prisma, userId, "receita");
  const criada = await request(servidor)
    .post("/api/recurrences")
    .set("x-api-key", CHAVE).set("Cookie", cookieAutenticado)
    .send({ accountId: corrente, categoryId, descricao: "Salário", valorCentavos: 500000, diaDoMes: 5, inicio: "2026-11-01" });
  expect(criada.status).toBe(201);
  expect(criada.body).toMatchObject({ tipo: "receita", inicio: "2026-11-01", fim: null, status: "ativa" });
  const previstas = await request(servidor).get("/api/incomes?status=prevista").set("x-api-key", CHAVE).set("Cookie", cookieAutenticado);
  expect(previstas.body).toEqual([expect.objectContaining({ dataCompra: "2026-11-05", recurrenceId: criada.body.id })]);
  const invalido = await request(servidor).get("/api/incomes?status=confirmada").set("x-api-key", CHAVE).set("Cookie", cookieAutenticado);
  expect(invalido.status).toBe(400);
  const confirmada = await request(servidor).post(`/api/incomes/${previstas.body[0].id}/confirm`).set("x-api-key", CHAVE).set("Cookie", cookieAutenticado);
  expect(confirmada.status).toBe(200);
  expect(confirmada.body.status).toBe("confirmada");
});

test("health responde sem chave e o resto continua exigindo a chave", async () => {
  const servidor = app.getHttpServer();
  const saude = await request(servidor).get("/api/health");
  expect(saude.status).toBe(200);
  expect(saude.body).toEqual({ ok: true });
  expect((await request(servidor).get("/api/accounts")).status).toBe(401);
  expect((await request(servidor).post("/api/invoices/x/cancel-payment")).status).toBe(401);
});

test("cancel-payment devolve a fatura e responde 409 se não estiver paga", async () => {
  const servidor = app.getHttpServer();
  const nubank = await criarNubank(prisma, userId);
  const corrente = await criarCorrente(prisma, userId);
  const categoryId = await criarCategoria(prisma, userId);
  const gasto = await request(servidor)
    .post("/api/transactions")
    .set("x-api-key", CHAVE).set("Cookie", cookieAutenticado)
    .send({ tipo: "gasto", accountId: nubank, categoryId, valorCentavos: 1000, descricao: "Mercado", dataCompra: "2026-10-01" });
  const invoiceId: string = gasto.body.invoiceId;
  const naoPaga = await request(servidor).post(`/api/invoices/${invoiceId}/cancel-payment`).set("x-api-key", CHAVE).set("Cookie", cookieAutenticado);
  expect(naoPaga.status).toBe(409);
  expect(naoPaga.body).toEqual({ mensagem: "Fatura de 10/2026 não está paga" });
  await request(servidor).post(`/api/invoices/${invoiceId}/pay`).set("x-api-key", CHAVE).set("Cookie", cookieAutenticado).send({ contaOrigemId: corrente, data: "2026-10-10" });
  const cancelado = await request(servidor).post(`/api/invoices/${invoiceId}/cancel-payment`).set("x-api-key", CHAVE).set("Cookie", cookieAutenticado);
  expect(cancelado.status).toBe(200);
  expect(cancelado.body).toMatchObject({ id: invoiceId, status: "fechada", totalCentavos: 1000 });
});

test("contrato manual pode ser cadastrado e editado sem gerar lançamento", async () => {
  const servidor = app.getHttpServer();
  const dados = { instituicao: "Banco do Brasil", descricao: "Crédito pessoal", tipo: "emprestimo", valorContratadoCentavos: 100_000, dataVencimento: "2027-10-20" };
  const criado = await request(servidor).post("/api/loans").set("x-api-key", CHAVE).set("Cookie", cookieAutenticado).send(dados);
  expect(criado.status).toBe(201);
  expect(criado.body).toMatchObject({ ...dados, origem: "manual", saldoDevedorCentavos: null });
  const editado = await request(servidor).patch(`/api/loans/${criado.body.id}`).set("x-api-key", CHAVE).set("Cookie", cookieAutenticado)
    .send({ ...dados, saldoDevedorCentavos: 0, dataQuitacao: "2027-09-20" });
  expect(editado.status).toBe(200);
  const lista = await request(servidor).get("/api/loans").set("x-api-key", CHAVE).set("Cookie", cookieAutenticado);
  expect(lista.body).toEqual([editado.body]);
  expect(editado.body.saldoDevedorCentavos).toBe(0);
  expect(await prisma.transaction.count()).toBe(0);
});

test("cartão com limite zero continua editável", async () => {
  const servidor = app.getHttpServer();
  const cartao = { diaFechamento: 10, diaVencimento: 17, limiteCentavos: 0 };
  const criado = await request(servidor).post("/api/accounts").set("x-api-key", CHAVE).set("Cookie", cookieAutenticado)
    .send({ nome: "Cartão teste", tipo: "cartao", cartao });
  expect(criado.status).toBe(201);
  const editado = await request(servidor).patch(`/api/accounts/${criado.body.id}`).set("x-api-key", CHAVE).set("Cookie", cookieAutenticado)
    .send({ cartao: { ...cartao, diaVencimento: 20 } });
  expect(editado.status).toBe(200);
  expect(editado.body.cartao).toEqual({ ...cartao, diaVencimento: 20 });
});

test("cartão sem limite fixo guarda null e pode passar para limite fixo", async () => {
  const servidor = app.getHttpServer();
  const cartao = { diaFechamento: 10, diaVencimento: 17, limiteCentavos: null };
  const criado = await request(servidor).post("/api/accounts").set("x-api-key", CHAVE).set("Cookie", cookieAutenticado)
    .send({ nome: "Cartão flexível", tipo: "cartao", cartao });
  expect(criado.status).toBe(201);
  expect(criado.body.cartao).toEqual(cartao);
  const extrato = await request(servidor).get(`/api/accounts/${criado.body.id}/extrato`).set("x-api-key", CHAVE).set("Cookie", cookieAutenticado);
  expect(extrato.status).toBe(404);
  const editado = await request(servidor).patch(`/api/accounts/${criado.body.id}`).set("x-api-key", CHAVE).set("Cookie", cookieAutenticado)
    .send({ cartao: { limiteCentavos: 70000 } });
  expect(editado.status).toBe(200);
  expect(editado.body.cartao.limiteCentavos).toBe(70000);
  const flexivel = await request(servidor).patch(`/api/accounts/${criado.body.id}`).set("x-api-key", CHAVE).set("Cookie", cookieAutenticado)
    .send({ cartao: { limiteCentavos: null } });
  expect(flexivel.status).toBe(200);
  expect(flexivel.body.cartao.limiteCentavos).toBeNull();
});

test("emite token sem cache e valida e salva a conexão MeuPluggy sem duplicar", async () => {
  const itemId = "e3dc38a2-fa2a-4021-a573-06d767ea3776";
  const itemDuplicado = "05241423-4fe6-464d-8cd3-7aaf5903f002";
  const variaveis = ["PLUGGY_CLIENT_ID", "PLUGGY_CLIENT_SECRET", "PLUGGY_ITEM_IDS", "PLUGGY_OAUTH_REDIRECT_URI"] as const;
  const antes = variaveis.map((chave) => [chave, process.env[chave]] as const);
  process.env.PLUGGY_CLIENT_ID = "aplicacao-teste";
  process.env.PLUGGY_CLIENT_SECRET = "segredo-teste";
  process.env.PLUGGY_ITEM_IDS = "";
  delete process.env.PLUGGY_OAUTH_REDIRECT_URI;
  const fetchFalso = async (url: Parameters<typeof fetch>[0], opcoes?: Parameters<typeof fetch>[1]) => {
    const rota = new URL(String(url)).pathname;
    const chave = new Headers(opcoes?.headers).get("x-api-key");
    if (rota === "/auth") return Response.json({ apiKey: "chave-aplicacao" });
    if (rota === "/connect_token" && chave === "chave-aplicacao") {
      expect(JSON.parse(String(opcoes?.body))).toEqual({ options: { clientUserId: userId, avoidDuplicates: false } });
      return Response.json({ accessToken: "token-widget" });
    }
    const idConsultado = [itemId, itemDuplicado].find((id) => rota === `/items/${id}`);
    if (idConsultado && (chave === "chave-aplicacao" || chave === "token-widget")) {
      return Response.json({ id: idConsultado, status: "UPDATED", connector: { id: 200, name: "MeuPluggy" } });
    }
    if (rota === "/accounts" && chave === "chave-aplicacao") {
      return Response.json({ results: [{ id: "conta", name: "Bradesco Conta Corrente", type: "BANK" }] });
    }
    return Response.json({}, { status: 403 });
  };
  const buscar = spyOn(globalThis, "fetch").mockImplementation(Object.assign(fetchFalso, { preconnect: fetch.preconnect }));

  try {
    const servidor = app.getHttpServer();
    const token = await request(servidor).post("/api/pluggy/connect-token").set("x-api-key", CHAVE).set("Cookie", cookieAutenticado);
    expect(token.status).toBe(201);
    expect(token.headers["cache-control"]).toBe("no-store");
    expect(token.body).toEqual({ accessToken: "token-widget" });

    const invalida = await request(servidor).post("/api/pluggy/conexoes").set("x-api-key", CHAVE).set("Cookie", cookieAutenticado)
      .send({ itemId, connectToken: "token-de-outra-conexao" });
    expect(invalida.status).toBe(400);
    expect(await prisma.pluggyConnection.count()).toBe(0);

    for (let tentativa = 0; tentativa < 2; tentativa++) {
      const vinculada = await request(servidor).post("/api/pluggy/conexoes").set("x-api-key", CHAVE).set("Cookie", cookieAutenticado)
        .send({ itemId, connectToken: "token-widget" });
      expect(vinculada.status).toBe(201);
      expect(vinculada.body).toMatchObject({ itemId, instituicao: "Bradesco", status: "UPDATED" });
    }
    const repetida = await request(servidor).post("/api/pluggy/conexoes").set("x-api-key", CHAVE).set("Cookie", cookieAutenticado)
      .send({ itemId: itemDuplicado, connectToken: "token-widget" });
    expect(repetida.status).toBe(201);
    expect(repetida.body.itemId).toBe(itemId);
    const lista = await request(servidor).get("/api/pluggy/conexoes").set("x-api-key", CHAVE).set("Cookie", cookieAutenticado);
    expect(lista.body.conexoes).toHaveLength(1);
    expect(await prisma.pluggyConnection.count()).toBe(1);
  } finally {
    buscar.mockRestore();
    for (const [chave, valor] of antes) {
      if (valor === undefined) delete process.env[chave];
      else process.env[chave] = valor;
    }
  }
});

test("consulta faturas fechadas da Pluggy sem duplicar lançamentos locais", async () => {
  const cartao = await criarNubank(prisma, userId);
  await prisma.creditCard.update({ where: { accountId: cartao }, data: { pluggyId: "cartao-da-pluggy" } });
  const outroCartao = await prisma.account.create({
    data: { userId, nome: "Outro cartão", tipo: "cartao", creditCard: { create: { diaFechamento: 10, diaVencimento: 20, limite: 30000, pluggyId: "cartao-indisponivel" } } },
  });
  const idAntes = process.env.PLUGGY_CLIENT_ID;
  const segredoAntes = process.env.PLUGGY_CLIENT_SECRET;
  process.env.PLUGGY_CLIENT_ID = "aplicacao-teste";
  process.env.PLUGGY_CLIENT_SECRET = "segredo-teste";
  let valor = 250.50;
  const fetchFalso = async (url: Parameters<typeof fetch>[0]) => {
    const rota = new URL(String(url));
    if (rota.pathname === "/auth") return Response.json({ apiKey: "chave-aplicacao" });
    if (rota.searchParams.get("accountId") === "cartao-indisponivel") return Response.json({}, { status: 503 });
    return Response.json({ results: [
      { id: "fechada", dueDate: "2026-10-20", billClosingDate: "2026-10-10", totalAmount: valor, totalAmountCurrencyCode: "BRL",
        payments: [{ id: "pagamento-fatura", valueType: "FULL_PAYMENT", paymentDate: "2026-10-15", currencyCode: "BRL", amount: valor }] },
      { id: "futura", dueDate: "2026-11-20", billClosingDate: "2026-11-10", totalAmount: 200, totalAmountCurrencyCode: "BRL" },
    ] });
  };
  const buscar = spyOn(globalThis, "fetch").mockImplementation(Object.assign(fetchFalso, { preconnect: fetch.preconnect }));

  try {
    const servidor = app.getHttpServer();
    for (const total of [250.50, 251.50]) {
      valor = total;
      const consulta = await request(servidor).post("/api/pluggy/faturas/consultar").set("x-api-key", CHAVE).set("Cookie", cookieAutenticado);
      expect(consulta.status).toBe(201);
      expect(consulta.body).toEqual({ consultados: 1, faturas: 1, falhas: 1 });
    }
    const lista = await request(servidor).get("/api/pluggy/faturas").set("x-api-key", CHAVE).set("Cookie", cookieAutenticado);
    expect(lista.body.cartoes).toContainEqual({
      id: cartao, nome: "Nubank", consultadoEm: expect.any(String),
      faturas: [{ id: "fechada", fechamento: "2026-10-10", vencimento: "2026-10-20", totalCentavos: 25150, situacaoPagamento: "paga", fontePagamento: "fatura_pluggy" }],
    });
    expect(lista.body.cartoes).toContainEqual({ id: outroCartao.id, nome: "Outro cartão", consultadoEm: null, faturas: [] });
    expect(await prisma.invoice.count()).toBe(0);
    expect(await prisma.transaction.count()).toBe(0);
  } finally {
    buscar.mockRestore();
    if (idAntes === undefined) delete process.env.PLUGGY_CLIENT_ID;
    else process.env.PLUGGY_CLIENT_ID = idAntes;
    if (segredoAntes === undefined) delete process.env.PLUGGY_CLIENT_SECRET;
    else process.env.PLUGGY_CLIENT_SECRET = segredoAntes;
  }
});

test("cadastro inicial, configuração de MFA e login exigem código", async () => {
  const OTPAuth = await import("otpauth");
  await prisma.user.delete({ where: { id: userId } });
  process.env.BOOTSTRAP_TOKEN = "token-inicial-de-teste";
  const servidor = app.getHttpServer();
  const cadastro = await request(servidor).post("/api/auth/bootstrap").set("x-bootstrap-token", "token-inicial-de-teste").send({ nome: "Juan", email: "juan@example.com", senha: "senha-forte-inicial" });
  expect(cadastro.status).toBe(201);
  expect((await request(servidor).post("/api/auth/bootstrap").set("x-bootstrap-token", "token-inicial-de-teste").send({ nome: "Outro", email: "outro@example.com", senha: "senha-forte-inicial" })).status).toBe(404);
  const login = await request(servidor).post("/api/auth/login").send({ email: "juan@example.com", senha: "senha-forte-inicial" });
  expect(login.status).toBe(201);
  expect(login.body.etapa).toBe("configuracao");
  const pendente = cookieDoTeste(login.headers["set-cookie"]);
  expect((await request(servidor).get("/api/accounts").set("x-api-key", CHAVE).set("Cookie", pendente)).status).toBe(401);
  const inicio = await request(servidor).post("/api/auth/totp/iniciar").set("Cookie", pendente);
  expect(inicio.status).toBe(201);
  const configuracao = cookieDoTeste(inicio.headers["set-cookie"]);
  const totp = new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(inicio.body.segredo) });
  const confirmado = await request(servidor).post("/api/auth/totp/confirmar").set("Cookie", configuracao).send({ codigo: totp.generate() });
  expect(confirmado.status).toBe(201);
  const sessaoCompleta = cookieDoTeste(confirmado.headers["set-cookie"]);
  expect((await request(servidor).get("/api/accounts").set("x-api-key", CHAVE).set("Cookie", sessaoCompleta)).status).toBe(200);
  const novoLogin = await request(servidor).post("/api/auth/login").send({ email: "juan@example.com", senha: "senha-forte-inicial" });
  expect(novoLogin.body.etapa).toBe("verificacao");
  const novoPendente = cookieDoTeste(novoLogin.headers["set-cookie"]);
  expect((await request(servidor).post("/api/auth/totp/verificar").set("Cookie", novoPendente).send({ codigo: totp.generate() })).status).toBe(401);
  const proximoCodigo = totp.generate({ timestamp: Date.now() + 30_000 });
  const verificado = await request(servidor).post("/api/auth/totp/verificar").set("Cookie", novoPendente).send({ codigo: proximoCodigo });
  expect(verificado.status).toBe(201);
  const sessaoNova = cookieDoTeste(verificado.headers["set-cookie"]);
  expect((await request(servidor).get("/api/accounts").set("x-api-key", CHAVE).set("Cookie", sessaoNova)).status).toBe(200);
  expect((await request(servidor).post("/api/auth/logout").set("Cookie", sessaoNova)).status).toBe(201);
  expect((await request(servidor).get("/api/accounts").set("x-api-key", CHAVE).set("Cookie", sessaoNova)).status).toBe(401);
});

function cookieDoTeste(valor: unknown): string {
  if (!Array.isArray(valor) || typeof valor[0] !== "string") throw new Error("set-cookie ausente");
  return valor[0].split(";")[0] ?? "";
}

test("MCP: chave distinta, dono explícito, acesso isolado e nenhuma rota de escrita", async () => {
  const chaveMcp = "chave-de-integracao-de-teste-com-32";
  const anterior = { chave: process.env.MCP_INTERNAL_KEY, dono: process.env.MCP_OWNER_USER_ID };
  process.env.MCP_INTERNAL_KEY = chaveMcp;
  await prisma.user.update({ where: { id: userId }, data: { createdAt: new Date("2026-01-01") } });
  const segundo = await prisma.user.create({ data: { nome: "Dono MCP", totpSecret: "JBSWY3DPEHPK3PXP" } });
  process.env.MCP_OWNER_USER_ID = segundo.id;
  try {
    await prisma.account.create({ data: { userId, nome: "Conta privada do primeiro", tipo: "corrente", saldoInicial: 100 } });
    await prisma.account.create({ data: { userId: segundo.id, nome: "Conta do MCP", tipo: "corrente", saldoInicial: 200 } });
    const servidor = app.getHttpServer();
    const rota = "/api/integracoes/mcp/consultar_saldos";
    expect((await request(servidor).get(rota)).status).toBe(401);
    expect((await request(servidor).get(rota).set("x-api-key", CHAVE).set("Cookie", cookieAutenticado)).status).toBe(401);
    const consulta = await request(servidor).get(rota).set("x-mcp-api-key", chaveMcp);
    expect(consulta.status).toBe(200);
    expect(consulta.headers["cache-control"]).toBe("no-store");
    expect(consulta.body.dados.contas.itens).toEqual([{ nome: "Conta do MCP", tipo: "corrente", saldoCentavos: 200 }]);
    expect((await request(servidor).get(rota + "?userId=" + userId).set("x-mcp-api-key", chaveMcp)).status).toBe(400);
    expect((await request(servidor).get("/api/integracoes/mcp/pagar_fatura").set("x-mcp-api-key", chaveMcp)).status).toBe(404);
    expect((await request(servidor).post("/api/transactions").set("x-mcp-api-key", chaveMcp).send({})).status).toBe(401);
    expect((await request(servidor).post(rota).set("x-mcp-api-key", chaveMcp)).status).not.toBe(200);
    const web = await request(servidor).get("/api/accounts").set("x-api-key", CHAVE).set("Cookie", cookieAutenticado);
    expect(web.body.map((c: { nome: string }) => c.nome)).toEqual(["Conta privada do primeiro"]);
    delete process.env.MCP_OWNER_USER_ID;
    expect((await request(servidor).get(rota).set("x-mcp-api-key", chaveMcp)).status).toBe(401);
  } finally {
    if (anterior.chave === undefined) delete process.env.MCP_INTERNAL_KEY; else process.env.MCP_INTERNAL_KEY = anterior.chave;
    if (anterior.dono === undefined) delete process.env.MCP_OWNER_USER_ID; else process.env.MCP_OWNER_USER_ID = anterior.dono;
  }
});

test("configurações da Pluggy exigem sessão, validam a entrada e persistem a agenda", async () => {
  const caminho = "/api/pluggy/configuracoes";
  const dados = { inicioHistorico: "2026-10-01", horariosMovimentos: ["19:30", "07:15"], horariosFaturas: [] };
  const autenticado = () => request(app.getHttpServer()).patch(caminho).set("x-api-key", CHAVE).set("Cookie", cookieAutenticado);
  await request(app.getHttpServer()).patch(caminho).set("x-api-key", CHAVE).send(dados).expect(401);
  await autenticado().send({ ...dados, inicioHistorico: "2099-01-01" }).expect(400);
  await autenticado().send({ ...dados, horariosFaturas: ["25:00"] }).expect(400);
  await autenticado().send({ ...dados, horariosMovimentos: ["07:15", "07:15"] }).expect(400);
  await autenticado().send(dados).expect(200);
  const resposta = await request(app.getHttpServer()).get(caminho).set("x-api-key", CHAVE).set("Cookie", cookieAutenticado).expect(200);
  expect(resposta.body).toEqual({ ...dados, horariosMovimentos: ["07:15", "19:30"] });
});

test("ocultar conta, cartão e contrato retira os dados das listagens e do painel sem apagar o histórico", async () => {
  const corrente = await criarCorrente(prisma, userId);
  const cartao = await criarNubank(prisma, userId);
  const outra = await criarCorrente(prisma, userId, "Conta inativa com histórico visível");
  await prisma.account.updateMany({ where: { id: { in: [cartao, outra] } }, data: { ativo: false } });
  const fatura = await prisma.invoice.create({
    data: {
      accountId: cartao, mesReferencia: "2026-10", status: "fechada",
      dataFechamento: new Date("2026-10-03"), dataVencimento: new Date("2026-10-10"),
    },
  });
  await prisma.pluggyBill.create({
    data: { accountId: cartao, pluggyId: "fatura-teste", fechamento: fatura.dataFechamento, vencimento: fatura.dataVencimento, totalCentavos: 2000 },
  });
  const contrato = await prisma.loan.create({ data: { userId, instituicao: "Banco de teste", descricao: "Contrato", tipo: "emprestimo" } });
  const base = { userId, origem: "web" as const, status: "confirmada" as const, dataCompra: new Date("2026-10-02"), mesCompetencia: "2026-10" };
  await prisma.transaction.createMany({
    data: [
      { ...base, accountId: cartao, invoiceId: fatura.id, tipo: "gasto", descricao: "Compra arquivada", valorCentavos: 500 },
      { ...base, accountId: outra, tipo: "gasto", descricao: "Compra da conta inativa", valorCentavos: 300 },
      { ...base, accountId: corrente, contaDestinoId: cartao, tipo: "transferencia", descricao: "Transferência arquivada", valorCentavos: 999 },
    ],
  });

  await prisma.account.update({ where: { id: cartao }, data: { oculta: true } });
  await prisma.loan.update({ where: { id: contrato.id }, data: { oculto: true } });

  const get = (rota: string) => request(app.getHttpServer()).get(`/api/${rota}`)
    .set("x-api-key", CHAVE).set("Cookie", cookieAutenticado).expect(200);
  const [contas, faturas, lancamentos, contratos, painel] = await Promise.all([
    get("accounts"), get("invoices"), get("transactions?mes=2026-10"), get("loans"), get("dashboard?mes=2026-10"),
  ]);
  expect(contas.body.map(({ id }: { id: string }) => id).sort()).toEqual([corrente, outra].sort());
  expect(faturas.body).toEqual([]);
  expect(contratos.body).toEqual([]);
  expect(lancamentos.body).toMatchObject([{ descricao: "Compra da conta inativa" }]);
  expect(painel.body.gastos.confirmadosCentavos).toBe(300);
  expect(painel.body.faturasAbertas).toEqual([]);
  expect(await prisma.transaction.count()).toBe(3);
  expect(await prisma.pluggyBill.count()).toBe(1);

  await prisma.account.update({ where: { id: cartao }, data: { oculta: false } });
  const restaurado = await get("dashboard?mes=2026-10");
  expect(restaurado.body.gastos.confirmadosCentavos).toBe(2300);
});
