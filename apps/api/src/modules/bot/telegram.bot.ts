import { Logger } from "@nestjs/common";
import { InlineKeyboard } from "grammy";
import type { Bot, Context } from "grammy";
import { INTERVALO_DIGITANDO_MS, TEXTOS } from "./messages";
import { ACOES } from "./tipos";
import type { Acao, PortaDoBot, Resposta } from "./tipos";

const logger = new Logger("TelegramBot");

const ehAcao = (valor: string): valor is Acao => Object.values<string>(ACOES).includes(valor);

/** "/resumo@financeiro_bot hoje" → "resumo" */
const nomeDoComando = (texto: string): string => texto.slice(1).split(/[\s@]/)[0]?.toLowerCase() ?? "";

async function responder(ctx: Context, gerar: () => Promise<Resposta>): Promise<void> {
  let resposta: Resposta;
  try {
    resposta = await gerar();
  } catch (erro: unknown) {
    logger.error("falha ao processar a mensagem do bot", erro instanceof Error ? erro.stack : String(erro));
    resposta = { texto: TEXTOS.erroInterno };
  }
  const { botoes } = resposta;
  const teclado = botoes && InlineKeyboard.from([botoes.map((b) => InlineKeyboard.text(b.rotulo, b.dados))]);
  await ctx.reply(resposta.texto, teclado ? { reply_markup: teclado } : undefined);
}

/** Mostra "digitando..." enquanto a tarefa roda (a IA local leva dezenas de segundos); falha do aviso só vai ao log. */
async function digitandoDurante<T>(ctx: Context, tarefa: () => Promise<T>): Promise<T> {
  const avisar = (): void => {
    ctx.replyWithChatAction("typing").catch((erro: unknown) => logger.warn(`falha ao enviar "digitando": ${erro instanceof Error ? erro.message : String(erro)}`));
  };
  avisar();
  const renovacao = setInterval(avisar, INTERVALO_DIGITANDO_MS);
  try {
    return await tarefa();
  } finally {
    clearInterval(renovacao);
  }
}

/** "111, 222," → {"111", "222"} */
export const lerChatsPermitidos = (valor: string | undefined): ReadonlySet<string> =>
  new Set((valor ?? "").split(",").map((id) => id.trim()).filter((id) => id !== ""));

/** Liga o grammY ao handler; só os chats autorizados passam do primeiro middleware, e o resto é ignorado sem resposta (só um aviso no log com o id do chat). */
export function montarBot(bot: Bot, porta: PortaDoBot, chatsPermitidos: ReadonlySet<string>): void {
  bot.use(async (ctx, next) => {
    if (chatsPermitidos.has(String(ctx.chat?.id))) await next();
    else logger.warn(`mensagem ignorada do chat ${ctx.chat?.id}: não é o TELEGRAM_ALLOWED_CHAT_ID`);
  });
  bot.on("message:text", (ctx) => {
    const { text } = ctx.message;
    const chatId = String(ctx.chat.id);
    return responder(ctx, () =>
      text.startsWith("/") ? porta.processarComando(chatId, nomeDoComando(text)) : digitandoDurante(ctx, () => porta.processarTexto(chatId, text)),
    );
  });
  bot.on(["message:photo", "message:voice", "message:audio", "message:document", "message:video", "message:video_note"], async (ctx) => {
    await ctx.reply(TEXTOS.semMidia);
  });
  bot.on("callback_query:data", async (ctx) => {
    await ctx.answerCallbackQuery();
    const [acao = "", ...resto] = ctx.callbackQuery.data.split(":");
    const id = resto.join(":");
    if (!ehAcao(acao) || id === "") return;
    await responder(ctx, () => porta.processarBotao(String(ctx.chat?.id), acao, id));
  });
}
