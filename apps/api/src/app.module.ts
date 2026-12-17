import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { AuthGuard } from "./modules/auth/auth.guard";
import { McpLeituraModule } from "./modules/mcp-leitura/mcp-leitura.module";
import { AuthModule } from "./modules/auth/auth.module";
import { ApiKeyGuard } from "./common/api-key.guard";
import { MensagemErroFilter } from "./common/mensagem-erro.filter";
import { PrismaModule } from "./common/prisma.module";
import { RelogioModule } from "./common/relogio.module";
import { AccountsModule } from "./modules/accounts/accounts.module";
import { CategoriesModule } from "./modules/categories/categories.module";
import { TelegramModule } from "./modules/bot/telegram.module";
import { DashboardModule } from "./modules/dashboard/dashboard.module";
import { HealthModule } from "./modules/health/health.module";
import { IncomesModule } from "./modules/incomes/incomes.module";
import { InstallmentsModule } from "./modules/installments/installments.module";
import { AgendaModule } from "./modules/jobs/agenda.module";
import { LoansModule } from "./modules/loans/loans.module";
import { PluggyModule } from "./modules/pluggy/pluggy.module";
import { RecurrencesModule } from "./modules/recurrences/recurrences.module";
import { TransactionsModule } from "./modules/transactions/transactions.module";

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    McpLeituraModule,
    RelogioModule,
    AccountsModule,
    CategoriesModule,
    TransactionsModule,
    InstallmentsModule,
    LoansModule,
    PluggyModule,
    RecurrencesModule,
    IncomesModule,
    DashboardModule,
    HealthModule,
    AgendaModule,
    TelegramModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ApiKeyGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: MensagemErroFilter },
  ],
})
export class AppModule {}
