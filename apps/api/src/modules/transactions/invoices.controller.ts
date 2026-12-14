import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from "@nestjs/common";
import { faturaPagarSchema } from "@financeiro/shared";
import type { FaturaPagar } from "@financeiro/shared";
import { z } from "zod";
import { ZodPipe } from "../../common/zod.pipe";
import { InvoicesService } from "./invoices.service";
import type { FaturaDetalhe, FaturaResposta } from "./respostas";

@Controller("invoices")
export class InvoicesController {
  constructor(private readonly faturas: InvoicesService) {}

  @Get()
  listar(@Query("accountId", new ZodPipe(z.string().min(1, "accountId: id obrigatório").optional())) accountId: string | undefined): Promise<FaturaResposta[]> {
    return this.faturas.listar(accountId);
  }

  @Get(":id")
  detalhar(@Param("id") id: string): Promise<FaturaDetalhe> {
    return this.faturas.detalhar(id);
  }

  @Post(":id/pay")
  @HttpCode(HttpStatus.OK)
  pagar(@Param("id") id: string, @Body(new ZodPipe(faturaPagarSchema)) dados: FaturaPagar): Promise<FaturaDetalhe> {
    return this.faturas.pagar(id, dados);
  }

  @Post(":id/cancel-payment")
  @HttpCode(HttpStatus.OK)
  cancelarPagamento(@Param("id") id: string): Promise<FaturaDetalhe> {
    return this.faturas.cancelarPagamento(id);
  }
}
