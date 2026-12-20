"use client";

import type { ConsultaMcp } from "@financeiro/shared";
import { ClipboardCheckIcon, CopyIcon, LockKeyholeIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Cabecalho } from "@/components/cabecalho";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const CONSULTAS = {
  consultar_resumo_mensal: "Resumo mensal",
  consultar_saldos: "Saldos locais",
  consultar_faturas: "Faturas internas",
  detalhar_fatura: "Detalhes de fatura",
  consultar_faturas_bancarias: "Faturas bancárias via Pluggy",
  consultar_gastos_por_categoria: "Gastos por categoria",
} satisfies Record<ConsultaMcp, string>;

const TOKEN_DE_EXEMPLO = "COLE_SEU_TOKEN_MCP";

export function ConexaoMcp({ enderecoConfigurado }: { enderecoConfigurado: string | null }) {
  const [enderecoLocal, setEnderecoLocal] = useState("");
  const [feedback, setFeedback] = useState("");
  const campo = useRef<HTMLInputElement>(null);
  const url = enderecoConfigurado ?? enderecoLocal;

  useEffect(() => {
    const host = window.location.hostname;
    if (["localhost", "127.0.0.1", "[::1]"].includes(host)) setEnderecoLocal(`http://${host}:3002/mcp`);
  }, []);

  async function copiar(valor: string, tipo: "URL" | "Configuração") {
    try {
      await navigator.clipboard.writeText(valor);
      setFeedback(`${tipo} copiada.`);
    } catch {
      if (tipo === "URL") campo.current?.select();
      setFeedback("A cópia automática falhou. Selecione e copie o texto.");
    }
  }

  const exemplo = JSON.stringify({
    mcpServers: { financeiro: { url, headers: { Authorization: `Bearer ${TOKEN_DE_EXEMPLO}` } } },
  }, null, 2);

  return (
    <>
      <Cabecalho titulo="Conexão MCP" descricao="Configure um assistente para consultar o Financeiro.">
        <Badge variant="secondary"><LockKeyholeIcon aria-hidden="true" /> Somente leitura</Badge>
      </Cabecalho>
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Configuração do cliente</CardTitle>
            <CardDescription>Use Streamable HTTP em um cliente que aceite o cabeçalho Authorization.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {url ? (
              <div className="grid gap-2">
                <Label htmlFor="mcp-endereco">URL do servidor</Label>
                <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <Input id="mcp-endereco" ref={campo} value={url} readOnly spellCheck={false} className="min-w-0 font-mono" />
                  <Button variant="outline" onClick={() => void copiar(url, "URL")} aria-label="Copiar URL do servidor">
                    <CopyIcon aria-hidden="true" /> Copiar
                  </Button>
                </div>
              </div>
            ) : (
              <p className="rounded-lg border bg-muted/50 p-3 text-sm text-muted-foreground">
                {enderecoConfigurado === ""
                  ? "A URL do MCP é inválida. Configure MCP_PUBLIC_URL com o endereço HTTPS completo, terminado em /mcp."
                  : "A URL pública do MCP ainda precisa ser configurada neste ambiente (MCP_PUBLIC_URL)."}
              </p>
            )}
            <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
              <li>Adicione um servidor MCP com a URL acima.</li>
              <li>Use o token fornecido pelo responsável pelo servidor no cabeçalho <code className="text-foreground">Authorization: Bearer &lt;token&gt;</code>.</li>
              <li>Conecte e confira a lista de ferramentas no cliente.</li>
            </ol>
            {url && (
              <details className="min-w-0 rounded-xl bg-muted/50 px-3 text-sm">
                <summary className="min-h-11 cursor-pointer py-3 font-medium">Exemplo para clientes com mcpServers</summary>
                <p className="mt-3 text-muted-foreground">No seu cliente, substitua <code>{TOKEN_DE_EXEMPLO}</code> pela sua credencial.</p>
                <pre className="my-3 max-w-full overflow-x-auto rounded-lg bg-background-secondary p-3 text-xs" tabIndex={0} aria-label="Exemplo de configuração MCP">{exemplo}</pre>
                <Button variant="outline" size="sm" onClick={() => void copiar(exemplo, "Configuração")}>
                  <CopyIcon aria-hidden="true" /> Copiar configuração
                </Button>
                <div className="h-3" />
              </details>
            )}
            {feedback && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><ClipboardCheckIcon className="size-4 shrink-0" aria-hidden="true" />{feedback}</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Consultas disponíveis</CardTitle>
            <CardDescription>Acesso de leitura aos dados do Financeiro.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {Object.entries(CONSULTAS).map(([id, rotulo]) => (
                <li key={id} className="grid gap-0.5 py-2.5 first:pt-0 last:pb-0">
                  <span className="font-medium">{rotulo}</span>
                  <code className="text-xs wrap-anywhere text-muted-foreground">{id}</code>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
