import "reflect-metadata";
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { ConflictException, NotFoundException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { TestingModule } from "@nestjs/testing";
import { TEMPO_PREPARO_MS, criarUsuario, limparBanco, prepararBanco } from "../../../test/db";
import { PrismaModule } from "../../common/prisma.module";
import { PrismaService } from "../../common/prisma.service";
import { CategoriesModule } from "./categories.module";
import { CategoriesService } from "./categories.service";

let modulo: TestingModule;
let prisma: PrismaService;
let categorias: CategoriesService;
let userId: string;

beforeAll(async () => {
  await prepararBanco();
  modulo = await Test.createTestingModule({ imports: [PrismaModule, CategoriesModule] }).compile();
  await modulo.init();
  prisma = modulo.get(PrismaService);
  categorias = modulo.get(CategoriesService);
}, TEMPO_PREPARO_MS);

afterAll(() => modulo.close());

beforeEach(async () => {
  await limparBanco(prisma);
  userId = await criarUsuario(prisma);
});

test("criar sem cor e ícone usa os padrões", async () => {
  const categoria = await categorias.criar({ nome: "Pets", tipo: "gasto" });
  expect(categoria).toMatchObject({ nome: "Pets", tipo: "gasto", cor: "#6b7280", icone: "ellipsis" });
});

test("excluir categoria sem uso remove", async () => {
  const categoria = await categorias.criar({ nome: "Pets", tipo: "gasto" });
  await categorias.remover(categoria.id);
  expect(await categorias.listar()).toEqual([]);
});

test("excluir categoria com lançamento lança 409", async () => {
  const categoria = await categorias.criar({ nome: "Mercado", tipo: "gasto" });
  const conta = await prisma.account.create({ data: { userId, nome: "Corrente", tipo: "corrente" } });
  await prisma.transaction.create({
    data: {
      userId,
      accountId: conta.id,
      categoryId: categoria.id,
      tipo: "gasto",
      valorCentavos: 1000,
      descricao: "Feira",
      dataCompra: new Date("2026-10-10"),
      mesCompetencia: "2026-10",
      status: "cancelada",
      origem: "web",
    },
  });
  expect(await categorias.remover(categoria.id).catch((erro: unknown) => erro)).toBeInstanceOf(ConflictException);
});

test("excluir categoria inexistente lança 404", async () => {
  expect(await categorias.remover("nao-existe").catch((erro: unknown) => erro)).toBeInstanceOf(NotFoundException);
});

test("mudar o tipo de categoria em uso responde 409; sem uso, muda", async () => {
  const usada = await categorias.criar({ nome: "Mercado", tipo: "gasto" });
  const conta = await prisma.account.create({ data: { userId, nome: "Corrente", tipo: "corrente" } });
  await prisma.recurrence.create({
    data: { userId, accountId: conta.id, categoryId: usada.id, descricao: "Feira", valorCentavos: 1000, diaDoMes: 5, inicio: new Date("2026-10-05") },
  });
  const erro = await categorias.atualizar(usada.id, { tipo: "receita" }).catch((e: unknown) => e);
  expect(erro).toBeInstanceOf(ConflictException);
  expect((erro as ConflictException).message).toBe("Categoria em uso não pode mudar de tipo");
  expect((await categorias.atualizar(usada.id, { tipo: "gasto", nome: "Feira" })).nome).toBe("Feira");
  const livre = await categorias.criar({ nome: "Bicos", tipo: "gasto" });
  expect((await categorias.atualizar(livre.id, { tipo: "receita" })).tipo).toBe("receita");
});
