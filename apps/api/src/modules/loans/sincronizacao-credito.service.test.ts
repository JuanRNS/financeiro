import { expect, mock, test } from "bun:test";
import type { PrismaService } from "../../common/prisma.service";
import { SincronizacaoCreditoService } from "./sincronizacao-credito.service";

const CONEXOES = ["pan-principal", "pan-repetido", "sem-contas", "sem-nome"];
const CARTAO = {
  id: "pan-cartao",
  name: "Cartão PAN",
  type: "CREDIT",
  subtype: "CREDIT_CARD",
  currencyCode: "BRL",
  creditData: { creditLimit: 5000, isLimitFlexible: false },
};
const CONTRATO = {
  id: "pan-contrato",
  productName: "Crédito de teste",
  kind: "LOAN",
  currencyCode: "BRL",
  contractAmount: 1234.56,
};

test("sincroniza o Banco PAN sem apelido e explica por que as outras conexões foram ignoradas", async () => {
  const fetchAnterior = globalThis.fetch;
  const chaves = ["PLUGGY_CLIENT_ID", "PLUGGY_CLIENT_SECRET", "PLUGGY_ITEM_IDS"] as const;
  const envAnterior = chaves.map((chave) => [chave, process.env[chave]] as const);
  process.env.PLUGGY_CLIENT_ID = "cliente-teste";
  process.env.PLUGGY_CLIENT_SECRET = "segredo-teste";
  delete process.env.PLUGGY_ITEM_IDS;

  const chamadas: URL[] = [];
  globalThis.fetch = mock(async (entrada: string | URL | Request) => {
    const url = new URL(String(entrada));
    chamadas.push(url);
    const itemId = url.searchParams.get("itemId") ?? "";
    switch (url.pathname) {
      case "/auth":
        return Response.json({ apiKey: "chave-teste" });
      case "/accounts":
        return Response.json({
          results: itemId.startsWith("pan")
            ? [CARTAO]
            : itemId === "sem-contas" ? [] : [{ id: "outra-conta", name: "Conta corrente", type: "BANK" }],
        });
      case "/loans":
        return Response.json({ results: [CONTRATO], totalPages: 1 });
      case "/bills":
        return Response.json({ results: [{ dueDate: "2026-12-15", billClosingDate: "2026-12-05" }], totalPages: 1 });
      default:
        throw new Error(`Rota Pluggy inesperada: ${url.pathname}`);
    }
  }) as unknown as typeof fetch;

  const criarConta = mock(async () => ({}));
  const salvarContrato = mock(async () => ({}));
  let desativado: string | undefined;
  const prisma = {
    user: { findFirst: async () => ({ id: "usuario-teste" }) },
    pluggyConnection: {
      findMany: async () => CONEXOES.map((itemId) => ({ itemId, instituicao: null, ativa: itemId !== desativado })),
    },
    $transaction: async (executar: (tx: unknown) => Promise<void>) => executar({
      $queryRaw: async () => [],
      creditCard: { findUnique: async () => null },
      account: { findUnique: async () => null, create: criarConta },
      loan: { upsert: salvarContrato },
    }),
  } as unknown as PrismaService;

  try {
    const resultado = await new SincronizacaoCreditoService(prisma).executar();
    expect(resultado).toEqual({
      cartoes: 1, contratos: 1, conexoesIgnoradas: 3,
      motivosConexoesIgnoradas: { repetidas: 1, semContas: 1, semInstituicao: 1 },
    });
    expect(criarConta).toHaveBeenCalledWith({
      data: {
        userId: "usuario-teste", nome: "Cartão Banco PAN", tipo: "cartao",
        creditCard: { create: { pluggyId: "pan-cartao", limite: 500000, diaFechamento: 5, diaVencimento: 15 } },
      },
    });
    expect(salvarContrato).toHaveBeenCalledTimes(1);
    expect(salvarContrato).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId_pluggyId: { userId: "usuario-teste", pluggyId: "pan-contrato" } },
      create: expect.objectContaining({ instituicao: "Banco PAN", valorContratadoCentavos: 123456 }),
    }));
    expect(chamadas.filter((url) => url.pathname === "/loans").map((url) => url.searchParams.get("itemId"))).toEqual(["pan-principal"]);

    chamadas.length = 0;
    desativado = "pan-principal";
    const comUmaConexao = await new SincronizacaoCreditoService(prisma).executar();
    expect(comUmaConexao.motivosConexoesIgnoradas?.repetidas).toBe(0);
    expect(chamadas.some((url) => url.searchParams.get("itemId") === desativado)).toBe(false);
    expect(chamadas.filter((url) => url.pathname === "/loans").map((url) => url.searchParams.get("itemId"))).toEqual(["pan-repetido"]);
  } finally {
    globalThis.fetch = fetchAnterior;
    for (const [chave, valor] of envAnterior) {
      if (valor === undefined) delete process.env[chave];
      else process.env[chave] = valor;
    }
  }
});
