import "reflect-metadata";
import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { Logger } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { TestingModule } from "@nestjs/testing";
import type Anthropic from "@anthropic-ai/sdk";
import type { InterpretacaoBot } from "@financeiro/shared";
import { TEMPO_PREPARO_MS, criarUsuario, limparBanco, prepararBanco } from "../../../test/db";
import { criarCorrente, criarNubank, relogioFixo } from "../../../test/fixtures";
import { PrismaModule } from "../../common/prisma.module";
import { PrismaService } from "../../common/prisma.service";
import { Relogio } from "../../common/relogio";
import { RelogioModule } from "../../common/relogio.module";
import { BotHandler } from "./bot.handler";
import { BotModule } from "./bot.module";
import { ConfirmacaoService } from "./confirmacao.service";
import { NOME_DA_TOOL, TEXTOS } from "./messages";
import { InterpretadorClaude } from "./interpretador-claude";
import { IaIndisponivelError, InterpreterService } from "./interpreter.service";
import { AGORA } from "./tipos";
import type { ClienteClaude, Resposta } from "./tipos";

let modulo: TestingModule;
let prisma: PrismaService;
let bot: BotHandler;
let userId: string;
let saidaDoClaude: unknown;
const CHAT_A = "111";
const CHAT_B = "222";
const INICIO = new Date("2026-10-18T12:00:00Z");
let agora = INICIO;
const minutosDepois = (minutos: number): Date => new Date(INICIO.getTime() + minutos * 60 * 1000);
const chamadas: Anthropic.MessageCreateParamsNonStreaming[] = [];

const claudeFalso: ClienteClaude = {
  messages: {
    create: (params) => {
      chamadas.push(params);
      return Promise.resolve({ content: [{ type: "tool_use", name: NOME_DA_TOOL, input: saidaDoClaude }] });
    },
  },
};

const lancamento = (campos: Partial<InterpretacaoBot> = {}): InterpretacaoBot => ({
  tipo: "gasto",
  valor_total: 120,
  descricao: "Mercado",
  categoria: "Alimentação",
  conta: "Nubank",
  forma: "a_vista",
  parcelas: null,
  recorrente: false,
  grupo: null,
  data: "2026-10-18",
  confianca: 0.9,
  campos_faltando: [],
  ...campos,
});

beforeAll(async () => {
  await prepararBanco();
  modulo = await Test.createTestingModule({ imports: [PrismaModule, RelogioModule, BotModule] })
    .overrideProvider(Relogio)
    .useValue(relogioFixo)
    .overrideProvider(InterpreterService)
    .useValue(new InterpretadorClaude(claudeFalso))
    .overrideProvider(AGORA)
    .useValue(() => agora)
    .compile();
  await modulo.init();
  prisma = modulo.get(PrismaService);
  bot = modulo.get(BotHandler);
}, TEMPO_PREPARO_MS);

afterAll(() => modulo.close());

beforeEach(async () => {
  await limparBanco(prisma);
  chamadas.length = 0;
  agora = INICIO;
  userId = await criarUsuario(prisma);
  await criarNubank(prisma, userId);
  await prisma.category.create({ data: { userId, nome: "Alimentação", tipo: "gasto", cor: "#16a34a", icone: "cart" } });
});

function idDoBotao(resposta: Resposta, rotulo: string): string {
  const dados = resposta.botoes?.find((b) => b.rotulo === rotulo)?.dados ?? "";
  return dados.slice(2);
}

async function rascunhoConfirmavel(texto: string, saida: InterpretacaoBot, chatId = CHAT_A): Promise<string> {
  saidaDoClaude = saida;
  const resposta = await bot.processarTexto(chatId, texto);
  expect(resposta.botoes?.map((b) => b.rotulo)).toEqual(["Confirmar", "Editar", "Cancelar"]);
  return idDoBotao(resposta, "Confirmar");
}

test("interpretação inválida pede reformulação e não grava rascunho", async () => {
  saidaDoClaude = { tipo: "pergunta", texto: "quanto gastei?" };
  const resposta = await bot.processarTexto(CHAT_A, "quanto gastei este mês?");
  expect(resposta).toEqual({ texto: TEXTOS.naoEntendi });
  expect(await prisma.botMessage.count()).toBe(0);
});

test("IA fora do ar responde diferente de \"não entendi\" e não grava rascunho", async () => {
  const interpretar = spyOn(modulo.get(InterpreterService), "interpretar").mockRejectedValueOnce(new IaIndisponivelError("fetch failed"));
  expect(await bot.processarTexto(CHAT_A, "mercado 120 no Nubank")).toEqual({ texto: TEXTOS.iaForaDoAr });
  expect(await prisma.botMessage.count()).toBe(0);
  interpretar.mockRestore();
});

test("travas: valor que o texto não contém faz o bot perguntar o valor, sem botões", async () => {
  saidaDoClaude = lancamento({ valor_total: 12000, forma: "parcelado", parcelas: 10, parcelas_pagas: 5 });
  const resposta = await bot.processarTexto(CHAT_A, "celular 1200 em 10x no Nubank, já paguei 5");
  expect(resposta.botoes).toBeUndefined();
  expect(resposta.texto).toContain("Qual é o valor?");
});

test("resposta só com o valor completa o rascunho sem chamar a IA", async () => {
  saidaDoClaude = lancamento({ descricao: "Celular", valor_total: 12000, forma: "parcelado", parcelas: 10, parcelas_pagas: 5 });
  expect((await bot.processarTexto(CHAT_A, "celular 1200 em 10x no Nubank, já paguei 5")).texto).toContain("Qual é o valor?");
  const resposta = await bot.processarTexto(CHAT_A, "1200");
  expect(chamadas).toHaveLength(1);
  expect(resposta.texto).toContain("Gasto: R$ 1.200,00");
  expect(resposta.texto).toContain("Forma: parcelado, 10x de R$ 120,00 (já pagas: 5)");
  expect(resposta.botoes?.map((b) => b.rotulo)).toEqual(["Confirmar", "Editar", "Cancelar"]);
});

test("resposta só com o nome da conta completa o rascunho sem chamar a IA", async () => {
  saidaDoClaude = lancamento({ descricao: "Uber", valor_total: 23.5, conta: "Nubank" });
  expect((await bot.processarTexto(CHAT_A, "uber 23,50 ontem")).botoes).toBeUndefined();
  const resposta = await bot.processarTexto(CHAT_A, "nubank");
  expect(chamadas).toHaveLength(1);
  expect(resposta.texto).toContain("Conta: Nubank");
  expect(resposta.botoes).toHaveLength(3);
});

test("resposta que não é só o valor passa pela IA e pelas travas", async () => {
  saidaDoClaude = lancamento({ descricao: "Celular", valor_total: 12000, forma: "parcelado", parcelas: 10 });
  await bot.processarTexto(CHAT_A, "celular 1200 em 10x no Nubank");
  saidaDoClaude = lancamento({ descricao: "Celular", valor_total: 1200, forma: "parcelado", parcelas: 10 });
  const resposta = await bot.processarTexto(CHAT_A, "foi 1200 no total");
  expect(chamadas).toHaveLength(2);
  expect(chamadas[1]?.messages[0]?.content).toContain("Rascunho anterior:");
  expect(resposta.texto).toContain("Gasto: R$ 1.200,00");
});

test("o contexto enviado ao Claude traz hoje, contas e categorias e força a tool", async () => {
  saidaDoClaude = lancamento();
  await bot.processarTexto(CHAT_A, "mercado 120 no Nubank");
  const [params] = chamadas;
  expect(params?.tool_choice).toEqual({ type: "tool", name: NOME_DA_TOOL });
  expect(params?.system).toContain("2026-10-18");
  expect(params?.system).toContain("Nubank (cartao)");
  expect(params?.system).toContain("Alimentação (gasto)");
});

test("conta desconhecida pergunta listando as opções e não cria conta", async () => {
  saidaDoClaude = lancamento({ conta: "Itaú" });
  const resposta = await bot.processarTexto(CHAT_A, "mercado 120 no Itaú");
  expect(resposta.botoes).toBeUndefined();
  expect(resposta.texto).toContain('Não encontrei a conta "Itaú"');
  expect(resposta.texto).toContain("Nubank");
  expect(await prisma.account.count()).toBe(1);
  expect(await prisma.transaction.count()).toBe(0);
});

test("conta escrita sem acento e em minúsculas é reconhecida", async () => {
  await criarCorrente(prisma, userId, "Itaú");
  const id = await rascunhoConfirmavel("mercado 120 no itau", lancamento({ conta: "itau", categoria: "alimentacao" }));
  expect(id).not.toBe("");
});

test("rascunho incompleto: a resposta à pergunta refina com o rascunho anterior e completa", async () => {
  saidaDoClaude = lancamento({ conta: null, campos_faltando: ["conta"] });
  const pergunta = await bot.processarTexto(CHAT_A, "mercado 120");
  expect(pergunta.texto).toContain("Nubank");
  agora = minutosDepois(5);
  const id = await rascunhoConfirmavel("foi no Nubank", lancamento());
  expect(chamadas[1]?.messages[0]?.content).toContain('"campos_faltando":["conta"]');
  expect(await prisma.botMessage.count({ where: { status: "aguardando" } })).toBe(1);
  await bot.processarBotao(CHAT_A, "c", id);
  expect(await prisma.transaction.count()).toBe(1);
});

test("rascunho incompleto fora da janela não é refinado: o texto vira um lançamento novo", async () => {
  saidaDoClaude = lancamento({ conta: null, campos_faltando: ["conta"] });
  await bot.processarTexto(CHAT_A, "mercado 120");
  agora = minutosDepois(16);
  await rascunhoConfirmavel("padaria 20 no Nubank", lancamento({ descricao: "Padaria", valor_total: 20 }));
  expect(chamadas[1]?.messages[0]?.content).toBe("padaria 20 no Nubank");
});

test("resumo completo não é reescrito: o Confirmar de cada resumo grava exatamente o que ele mostrou", async () => {
  const resumoA = await rascunhoConfirmavel("mercado 120 no Nubank", lancamento());
  const resumoB = await rascunhoConfirmavel("padaria 20 no Nubank", lancamento({ descricao: "Padaria", valor_total: 20 }));
  expect(chamadas[1]?.messages[0]?.content).toBe("padaria 20 no Nubank");
  expect(resumoB).not.toBe(resumoA);
  expect(await bot.processarBotao(CHAT_A, "c", resumoA)).toEqual({ texto: TEXTOS.jaTratado });
  expect(await prisma.transaction.count()).toBe(0);
  await bot.processarBotao(CHAT_A, "c", resumoB);
  const transacoes = await prisma.transaction.findMany();
  expect(transacoes.map((t) => [t.descricao, t.valorCentavos])).toEqual([["Padaria", 2000]]);
});

test("Editar estende a janela: correção 6 min depois do Editar refina mesmo 20 min após a criação", async () => {
  const id = await rascunhoConfirmavel("mercado 120 no Nubank", lancamento());
  agora = minutosDepois(14);
  expect(await bot.processarBotao(CHAT_A, "e", id)).toEqual({ texto: TEXTOS.meDigaOQueCorrigir });
  agora = minutosDepois(20);
  const corrigido = await rascunhoConfirmavel("na verdade foi 130", lancamento({ valor_total: 130 }));
  expect(chamadas[1]?.messages[0]?.content).toContain("Rascunho anterior:");
  expect((await prisma.botMessage.findUniqueOrThrow({ where: { id } })).status).toBe("descartada");
  await bot.processarBotao(CHAT_A, "c", corrigido);
  expect((await prisma.transaction.findFirstOrThrow()).valorCentavos).toBe(13000);
});

test("rascunho de um chat não é descartado nem refinado pela mensagem de outro chat", async () => {
  saidaDoClaude = lancamento({ conta: null, campos_faltando: ["conta"] });
  await bot.processarTexto(CHAT_A, "mercado 120");
  const resumoB = await rascunhoConfirmavel("padaria 20 no Nubank", lancamento({ descricao: "Padaria", valor_total: 20 }), CHAT_B);
  expect(chamadas[1]?.messages[0]?.content).toBe("padaria 20 no Nubank");
  const rascunhoB = await prisma.botMessage.findUniqueOrThrow({ where: { id: resumoB } });
  expect(rascunhoB.chatId).toBe(CHAT_B);
  const resumoA = await rascunhoConfirmavel("nubank", lancamento(), CHAT_A);
  expect(chamadas).toHaveLength(2);
  expect((await prisma.botMessage.findUniqueOrThrow({ where: { id: resumoB } })).status).toBe("aguardando");
  expect(await bot.processarBotao(CHAT_B, "c", resumoA)).toEqual({ texto: TEXTOS.rascunhoNaoEncontrado });
  await bot.processarBotao(CHAT_A, "c", resumoA);
  await bot.processarBotao(CHAT_B, "c", resumoB);
  const transacoes = await prisma.transaction.findMany({ orderBy: { descricao: "asc" } });
  expect(transacoes.map((t) => t.descricao)).toEqual(["Mercado", "Padaria"]);
});

test("Confirmar do chat A funciona depois de o chat B criar um rascunho", async () => {
  const resumoA = await rascunhoConfirmavel("mercado 120 no Nubank", lancamento());
  await rascunhoConfirmavel("padaria 20 no Nubank", lancamento({ descricao: "Padaria", valor_total: 20 }), CHAT_B);
  expect((await bot.processarBotao(CHAT_A, "c", resumoA)).texto).toContain("Lançamento registrado.");
  expect((await prisma.transaction.findFirstOrThrow()).descricao).toBe("Mercado");
});

test("/desfazer de um chat não desfaz o lançamento confirmado em outro", async () => {
  await bot.processarBotao(CHAT_A, "c", await rascunhoConfirmavel("mercado 120 no Nubank", lancamento()));
  expect(await bot.processarComando(CHAT_B, "desfazer")).toEqual({ texto: TEXTOS.nadaParaDesfazer });
  expect((await prisma.transaction.findFirstOrThrow()).status).not.toBe("cancelada");
  expect(await bot.processarComando(CHAT_A, "desfazer")).toEqual({ texto: "Desfeito: Mercado." });
});

test("Editar fora da janela não refina", async () => {
  const id = await rascunhoConfirmavel("mercado 120 no Nubank", lancamento());
  await bot.processarBotao(CHAT_A, "e", id);
  agora = minutosDepois(16);
  await rascunhoConfirmavel("padaria 20 no Nubank", lancamento({ descricao: "Padaria", valor_total: 20 }));
  expect(chamadas[1]?.messages[0]?.content).toBe("padaria 20 no Nubank");
});

test("rascunho só vira transação depois do Confirmar", async () => {
  const id = await rascunhoConfirmavel("mercado 120 no Nubank", lancamento());
  expect(await prisma.transaction.count()).toBe(0);
  const resposta = await bot.processarBotao(CHAT_A, "c", id);
  expect(resposta.texto).toContain("R$ 120,00");
  const [transacao] = await prisma.transaction.findMany();
  expect(transacao).toMatchObject({ valorCentavos: 12000, origem: "bot", descricao: "Mercado", tipo: "gasto" });
  const rascunho = await prisma.botMessage.findUniqueOrThrow({ where: { id } });
  expect(rascunho.status).toBe("confirmada");
  expect(rascunho.jsonInterpretado).toMatchObject({ resultado: { tipo: "transacao", id: transacao?.id } });
  expect(await bot.processarBotao(CHAT_A, "c", id)).toEqual({ texto: TEXTOS.jaTratado });
  expect(await prisma.transaction.count()).toBe(1);
});

test("Cancelar descarta o rascunho e Editar pede a correção", async () => {
  const id = await rascunhoConfirmavel("mercado 120 no Nubank", lancamento());
  expect(await bot.processarBotao(CHAT_A, "e", id)).toEqual({ texto: TEXTOS.meDigaOQueCorrigir });
  expect((await prisma.botMessage.findUniqueOrThrow({ where: { id } })).status).toBe("aguardando");
  expect(await bot.processarBotao(CHAT_A, "x", id)).toEqual({ texto: TEXTOS.cancelado });
  expect((await prisma.botMessage.findUniqueOrThrow({ where: { id } })).status).toBe("descartada");
  expect(await prisma.transaction.count()).toBe(0);
});

test("parcelas_pagas 5 de 10 gera só as 5 parcelas restantes", async () => {
  const saida = lancamento({ descricao: "Celular", valor_total: 1000, forma: "parcelado", parcelas: 10, parcelas_pagas: 5, data: "2026-05-01" });
  const id = await rascunhoConfirmavel("celular 1000 em 10x no Nubank, já paguei 5", saida);
  await bot.processarBotao(CHAT_A, "c", id);
  const compra = await prisma.installmentPurchase.findFirstOrThrow({ include: { transactions: true } });
  expect(compra).toMatchObject({ qtdParcelas: 10, parcelasPagas: 5, valorTotalCentavos: 100000 });
  expect(compra.transactions.map((t) => t.parcelaNumero).sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([6, 7, 8, 9, 10]);
  expect(compra.transactions.every((t) => t.origem === "bot")).toBe(true);
});

test("recorrente cria a recorrência com o dia da data", async () => {
  const id = await rascunhoConfirmavel("netflix 55,90 todo mês no Nubank", lancamento({ descricao: "Netflix", valor_total: 55.9, forma: "recorrente", recorrente: true }));
  await bot.processarBotao(CHAT_A, "c", id);
  const recorrencia = await prisma.recurrence.findFirstOrThrow();
  expect(recorrencia).toMatchObject({ descricao: "Netflix", valorCentavos: 5590, diaDoMes: 18, status: "ativa" });
  expect((await bot.processarComando(CHAT_A, "recorrentes")).texto).toContain("Netflix: R$ 55,90, todo dia 18");
});

test("/desfazer após parcelamento cancela a compra inteira", async () => {
  const saida = lancamento({ descricao: "Celular", valor_total: 360, forma: "parcelado", parcelas: 3 });
  const id = await rascunhoConfirmavel("celular 360 em 3x no Nubank", saida);
  await bot.processarBotao(CHAT_A, "c", id);
  const resposta = await bot.processarComando(CHAT_A, "desfazer");
  expect(resposta.texto).toContain("Celular");
  expect((await prisma.installmentPurchase.findFirstOrThrow()).status).toBe("cancelada");
  const rascunho = await prisma.botMessage.findUniqueOrThrow({ where: { id } });
  expect(rascunho.status).toBe("descartada");
  expect(rascunho.jsonInterpretado).toMatchObject({ desfeito: true });
  expect(await bot.processarComando(CHAT_A, "desfazer")).toEqual({ texto: TEXTOS.nadaParaDesfazer });
});

test("/desfazer recusado pelo serviço mostra a mensagem e o próximo /desfazer vai para o anterior", async () => {
  await bot.processarBotao(CHAT_A, "c", await rascunhoConfirmavel("mercado 120 no Nubank", lancamento()));
  agora = minutosDepois(1);
  await bot.processarBotao(CHAT_A, "c", await rascunhoConfirmavel("padaria 20 no Nubank", lancamento({ descricao: "Padaria", valor_total: 20 })));
  await prisma.transaction.updateMany({ where: { descricao: "Padaria" }, data: { status: "cancelada" } });
  const recusado = await bot.processarComando(CHAT_A, "desfazer");
  expect(recusado.texto).toContain('Não foi possível desfazer "Padaria": lançamento cancelado não pode ser alterado');
  expect(await bot.processarComando(CHAT_A, "desfazer")).toEqual({ texto: "Desfeito: Mercado." });
  expect((await prisma.transaction.findFirstOrThrow({ where: { descricao: "Mercado" } })).status).toBe("cancelada");
  expect(await bot.processarComando(CHAT_A, "desfazer")).toEqual({ texto: TEXTOS.nadaParaDesfazer });
});

test("fatura paga devolve a mensagem do serviço e o rascunho continua aguardando", async () => {
  const nubank = await prisma.account.findFirstOrThrow();
  await prisma.invoice.create({
    data: { accountId: nubank.id, mesReferencia: "2026-11", dataFechamento: new Date("2026-11-03"), dataVencimento: new Date("2026-11-10"), status: "paga" },
  });
  const id = await rascunhoConfirmavel("mercado 120 no Nubank", lancamento());
  const resposta = await bot.processarBotao(CHAT_A, "c", id);
  expect(resposta.texto).toContain("Fatura de 11/2026 já está paga");
  expect((await prisma.botMessage.findUniqueOrThrow({ where: { id } })).status).toBe("aguardando");
});

test("/resumo usa os valores do painel do mês atual", async () => {
  await criarCorrente(prisma, userId);
  const id = await rascunhoConfirmavel("mercado 120 na Corrente", lancamento({ conta: "Corrente" }));
  await bot.processarBotao(CHAT_A, "c", id);
  const resposta = await bot.processarComando(CHAT_A, "resumo");
  expect(resposta.texto).toContain("10/2026");
  expect(resposta.texto).toContain("Gastos confirmados: R$ 120,00");
  expect(resposta.texto).toContain("Saldo projetado: indisponível");
});

test("/fatura lista a fatura aberta do ciclo com total e vencimento", async () => {
  const id = await rascunhoConfirmavel("mercado 120 no Nubank", lancamento());
  await bot.processarBotao(CHAT_A, "c", id);
  expect((await bot.processarComando(CHAT_A, "fatura")).texto).toContain("Nubank (11/2026): R$ 120,00, vence em 10/11/2026");
});

test("/fatura lista a fatura fechada a pagar e a aberta do ciclo, com status", async () => {
  const nubank = await prisma.account.findFirstOrThrow();
  await prisma.invoice.create({
    data: { accountId: nubank.id, mesReferencia: "2026-10", dataFechamento: new Date("2026-10-03"), dataVencimento: new Date("2026-10-10"), status: "fechada" },
  });
  await bot.processarBotao(CHAT_A, "c", await rascunhoConfirmavel("mercado 120 no Nubank", lancamento()));
  const texto = (await bot.processarComando(CHAT_A, "fatura")).texto;
  expect(texto).toContain("Nubank (10/2026): R$ 0,00, vence em 10/10/2026 — fechada — a pagar");
  expect(texto).toContain("Nubank (11/2026): R$ 120,00, vence em 10/11/2026 — aberta — ciclo atual");
});

test("/fatura sem faturas a pagar", async () => {
  expect(await bot.processarComando(CHAT_A, "fatura")).toEqual({ texto: "Nenhuma fatura a pagar." });
});

test("/resumo conta e soma as faturas a pagar", async () => {
  await bot.processarBotao(CHAT_A, "c", await rascunhoConfirmavel("mercado 120 no Nubank", lancamento()));
  expect((await bot.processarComando(CHAT_A, "resumo")).texto).toContain("Faturas a pagar: 1 (R$ 120,00)");
});

test("resumo de parcelado mostra o valor da parcela e as já pagas", async () => {
  saidaDoClaude = lancamento({ valor_total: 120, forma: "parcelado", parcelas: 10 });
  expect((await bot.processarTexto(CHAT_A, "tv 120 em 10x no Nubank")).texto).toContain("Forma: parcelado, 10x de R$ 12,00");
  saidaDoClaude = lancamento({ valor_total: 100, forma: "parcelado", parcelas: 3, parcelas_pagas: 1 });
  expect((await bot.processarTexto(CHAT_A, "tv 100 em 3x no Nubank")).texto).toContain("Forma: parcelado, 1x R$ 33,34 + 2x R$ 33,33 (já pagas: 1)");
});

test("erro inesperado ao gravar devolve o rascunho a aguardando, responde genérico e loga o id", async () => {
  const id = await rascunhoConfirmavel("mercado 120 no Nubank", lancamento());
  const criar = spyOn(modulo.get(ConfirmacaoService), "criar").mockRejectedValue(new Error("boom"));
  const registrado = spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
  const resposta = await bot.processarBotao(CHAT_A, "c", id);
  criar.mockRestore();
  expect(resposta).toEqual({ texto: TEXTOS.naoConsegui });
  expect(registrado.mock.calls.flat().join(" ")).toContain(id);
  registrado.mockRestore();
  expect((await prisma.botMessage.findUniqueOrThrow({ where: { id } })).status).toBe("aguardando");
});
