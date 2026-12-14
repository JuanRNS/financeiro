import { Catch, HttpException, HttpStatus, Logger } from "@nestjs/common";
import type { ArgumentsHost, ExceptionFilter } from "@nestjs/common";
import type { Request, Response } from "express";
import { Prisma } from "../generated/prisma/client";

const ERROS_DO_PRISMA: Record<string, [number, string]> = {
  P2002: [HttpStatus.CONFLICT, "já existe um registro com esses dados"],
  P2003: [HttpStatus.BAD_REQUEST, "referência inválida"],
  P2025: [HttpStatus.NOT_FOUND, "registro não encontrado"],
};

/** Toda resposta de erro da API tem o formato `{ mensagem }`. */
@Catch()
export class MensagemErroFilter implements ExceptionFilter {
  private readonly logger = new Logger(MensagemErroFilter.name);

  catch(erro: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const [status, mensagem] = this.traduzir(erro, http.getRequest<Request>());
    http.getResponse<Response>().status(status).json({ mensagem });
  }

  private traduzir(erro: unknown, requisicao: Request): [number, string] {
    if (erro instanceof HttpException) return [erro.getStatus(), this.mensagemEmPortugues(erro, requisicao)];
    if (erro instanceof Prisma.PrismaClientKnownRequestError) {
      const conhecido = ERROS_DO_PRISMA[erro.code];
      if (conhecido) return conhecido;
    }
    this.logger.error(erro instanceof Error ? (erro.stack ?? erro.message) : String(erro));
    return [HttpStatus.INTERNAL_SERVER_ERROR, "erro interno do servidor"];
  }

  /** As exceções da API já vêm em português; só as geradas pelo Nest/Express são traduzidas. */
  private mensagemEmPortugues(erro: HttpException, requisicao: Request): string {
    // Texto exato do handler de rota inexistente do Nest (routes-resolver).
    if (erro.message === `Cannot ${requisicao.method} ${requisicao.originalUrl}`) return "rota não encontrada";
    // JSON malformado falha no body-parser, antes de o Express casar uma rota e preencher `req.route`.
    if (erro.getStatus() === HttpStatus.BAD_REQUEST && requisicao.route === undefined) {
      return "requisição malformada: JSON ou URL inválidos";
    }
    return erro.message;
  }
}
