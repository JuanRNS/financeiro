import "reflect-metadata";
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { INestApplication } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import request from "supertest";
import type { App } from "supertest/types";
import { ApiKeyGuard } from "../../common/api-key.guard";
import { configurarApp } from "../../common/configurar-app";
import { MensagemErroFilter } from "../../common/mensagem-erro.filter";
import { PrismaService } from "../../common/prisma.service";
import { HealthController } from "./health.controller";

let app: INestApplication<App>;

// Banco fora do ar: o erro original (com host e credenciais) não pode chegar à resposta.
const prismaForaDoAr = { $queryRaw: (): Promise<never> => Promise.reject(new Error("connect ECONNREFUSED db:5432 senha=segredo")) };

beforeAll(async () => {
  const modulo = await Test.createTestingModule({
    controllers: [HealthController],
    providers: [
      { provide: PrismaService, useValue: prismaForaDoAr },
      { provide: APP_GUARD, useClass: ApiKeyGuard },
      { provide: APP_FILTER, useClass: MensagemErroFilter },
    ],
  }).compile();
  app = modulo.createNestApplication({ logger: false });
  configurarApp(app);
  await app.init();
});

afterAll(() => app.close());

test("health responde 503 só com a mensagem quando o banco falha", async () => {
  const saude = await request(app.getHttpServer()).get("/api/health");
  expect(saude.status).toBe(503);
  expect(saude.body).toEqual({ mensagem: "banco de dados indisponível" });
});
