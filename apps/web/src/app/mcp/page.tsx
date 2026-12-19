import type { Metadata } from "next";
import { connection } from "next/server";
import { ConexaoMcp } from "@/features/mcp/conexao-mcp";

export const metadata: Metadata = { title: "MCP" };

function enderecoMcp(valor: string | undefined): string | undefined {
  if (!valor?.trim()) return undefined;
  const url = URL.parse(valor.trim());
  if (!url || url.username || url.password || url.search || url.hash || url.pathname !== "/mcp") return "";
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  return url.protocol === "https:" || (local && url.protocol === "http:") ? url.href : "";
}

export default async function PaginaMcp() {
  await connection();
  return <ConexaoMcp enderecoConfigurado={enderecoMcp(process.env.MCP_PUBLIC_URL) ?? null} />;
}
