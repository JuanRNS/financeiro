import { Injectable, Logger } from "@nestjs/common";
import type { OnApplicationBootstrap, OnModuleDestroy } from "@nestjs/common";
import { Bot } from "grammy";
import { BotHandler } from "./bot.handler";
import { lerChatsPermitidos, montarBot } from "./telegram.bot";

/** Long polling do Telegram: liga na subida da API e desliga no encerramento; sem token, a API segue sem bot. */
@Injectable()
export class TelegramService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(TelegramService.name);
  private bot: Bot | undefined;

  constructor(private readonly handler: BotHandler) {}

  onApplicationBootstrap(): void {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) {
      this.logger.warn("TELEGRAM_BOT_TOKEN vazio: o bot do Telegram não foi iniciado");
      return;
    }
    const chatsPermitidos = lerChatsPermitidos(process.env.TELEGRAM_ALLOWED_CHAT_ID);
    if (chatsPermitidos.size === 0) this.logger.warn("TELEGRAM_ALLOWED_CHAT_ID vazio: todas as mensagens do bot serão ignoradas");
    const bot = new Bot(token);
    montarBot(bot, this.handler, chatsPermitidos);
    bot.catch((erro) => this.logger.error(`falha no update ${erro.ctx.update.update_id}`, erro.error instanceof Error ? erro.error.stack : String(erro.error)));
    this.bot = bot;
    // `start` só resolve quando o polling para: não pode segurar a subida da API.
    bot
      .start({ onStart: (info) => this.logger.log(`bot @${info.username} ouvindo o Telegram (long polling)`) })
      .catch((erro: unknown) => this.logger.error("o long polling do Telegram parou com erro", erro instanceof Error ? erro.stack : String(erro)));
  }

  async onModuleDestroy(): Promise<void> {
    if (this.bot?.isRunning()) await this.bot.stop();
  }
}
