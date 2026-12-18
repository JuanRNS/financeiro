import { Module } from "@nestjs/common";
import { AgendaFaturasPluggy } from "./agenda-faturas-pluggy";
import { FaturasPluggyService } from "./faturas-pluggy.service";
import { ConexoesService } from "./conexoes.service";
import { PluggyController } from "./pluggy.controller";

@Module({ controllers: [PluggyController], providers: [ConexoesService, FaturasPluggyService, AgendaFaturasPluggy], exports: [FaturasPluggyService] })
export class PluggyModule {}
