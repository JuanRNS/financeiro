import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { DELETE, GET, PATCH, POST } from "./route";

const CHAVE = "chave-de-teste";
const fetchOriginal = globalThis.fetch;
const envOriginal = {
  url: process.env.API_URL,
  chave: process.env.API_STATIC_KEY,
  cadastro: process.env.WEB_CADASTRO_INICIAL_ATIVO,
  google: process.env.WEB_LOGIN_GOOGLE_ATIVO,
};

interface Chamada {
  url: string;
  init: RequestInit;
}

let chamadas: Chamada[] = [];

function responderCom(resposta: Response): void {
  globalThis.fetch = mock(async (url: string | URL | Request, init?: RequestInit) => {
    chamadas.push({ url: String(url), init: init ?? {} });
    return resposta.clone();
  }) as unknown as typeof fetch;
}

const contexto = (...path: string[]) => ({ params: Promise.resolve({ path }) });

function restaurar(nome: string, valor: string | undefined): void {
  if (valor === undefined) delete process.env[nome];
  else process.env[nome] = valor;
}

beforeEach(() => {
  chamadas = [];
  process.env.API_URL = "http://api.teste:3001";
  process.env.API_STATIC_KEY = CHAVE;
  delete process.env.WEB_CADASTRO_INICIAL_ATIVO;
  delete process.env.WEB_LOGIN_GOOGLE_ATIVO;
});

afterEach(() => {
  globalThis.fetch = fetchOriginal;
  restaurar("API_URL", envOriginal.url);
  restaurar("API_STATIC_KEY", envOriginal.chave);
  restaurar("WEB_CADASTRO_INICIAL_ATIVO", envOriginal.cadastro);
  restaurar("WEB_LOGIN_GOOGLE_ATIVO", envOriginal.google);
});

test("GET sem chave do navegador chega à API com x-api-key, caminho e query", async () => {
  responderCom(Response.json([{ id: "c1" }]));
  const resposta = await GET(new Request("http://localhost:3000/api/transactions?mes=2026-10&accountId=a1"), contexto("transactions"));

  expect(chamadas).toHaveLength(1);
  const [chamada] = chamadas;
  expect(chamada?.url).toBe("http://api.teste:3001/api/transactions?mes=2026-10&accountId=a1");
  expect(chamada?.init.method).toBe("GET");
  expect(new Headers(chamada?.init.headers).get("x-api-key")).toBe(CHAVE);
  expect(chamada?.init.body).toBeUndefined();
  expect(resposta.status).toBe(200);
  expect(await resposta.json()).toEqual([{ id: "c1" }]);
});

test("proxy repassa o cookie da sessão e devolve Set-Cookie", async () => {
  responderCom(new Response(JSON.stringify({ etapa: "verificacao" }), { headers: { "content-type": "application/json", "set-cookie": "financeiro_sessao=novo; HttpOnly; SameSite=Strict; Path=/api" } }));
  const resposta = await POST(new Request("http://localhost:3100/api/auth/login", { method: "POST", headers: { "content-type": "application/json", cookie: "financeiro_sessao=antigo" }, body: "{}" }), contexto("auth", "login"));
  expect(new Headers(chamadas[0]?.init.headers).get("cookie")).toBe("financeiro_sessao=antigo");
  expect(resposta.headers.get("set-cookie")).toContain("financeiro_sessao=novo");
});

test("POST repassa corpo e content-type; status e corpo de erro voltam ao navegador", async () => {
  responderCom(Response.json({ mensagem: "Altere pelo parcelamento" }, { status: 409 }));
  const corpo = JSON.stringify({ descricao: "Mercado" });
  const resposta = await POST(
    new Request("http://localhost:3000/api/installments/p1/anticipate", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": "forjada" },
      body: corpo,
    }),
    contexto("installments", "p1", "anticipate"),
  );

  const [chamada] = chamadas;
  expect(chamada?.url).toBe("http://api.teste:3001/api/installments/p1/anticipate");
  expect(chamada?.init.method).toBe("POST");
  const cabecalhos = new Headers(chamada?.init.headers);
  expect(cabecalhos.get("x-api-key")).toBe(CHAVE);
  expect(cabecalhos.get("content-type")).toBe("application/json");
  expect(new TextDecoder().decode(chamada?.init.body as ArrayBuffer)).toBe(corpo);
  expect(resposta.status).toBe(409);
  expect(resposta.headers.get("content-type")).toContain("application/json");
  expect(await resposta.json()).toEqual({ mensagem: "Altere pelo parcelamento" });
});

test("só repassa o token de cadastro autorizado no POST inicial da mesma origem", async () => {
  process.env.WEB_CADASTRO_INICIAL_ATIVO = "true";
  responderCom(Response.json({ ok: true }));
  const enviar = (acao: string, origem: string) => POST(
    new Request(`http://localhost:3100/api/auth/${acao}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: origem, "x-bootstrap-token": "convite-de-teste" },
      body: "{}",
    }),
    contexto("auth", acao),
  );

  expect((await enviar("bootstrap", "http://outro.test")).status).toBe(403);
  expect(chamadas).toHaveLength(0);
  await enviar("bootstrap", "http://localhost:3100");
  await enviar("login", "http://localhost:3100");
  expect(new Headers(chamadas[0]?.init.headers).get("x-bootstrap-token")).toBe("convite-de-teste");
  expect(new Headers(chamadas[1]?.init.headers).has("x-bootstrap-token")).toBe(false);
});

test("cadastro e Google ficam indisponíveis no proxy até a habilitação explícita", async () => {
  responderCom(Response.json({ ok: true }));
  const enviar = (...path: string[]) => POST(
    new Request(`http://localhost:3100/api/${path.join("/")}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: "{}",
    }),
    contexto(...path),
  );

  for (const path of [["auth", "bootstrap"], ["auth", "google"], ["AUTH", "Google", "preparar"]]) {
    expect((await enviar(...path)).status).toBe(404);
  }
  expect(chamadas).toHaveLength(0);

  process.env.WEB_LOGIN_GOOGLE_ATIVO = "true";
  expect((await enviar("auth", "google", "preparar")).status).toBe(200);
  expect((await enviar("auth", "bootstrap")).status).toBe(404);
  expect(chamadas).toHaveLength(1);
});

test("PATCH e DELETE preservam o método; 204 volta sem corpo", async () => {
  responderCom(Response.json({ id: "t1" }));
  await PATCH(
    new Request("http://localhost:3100/api/transactions/t1", { method: "PATCH", headers: { "content-type": "application/json" }, body: "{}" }),
    contexto("transactions", "t1"),
  );
  expect(chamadas[0]?.init.method).toBe("PATCH");

  responderCom(new Response(null, { status: 204 }));
  const resposta = await DELETE(new Request("http://localhost:3100/api/categories/c1", { method: "DELETE" }), contexto("categories", "c1"));
  expect(chamadas[1]?.init.method).toBe("DELETE");
  expect(chamadas[1]?.init.body).toBeUndefined();
  expect(resposta.status).toBe(204);
  expect(await resposta.text()).toBe("");
});

test("segmentos . e .. são recusados sem chamar a API", async () => {
  responderCom(Response.json({}));
  const resposta = await GET(new Request("http://localhost:3100/api/x"), contexto("..", "health"));
  expect(resposta.status).toBe(400);
  expect(chamadas).toHaveLength(0);
});

test("sem API_URL ou API_STATIC_KEY o proxy responde 500 com mensagem", async () => {
  responderCom(Response.json({}));
  delete process.env.API_STATIC_KEY;
  const resposta = await GET(new Request("http://localhost:3100/api/accounts"), contexto("accounts"));
  expect(resposta.status).toBe(500);
  expect(((await resposta.json()) as { mensagem: string }).mensagem).toContain("API_STATIC_KEY");
  expect(chamadas).toHaveLength(0);
});

test("API fora do ar vira 502 com mensagem", async () => {
  globalThis.fetch = mock(async () => {
    throw new TypeError("fetch failed");
  }) as unknown as typeof fetch;
  const resposta = await GET(new Request("http://localhost:3100/api/accounts"), contexto("accounts"));
  expect(resposta.status).toBe(502);
  expect(await resposta.json()).toEqual({ mensagem: "API indisponível" });
});

describe("proteção contra DNS rebinding", () => {
  const envHosts = process.env.WEB_HOSTS_PERMITIDOS;
  afterEach(() => {
    if (envHosts === undefined) delete process.env.WEB_HOSTS_PERMITIDOS;
    else process.env.WEB_HOSTS_PERMITIDOS = envHosts;
  });

  test("host permitido passa (compose e next dev)", async () => {
    responderCom(Response.json([]));
    for (const host of ["127.0.0.1:3100", "localhost:3000"]) {
      const resposta = await GET(new Request(`http://${host}/api/accounts`, { headers: { host } }), contexto("accounts"));
      expect(resposta.status).toBe(200);
    }
    expect(chamadas).toHaveLength(2);
  });

  test("GET com host de fora recebe 403 sem chamar a API", async () => {
    responderCom(Response.json([]));
    const resposta = await GET(new Request("http://127.0.0.1:3100/api/accounts", { headers: { host: "evil.example:3100" } }), contexto("accounts"));
    expect(resposta.status).toBe(403);
    expect(((await resposta.json()) as { mensagem: string }).mensagem).toBeString();
    expect(chamadas).toHaveLength(0);
  });

  test("POST com host de fora recebe 403, mesmo com origin igual ao host", async () => {
    responderCom(Response.json({}));
    const resposta = await POST(
      new Request("http://evil.example:3100/api/categories", {
        method: "POST",
        headers: { host: "evil.example:3100", origin: "http://evil.example:3100", "sec-fetch-site": "same-origin", "content-type": "application/json" },
        body: '{"nome":"x","tipo":"gasto"}',
      }),
      contexto("categories"),
    );
    expect(resposta.status).toBe(403);
    expect(chamadas).toHaveLength(0);
  });

  test("x-forwarded-host de fora também é recusado", async () => {
    responderCom(Response.json([]));
    const resposta = await GET(
      new Request("http://localhost:3100/api/accounts", { headers: { host: "localhost:3100", "x-forwarded-host": "evil.example" } }),
      contexto("accounts"),
    );
    expect(resposta.status).toBe(403);
    expect(chamadas).toHaveLength(0);
  });

  test("WEB_HOSTS_PERMITIDOS substitui a lista padrão", async () => {
    responderCom(Response.json([]));
    process.env.WEB_HOSTS_PERMITIDOS = " financeiro.lan:8080 , outro:1 ";
    const ok = await GET(new Request("http://financeiro.lan:8080/api/accounts", { headers: { host: "FINANCEIRO.lan:8080" } }), contexto("accounts"));
    const padrao = await GET(new Request("http://localhost:3100/api/accounts", { headers: { host: "localhost:3100" } }), contexto("accounts"));
    expect(ok.status).toBe(200);
    expect(padrao.status).toBe(403);
  });
});

describe("proteção contra CSRF", () => {
  const categoria = (headers: Record<string, string>, body?: string) =>
    POST(new Request("http://localhost:3100/api/categories", { method: "POST", headers: { host: "localhost:3100", ...headers }, body }), contexto("categories"));

  test("formulário urlencoded de outro site recebe 415 sem chamar a API", async () => {
    responderCom(Response.json({}));
    const resposta = await categoria({ "content-type": "application/x-www-form-urlencoded" }, "nome=x&tipo=gasto");
    expect(resposta.status).toBe(415);
    expect(((await resposta.json()) as { mensagem: string }).mensagem).toContain("application/json");
    expect(chamadas).toHaveLength(0);
  });

  test("text/plain com corpo também recebe 415", async () => {
    responderCom(Response.json({}));
    expect((await categoria({ "content-type": "text/plain" }, '{"nome":"x"}')).status).toBe(415);
    expect(chamadas).toHaveLength(0);
  });

  test("sec-fetch-site diferente de same-origin recebe 403", async () => {
    responderCom(Response.json({}));
    const resposta = await categoria({ "content-type": "application/json", "sec-fetch-site": "cross-site" }, '{"nome":"x","tipo":"gasto"}');
    expect(resposta.status).toBe(403);
    expect(((await resposta.json()) as { mensagem: string }).mensagem).toBeString();
    expect(chamadas).toHaveLength(0);
  });

  test("origin de outro host recebe 403", async () => {
    responderCom(Response.json({}));
    const resposta = await categoria({ "content-type": "application/json", origin: "http://malicioso.test" }, '{"nome":"x","tipo":"gasto"}');
    expect(resposta.status).toBe(403);
    expect(chamadas).toHaveLength(0);
  });

  test("POST JSON do mesmo site passa", async () => {
    responderCom(Response.json({ id: "c1" }, { status: 201 }));
    const resposta = await categoria(
      { "content-type": "application/json; charset=utf-8", "sec-fetch-site": "same-origin", origin: "http://localhost:3100" },
      '{"nome":"x","tipo":"gasto"}',
    );
    expect(resposta.status).toBe(201);
    expect(chamadas).toHaveLength(1);
  });

  test("POST sem corpo e sem content-type do mesmo site passa (cancelar, confirmar)", async () => {
    responderCom(Response.json({ id: "r1" }));
    const resposta = await POST(
      new Request("http://localhost:3100/api/incomes/r1/confirm", { method: "POST", headers: { host: "localhost:3100", "sec-fetch-site": "same-origin" } }),
      contexto("incomes", "r1", "confirm"),
    );
    expect(resposta.status).toBe(200);
    expect(chamadas[0]?.init.body).toBeUndefined();
  });

  test("GET não é afetado por sec-fetch-site nem content-type", async () => {
    responderCom(Response.json([]));
    const resposta = await GET(
      new Request("http://localhost:3100/api/accounts", { headers: { host: "localhost:3100", "sec-fetch-site": "none" } }),
      contexto("accounts"),
    );
    expect(resposta.status).toBe(200);
    expect(chamadas).toHaveLength(1);
  });
});
