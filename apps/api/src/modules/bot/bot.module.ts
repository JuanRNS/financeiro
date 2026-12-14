import { Module } from "@nestjs/common";
import Anthropic from "@anthropic-ai/sdk";
import { DashboardModule } from "../dashboard/dashboard.module";
import { InstallmentsModule } from "../installments/installments.module";
import { RecurrencesModule } from "../recurrences/recurrences.module";
import { TransactionsModule } from "../transactions/transactions.module";
import { BotHandler } from "./bot.handler";
import { CommandsService } from "./commands.service";
import { ConfirmacaoService } from "./confirmacao.service";
import { DraftsService } from "./drafts.service";
import { InterpreterService } from "./interpreter.service";
import { TENTATIVAS_EXTRAS_CLAUDE, TIMEOUT_CLAUDE_MS } from "./messages";
import { criarInterpretador } from "./provedor-ia";
import { AGORA, CLIENTE_CLAUDE } from "./tipos";
import type { Agora, ClienteClaude } from "./tipos";

/** Conversa do bot (interpretação, rascunhos, comandos) sem conexão com o Telegram; os testes montam este módulo. */
@Module({
  imports: [TransactionsModule, InstallmentsModule, RecurrencesModule, DashboardModule],
  providers: [
    BotHandler,
    {
      provide: InterpreterService,
      inject: [CLIENTE_CLAUDE],
      useFactory: (cliente: ClienteClaude | null): InterpreterService => criarInterpretador(process.env, cliente),
    },
    DraftsService,
    ConfirmacaoService,
    CommandsService,
    {
      provide: CLIENTE_CLAUDE,
      useFactory: (): ClienteClaude | null => {
        const apiKey = process.env.ANTHROPIC_API_KEY;
        return apiKey ? new Anthropic({ apiKey, timeout: TIMEOUT_CLAUDE_MS, maxRetries: TENTATIVAS_EXTRAS_CLAUDE }) : null;
      },
    },
    { provide: AGORA, useValue: ((): Date => new Date()) satisfies Agora },
  ],
  exports: [BotHandler],
})
export class BotModule {}
