import { createHash, timingSafeEqual } from "node:crypto";
import { Injectable, UnauthorizedException } from "@nestjs/common";
import type { CanActivate, ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { ROTA_PUBLICA } from "./publico";
import { ROTA_MCP_LEITURA } from "./mcp-leitura";

const HEADER_DA_CHAVE = "x-api-key";

// O hash iguala os tamanhos, exigência do timingSafeEqual, sem revelar o tamanho da chave.
function resumo(valor: string): Buffer {
  return createHash("sha256").update(valor).digest();
}

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const mcp = this.reflector.get<boolean | undefined>(ROTA_MCP_LEITURA, context.getHandler()) === true;
    if (mcp) {
      const req = context.switchToHttp().getRequest<Request>();
      const esperada = process.env.MCP_INTERNAL_KEY;
      const recebida = req.header("x-mcp-api-key");
      if (req.method !== "GET" || !esperada || esperada.length < 32 || esperada === process.env.API_STATIC_KEY ||
          !recebida || !timingSafeEqual(resumo(recebida), resumo(esperada))) {
        throw new UnauthorizedException("chave de integração inválida");
      }
      return true;
    }
    if (this.reflector.get<boolean | undefined>(ROTA_PUBLICA, context.getHandler()) === true) return true;
    const esperada = process.env.API_STATIC_KEY;
    const recebida = context.switchToHttp().getRequest<Request>().header(HEADER_DA_CHAVE);
    if (!esperada || !recebida || !timingSafeEqual(resumo(recebida), resumo(esperada))) {
      throw new UnauthorizedException("chave de API ausente ou inválida");
    }
    return true;
  }
}
