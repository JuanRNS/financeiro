import { createHash, timingSafeEqual } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { consultasMcp } from "@financeiro/shared";
import type { ConsultaMcp } from "@financeiro/shared";
import type { Consultar } from "./client";

const hash = (s: string) => createHash("sha256").update(s).digest();
const semCache = { "cache-control": "no-store" };

export function criarServidor(consultar: Consultar, registrar: (evento: Record<string, unknown>) => void = console.info) {
  const servidor = new McpServer({ name: "financeiro-leitura", version: "0.1.0" }, { maxToolInputElements: 4 });
  for (const nome of Object.keys(consultasMcp) as ConsultaMcp[]) {
    const { schema, descricao } = consultasMcp[nome];
    servidor.registerTool(nome, {
      description: descricao,
      inputSchema: schema,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, async (entrada: unknown): Promise<CallToolResult> => {
      const inicio = Date.now();
      try {
        const dados = await consultar(nome, entrada);
        registrar({ ferramenta: nome, resultado: "ok", duracaoMs: Date.now() - inicio });
        return { content: [{ type: "text", text: JSON.stringify(dados) }], structuredContent: dados };
      } catch {
        // Nunca devolver uma resposta crua da API, URL, parâmetros, token ou valores nos logs.
        registrar({ ferramenta: nome, resultado: "erro", duracaoMs: Date.now() - inicio });
        return { isError: true, content: [{ type: "text", text: "Consulta indisponível. Não estime valores; tente novamente ou consulte o sistema." }] };
      }
    });
  }
  return servidor;
}

export function criarHandler(config: { token: string; origensPermitidas?: string[]; consultar: Consultar; registrar?: (evento: Record<string, unknown>) => void }) {
  if (config.token.length < 32) throw new Error("MCP_ACCESS_TOKEN deve ter pelo menos 32 caracteres");
  const esperado = hash(`Bearer ${config.token}`);
  const registrarRecusa = config.registrar ?? ((evento: Record<string, unknown>) => console.info(JSON.stringify(evento)));
  let janela = Date.now();
  let chamadas = 0;
  let simultaneas = 0;
  return async (req: Request): Promise<Response> => {
    const path = new URL(req.url).pathname;
    if (path === "/health" && req.method === "GET") return Response.json({ ok: true }, { headers: semCache });
    if (path !== "/mcp") return new Response(null, { status: 404, headers: semCache });
    const origem = req.headers.get("origin");
    const origemValida = origem === null || origem === "null" ||
      (origem.length <= 255 && /^https?:\/\//.test(origem) && URL.parse(origem)?.origin === origem);
    const ray = req.headers.get("cf-ray");
    const contexto = {
      origem: origemValida ? origem : "inválida",
      ...(ray && /^[a-f0-9]{16}-[A-Z]{3}$/.test(ray) ? { cfRay: ray } : {}),
    };
    if (origem !== null && !config.origensPermitidas?.includes(origem)) {
      registrarRecusa({ resultado: "acesso_recusado", status: 403, motivo: "origem_nao_permitida", ...contexto });
      return new Response(null, { status: 403, headers: semCache });
    }
    const auth = req.headers.get("authorization");
    if (!auth || !timingSafeEqual(hash(auth), esperado)) {
      registrarRecusa({ resultado: "acesso_recusado", status: 401, motivo: auth ? "token_invalido" : "token_ausente", ...contexto });
      return Response.json({ erro: "autenticação necessária" }, { status: 401, headers: { ...semCache, "www-authenticate": 'Bearer realm="financeiro-mcp"' } });
    }
    if (req.method !== "POST") return new Response(null, { status: 405, headers: { ...semCache, allow: "POST" } });
    if (Date.now() - janela >= 60_000) { janela = Date.now(); chamadas = 0; }
    if (++chamadas > 60 || simultaneas >= 4) return new Response(null, { status: 429, headers: { ...semCache, "retry-after": "60" } });
    simultaneas++;
    const server = criarServidor(config.consultar, config.registrar);
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true, maxRequestBodySize: 16_384 });
    try {
      await server.connect(transport);
      const r = await transport.handleRequest(req);
      const headers = new Headers(r.headers);
      headers.set("cache-control", "no-store");
      return new Response(r.body, { status: r.status, headers });
    } catch {
      config.registrar?.({ resultado: "erro_transporte" });
      return Response.json({ erro: "MCP indisponível" }, { status: 500, headers: semCache });
    } finally {
      simultaneas--;
      await server.close();
    }
  };
}
