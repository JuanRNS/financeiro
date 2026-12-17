import { criarCliente } from "./client";
import { criarHandler } from "./server";

const token = process.env.MCP_ACCESS_TOKEN ?? "";
const chave = process.env.MCP_INTERNAL_KEY ?? "";
const api = process.env.MCP_API_URL ?? "";
if (token.length < 32 || chave.length < 32 || token === chave || !api) {
  throw new Error("configure MCP_ACCESS_TOKEN e MCP_INTERNAL_KEY distintos (mínimo 32 caracteres) e MCP_API_URL");
}
const origensPermitidas = (process.env.MCP_ALLOWED_ORIGINS ?? "").split(",").map(s => s.trim()).filter(Boolean);
Bun.serve({ hostname: "0.0.0.0", port: 3002, maxRequestBodySize: 16_384, fetch: criarHandler({
  token, origensPermitidas, consultar: criarCliente(api, chave),
}) });
console.info("MCP Financeiro de leitura disponível na porta 3002");
