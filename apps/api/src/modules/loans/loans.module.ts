import { Module } from "@nestjs/common";
import { LoansController } from "./loans.controller";
import { LoansService } from "./loans.service";
import { SincronizacaoCreditoService } from "./sincronizacao-credito.service";

@Module({ controllers: [LoansController], providers: [LoansService, SincronizacaoCreditoService], exports: [SincronizacaoCreditoService] })
export class LoansModule {}
