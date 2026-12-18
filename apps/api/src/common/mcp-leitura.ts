import { SetMetadata } from "@nestjs/common";
import type { Request } from "express";

// Não é uma rota pública: os dois guards globais exigem chave exclusiva e dono configurado.
export const ROTA_MCP_LEITURA = "rotaMcpLeitura";
export const McpLeitura = (): MethodDecorator => SetMetadata(ROTA_MCP_LEITURA, true);
export type RequisicaoMcp = Request & { mcpUserId?: string };
