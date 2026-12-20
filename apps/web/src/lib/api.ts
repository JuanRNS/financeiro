// Cliente do navegador: fala só com o proxy `/api/*` do próprio Next, que injeta a chave.
export class ErroApi extends Error {
  constructor(
    mensagem: string,
    readonly status: number,
  ) {
    super(mensagem);
    this.name = "ErroApi";
  }
}

type Metodo = "GET" | "POST" | "PATCH" | "DELETE";

function mensagemDoCorpo(corpo: unknown, status: number): string {
  if (typeof corpo === "object" && corpo !== null && "mensagem" in corpo && typeof corpo.mensagem === "string") {
    return corpo.mensagem;
  }
  return `erro inesperado (HTTP ${status})`;
}

async function requisitar(metodo: Metodo, caminho: string, corpo?: unknown, adicionais?: Record<string, string>): Promise<Response> {
  let resposta: Response;
  try {
    resposta = await fetch(`/api/${caminho}`, {
      method: metodo,
      headers: corpo === undefined ? adicionais : { "content-type": "application/json", ...adicionais },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      cache: "no-store",
    });
  } catch {
    throw new ErroApi("sem conexão com o servidor", 0);
  }
  if (!resposta.ok) {
    const dados: unknown = await resposta.json().catch(() => null);
    throw new ErroApi(mensagemDoCorpo(dados, resposta.status), resposta.status);
  }
  return resposta;
}

// O formato de cada resposta é o contrato da API (lib/tipos.ts); não há validação em tempo de execução.
async function json<T>(metodo: Metodo, caminho: string, corpo?: unknown): Promise<T> {
  return (await (await requisitar(metodo, caminho, corpo)).json()) as T;
}

export const api = {
  obter: <T>(caminho: string) => json<T>("GET", caminho),
  criar: <T>(caminho: string, corpo?: unknown) => json<T>("POST", caminho, corpo),
  atualizar: <T>(caminho: string, corpo: unknown) => json<T>("PATCH", caminho, corpo),
  cancelar: <T>(caminho: string) => json<T>("DELETE", caminho),
  excluir: async (caminho: string): Promise<void> => {
    await requisitar("DELETE", caminho);
  },
  cadastrarPrimeiraConta: async (conta: { nome: string; email: string; senha: string }, token: string): Promise<void> => {
    await requisitar("POST", "auth/bootstrap", conta, { "x-bootstrap-token": token });
  },
};

export function mensagemDeErro(erro: unknown): string {
  return erro instanceof Error ? erro.message : "erro inesperado";
}
