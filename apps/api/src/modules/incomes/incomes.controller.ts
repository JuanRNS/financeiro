import { Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from "@nestjs/common";
import { z } from "zod";
import { ZodPipe } from "../../common/zod.pipe";
import { paraLancamentoResposta } from "../transactions/respostas";
import type { LancamentoResposta } from "../transactions/respostas";
import { IncomesService } from "./incomes.service";

@Controller("incomes")
export class IncomesController {
  constructor(private readonly receitas: IncomesService) {}

  /** Só existe a listagem de previstas: o `status` é lido apenas para recusar outros valores com 400. */
  @Get()
  async listar(
    @Query("status", new ZodPipe(z.literal("prevista", "status: só é aceito prevista").optional())) status: "prevista" | undefined,
  ): Promise<LancamentoResposta[]> {
    return (await this.receitas.listarPrevistas()).map(paraLancamentoResposta);
  }

  @Post(":id/confirm")
  @HttpCode(HttpStatus.OK)
  async confirmar(@Param("id") id: string): Promise<LancamentoResposta> {
    return paraLancamentoResposta(await this.receitas.confirmar(id));
  }
}
