import "reflect-metadata";
import { expect, test } from "bun:test";
import { Controller, Get, Post } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { ApiKeyGuard } from "../../common/api-key.guard";
import { AuthGuard } from "../auth/auth.guard";
import { PrismaService } from "../../common/prisma.service";
import { usuarioAtualId } from "../../common/current-user";
import { AccountsService } from "../accounts/accounts.service";
import { DashboardService } from "../dashboard/dashboard.service";
import { InvoicesService } from "../transactions/invoices.service";
import { FaturasPluggyService } from "../pluggy/faturas-pluggy.service";
import { Relogio } from "../../common/relogio";
import { McpLeituraController } from "./mcp-leitura.controller";
import { COOKIE_SESSAO, sessaoAssinada } from "../auth/auth.service";

@Controller("normal")
class NormalController {
  @Get() leitura() { return { ok: true }; }
  @Post() escrita() { return { ok: true }; }
}

test("rotas dedicadas aplicam os guards reais, selecionam o dono explicitamente e não aceitam escrita", async () => {
  const anterior = { ...process.env };
  const chave = "chave-mcp-teste-mais-de-32-caracteres";
  process.env.MCP_INTERNAL_KEY = chave;
  process.env.MCP_OWNER_USER_ID = "dono";
  process.env.API_STATIC_KEY = "web";
  process.env.SESSION_SECRET = "sessao-teste-com-mais-de-32-caracteres";
  const prisma = {
    user: {
      findUnique: async ({ where }: { where: { id: string } }) => where.id === "dono" ? { id: "dono", totpSecret: "configurado", sessionVersion: 0 } : null,
      findFirst: async () => ({ id: "outro" }),
    },
  } as unknown as PrismaService;
  let chamadas = 0;
  const modulo = await Test.createTestingModule({
    controllers: [McpLeituraController, NormalController],
    providers: [
      { provide: APP_GUARD, useClass: ApiKeyGuard },
      { provide: APP_GUARD, useClass: AuthGuard },
      { provide: PrismaService, useValue: prisma },
      { provide: AccountsService, useValue: { listar: async () => {
        chamadas++;
        return [{ nome: await usuarioAtualId(prisma), ativo: true, tipo: "corrente", saldoCentavos: 123 }];
      } } },
      { provide: DashboardService, useValue: {} },
      { provide: InvoicesService, useValue: {} },
      { provide: FaturasPluggyService, useValue: {} },
      { provide: Relogio, useValue: { hoje: () => "2026-12-17" } },
    ],
  }).compile();
  const app = modulo.createNestApplication({ logger: false });
  await app.init();
  try {
    const r = request(app.getHttpServer());
    const rota = "/integracoes/mcp/consultar_saldos";
    const cookie = `${COOKIE_SESSAO}=${sessaoAssinada({ userId: "dono", etapa: "autenticado", versao: 0, exp: Date.now() + 60_000 })}`;
    expect((await r.get(rota)).status).toBe(401);
    expect((await r.get(rota).set("x-api-key", "web").set("Cookie", cookie)).status).toBe(401);
    expect((await r.get(rota).set("x-mcp-api-key", "errada")).status).toBe(401);
    expect((await r.post("/normal").set("x-mcp-api-key", chave)).status).toBe(401);
    expect((await r.get(rota + "?userId=outro").set("x-mcp-api-key", chave)).status).toBe(400);
    expect((await r.get("/integracoes/mcp/pagar_fatura").set("x-mcp-api-key", chave)).status).toBe(404);
    const autorizada = await r.get(rota).set("x-mcp-api-key", chave);
    expect(autorizada.status).toBe(200);
    expect(autorizada.headers["cache-control"]).toBe("no-store");
    expect(autorizada.body.dados.contas.itens).toEqual([{ nome: "dono", tipo: "corrente", saldoCentavos: 123 }]);
    expect((await r.get("/normal").set("x-api-key", "web").set("Cookie", cookie)).status).toBe(200);
    process.env.MCP_OWNER_USER_ID = "inexistente";
    expect((await r.get(rota).set("x-mcp-api-key", chave)).status).toBe(401);
    expect(chamadas).toBe(1);
  } finally {
    await app.close();
    for (const key of ["MCP_INTERNAL_KEY", "MCP_OWNER_USER_ID", "API_STATIC_KEY", "SESSION_SECRET"]) {
      if (anterior[key] === undefined) delete process.env[key]; else process.env[key] = anterior[key];
    }
  }
});
