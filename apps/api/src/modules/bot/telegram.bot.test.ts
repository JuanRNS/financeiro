import { beforeEach, expect, spyOn, test } from "bun:test";
import { Logger } from "@nestjs/common";
import { Bot } from "grammy";
import type { Update } from "grammy/types";
import { TEXTOS } from "./messages";
import { lerChatsPermitidos, montarBot } from "./telegram.bot";
import type { Acao, PortaDoBot } from "./tipos";

const CHATS_PERMITIDOS: ReadonlySet<string> = new Set(["111", "333"]);
const INFO_DO_BOT = { id: 1, is_bot: true, first_name: "Financeiro", username: "financeiro_bot", can_join_groups: false, can_read_all_group_messages: false, supports_inline_queries: false, can_connect_to_business: false, has_main_web_app: false, has_topics_enabled: false, allows_users_to_create_topics: false, can_manage_bots: false, supports_join_request_queries: false } as const;

let recebidos: string[];
let enviados: { metodo: string; dados: unknown }[];

const handlerFalso: PortaDoBot = {
  processarTexto: (chatId, texto) => {
    recebidos.push(`texto:${chatId}:${texto}`);
    return Promise.resolve({ texto: "resumo", botoes: [{ rotulo: "Confirmar", dados: "c:abc" }] });
  },
  processarBotao: (chatId, acao: Acao, id) => {
    recebidos.push(`botao:${chatId}:${acao}:${id}`);
    return Promise.resolve({ texto: "ok" });
  },
  processarComando: (chatId, comando) => {
    recebidos.push(`comando:${chatId}:${comando}`);
    return Promise.resolve({ texto: "ok" });
  },
};

function criarBot(chatsPermitidos = CHATS_PERMITIDOS): Bot {
  const bot = new Bot("token-de-teste", { botInfo: INFO_DO_BOT });
  // Sem rede: registra a chamada e devolve uma resposta mínima de sucesso.
  bot.api.config.use((_anterior, metodo, dados) => {
    enviados.push({ metodo, dados });
    return Promise.resolve({ ok: true, result: true } as never);
  });
  montarBot(bot, handlerFalso, chatsPermitidos);
  return bot;
}

const chat = (id: number) => ({ id, type: "private" as const, first_name: "Juan" });
const de = { id: 9, is_bot: false, first_name: "Juan" };

const mensagem = (chatId: number, campos: Record<string, unknown>): Update =>
  ({ update_id: 1, message: { message_id: 1, date: 0, chat: chat(chatId), from: de, ...campos } }) as Update;

beforeEach(() => {
  recebidos = [];
  enviados = [];
});

test("chat não autorizado é ignorado sem chamar o handler nem responder", async () => {
  const bot = criarBot();
  await bot.handleUpdate(mensagem(222, { text: "mercado 120 no Nubank" }));
  await bot.handleUpdate(mensagem(222, { text: "/resumo", entities: [{ type: "bot_command", offset: 0, length: 7 }] }));
  expect(recebidos).toEqual([]);
  expect(enviados).toEqual([]);
});

test("chat não autorizado gera aviso só com o id; o autorizado não gera", async () => {
  const aviso = spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
  try {
    const bot = criarBot();
    await bot.handleUpdate(mensagem(222, { text: "segredo 99" }));
    expect(aviso).toHaveBeenCalledTimes(1);
    expect(aviso).toHaveBeenCalledWith("mensagem ignorada do chat 222: não é o TELEGRAM_ALLOWED_CHAT_ID");
    aviso.mockClear();
    await bot.handleUpdate(mensagem(111, { text: "mercado 120 no Nubank" }));
    expect(aviso).not.toHaveBeenCalled();
  } finally {
    aviso.mockRestore();
  }
});

test("sem chat autorizado configurado, tudo é ignorado", async () => {
  const bot = criarBot(new Set());
  await bot.handleUpdate(mensagem(111, { text: "mercado 120 no Nubank" }));
  expect(recebidos).toEqual([]);
  expect(enviados).toEqual([]);
});

test("texto do chat autorizado mostra digitando, vai ao handler e a resposta leva o teclado inline", async () => {
  const bot = criarBot();
  await bot.handleUpdate(mensagem(111, { text: "mercado 120 no Nubank" }));
  expect(recebidos).toEqual(["texto:111:mercado 120 no Nubank"]);
  expect(enviados).toEqual([
    { metodo: "sendChatAction", dados: { chat_id: 111, action: "typing" } },
    {
      metodo: "sendMessage",
      dados: { chat_id: 111, text: "resumo", reply_markup: { inline_keyboard: [[{ text: "Confirmar", callback_data: "c:abc" }]] } },
    },
  ]);
});

test("comando vai ao handler sem a barra nem o @ do bot", async () => {
  const bot = criarBot();
  await bot.handleUpdate(mensagem(111, { text: "/resumo@financeiro_bot", entities: [{ type: "bot_command", offset: 0, length: 23 }] }));
  expect(recebidos).toEqual(["comando:111:resumo"]);
});

test("foto ou áudio responde que ainda não é suportado", async () => {
  const bot = criarBot();
  await bot.handleUpdate(mensagem(111, { photo: [{ file_id: "f", file_unique_id: "u", width: 1, height: 1 }] }));
  await bot.handleUpdate(mensagem(111, { voice: { file_id: "v", file_unique_id: "w", duration: 1 } }));
  expect(recebidos).toEqual([]);
  expect(enviados.map((e) => e.dados)).toEqual([
    { chat_id: 111, text: TEXTOS.semMidia },
    { chat_id: 111, text: TEXTOS.semMidia },
  ]);
});

test("botão confirma o callback e repassa a ação e o id", async () => {
  const bot = criarBot();
  const callback = {
    update_id: 2,
    callback_query: { id: "q1", from: de, chat_instance: "i", data: "c:abc", message: { message_id: 5, date: 0, chat: chat(111) } },
  } as Update;
  await bot.handleUpdate(callback);
  expect(recebidos).toEqual(["botao:111:c:abc"]);
  expect(enviados.map((e) => e.metodo)).toEqual(["answerCallbackQuery", "sendMessage"]);
});

test("dois chats autorizados passam e um terceiro gera o aviso", async () => {
  const aviso = spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
  try {
    const bot = criarBot();
    await bot.handleUpdate(mensagem(111, { text: "mercado 120" }));
    await bot.handleUpdate(mensagem(333, { text: "padaria 20" }));
    expect(aviso).not.toHaveBeenCalled();
    await bot.handleUpdate(mensagem(222, { text: "segredo 99" }));
    expect(recebidos).toEqual(["texto:111:mercado 120", "texto:333:padaria 20"]);
    expect(aviso).toHaveBeenCalledWith("mensagem ignorada do chat 222: não é o TELEGRAM_ALLOWED_CHAT_ID");
  } finally {
    aviso.mockRestore();
  }
});

test("a lista de chats aceita espaços e vírgulas sobrando", () => {
  expect([...lerChatsPermitidos(" 111 , 333,, ")]).toEqual(["111", "333"]);
  expect(lerChatsPermitidos("").size).toBe(0);
  expect(lerChatsPermitidos(undefined).size).toBe(0);
});
