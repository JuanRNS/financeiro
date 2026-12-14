import { describe, expect, test } from "bun:test";
import { PluggyClient, PluggyErro } from "./pluggy.client";

type Chamada = { url: string; init: RequestInit };

const CRED = { clientId: "id-app", clientSecret: "segredo" };

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });
}

/** Fetch falso: cada resposta do roteiro vale para uma chamada, na ordem. */
function fingir(roteiro: Response[]) {
  const chamadas: Chamada[] = [];
  const buscar = async (url: string, init: RequestInit): Promise<Response> => {
    chamadas.push({ url, init });
    const resposta = roteiro.shift();
    if (!resposta) throw new Error(`chamada inesperada: ${url}`);
    return resposta;
  };
  return { buscar, chamadas };
}

const conta = { id: "c1", name: "Conta Teste", number: "1234", type: "BANK", subtype: "CHECKING_ACCOUNT", balance: 10.5 };
const compra = (id: string) => ({ id, date: "2026-10-05T00:00:00.000Z", description: "Compra inventada", amount: 10, status: "POSTED", type: "DEBIT" });

function chaveDe(c: Chamada): string | undefined {
  return new Headers(c.init.headers).get("x-api-key") ?? undefined;
}

describe("PluggyClient", () => {
  test("autentica uma vez e reaproveita a chave por menos de 2h", async () => {
    const { buscar, chamadas } = fingir([json({ apiKey: "chave-1" }), json({ results: [conta] }), json({ results: [conta] })]);
    const cliente = new PluggyClient(CRED, buscar);

    await cliente.contas("item-1");
    await cliente.contas("item-1");

    expect(chamadas.filter((c) => c.url.endsWith("/auth"))).toHaveLength(1);
    expect(JSON.parse(String(chamadas[0]?.init.body))).toEqual({ clientId: "id-app", clientSecret: "segredo" });
    expect(chamadas.slice(1).map(chaveDe)).toEqual(["chave-1", "chave-1"]);
    expect(chamadas[1]?.url).toContain("/accounts?itemId=item-1");
  });

  test("renova ao receber 401, uma única vez", async () => {
    const { buscar, chamadas } = fingir([json({ apiKey: "velha" }), json({}, 401), json({ apiKey: "nova" }), json({ results: [conta] })]);
    const cliente = new PluggyClient(CRED, buscar);

    expect(await cliente.contas("item-1")).toHaveLength(1);
    expect(chaveDe(chamadas[3] as Chamada)).toBe("nova");

    const { buscar: b2 } = fingir([json({ apiKey: "a" }), json({}, 401), json({ apiKey: "b" }), json({}, 401)]);
    const erro = await new PluggyClient(CRED, b2).contas("item-1").catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(PluggyErro);
    expect((erro as PluggyErro).status).toBe(401);
  });

  test("percorre todas as páginas de transações", async () => {
    const { buscar, chamadas } = fingir([
      json({ apiKey: "k" }),
      json({ results: [compra("t1"), compra("t2")], next: "?accountId=c1&dateFrom=2026-10-01&after=cursor-1" }),
      json({ results: [compra("t3")], next: null }),
    ]);

    const transacoes = await new PluggyClient(CRED, buscar).transacoes("c1", "2026-10-01");

    expect(transacoes.map((t) => t.id)).toEqual(["t1", "t2", "t3"]);
    expect(chamadas[1]?.url).toContain("/v2/transactions?accountId=c1&dateFrom=2026-10-01");
    expect(chamadas[2]?.url).toEndWith("/v2/transactions?accountId=c1&dateFrom=2026-10-01&after=cursor-1");
  });

  test("consulta as páginas de faturas e os contratos com os filtros de cada recurso", async () => {
    const primeira = { dueDate: "2026-11-20", billClosingDate: "2026-11-15" };
    const segunda = { dueDate: "2026-10-20", billClosingDate: "2026-10-15" };
    const contrato = { id: "contrato-1", productName: "Crédito pessoal", kind: "LOAN", currencyCode: "BRL" };
    const { buscar, chamadas } = fingir([
      json({ apiKey: "k" }),
      json({ results: [primeira], totalPages: 2 }),
      json({ results: [segunda], totalPages: 2 }),
      json({ results: [contrato], totalPages: 1 }),
    ]);
    const cliente = new PluggyClient(CRED, buscar);

    expect(await cliente.faturas("c1")).toEqual([primeira, segunda]);
    expect(await cliente.contratos("item-1")).toEqual([contrato]);
    expect(chamadas.slice(1).map((chamada) => chamada.url.replace("https://api.pluggy.ai", ""))).toEqual([
      "/bills?accountId=c1&page=1", "/bills?accountId=c1&page=2", "/loans?itemId=item-1&page=1",
    ]);
  });

  test("next repetido vira PluggyErro em vez de laço infinito", async () => {
    const repetido = { results: [compra("t1")], next: "?accountId=c1&after=x" };
    const { buscar } = fingir([json({ apiKey: "k" }), json(repetido), json(repetido), json(repetido)]);
    const erro = await new PluggyClient(CRED, buscar).transacoes("c1", "2026-10-01").catch((e: unknown) => e);

    expect(erro).toBeInstanceOf(PluggyErro);
  });

  test("aceita status desconhecido e description nula", async () => {
    const estranha = { ...compra("t1"), status: "NOVO_STATUS", type: "OUTRO", description: null };
    const { buscar } = fingir([json({ apiKey: "k" }), json({ results: [estranha], next: null })]);
    const transacoes = await new PluggyClient(CRED, buscar).transacoes("c1", "2026-10-01");

    expect(transacoes).toHaveLength(1);
  });

  test("lê item com consentExpiresAt e campos opcionais ausentes", async () => {
    const { buscar } = fingir([json({ apiKey: "k" }), json({ id: "item-1", status: "UPDATED", consentExpiresAt: "2027-10-01T00:00:00.000Z" })]);
    expect(await new PluggyClient(CRED, buscar).item("item-1")).toEqual({ id: "item-1", status: "UPDATED", consentExpiresAt: "2027-10-01T00:00:00.000Z" });
  });

  test("HTTP de erro vira PluggyErro sem o segredo na mensagem", async () => {
    const { buscar } = fingir([json({ message: "clientSecret segredo inválido" }, 403)]);
    const erro = await new PluggyClient(CRED, buscar).item("item-1").catch((e: unknown) => e);

    expect(erro).toBeInstanceOf(PluggyErro);
    expect((erro as PluggyErro).status).toBe(403);
    expect((erro as PluggyErro).message).not.toContain("segredo");
  });

  test("resposta fora do schema vira PluggyErro", async () => {
    const { buscar } = fingir([json({ apiKey: "k" }), json({ results: [{ id: "c1" }] })]);
    const erro = await new PluggyClient(CRED, buscar).contas("item-1").catch((e: unknown) => e);

    expect(erro).toBeInstanceOf(PluggyErro);
  });
});
