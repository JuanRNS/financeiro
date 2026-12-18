import { expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { consultasMcp } from "@financeiro/shared";
import { criarHandler } from "./server";
import { criarCliente } from "./client";

const TOKEN = "token-apenas-para-teste-com-mais-de-32";
const CHAVE = "chave-interna-apenas-para-este-teste";
const DADOS = { fonte: "financeiro", moeda: "BRL", consultadoEm: "2026-12-17T10:00:00Z", dados: { saldoProjetadoCentavos: 3500 } };

test("cliente MCP consulta somente a rota dedicada GET e limita o nome e parâmetros", async () => {
  let chamadas = 0;
  const buscar = (async (url: URL, init: RequestInit) => {
    chamadas++;
    expect(url.toString()).toBe("http://api:3001/api/integracoes/mcp/consultar_resumo_mensal?mes=2026-12");
    expect(init.method).toBe("GET");
    expect(new Headers(init.headers).get("x-mcp-api-key")).toBe(CHAVE);
    expect(init.redirect).toBe("error");
    return Response.json(DADOS);
  }) as typeof fetch;
  const consultar = criarCliente("http://api:3001", CHAVE, buscar);
  expect(await consultar("consultar_resumo_mensal", { mes: "2026-12" })).toEqual(DADOS);
  await expect(consultar("consultar_resumo_mensal", { mes: "2026-13" })).rejects.toThrow();
  await expect(consultar("consultar_saldos", { userId: "outro" })).rejects.toThrow();
  await expect(consultar("pagar_fatura" as never, {})).rejects.toThrow();
  expect(chamadas).toBe(1);
});

test("MCP exige token em toda requisição, recusa origem e não expõe métodos de escrita", async () => {
  const logs: Record<string, unknown>[] = [];
  const handler = criarHandler({ token: TOKEN, consultar: async () => DADOS, registrar: evento => logs.push(evento) });
  const url = "http://localhost/mcp";
  expect((await handler(new Request(url, { method: "POST" }))).status).toBe(401);
  expect((await handler(new Request(url, { method: "POST", headers: { authorization: "Bearer errado" } }))).status).toBe(401);
  expect((await handler(new Request(url, { method: "POST", headers: { authorization: `Bearer ${TOKEN}`, origin: "https://malicioso.example" } }))).status).toBe(403);
  expect((await handler(new Request(url, { method: "POST", headers: {
    authorization: `Bearer ${TOKEN}`, origin: "https://usuario:segredo@example.org/caminho", "cf-ray": "abcdef0123456789-GRU",
  } }))).status).toBe(403);
  expect((await handler(new Request(url, { method: "DELETE", headers: { authorization: `Bearer ${TOKEN}` } }))).status).toBe(405);
  expect(logs).toEqual([
    { resultado: "acesso_recusado", status: 401, motivo: "token_ausente", origem: null },
    { resultado: "acesso_recusado", status: 401, motivo: "token_invalido", origem: null },
    { resultado: "acesso_recusado", status: 403, motivo: "origem_nao_permitida", origem: "https://malicioso.example" },
    { resultado: "acesso_recusado", status: 403, motivo: "origem_nao_permitida", origem: "inválida", cfRay: "abcdef0123456789-GRU" },
  ]);
});

test("SDK cliente remoto lista as seis ferramentas e chama uma leitura com dados estruturados", async () => {
  let chamadas = 0;
  const handler = criarHandler({ token: TOKEN, registrar: () => {}, consultar: async (nome, entrada) => {
    chamadas++;
    expect(nome).toBe("consultar_resumo_mensal");
    expect(entrada).toEqual({ mes: "2026-12" });
    return DADOS;
  } });
  const http = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: handler });
  const client = new Client({ name: "teste", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL("/mcp", http.url), { requestInit: { headers: { authorization: `Bearer ${TOKEN}` } } });
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    expect(tools.map(t => t.name).sort()).toEqual(Object.keys(consultasMcp).sort());
    expect(tools.every(t => t.annotations?.readOnlyHint === true)).toBe(true);
    const resposta = await client.callTool({ name: "consultar_resumo_mensal", arguments: { mes: "2026-12" } });
    expect(resposta.structuredContent).toEqual(DADOS);
    const invalida = await client.callTool({ name: "consultar_resumo_mensal", arguments: { mes: "2026-13" } });
    expect(invalida.isError).toBe(true);
    expect(chamadas).toBe(1);
  } finally {
    await client.close();
    http.stop(true);
  }
});

test("API indisponível retorna erro sem revelar segredos", async () => {
  const logs: Record<string, unknown>[] = [];
  const handler = criarHandler({ token: TOKEN, registrar: e => logs.push(e), consultar: async () => { throw new Error("segredo-privado"); } });
  const http = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: handler });
  const client = new Client({ name: "teste", version: "1.0.0" });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL("/mcp", http.url), { requestInit: { headers: { authorization: `Bearer ${TOKEN}` } } }));
    const r = await client.callTool({ name: "consultar_saldos", arguments: {} });
    expect(r.isError).toBe(true);
    expect(JSON.stringify(r)).not.toContain("segredo-privado");
    expect(JSON.stringify(logs)).not.toContain("segredo-privado");
  } finally { await client.close(); http.stop(true); }
});
