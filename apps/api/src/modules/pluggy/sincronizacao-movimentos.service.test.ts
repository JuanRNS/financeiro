import { afterAll, beforeAll, expect, test } from "bun:test";
import { criarUsuario, limparBanco, prepararBanco, TEMPO_PREPARO_MS } from "../../../test/db";
import { relogioFixo } from "../../../test/fixtures";
import { PrismaService } from "../../common/prisma.service";
import { SincronizacaoCreditoService } from "../loans/sincronizacao-credito.service";
import { PreviaSincronizacaoService } from "./previa-sincronizacao.service";
import { SincronizacaoMovimentosService } from "./sincronizacao-movimentos.service";

const banco = new PrismaService();
const ITEM_ID = "550e8400-e29b-41d4-a716-446655440000";
const configuracao = ["PLUGGY_CLIENT_ID", "PLUGGY_CLIENT_SECRET", "PLUGGY_ITEM_IDS", "PLUGGY_MOVIMENTOS_DESDE"] as const;

beforeAll(prepararBanco, TEMPO_PREPARO_MS);
afterAll(() => banco.$disconnect());

test("reconstitui movimentos confirmados sem repetir transferências e preserva pendências fora do extrato", async () => {
  await limparBanco(banco);
  const userId = await criarUsuario(banco);
  await banco.pluggyConnection.create({ data: { userId, itemId: ITEM_ID, instituicao: "Banco de teste" } });

  const anterior = configuracao.map((chave) => [chave, process.env[chave]] as const);
  process.env.PLUGGY_CLIENT_ID = "cliente-teste";
  process.env.PLUGGY_CLIENT_SECRET = "segredo-teste";
  process.env.PLUGGY_MOVIMENTOS_DESDE = "2026-10-01";
  delete process.env.PLUGGY_ITEM_IDS;

  const fetchReal = globalThis.fetch;
  const titular = { documentNumber: { value: "11122233344" } };
  let entradaClassificada = false;
  const credito = { status: "POSTED", type: "CREDIT", currencyCode: "BRL", date: "2026-10-15", amount: 11.57 };
  globalThis.fetch = (async (entrada: string) => {
    const url = new URL(entrada);
    if (url.pathname === "/auth") return Response.json({ apiKey: "chave-teste" });
    if (url.pathname === "/accounts") return Response.json({ results: [
      { id: "conta-1", type: "BANK", name: "Conta 1", currencyCode: "BRL", balance: 100 },
      { id: "conta-2", type: "BANK", name: "Conta 2", currencyCode: "BRL", balance: 50 },
    ] });
    if (url.pathname === "/v2/transactions") {
      const propria = { paymentData: { payer: titular, receiver: titular }, operationType: "PIX" };
      const results = url.searchParams.get("accountId") === "conta-1" ? [
        { ...credito, id: "salario", operationType: "FOLHA_PAGAMENTO" },
        { ...credito, id: "pix-debito", ...propria, type: "DEBIT", amount: -11.57 },
        { ...credito, id: "pix-ambiguo", operationType: entradaClassificada ? "FOLHA_PAGAMENTO" : "PIX" },
        { ...credito, id: "nao-confirmado", status: "PENDING" },
      ] : [{ ...credito, id: "pix-credito", ...propria }];
      return Response.json({ results, next: null });
    }
    throw new Error(`Caminho não previsto: ${url.pathname}`);
  }) as typeof fetch;

  try {
    const previa = new PreviaSincronizacaoService(banco, relogioFixo);
    const servico = new SincronizacaoMovimentosService(banco, relogioFixo, previa, new SincronizacaoCreditoService(banco));
    expect(await servico.executar()).toEqual({ lancados: 2, pendentes: 1, falhas: 0, coletaIncompleta: false });
    expect(await servico.executar()).toEqual({ lancados: 0, pendentes: 1, falhas: 0, coletaIncompleta: false });
    const locais = await banco.transaction.findMany({ orderBy: { tipo: "asc" } });
    expect(locais).toMatchObject([
      { tipo: "receita", externalId: "salario", valorCentavos: 1157 },
      { tipo: "transferencia", externalId: "pix-debito", valorCentavos: 1157, contaDestinoId: expect.any(String) },
    ]);
    expect(await banco.pluggyMovimento.count()).toBe(4);
    expect((await servico.pendentes(1)).itens).toMatchObject([{ externalId: "pix-ambiguo", motivo: "natureza_nao_confirmada" }]);

    // Uma contraparte já conciliada continua fechada mesmo se a próxima coleta a classificar isoladamente.
    await banco.pluggyMovimento.update({
      where: { userId_externalId: { userId, externalId: "pix-ambiguo" } },
      data: { motivo: "transferencia_vinculada" },
    });
    entradaClassificada = true;
    expect(await servico.executar()).toEqual({ lancados: 0, pendentes: 0, falhas: 0, coletaIncompleta: false });
    expect(await banco.transaction.count()).toBe(2);
  } finally {
    globalThis.fetch = fetchReal;
    for (const [chave, valor] of anterior) {
      if (valor === undefined) delete process.env[chave];
      else process.env[chave] = valor;
    }
  }
});
