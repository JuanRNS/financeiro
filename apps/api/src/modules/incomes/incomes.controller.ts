import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from "@nestjs/common";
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

  @Get(":id/liquidar")
  opcoesLiquidacao(@Param("id") id: string) {
    return this.receitas.opcoesLiquidacao(id);
  }

  @Post(":id/liquidar")
  @HttpCode(HttpStatus.OK)
  async liquidar(@Param("id") id: string, @Body(new ZodPipe(z.object({
    data: z.iso.date(),
    centavos: z.number().int().positive().max(2_147_483_647),
    quitaRestante: z.boolean().default(false),
    movimentoId: z.string().min(1).optional(),
  }))) dados: { data: string; centavos: number; quitaRestante: boolean; movimentoId?: string }): Promise<LancamentoResposta> {
    return paraLancamentoResposta(await this.receitas.liquidar(id, dados.data, dados.centavos, dados.quitaRestante, dados.movimentoId));
  }
}
