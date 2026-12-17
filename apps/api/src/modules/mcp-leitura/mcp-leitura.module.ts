import { Module } from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module";
import { DashboardModule } from "../dashboard/dashboard.module";
import { TransactionsModule } from "../transactions/transactions.module";
import { PluggyModule } from "../pluggy/pluggy.module";
import { McpLeituraController } from "./mcp-leitura.controller";

@Module({
  imports: [AccountsModule, DashboardModule, TransactionsModule, PluggyModule],
  controllers: [McpLeituraController],
})
export class McpLeituraModule {}
