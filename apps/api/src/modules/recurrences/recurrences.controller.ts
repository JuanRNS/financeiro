import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post } from "@nestjs/common";
import { recorrenciaAtualizarSchema, recorrenciaCriarSchema } from "@financeiro/shared";
import type { RecorrenciaAtualizar, RecorrenciaCriar } from "@financeiro/shared";
import { ZodPipe } from "../../common/zod.pipe";
import { RecurrencesService } from "./recurrences.service";
import type { RecorrenciaResposta } from "./respostas";

@Controller("recurrences")
export class RecurrencesController {
  constructor(private readonly recorrencias: RecurrencesService) {}

  @Get()
  listar(): Promise<RecorrenciaResposta[]> {
    return this.recorrencias.listar();
  }

  @Post()
  criar(@Body(new ZodPipe(recorrenciaCriarSchema)) dados: RecorrenciaCriar): Promise<RecorrenciaResposta> {
    return this.recorrencias.criar(dados);
  }

  @Patch(":id")
  atualizar(@Param("id") id: string, @Body(new ZodPipe(recorrenciaAtualizarSchema)) dados: RecorrenciaAtualizar): Promise<RecorrenciaResposta> {
    return this.recorrencias.atualizar(id, dados);
  }

  @Post(":id/cancel")
  @HttpCode(HttpStatus.OK)
  cancelar(@Param("id") id: string): Promise<RecorrenciaResposta> {
    return this.recorrencias.cancelar(id);
  }
}
