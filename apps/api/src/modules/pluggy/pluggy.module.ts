import { Module } from "@nestjs/common";
import { LoansModule } from "../loans/loans.module";
import { AgendaFaturasPluggy } from "./agenda-faturas-pluggy";
import { FaturasPluggyService } from "./faturas-pluggy.service";
import { ConfiguracoesPluggyService } from "./configuracoes-pluggy.service";
import { ConexoesService } from "./conexoes.service";
import { EntradasPluggyService } from "./entradas-pluggy.service";
import { PluggyController } from "./pluggy.controller";
import { PreviaSincronizacaoService } from "./previa-sincronizacao.service";
import { SincronizacaoMovimentosService } from "./sincronizacao-movimentos.service";
import { SaldosPluggyService } from "./saldos-pluggy.service";
import { ConciliacaoPluggyService } from "./conciliacao-pluggy.service";

@Module({
  imports: [LoansModule],
  controllers: [PluggyController],
  providers: [ConfiguracoesPluggyService, ConciliacaoPluggyService, SaldosPluggyService, ConexoesService, EntradasPluggyService, PreviaSincronizacaoService, SincronizacaoMovimentosService, FaturasPluggyService, AgendaFaturasPluggy],
  exports: [FaturasPluggyService],
})
export class PluggyModule {}
