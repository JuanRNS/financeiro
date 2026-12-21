import type { DataISO } from "@financeiro/shared";
import { z } from "zod";
import {
  listaSchema,
  paginaTransacoesSchema,
  pluggyAuthSchema,
  pluggyContaSchema,
  pluggyContratoSchema,
  pluggyFaturaSchema,
  pluggyItemSchema,
} from "./pluggy.tipos";
import type { PluggyConta, PluggyContrato, PluggyFatura, PluggyItem, PluggyTransacao } from "./pluggy.tipos";

const URL_BASE = "https://api.pluggy.ai";
const TIMEOUT_MS = 30_000;
// A chave vale 2h; renova antes para não esbarrar no limite.
const VALIDADE_CHAVE_MS = 110 * 60 * 1000;

// Teto de segurança contra cursor que nunca termina; ~100 mil lançamentos por conta.
const MAX_PAGINAS = 200;

export type Buscar = (url: string, init: RequestInit) => Promise<Response>;

export function clientePluggyConfigurado(): PluggyClient | null {
  const clientId = process.env.PLUGGY_CLIENT_ID?.trim();
  const clientSecret = process.env.PLUGGY_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? new PluggyClient({ clientId, clientSecret }) : null;
}

export class PluggyErro extends Error {
  constructor(
    mensagem: string,
    readonly status?: number,
  ) {
    super(mensagem);
    this.name = "PluggyErro";
  }
}

/** Cliente REST da Pluggy. As mensagens de erro nunca carregam o corpo da resposta, que pode ecoar credenciais ou dados do banco. */
export class PluggyClient {
  private chave: { valor: string; expiraEm: number } | null = null;

  constructor(
    private readonly cred: { clientId: string; clientSecret: string },
    private readonly buscar: Buscar = fetch,
  ) {}

  item(id: string): Promise<PluggyItem> {
    return this.get(`/items/${encodeURIComponent(id)}`, pluggyItemSchema);
  }

  async criarConnectToken(opcoes: { clientUserId: string; oauthRedirectUri?: string }): Promise<string> {
    const rota = "/connect_token";
    const criar = async () => this.requisitar(rota, {
      method: "POST",
      headers: { ...await this.cabecalho(), "content-type": "application/json" },
      // O Meu Pluggy pode autorizar novos bancos usando o mesmo login.
      body: JSON.stringify({ options: { ...opcoes, avoidDuplicates: false } }),
    });
    let resposta = await criar();
    if (resposta.status === 401) {
      this.chave = null;
      resposta = await criar();
    }
    return (await this.ler(rota, resposta, z.object({ accessToken: z.string().min(1) }))).accessToken;
  }

  async itemDoToken(id: string, connectToken: string): Promise<PluggyItem> {
    const rota = `/items/${encodeURIComponent(id)}`;
    const resposta = await this.requisitar(rota, { method: "GET", headers: { "x-api-key": connectToken } });
    return this.ler(rota, resposta, pluggyItemSchema);
  }

  async contas(itemId: string): Promise<PluggyConta[]> {
    return (await this.get(`/accounts?itemId=${encodeURIComponent(itemId)}`, listaSchema(pluggyContaSchema))).results;
  }

  async itemDaConta(accountId: string): Promise<string> {
    return (await this.get(`/accounts/${encodeURIComponent(accountId)}`, z.object({ itemId: z.string().min(1) }))).itemId.toLowerCase();
  }

  faturas(accountId: string): Promise<PluggyFatura[]> {
    return this.listarPaginas("/bills", { accountId }, pluggyFaturaSchema);
  }

  contratos(itemId: string): Promise<PluggyContrato[]> {
    return this.listarPaginas("/loans", { itemId }, pluggyContratoSchema);
  }

  private async listarPaginas<S extends z.ZodType>(rota: string, filtros: Record<string, string>, schema: S): Promise<z.infer<S>[]> {
    const todas: z.infer<S>[] = [];
    const lista = listaSchema(schema).extend({ totalPages: z.number().int().nonnegative().optional() });
    for (let page = 1; page <= MAX_PAGINAS; page++) {
      const query = new URLSearchParams({ ...filtros, page: String(page) });
      const resposta = await this.get(`${rota}?${query}`, lista);
      todas.push(...resposta.results);
      if (page >= (resposta.totalPages ?? 1)) return todas;
    }
    throw new PluggyErro(`Pluggy ${rota}: páginas demais`);
  }

  async transacoes(accountId: string, de: DataISO): Promise<PluggyTransacao[]> {
    const todas: PluggyTransacao[] = [];
    const vistas = new Set<string>();
    let consulta: string | null = `?${new URLSearchParams({ accountId, dateFrom: de })}`;
    while (consulta !== null) {
      if (vistas.has(consulta) || vistas.size >= MAX_PAGINAS) throw new PluggyErro("Pluggy /v2/transactions: paginação não termina (cursor repetido ou páginas demais)");
      vistas.add(consulta);
      const pagina: z.infer<typeof paginaTransacoesSchema> = await this.get(`/v2/transactions${consulta}`, paginaTransacoesSchema);
      todas.push(...pagina.results);
      consulta = pagina.next;
    }
    return todas;
  }

  private async get<S extends z.ZodType>(caminho: string, schema: S): Promise<z.infer<S>> {
    let resposta = await this.requisitar(caminho, { method: "GET", headers: await this.cabecalho() });
    if (resposta.status === 401) {
      this.chave = null;
      resposta = await this.requisitar(caminho, { method: "GET", headers: await this.cabecalho() });
    }
    return this.ler(caminho, resposta, schema);
  }

  private async cabecalho(): Promise<Record<string, string>> {
    if (!this.chave || Date.now() >= this.chave.expiraEm) {
      const resposta = await this.requisitar("/auth", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(this.cred),
      });
      const { apiKey } = await this.ler("/auth", resposta, pluggyAuthSchema);
      this.chave = { valor: apiKey, expiraEm: Date.now() + VALIDADE_CHAVE_MS };
    }
    return { "x-api-key": this.chave.valor };
  }

  private async requisitar(caminho: string, init: RequestInit): Promise<Response> {
    const rota = caminho.split("?")[0] ?? caminho;
    try {
      return await this.buscar(`${URL_BASE}${caminho}`, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (erro: unknown) {
      const motivo = erro instanceof Error && erro.name === "TimeoutError" ? `sem resposta em ${TIMEOUT_MS / 1000} s` : "falha de rede";
      throw new PluggyErro(`Pluggy ${rota}: ${motivo}`);
    }
  }

  private async ler<S extends z.ZodType>(caminho: string, resposta: Response, schema: S): Promise<z.infer<S>> {
    const rota = caminho.split("?")[0] ?? caminho;
    if (!resposta.ok) throw new PluggyErro(`Pluggy ${rota}: HTTP ${resposta.status}`, resposta.status);
    const validada = schema.safeParse(await resposta.json().catch(() => null));
    if (!validada.success) {
      throw new PluggyErro(`Pluggy ${rota}: resposta fora do schema (${validada.error.issues.map((i) => i.path.join(".")).join(", ")})`);
    }
    return validada.data;
  }
}
