import { consultasMcp } from "@financeiro/shared";
import type { ConsultaMcp } from "@financeiro/shared";
import { z } from "zod";

export type Consultar = (nome: ConsultaMcp, entrada: unknown) => Promise<Record<string, unknown>>;
const respostaSchema = z.object({
  fonte: z.enum(["financeiro", "pluggy_armazenada"]),
  moeda: z.literal("BRL"),
  consultadoEm: z.iso.datetime(),
  dados: z.record(z.string(), z.unknown()),
});

export function criarCliente(apiUrl: string, chave: string, buscar = fetch): Consultar {
  const base = new URL(apiUrl);
  if (!["http:", "https:"].includes(base.protocol) || base.username || base.password || base.search || base.hash) {
    throw new Error("MCP_API_URL inválida");
  }
  return async (nome, entrada) => {
    if (!Object.hasOwn(consultasMcp, nome)) throw new Error("consulta não permitida");
    const dados = consultasMcp[nome].schema.parse(entrada);
    const url = new URL("/api/integracoes/mcp/" + nome, base);
    for (const [k, v] of Object.entries(dados)) {
      if (typeof v === "string") url.searchParams.set(k, v);
    }
    const r = await buscar(url, {
      method: "GET",
      headers: { "x-mcp-api-key": chave, accept: "application/json" },
      signal: AbortSignal.timeout(12_000),
      redirect: "error",
      cache: "no-store",
    });
    if (!r.ok) throw new Error(`consulta falhou (HTTP ${r.status})`);
    const texto = await r.text();
    if (Buffer.byteLength(texto) > 128_000) throw new Error("resultado excede o limite");
    return respostaSchema.parse(JSON.parse(texto));
  };
}
