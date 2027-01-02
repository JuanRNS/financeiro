import { afterAll, beforeAll, expect, test } from "bun:test";
import { criarUsuario, limparBanco, prepararBanco, TEMPO_PREPARO_MS } from "../../../test/db";
import { criarCategoria, relogioFixo } from "../../../test/fixtures";
import { comUsuarioDaIntegracao } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import { ConciliacaoPluggyService } from "./conciliacao-pluggy.service";

const banco = new PrismaService();
beforeAll(prepararBanco, TEMPO_PREPARO_MS);
afterAll(() => banco.$disconnect());

test("concilia transferências, pagamentos e lançamentos de forma indivisível e sem duplicar", async () => {
  await limparBanco(banco);
  const dono = await criarUsuario(banco);
  const outroUsuario = await criarUsuario(banco);
  const data = new Date("2026-10-16");
  const conta = await banco.account.create({ data: { userId: dono, nome: "Banco A", tipo: "corrente", pluggyContaId: "banco-a" } });
  const destino = await banco.account.create({ data: { userId: dono, nome: "Banco B", tipo: "corrente", pluggyContaId: "banco-b" } });
  const cartao = await banco.account.create({ data: { userId: dono, nome: "Cartão", tipo: "cartao",
    creditCard: { create: { diaFechamento: 2, diaVencimento: 9, pluggyId: "cartao" } } } });
  const receita = await criarCategoria(banco, dono, "receita");
  const gasto = await criarCategoria(banco, dono, "gasto");
  const base = { userId: dono, data, descricao: "Movimento sintético", contaNome: "Conta vinculada", itemId: "item" };
  await banco.pluggyMovimento.createMany({ data: [
    { ...base, externalId: "pix-saida", contaId: "banco-a", centavos: -50000, motivo: "transferencia_sem_par_unico" },
    { ...base, externalId: "pix-entrada", contaId: "banco-b", centavos: 50000, motivo: "transferencia_sem_par_unico" },
    { ...base, externalId: "boleto", contaId: "banco-a", centavos: -100000, motivo: "possivel_pagamento_de_fatura" },
    { ...base, externalId: "pagamento", contaId: "cartao", centavos: -100000, motivo: "pagamento_cartao_sem_origem_confirmada" },
    { ...base, externalId: "venda", contaId: "banco-a", centavos: 1195, motivo: "natureza_nao_confirmada" },
    { ...base, externalId: "compra", contaId: "banco-b", centavos: -785, motivo: "natureza_nao_confirmada" },
    { ...base, externalId: "devolucao", contaId: "banco-b", centavos: 785, motivo: "natureza_nao_confirmada" },
  ] });
  const servico = new ConciliacaoPluggyService(banco, relogioFixo);
  const comoDono = <T>(acao: () => T) => comUsuarioDaIntegracao(dono, acao);

  await expect(comUsuarioDaIntegracao(outroUsuario, () => servico.opcoes("pix-saida"))).rejects.toThrow("pendência não encontrada");
  expect(await comoDono(() => servico.opcoes("pix-entrada"))).toMatchObject({
    tipoIndividual: "receita", contrapartes: [{ externalId: "pix-saida", tipo: "transferencia" }],
  });
  expect(await comoDono(() => servico.opcoes("pagamento"))).toMatchObject({
    tipoIndividual: null, contrapartes: [{ externalId: "boleto", tipo: "pagamento_cartao" }],
  });
  await expect(comoDono(() => servico.confirmar("pix-saida", { tipo: "transferencia", contraparteId: "venda" })))
    .rejects.toThrow("contraparte não é compatível");
  await expect(comoDono(() => servico.confirmar("venda", { tipo: "lancamento", categoriaId: gasto })))
    .rejects.toThrow("categoria compatível");
  expect(await banco.transaction.count()).toBe(0);

  const repetido = await Promise.allSettled([
    comoDono(() => servico.confirmar("pix-entrada", { tipo: "transferencia", contraparteId: "pix-saida" })),
    comoDono(() => servico.confirmar("pix-saida", { tipo: "transferencia", contraparteId: "pix-entrada" })),
  ]);
  expect(repetido.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  expect(await banco.transaction.findFirst({ where: { externalId: "pix-saida" } })).toMatchObject({
    accountId: conta.id, contaDestinoId: destino.id, tipo: "transferencia", valorCentavos: 50000,
  });

  await comoDono(() => servico.confirmar("pagamento", { tipo: "pagamento_cartao", contraparteId: "boleto" }));
  expect(await banco.transaction.findFirst({ where: { externalId: "boleto" } })).toMatchObject({
    accountId: conta.id, contaDestinoId: cartao.id, tipo: "transferencia", valorCentavos: 100000, invoiceId: null,
  });
  expect(await banco.invoice.count()).toBe(0);
  await comoDono(() => servico.confirmar("venda", { tipo: "lancamento", categoriaId: receita }));
  await comoDono(() => servico.confirmar("compra", { tipo: "lancamento", categoriaId: gasto }));
  expect(await banco.transaction.findFirst({ where: { externalId: "venda" } })).toMatchObject({ tipo: "receita", valorCentavos: 1195, status: "confirmada" });
  expect(await banco.transaction.findFirst({ where: { externalId: "compra" } })).toMatchObject({ tipo: "gasto", valorCentavos: 785, status: "confirmada" });
  await comoDono(() => servico.confirmar("devolucao", { tipo: "estorno", categoriaId: gasto }));
  expect(await banco.transaction.findFirst({ where: { externalId: "devolucao" } })).toMatchObject({ tipo: "gasto", valorCentavos: -785 });
  expect(await banco.transaction.count()).toBe(5);
  expect(await banco.pluggyMovimento.count({ where: { motivo: { in: ["lancado", "transferencia_vinculada"] } } })).toBe(7);
});

test("oferece apenas despesa para saque de cartão via Pix com sinal positivo", async () => {
  await limparBanco(banco);
  const dono = await criarUsuario(banco);
  const [conta] = await Promise.all([
    banco.account.create({ data: { userId: dono, nome: "Banco A", tipo: "corrente", pluggyContaId: "banco-a" } }),
    banco.account.create({ data: { userId: dono, nome: "Banco B", tipo: "corrente", pluggyContaId: "banco-b" } }),
  ]);
  const receita = await criarCategoria(banco, dono, "receita");
  const gasto = await criarCategoria(banco, dono, "gasto");
  const data = new Date("2026-10-16");
  const base = { userId: dono, data, contaNome: "Conta vinculada", itemId: "item", motivo: "natureza_nao_confirmada" };
  await banco.pluggyMovimento.createMany({ data: [
    { ...base, externalId: "saque", contaId: "banco-a", centavos: 3750, descricao: " Saque CARTÃO Transf Pix* - DOCTO: TESTE" },
    { ...base, externalId: "pix-saida", contaId: "banco-b", centavos: -3750, descricao: "Pix enviado" },
  ] });
  const servico = new ConciliacaoPluggyService(banco, relogioFixo);

  expect(await servico.opcoes("saque")).toEqual({ tipoIndividual: "gasto", contrapartes: [] });
  expect((await servico.opcoes("pix-saida")).contrapartes).toEqual([]);
  await expect(servico.confirmar("saque", { tipo: "estorno", categoriaId: gasto })).rejects.toThrow("só uma entrada bancária");
  await expect(servico.confirmar("saque", { tipo: "lancamento", categoriaId: receita })).rejects.toThrow("categoria compatível");
  await expect(servico.confirmar("pix-saida", { tipo: "transferencia", contraparteId: "saque" })).rejects.toThrow("contraparte não é compatível");
  expect(await banco.transaction.count()).toBe(0);

  const resultado = await servico.confirmar("saque", { tipo: "lancamento", categoriaId: gasto });
  expect(resultado.tipo).toBe("gasto");
  expect(await banco.transaction.findUniqueOrThrow({ where: { id: resultado.id } })).toMatchObject({
    userId: dono, accountId: conta.id, externalId: "saque", valorCentavos: 3750, tipo: "gasto", status: "confirmada", categoryId: gasto,
  });
  await expect(servico.confirmar("saque", { tipo: "lancamento", categoriaId: gasto })).rejects.toThrow("já foi conciliado");
  expect(await banco.transaction.count()).toBe(1);
});
