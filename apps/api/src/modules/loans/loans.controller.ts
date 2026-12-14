import { Body, Controller, Get, Param, Patch, Post } from "@nestjs/common";
import { contratoCreditoSchema } from "@financeiro/shared";
import type { ContratoCreditoDados } from "@financeiro/shared";
import { ZodPipe } from "../../common/zod.pipe";
import { LoansService } from "./loans.service";
import { SincronizacaoCreditoService } from "./sincronizacao-credito.service";

@Controller("loans")
export class LoansController {
  constructor(private readonly contratos: LoansService, private readonly sincronizacao: SincronizacaoCreditoService) {}

  @Get()
  listar() {
    return this.contratos.listar();
  }

  @Post()
  criar(@Body(new ZodPipe(contratoCreditoSchema)) dados: ContratoCreditoDados) {
    return this.contratos.criar(dados);
  }

  @Patch(":id")
  editar(@Param("id") id: string, @Body(new ZodPipe(contratoCreditoSchema)) dados: ContratoCreditoDados) {
    return this.contratos.editar(id, dados);
  }

  @Post("pluggy/sync")
  sincronizar() {
    return this.sincronizacao.executar();
  }
}
