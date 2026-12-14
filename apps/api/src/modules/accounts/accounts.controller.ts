import { Body, Controller, Get, Param, Patch, Post } from "@nestjs/common";
import { contaAtualizarSchema, contaCriarSchema } from "@financeiro/shared";
import type { ContaAtualizar, ContaCriar } from "@financeiro/shared";
import { ZodPipe } from "../../common/zod.pipe";
import { ExtratoCartaoService } from "./extrato-cartao.service";
import { AccountsService } from "./accounts.service";
import type { ContaResposta } from "./conta-resposta";

@Controller("accounts")
export class AccountsController {
  constructor(private readonly contas: AccountsService, private readonly extratoCartao: ExtratoCartaoService) {}

  @Get()
  listar(): Promise<ContaResposta[]> {
    return this.contas.listar();
  }

  @Get(":id/extrato")
  extrato(@Param("id") id: string) {
    return this.extratoCartao.consultar(id);
  }

  @Post()
  criar(@Body(new ZodPipe(contaCriarSchema)) dados: ContaCriar): Promise<ContaResposta> {
    return this.contas.criar(dados);
  }

  @Patch(":id")
  atualizar(@Param("id") id: string, @Body(new ZodPipe(contaAtualizarSchema)) dados: ContaAtualizar): Promise<ContaResposta> {
    return this.contas.atualizar(id, dados);
  }
}
