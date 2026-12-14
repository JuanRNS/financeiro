import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from "@nestjs/common";
import { lancamentoAtualizarSchema, lancamentoCriarSchema } from "@financeiro/shared";
import type { LancamentoAtualizar, LancamentoCriar } from "@financeiro/shared";
import { z } from "zod";
import { ZodPipe } from "../../common/zod.pipe";
import { paraLancamentoResposta } from "./respostas";
import type { LancamentoResposta } from "./respostas";
import { TransactionsService } from "./transactions.service";
import type { FiltroLancamentos } from "./transactions.service";

const filtroSchema = z.object({
  mes: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "mês inválido, use AAAA-MM")
    .optional(),
  accountId: z.string().min(1, "id obrigatório").optional(),
});

@Controller("transactions")
export class TransactionsController {
  constructor(private readonly lancamentos: TransactionsService) {}

  @Get()
  async listar(@Query(new ZodPipe(filtroSchema)) filtro: FiltroLancamentos): Promise<LancamentoResposta[]> {
    return (await this.lancamentos.listar(filtro)).map(paraLancamentoResposta);
  }

  @Post()
  async criar(@Body(new ZodPipe(lancamentoCriarSchema)) dados: LancamentoCriar): Promise<LancamentoResposta> {
    return paraLancamentoResposta(await this.lancamentos.criar(dados, "web"));
  }

  @Patch(":id")
  async atualizar(
    @Param("id") id: string,
    @Body(new ZodPipe(lancamentoAtualizarSchema)) dados: LancamentoAtualizar,
  ): Promise<LancamentoResposta> {
    return paraLancamentoResposta(await this.lancamentos.atualizar(id, dados));
  }

  @Delete(":id")
  async cancelar(@Param("id") id: string): Promise<LancamentoResposta> {
    return paraLancamentoResposta(await this.lancamentos.cancelar(id));
  }
}
