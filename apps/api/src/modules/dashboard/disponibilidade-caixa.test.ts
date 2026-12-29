import { afterAll, beforeAll, expect, setSystemTime, test } from "bun:test";
import { criarUsuario, limparBanco, prepararBanco, TEMPO_PREPARO_MS } from "../../../test/db";
import { PrismaService } from "../../common/prisma.service";
import { carregarDisponibilidade } from "./disponibilidade-caixa";

const banco = new PrismaService();
beforeAll(prepararBanco, TEMPO_PREPARO_MS);
afterAll(() => banco.$disconnect());

async function base() {
  await limparBanco(banco);
  const userId = await criarUsuario(banco);
  const itemId = "item-corrente";
  await banco.pluggyConnection.create({ data: { userId, itemId, instituicao: "Banco teste" } });
  const account = await banco.account.create({ data: { userId, nome: "Conta corrente", tipo: "corrente", pluggyContaId: "bank-account",
    saldoPluggyCentavos: 100_000, saldoPluggyAtualizadoEm: new Date("2026-12-25T12:00:00.000Z") } });
  return { userId, account, itemId };
}

async function snapshot(userId: string, accountId: string, options: { date?: string; balance?: number; since?: string; itemId?: string } = {}) {
  const date = options.date ?? "2026-12-20T12:00:00.000Z";
  await banco.saldoBancarioSnapshot.upsert({
    where: { accountId_atualizadoEm: { accountId, atualizadoEm: new Date(date) } },
    create: { accountId, atualizadoEm: new Date(date), observadoEm: new Date("2026-12-26T12:00:00Z"), itemId: options.itemId ?? "item-corrente", subtipo: "CHECKING_ACCOUNT",
      centavos: options.balance ?? 100_000, extratoDesde: options.since ? new Date(options.since) : null },
    update: { centavos: options.balance ?? 100_000, extratoDesde: options.since ? new Date(options.since) : null },
  });
}

test("saldo consolidado preserva negativos e invalida quando conta desconecta ou amostra fica obsoleta", async () => {
  const { userId, account, itemId } = await base();
  await banco.account.update({ where: { id: account.id }, data: { saldoPluggyCentavos: -2500 } });
  await snapshot(userId, account.id);
  const ativo = await banco.$transaction((tx) => carregarDisponibilidade(tx, userId, "2026-12", "2026-12-26"));
  expect(ativo.disponibilidade.saldoCentavos).toBe(-2500);
  await banco.pluggyConnection.update({ where: { userId_itemId: { userId, itemId } }, data: { ativa: false } });
  const desconectado = await banco.$transaction((tx) => carregarDisponibilidade(tx, userId, "2026-12", "2026-12-26"));
  expect(desconectado.disponibilidade.saldoCentavos).toBeNull();
  expect(desconectado.disponibilidade.contas[0]?.situacao).toBe("desconectada");
  await banco.pluggyConnection.update({ where: { userId_itemId: { userId, itemId } }, data: { ativa: true } });
  await banco.account.update({ where: { id: account.id }, data: { saldoPluggyAtualizadoEm: new Date("2026-12-20T12:00:00.000Z") } });
  const obsoleto = await banco.$transaction((tx) => carregarDisponibilidade(tx, userId, "2026-12", "2026-12-26"));
  expect(obsoleto.disponibilidade.saldoCentavos).toBeNull();
  expect(obsoleto.limitacoes).toContain("saldo_desatualizado");
});

test("saldos históricos exigem amostras compatíveis e extrato cobrindo as duas", async () => {
  const { userId, account } = await base();
  await snapshot(userId, account.id, { date: "2026-09-30T12:00:00Z", balance: 101_000 });
  await snapshot(userId, account.id, { since: "2026-09-01", balance: 100_000 });
  const movimento = (externalId: string, date: string, centavos: number, motivo = "lancado") => ({ userId, externalId,
    itemId: "item-corrente", contaId: "bank-account", contaNome: "Banco teste", data: new Date(date.slice(0, 10)), ocorridoEm: new Date(date),
    tipoConta: "BANK", faseBanco: "POSTED", centavos, descricao: "Movimento", motivo });
  await banco.pluggyMovimento.createMany({ data: [
    movimento("out-a", "2026-10-05T09:00:00.000Z", 1000),
    movimento("out-b", "2026-11-02T09:00:00.000Z", -2000),
  ] });
  const outubro = await banco.$transaction((tx) => carregarDisponibilidade(tx, userId, "2026-10", "2026-12-26"));
  expect(outubro.saldoInicialHistoricoCentavos).toBe(101_000);
  expect(outubro.saldoFinalHistoricoCentavos).toBe(102_000);
  await banco.account.update({ where: { id: account.id }, data: { ativo: false } });
  const inativa = await banco.$transaction((tx) => carregarDisponibilidade(tx, userId, "2026-10", "2026-12-26"));
  expect(inativa.saldoFinalHistoricoCentavos).toBe(102_000);
  await banco.pluggyMovimento.update({ where: { userId_externalId: { userId, externalId: "out-b" } }, data: { faseBanco: "DIVERGENTE" } });
  const ambigua = await banco.$transaction((tx) => carregarDisponibilidade(tx, userId, "2026-10", "2026-12-26"));
  expect(ambigua.saldoFinalHistoricoCentavos).toBeNull();
  expect(ambigua.limitacoes).toContain("historico_insuficiente");
});

test("referências com timestamps diferentes não produzem um consolidado enganoso", async () => {
  const { userId, account } = await base();
  await snapshot(userId, account.id);
  const itemId = "item-segundo";
  await banco.pluggyConnection.create({ data: { userId, itemId, instituicao: "Outro banco" } });
  const segunda = await banco.account.create({ data: { userId, nome: "Outra corrente", tipo: "corrente", pluggyContaId: "bank-account-2",
    saldoPluggyCentavos: 40_000, saldoPluggyAtualizadoEm: new Date("2026-12-25T11:00:00.000Z") } });
  await snapshot(userId, segunda.id, { date: "2026-12-25T11:00:00.000Z", itemId });
  const resultado = await banco.$transaction((tx) => carregarDisponibilidade(tx, userId, "2026-12", "2026-12-26"));
  expect(resultado.disponibilidade.saldoCentavos).toBeNull();
  expect(resultado.limitacoes).toContain("sincronizacoes_diferentes");
});

test("snapshot repete por timestamp de origem sem duplicar e mantém subtipo e cobertura", async () => {
  const { userId, account } = await base();
  const { guardarSnapshots } = await import("../pluggy/saldos-pluggy.service");
  const amostra = { conta: { id: "bank-account", name: "Conta", type: "BANK", subtype: "CHECKING_ACCOUNT", currencyCode: "BRL",
    balance: 321.45, updatedAt: "2026-12-25T10:30:00.000Z" }, itemId: "item-corrente" };
  await banco.$transaction(async (tx) => {
    await guardarSnapshots(tx, userId, [amostra], "2026-10-01");
    await guardarSnapshots(tx, userId, [amostra], "2026-10-01");
  });
  const salvos = await banco.saldoBancarioSnapshot.findMany({ where: { accountId: account.id } });
  expect(salvos).toMatchObject([{ atualizadoEm: new Date("2026-12-25T10:30:00.000Z"), subtipo: "CHECKING_ACCOUNT", centavos: 32145,
    extratoDesde: new Date("2026-10-01T00:00:00.000Z") }]);
});

test("consulta apenas de saldo não estende a cobertura do extrato para consolidar contas", async () => {
  const { userId, account, itemId } = await base();
  const { guardarSnapshots } = await import("../pluggy/saldos-pluggy.service");
  const atualizadoEm = "2026-12-25T10:00:00.000Z";
  await banco.account.update({ where: { id: account.id }, data: { saldoPluggyAtualizadoEm: new Date(atualizadoEm) } });
  await banco.account.create({ data: {
    userId, nome: "Outra corrente", tipo: "corrente", pluggyContaId: "bank-account-2",
    saldoPluggyCentavos: 40_000, saldoPluggyAtualizadoEm: new Date("2026-12-25T12:00:00.000Z"),
  } });
  const amostra = { itemId, conta: {
    id: "bank-account", name: "Conta", type: "BANK", subtype: "CHECKING_ACCOUNT", currencyCode: "BRL",
    balance: 1000, updatedAt: atualizadoEm,
  } };
  const consultar = () => banco.$transaction((tx) => carregarDisponibilidade(tx, userId, "2026-12", "2026-12-25"));

  try {
    setSystemTime(new Date("2026-12-25T11:00:00.000Z"));
    await banco.$transaction((tx) => guardarSnapshots(tx, userId, [amostra], "2026-10-01"));

    setSystemTime(new Date("2026-12-25T13:00:00.000Z"));
    await banco.$transaction((tx) => guardarSnapshots(tx, userId, [amostra]));
    const semExtrato = await consultar();
    expect(semExtrato.disponibilidade.saldoCentavos).toBeNull();
    expect(semExtrato.limitacoes).toContain("saldo_incompleto");

    await banco.$transaction((tx) => guardarSnapshots(tx, userId, [amostra], "2026-10-01"));
    expect((await consultar()).disponibilidade.saldoCentavos).toBe(140_000);
  } finally {
    setSystemTime();
  }
});

test("dois cortes reconciliados levam as duas pontas da transferência à mesma referência", async () => {
  const { userId, account } = await base();
  const primeiraData = "2026-12-25T10:00:00Z";
  const segundaData = "2026-12-25T11:00:00Z";
  await banco.account.update({ where: { id: account.id }, data: { saldoPluggyAtualizadoEm: new Date(primeiraData) } });
  const segunda = await banco.account.create({ data: {
    userId, nome: "Outra corrente", tipo: "corrente", pluggyContaId: "segundo-bank",
    saldoPluggyCentavos: 60000, saldoPluggyAtualizadoEm: new Date(segundaData),
  } });
  await snapshot(userId, account.id, { date: primeiraData, since: "2026-12-01" });
  await snapshot(userId, segunda.id, { date: segundaData, since: "2026-12-01", balance: 60000 });
  await banco.pluggyMovimento.createMany({ data: [
    { contaId: "bank-account", externalId: "debito", centavos: -20000, ocorridoEm: new Date("2026-12-25T10:10:00Z") },
    { contaId: "segundo-bank", externalId: "credito", centavos: 20000, ocorridoEm: new Date("2026-12-25T10:11:00Z") },
  ].map((m) => ({ ...m, userId, itemId: "item-corrente", contaNome: "Banco", descricao: "Transferência",
    data: new Date("2026-12-25"), tipoConta: "BANK", faseBanco: "POSTED", motivo: "transferencia_vinculada" })) });
  const resultado = await banco.$transaction((tx) => carregarDisponibilidade(tx, userId, "2026-12", "2026-12-26"));
  expect(resultado.disponibilidade.saldoCentavos).toBe(140000);
  expect(resultado.disponibilidade.atualizadoEm).toBe("2026-12-25T11:00:00.000Z");
  expect(resultado.limitacoes).toContain("sincronizacoes_diferentes");
});
