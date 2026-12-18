import { Injectable, UnauthorizedException } from "@nestjs/common";
import type { CanActivate, ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { ROTA_PUBLICA } from "../../common/publico";
import { ROTA_MCP_LEITURA } from "../../common/mcp-leitura";
import type { RequisicaoMcp } from "../../common/mcp-leitura";
import { PrismaService } from "../../common/prisma.service";
import { COOKIE_SESSAO, lerSessao } from "./auth.service";

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.get<boolean | undefined>(ROTA_MCP_LEITURA, context.getHandler()) === true) {
      const id = process.env.MCP_OWNER_USER_ID;
      const req = context.switchToHttp().getRequest<RequisicaoMcp>();
      if (!id || req.method !== "GET") throw new UnauthorizedException("integração não autorizada");
      const usuario = await this.prisma.user.findUnique({ where: { id }, select: { id: true, totpSecret: true } });
      if (!usuario?.totpSecret) throw new UnauthorizedException("integração não autorizada");
      req.mcpUserId = usuario.id;
      return true;
    }
    if (this.reflector.get<boolean | undefined>(ROTA_PUBLICA, context.getHandler())) return true;
    const req = context.switchToHttp().getRequest<Request>();
    const token = req.headers.cookie?.split(";").map((s) => s.trim()).find((s) => s.startsWith(`${COOKIE_SESSAO}=`))?.slice(COOKIE_SESSAO.length + 1);
    const sessao = lerSessao(token);
    if (sessao?.etapa !== "autenticado") throw new UnauthorizedException("autenticação necessária");
    const usuario = await this.prisma.user.findUnique({ where: { id: sessao.userId }, select: { totpSecret: true, sessionVersion: true } });
    if (!usuario?.totpSecret || usuario.sessionVersion !== sessao.versao) throw new UnauthorizedException("autenticação necessária");
    return true;
  }
}
