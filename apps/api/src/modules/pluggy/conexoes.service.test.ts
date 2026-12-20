import { expect, test } from "bun:test";
import type { PrismaService } from "../../common/prisma.service";
import { Relogio } from "../../common/relogio";
import { ExtratoCartaoService } from "../accounts/extrato-cartao.service";
import { ConexoesService } from "./conexoes.service";
import { FaturasPluggyService } from "./faturas-pluggy.service";
import { itensConfigurados } from "./itens-configurados";

const PRINCIPAL = "550e8400-e29b-41d4-a716-446655440000";
const REPETIDA = "550e8400-e29b-41d4-a716-446655440001";
const DESCONHECIDA = "550e8400-e29b-41d4-a716-446655440002";

test("desativa e reativa somente o vínculo indicado, inclusive quando veio do ambiente", async () => {
  const anterior = process.env.PLUGGY_ITEM_IDS;
  process.env.PLUGGY_ITEM_IDS = REPETIDA.toUpperCase();
  const salvar = (itemId: string, instituicao: string | null, ativa: boolean) => ({
    itemId, instituicao, ativa, createdAt: new Date("2026-12-20"),
  });
  const registros = new Map([[PRINCIPAL, salvar(PRINCIPAL, "Banco PAN", true)]]);
  const prisma = {
    user: { findFirst: async () => ({ id: "usuario-teste" }) },
    pluggyConnection: {
      findMany: async () => [...registros.values()],
      upsert: async ({ create, update }: {
        create: { itemId: string; instituicao: string | null; ativa: boolean };
        update: { ativa: boolean };
      }) => {
        const atual = registros.get(create.itemId);
        registros.set(create.itemId, atual ? { ...atual, ...update } : salvar(create.itemId, create.instituicao, create.ativa));
      },
    },
  } as unknown as PrismaService;
  const fetchReal = globalThis.fetch;
  const chamadas: string[] = [];
  globalThis.fetch = (async (url: string) => {
    const caminho = new URL(url).pathname;
    chamadas.push(caminho);
    if (caminho === "/auth") return Response.json({ apiKey: "chave-teste" });
    return new Response(null, { status: 503 });
  }) as typeof fetch;

  try {
    const servico = new ConexoesService(prisma);
    await expect(servico.alterarEstado(DESCONHECIDA, false)).rejects.toThrow("conexão Pluggy não encontrada");
    expect(await servico.alterarEstado(REPETIDA, false)).toEqual({ ativa: false });
    expect(await itensConfigurados(prisma, "usuario-teste")).toEqual(new Map([[PRINCIPAL, "Banco PAN"]]));

    chamadas.length = 0;
    expect((await servico.listar()).conexoes).toEqual(expect.arrayContaining([
      expect.objectContaining({ itemId: PRINCIPAL, ativa: true }),
      expect.objectContaining({ itemId: REPETIDA, ativa: false }),
    ]));
    expect(chamadas.some((caminho) => caminho.includes(REPETIDA))).toBe(false);

    expect(await servico.alterarEstado(REPETIDA, true)).toEqual({ ativa: true });
    expect(await itensConfigurados(prisma, "usuario-teste")).toEqual(new Map([[REPETIDA, null], [PRINCIPAL, "Banco PAN"]]));
  } finally {
    globalThis.fetch = fetchReal;
    if (anterior === undefined) delete process.env.PLUGGY_ITEM_IDS;
    else process.env.PLUGGY_ITEM_IDS = anterior;
  }
});

test("ignora novas consultas das faturas e do extrato de cartão de um vínculo desativado", async () => {
  const anterior = globalThis.fetch;
  const clientId = process.env.PLUGGY_CLIENT_ID;
  const clientSecret = process.env.PLUGGY_CLIENT_SECRET;
  process.env.PLUGGY_CLIENT_ID = "cliente-teste";
  process.env.PLUGGY_CLIENT_SECRET = "segredo-teste";
  const chamadas: string[] = [];
  globalThis.fetch = (async (url: string) => {
    const caminho = new URL(url).pathname;
    chamadas.push(caminho);
    if (caminho === "/auth") return Response.json({ apiKey: "chave-teste" });
    if (caminho === "/accounts/cartao-pluggy") return Response.json({ itemId: REPETIDA });
    throw new Error(`rota inesperada: ${caminho}`);
  }) as typeof fetch;
  const prisma = {
    user: { findFirst: async () => ({ id: "usuario-teste" }) },
    pluggyConnection: { findMany: async () => [{ itemId: REPETIDA }] },
    account: { findFirst: async () => ({ nome: "Cartão teste", creditCard: { pluggyId: "cartao-pluggy" } }) },
    creditCard: { findMany: async () => [{ accountId: "cartao-local", pluggyId: "cartao-pluggy" }] },
  } as unknown as PrismaService;

  try {
    const relogio = new Relogio();
    expect(await new FaturasPluggyService(prisma, relogio).consultar()).toEqual({ consultados: 0, faturas: 0, falhas: 0 });
    await expect(new ExtratoCartaoService(prisma, relogio).consultar("cartao-local")).rejects.toThrow("a conexão Pluggy deste cartão está desativada");
    expect(chamadas).toEqual(["/auth", "/accounts/cartao-pluggy", "/auth", "/accounts/cartao-pluggy"]);
  } finally {
    globalThis.fetch = anterior;
    if (clientId === undefined) delete process.env.PLUGGY_CLIENT_ID;
    else process.env.PLUGGY_CLIENT_ID = clientId;
    if (clientSecret === undefined) delete process.env.PLUGGY_CLIENT_SECRET;
    else process.env.PLUGGY_CLIENT_SECRET = clientSecret;
  }
});
