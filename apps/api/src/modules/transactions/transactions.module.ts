import { Module } from "@nestjs/common";
import { InvoicesController } from "./invoices.controller";
import { InvoicesService } from "./invoices.service";
import { TransactionsController } from "./transactions.controller";
import { TransactionsService } from "./transactions.service";

@Module({
  controllers: [TransactionsController, InvoicesController],
  providers: [TransactionsService, InvoicesService],
  exports: [TransactionsService, InvoicesService],
})
export class TransactionsModule {}
