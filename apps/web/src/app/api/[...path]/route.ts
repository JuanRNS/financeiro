// Proxy do navegador para a API: a chave só existe no servidor do Next.
import { acessoOpcional } from "@/lib/acesso-opcional";
import { hostsPermitidos } from "./hosts-permitidos";

interface Contexto {
  params: Promise<{ path: string[] }>;
}

const SEGMENTOS_PROIBIDOS = new Set([".", ".."]);

function erro(status: number, mensagem: string): Response {
  return Response.json({ mensagem }, { status });
}

function hostDeOrigem(origem: string): string | null {
  try {
    return new URL(origem).host;
  } catch {
    return null;
  }
}

/**
 * DNS rebinding: um site de fora que resolve para 127.0.0.1 vira "same-origin", mas o `Host` continua
 * sendo o dele. `x-forwarded-host` também é checado, pois é ele que a comparação com `origin` usa.
 */
function recusaHost(requisicao: Request): Response | null {
  const permitidos = hostsPermitidos();
  const encaminhado = requisicao.headers.get("x-forwarded-host");
  const hosts = [requisicao.headers.get("host") ?? new URL(requisicao.url).host, ...(encaminhado === null ? [] : [encaminhado])];
  return hosts.every((host) => permitidos.has(host.toLowerCase())) ? null : erro(403, "host não permitido");
}

/**
 * O proxy injeta a chave em qualquer requisição, então escrita só vale do próprio site e em JSON:
 * formulários de outro site (urlencoded, multipart, text/plain) não passam de um "simple request".
 */
function recusaCsrf(requisicao: Request, tamanhoCorpo: number): Response | null {
  const site = requisicao.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") return erro(403, "requisição de outro site recusada");

  const origem = requisicao.headers.get("origin");
  const host = requisicao.headers.get("x-forwarded-host") ?? requisicao.headers.get("host") ?? new URL(requisicao.url).host;
  if (origem !== null && hostDeOrigem(origem) !== host) return erro(403, "origem da requisição recusada");

  const tipo = requisicao.headers.get("content-type");
  const json = tipo !== null && tipo.split(";")[0]?.trim().toLowerCase() === "application/json";
  if (!json && (tipo !== null || tamanhoCorpo > 0)) return erro(415, "envie o corpo como application/json");
  return null;
}

async function repassar(requisicao: Request, { params }: Contexto): Promise<Response> {
  const recusaDeHost = recusaHost(requisicao);
  if (recusaDeHost) return recusaDeHost;

  const apiUrl = process.env.API_URL;
  const chave = process.env.API_STATIC_KEY;
  if (!apiUrl || !chave) return erro(500, "proxy sem API_URL ou API_STATIC_KEY configurada");

  const { path } = await params;
  if (path.some((segmento) => SEGMENTOS_PROIBIDOS.has(segmento))) return erro(400, "caminho inválido");

  const metodoSeguro = requisicao.method === "GET" || requisicao.method === "HEAD";
  const corpo = metodoSeguro ? undefined : await requisicao.arrayBuffer();
  const recusa = metodoSeguro ? null : recusaCsrf(requisicao, corpo?.byteLength ?? 0);
  if (recusa) return recusa;

  const destino =`${apiUrl}/api/${path.map(encodeURIComponent).join("/")}${new URL(requisicao.url).search}`;
  if (path[0]?.toLowerCase() === "auth") {
    const acao = path[1]?.toLowerCase();
    const { googleAtivo, cadastroAtivo } = acessoOpcional();
    if ((acao === "google" && !googleAtivo) || (acao === "bootstrap" && !cadastroAtivo)) {
      return erro(404, "rota não encontrada");
    }
  }

  const cabecalhos = new Headers({ "x-api-key": chave });
  const cookie = requisicao.headers.get("cookie");
  if (cookie) cabecalhos.set("cookie", cookie);
  cabecalhos.set("x-forwarded-proto", new URL(requisicao.url).protocol.slice(0, -1));
  const tipoConteudo = requisicao.headers.get("content-type");
  if (tipoConteudo) cabecalhos.set("content-type", tipoConteudo);
  if (requisicao.method === "POST" && path.length === 2 && path[0] === "auth" && path[1] === "bootstrap") {
    const token = requisicao.headers.get("x-bootstrap-token");
    if (token) cabecalhos.set("x-bootstrap-token", token);
  }

  let resposta: Response;
  try {
    resposta = await fetch(destino, {
      method: requisicao.method,
      headers: cabecalhos,
      body: corpo && corpo.byteLength > 0 ? corpo : undefined,
      cache: "no-store",
    });
  } catch {
    return erro(502, "API indisponível");
  }

  const cabecalhosResposta = new Headers();
  const tipoResposta = resposta.headers.get("content-type");
  if (tipoResposta) cabecalhosResposta.set("content-type", tipoResposta);
  const cacheControl = resposta.headers.get("cache-control");
  if (cacheControl) cabecalhosResposta.set("cache-control", cacheControl);
  for (const cookieResposta of resposta.headers.getSetCookie()) cabecalhosResposta.append("set-cookie", cookieResposta);
  cabecalhosResposta.set("cache-control", "no-store");
  const corpoResposta = resposta.status === 204 ? null : await resposta.arrayBuffer();
  return new Response(corpoResposta, { status: resposta.status, headers: cabecalhosResposta });
}

export { repassar as DELETE, repassar as GET, repassar as PATCH, repassar as POST, repassar as PUT };
