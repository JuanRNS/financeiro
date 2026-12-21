import "reflect-metadata";
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { TestingModule } from "@nestjs/testing";
import { TEMPO_PREPARO_MS, criarUsuario, limparBanco, prepararBanco } from "../../../test/db";
import { PrismaModule } from "../../common/prisma.module";
import { PrismaService } from "../../common/prisma.service";
import { RelogioModule } from "../../common/relogio.module";
import { guardarSaldos } from "../pluggy/saldos-pluggy.service";
import { AccountsModule } from "./accounts.module";
import { AccountsService } from "./accounts.service";

let modulo: TestingModule;
let prisma: PrismaService;
let contas: AccountsService;
let userId: string;

beforeAll(async () => {
  await prepararBanco();
  modulo = await Test.createTestingModule({ imports: [PrismaModule, RelogioModule, AccountsModule] }).compile();
  await modulo.init();
  prisma = modulo.get(PrismaService);
  contas = modulo.get(AccountsService);
}, TEMPO_PREPARO_MS);

afterAll(() => modulo.close());

beforeEach(async () => {
  await limparBanco(prisma);
  userId = await criarUsuario(prisma);
});

test("criar cartão com dias devolve os dados do cartão e sem saldo", async () => {
  const conta = await contas.criar({
    nome: "Nubank",
    tipo: "cartao",
    saldoInicialCentavos: 0,
    cartao: { diaFechamento: 3, diaVencimento: 10, limiteCentavos: 500000 },
  });
  expect(conta.cartao).toEqual({ diaFechamento: 3, diaVencimento: 10, limiteCentavos: 500000 });
  expect(conta.saldoCentavos).toBeUndefined();
});

test("atualizar cartão altera só os campos enviados", async () => {
  const criada = await contas.criar({
    nome: "Nubank",
    tipo: "cartao",
    saldoInicialCentavos: 0,
    cartao: { diaFechamento: 3, diaVencimento: 10, limiteCentavos: 500000 },
  });
  const conta = await contas.atualizar(criada.id, { nome: "Roxinho", cartao: { diaFechamento: 5 } });
  expect(conta.nome).toBe("Roxinho");
  expect(conta.cartao).toEqual({ diaFechamento: 5, diaVencimento: 10, limiteCentavos: 500000 });
});

test("atualizar conta inexistente lança 404", async () => {
  expect(await contas.atualizar("nao-existe", { ativo: false }).catch((erro: unknown) => erro)).toBeInstanceOf(NotFoundException);
});

test("saldo considera só lançamentos confirmados e transferências nos dois sentidos", async () => {
  const corrente = await contas.criar({ nome: "Corrente", tipo: "corrente", saldoInicialCentavos: 100000 });
  const poupanca = await contas.criar({ nome: "Carteira", tipo: "dinheiro", saldoInicialCentavos: 0 });
  const base = { userId, descricao: "x", dataCompra: new Date("2026-10-10"), mesCompetencia: "2026-10", origem: "web" } as const;
  await prisma.transaction.createMany({
    data: [
      { ...base, accountId: corrente.id, tipo: "receita", valorCentavos: 5000, status: "confirmada" },
      { ...base, accountId: corrente.id, tipo: "gasto", valorCentavos: 2000, status: "confirmada" },
      { ...base, accountId: corrente.id, contaDestinoId: poupanca.id, tipo: "transferencia", valorCentavos: 30000, status: "confirmada" },
      { ...base, accountId: corrente.id, tipo: "receita", valorCentavos: 9999, status: "prevista" },
      { ...base, accountId: corrente.id, tipo: "gasto", valorCentavos: 7777, status: "cancelada" },
      { ...base, accountId: poupanca.id, contaDestinoId: corrente.id, tipo: "transferencia", valorCentavos: 4444, status: "prevista" },
    ],
  });
  expect(await contas.saldoCentavos(corrente.id)).toBe(73000);
  expect(await contas.saldoCentavos(poupanca.id)).toBe(30000);
  const listadas = await contas.listar();
  expect(listadas.find((c) => c.id === corrente.id)?.saldoCentavos).toBe(73000);
});

test("atualizar saldo inicial recalcula o saldo; cartão responde 400", async () => {
  const corrente = await contas.criar({ nome: "Corrente", tipo: "corrente", saldoInicialCentavos: 1000 });
  await prisma.transaction.create({
    data: { userId, accountId: corrente.id, tipo: "gasto", valorCentavos: 300, descricao: "x", dataCompra: new Date("2026-10-10"), mesCompetencia: "2026-10", status: "confirmada", origem: "web" },
  });
  const atualizada = await contas.atualizar(corrente.id, { saldoInicialCentavos: 5000 });
  expect(atualizada).toMatchObject({ saldoInicialCentavos: 5000, saldoCentavos: 4700 });
  const cartao = await contas.criar({
    nome: "Nubank",
    tipo: "cartao",
    saldoInicialCentavos: 0,
    cartao: { diaFechamento: 3, diaVencimento: 10, limiteCentavos: 500000 },
  });
  const erro = await contas.atualizar(cartao.id, { saldoInicialCentavos: 100 }).catch((e: unknown) => e);
  expect(erro).toBeInstanceOf(BadRequestException);
  expect((erro as BadRequestException).message).toBe("Cartão não tem saldo inicial");
});

test("conta Pluggy mostra o saldo disponível do banco sem subtrair os lançamentos locais", async () => {
  const conta = await prisma.account.create({
    data: { userId, nome: "Conta digital", tipo: "corrente", pluggyContaId: "conta-externa", saldoInicial: -740000 },
  });
  await prisma.transaction.create({
    data: { userId, accountId: conta.id, tipo: "gasto", valorCentavos: 105814, descricao: "Saída importada",
      dataCompra: new Date("2026-11-10"), mesCompetencia: "2026-11", status: "confirmada", origem: "pluggy" },
  });
  expect((await contas.listar())[0]).toMatchObject({ saldoOrigem: "pluggy" });
  expect(await contas.saldoCentavos(conta.id)).toBeUndefined();

  const externo = { id: "conta-externa", name: "Conta digital", type: "BANK", currencyCode: "BRL" };
  expect(await guardarSaldos(prisma, userId, [{ ...externo, balance: 0, updatedAt: "2026-12-19T21:22:07.575Z" }])).toBe(1);
  expect(await contas.saldoCentavos(conta.id)).toBe(0);
  const [local] = await contas.listar({ saldo: "local" });
  expect(local?.saldoCentavos).toBe(-845814);
  expect(local?.saldoOrigem).toBeUndefined();
  expect((await contas.listar())[0]).toMatchObject({
    saldoCentavos: 0, saldoOrigem: "pluggy", saldoAtualizadoEm: "2026-12-19T21:22:07.575Z",
  });
  expect(await guardarSaldos(prisma, userId, [
    { ...externo, balance: 49, updatedAt: "2026-12-18T15:00:00Z" },
    { ...externo, balance: null, updatedAt: "2026-12-20T15:00:00Z" },
    { ...externo, balance: 20, currencyCode: "USD", updatedAt: "2026-12-20T15:00:00Z" },
  ])).toBe(0);
  expect(await contas.saldoCentavos(conta.id)).toBe(0);
  expect(await guardarSaldos(prisma, userId, [{ ...externo, balance: 123.45, updatedAt: "2026-12-20T17:32:00Z" }])).toBe(1);
  expect(await contas.saldoCentavos(conta.id)).toBe(12345);
  expect(await prisma.transaction.count({ where: { accountId: conta.id } })).toBe(1);
});
