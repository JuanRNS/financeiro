import { Module } from "@nestjs/common";
import { BotModule } from "./bot.module";
import { TelegramService } from "./telegram.service";

/** Separado do `BotModule` para que os testes usem o handler sem conectar ao Telegram (como o `AgendaModule`). */
@Module({
  imports: [BotModule],
  providers: [TelegramService],
})
export class TelegramModule {}
