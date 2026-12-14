import { Module } from "@nestjs/common";
import { AccountsController } from "./accounts.controller";
import { ExtratoCartaoService } from "./extrato-cartao.service";
import { AccountsService } from "./accounts.service";

@Module({ controllers: [AccountsController], providers: [AccountsService, ExtratoCartaoService], exports: [AccountsService] })
export class AccountsModule {}
