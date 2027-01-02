import { afterAll, beforeAll, expect, test } from "bun:test";
import { criarUsuario, limparBanco, prepararBanco, TEMPO_PREPARO_MS } from "../../../test/db";
import { criarCategoria, criarCorrente, relogioFixo } from "../../../test/fixtures";
import { PrismaService } from "../../common/prisma.service";
import { paraDate } from "../transactions/datas";
import { ConexoesService } from "./conexoes.service";
import { EntradasPluggyService } from "./entradas-pluggy.service";

const banco = new PrismaService();
const ITEM_ID = "550e8400-e29b-41d4-a716-446655440000";
const CONTA_PLUGGY = "conta-externa-teste";

beforeAll(async () => { await prepararBanco(); }, TEMPO_PREPARO_MS);
afterAll(() => banco.$disconnect());

test("revisa créditos confirmados, sinaliza a receita manual e registra cada entrada uma única vez", async () => {
  await limparBanco(banco);
  const userId = await criarUsuario(banco);
  const contaId = await criarCorrente(banco, userId);
  const categoriaId = await criarCategoria(banco, userId, "receita");
  await banco.pluggyConnection.create({ data: { userId, itemId: ITEM_ID, instituicao: "Banco PAN" } });
  await banco.transaction.create({ data: {
    userId, accountId: contaId, categoryId: categoriaId, tipo: "receita", origem: "web", status: "confirmada",
    descricao: "Receita já lançada", valorCentavos: 5000, dataCompra: paraDate("2026-10-14"), mesCompetencia: "2026-10",
  } });

  const chaves = ["PLUGGY_CLIENT_ID", "PLUGGY_CLIENT_SECRET", "PLUGGY_ITEM_IDS"] as const;
  const anterior = chaves.map((chave) => [chave, process.env[chave]] as const);
  const fetchReal = globalThis.fetch;
  process.env.PLUGGY_CLIENT_ID = "cliente-teste";
  process.env.PLUGGY_CLIENT_SECRET = "segredo-teste";
  delete process.env.PLUGGY_ITEM_IDS;
  const credito = { status: "POSTED", type: "CREDIT", currencyCode: "BRL", date: "2026-10-15T12:00:00Z", amount: 115.49, description: "Recebimento" };
  globalThis.fetch = (async (entrada: string) => {
    const url = new URL(entrada);
    if (url.pathname === "/auth") return Response.json({ apiKey: "chave-teste" });
    if (url.pathname === "/accounts") {
      expect(url.searchParams.get("itemId")).toBe(ITEM_ID);
      return Response.json({ results: [
        { id: CONTA_PLUGGY, type: "BANK", name: "Conta Banco PAN", currencyCode: "BRL", number: "00071234" },
        { id: "cartao-teste", type: "CREDIT", name: "Cartão Banco PAN", currencyCode: "BRL" },
      ] });
    }
    if (url.pathname === "/v2/transactions") {
      expect(url.searchParams.get("accountId")).toBe(CONTA_PLUGGY);
      return Response.json({ results: [
        { ...credito, id: "entrada-1" },
        { ...credito, id: "entrada-2", amount: 50 },
        { ...credito, id: "saida", type: "DEBIT" },
        { ...credito, id: "pendente", status: "PENDING" },
        { ...credito, id: "estrangeira", currencyCode: "USD" },
        { ...credito, id: "fora-do-periodo", date: "2026-10-18" },
        { ...credito, id: "valor-negativo", amount: -90 },
        { ...credito, id: "saque-cartao", amount: 37.5, description: "SAQUE CARTAO TRANSF PIX* - DOCTO: TESTE" },
      ], next: null });
    }
    throw new Error(`rota Pluggy inesperada: ${url.pathname}`);
  }) as typeof fetch;

  try {
    const servico = new EntradasPluggyService(banco, relogioFixo);
    const dados = { itemId: ITEM_ID, contaPluggyId: CONTA_PLUGGY, contaId, inicio: "2026-10-01", fim: "2026-10-17" };
    expect(await servico.contas()).toEqual({
      contas: [{ itemId: ITEM_ID, id: CONTA_PLUGGY, instituicao: "Banco PAN", nome: "Conta Banco PAN", final: "1234" }],
      falhas: 0,
    });
    expect(await servico.consultar(dados)).toEqual([
      { id: "entrada-1", valorCentavos: 11549, data: "2026-10-15", descricao: "Recebimento", possivelDuplicata: false },
      { id: "entrada-2", valorCentavos: 5000, data: "2026-10-15", descricao: "Recebimento", possivelDuplicata: true },
    ]);
    await expect(servico.consultar({ ...dados, contaPluggyId: "cartao-teste" })).rejects.toThrow("conta bancária em reais não encontrada");
    const importacao = { ...dados, categoriaId, entradas: [{ id: "entrada-1", valorCentavos: 11549, data: "2026-10-15" }] };
    await expect(servico.importar({
      ...importacao, entradas: [{ id: "entrada-1", valorCentavos: 11548, data: "2026-10-15" }],
    })).rejects.toThrow("As entradas do banco mudaram");
    await expect(servico.importar({
      ...importacao, entradas: [{ id: "saque-cartao", valorCentavos: 3750, data: "2026-10-15" }],
    })).rejects.toThrow("As entradas do banco mudaram");
    const resultados = await Promise.all([servico.importar(importacao), servico.importar(importacao)]);
    expect(resultados.map(({ importadas }) => importadas).sort()).toEqual([0, 1]);
    const receita = await banco.transaction.findFirstOrThrow({ where: { externalId: "entrada-1" } });
    expect(receita).toMatchObject({ accountId: contaId, categoryId: categoriaId, tipo: "receita", status: "confirmada", origem: "pluggy", valorCentavos: 11549 });
    expect((await servico.consultar(dados)).map(({ id }) => id)).toEqual(["entrada-2"]);
    await banco.transaction.update({ where: { id: receita.id }, data: { status: "cancelada" } });
    expect(await servico.importar(importacao)).toEqual({ importadas: 0, jaImportadas: 1 });
    await new ConexoesService(banco).alterarEstado(ITEM_ID, false);
    await expect(servico.consultar(dados)).rejects.toThrow("conexão Pluggy ativa não encontrada");
    expect(await servico.contas()).toEqual({ contas: [], falhas: 0 });
  } finally {
    globalThis.fetch = fetchReal;
    for (const [chave, valor] of anterior) {
      if (valor === undefined) delete process.env[chave];
      else process.env[chave] = valor;
    }
  }
});
