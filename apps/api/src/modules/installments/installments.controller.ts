import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { anteciparSchema, parcelamentoCriarSchema } from "@financeiro/shared";
import type { Antecipar, ParcelamentoCriar } from "@financeiro/shared";
import { ZodPipe } from "../../common/zod.pipe";
import { InstallmentsService } from "./installments.service";
import type { ParcelamentoResposta } from "./respostas";

@Controller("installments")
export class InstallmentsController {
  constructor(private readonly parcelamentos: InstallmentsService) {}

  @Get()
  listar(): Promise<ParcelamentoResposta[]> {
    return this.parcelamentos.listar();
  }

  @Post()
  criar(@Body(new ZodPipe(parcelamentoCriarSchema)) dados: ParcelamentoCriar): Promise<ParcelamentoResposta> {
    return this.parcelamentos.criar(dados, "web");
  }

  @Post(":id/anticipate")
  @HttpCode(HttpStatus.OK)
  antecipar(@Param("id") id: string, @Body(new ZodPipe(anteciparSchema)) dados: Antecipar): Promise<ParcelamentoResposta> {
    return this.parcelamentos.antecipar(id, dados.parcelaIds);
  }

  @Post(":id/cancel")
  @HttpCode(HttpStatus.OK)
  cancelar(@Param("id") id: string): Promise<ParcelamentoResposta> {
    return this.parcelamentos.cancelar(id);
  }
}
