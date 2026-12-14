import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import type { Mock } from "bun:test";
import { Logger } from "@nestjs/common";
import type { InterpretacaoBot } from "@financeiro/shared";
import { InterpretadorGemini } from "./interpretador-gemini";
import type { Buscar } from "./interpretador-ollama";
import { IaIndisponivelError } from "./interpreter.service";

const CHAVE = "AQ.chave-de-teste";
const CONTEXTO = { contas: ["Nubank (cartao)"], categorias: ["Alimentação (gasto)"], hoje: "2026-10-18" };

const VALIDA: InterpretacaoBot = {
  tipo: "gasto",
  valor_total: 120,
  descricao: "Mercado",
  categoria: "Alimentação",
  conta: "Nubank",
  forma: "a_vista",
  parcelas: null,
  recorrente: false,
  grupo: null,
  data: "2026-10-18",
  confianca: 0.9,
  campos_faltando: [],
};

let avisos: Mock<(mensagem: string) => void>;
beforeEach(() => {
  avisos = spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
});
afterEach(() => avisos.mockRestore());

type Pedido = { url: string; headers: Record<string, string>; corpo: Record<string, unknown> };

function geminiQueResponde(resposta: () => Promise<Response>): { buscar: Buscar; pedidos: Pedido[] } {
  const pedidos: Pedido[] = [];
  const buscar: Buscar = (url, init) => {
    pedidos.push({ url, headers: init.headers as Record<string, string>, corpo: JSON.parse(String(init.body)) as Record<string, unknown> });
    return resposta();
  };
  return { buscar, pedidos };
}

const comTexto = (...partes: { text: string; thought?: boolean }[]): (() => Promise<Response>) => () =>
  Promise.resolve(Response.json({ candidates: [{ content: { role: "model", parts: partes } }] }));
const comErro = (status: number, corpo: string): (() => Promise<Response>) => () => Promise.resolve(new Response(corpo, { status }));

const interpretar = (buscar: Buscar, texto = "x"): Promise<unknown> =>
  new InterpretadorGemini(CHAVE, "gemini-teste", buscar).interpretar(texto, CONTEXTO).catch((e: unknown) => e);

function chavesDe(valor: unknown): string[] {
  if (Array.isArray(valor)) return valor.flatMap(chavesDe);
  if (typeof valor !== "object" || valor === null) return [];
  return Object.entries(valor).flatMap(([chave, v]) => [chave, ...chavesDe(v)]);
}

test("pedido: endpoint do modelo, chave só no header, JSON com schema, temperatura 0 e instrução de sistema", async () => {
  const { buscar, pedidos } = geminiQueResponde(comTexto({ text: JSON.stringify(VALIDA) }));
  expect(await interpretar(buscar, "mercado 120 no Nubank")).toEqual(VALIDA);
  const [pedido] = pedidos;
  expect(pedido?.url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-teste:generateContent");
  expect(pedido?.url).not.toContain(CHAVE);
  expect(pedido?.headers["x-goog-api-key"]).toBe(CHAVE);
  expect(pedido?.corpo.generationConfig).toMatchObject({ temperature: 0, responseMimeType: "application/json", responseJsonSchema: { type: "object" } });
  const chaves = chavesDe((pedido?.corpo.generationConfig as { responseJsonSchema: unknown }).responseJsonSchema);
  expect(chaves).not.toContain("pattern");
  expect(chaves).not.toContain("$schema");
  expect(pedido?.corpo.systemInstruction).toMatchObject({ parts: [{ text: expect.stringContaining("Nubank (cartao)") }] });
  expect(pedido?.corpo.contents).toEqual([{ role: "user", parts: [{ text: "mercado 120 no Nubank" }] }]);
});

test("partes de raciocínio são ignoradas", async () => {
  const { buscar } = geminiQueResponde(comTexto({ text: "pensando...", thought: true }, { text: JSON.stringify(VALIDA) }));
  expect(await interpretar(buscar)).toEqual(VALIDA);
});

test("500, 429, 403, 401 e chave inválida (400) viram IaIndisponivelError; nem o log nem o erro levam a chave", async () => {
  for (const [status, corpo] of [
    [500, '{"error":{"status":"INTERNAL"}}'],
    [429, '{"error":{"status":"RESOURCE_EXHAUSTED"}}'],
    [403, '{"error":{"status":"PERMISSION_DENIED"}}'],
    [401, '{"error":{"status":"UNAUTHENTICATED"}}'],
    [400, `{"error":{"message":"API key not valid: ${CHAVE}","status":"INVALID_ARGUMENT"}}`],
  ] as const) {
    const { buscar } = geminiQueResponde(comErro(status, corpo));
    const erro = await interpretar(buscar);
    expect(erro).toBeInstanceOf(IaIndisponivelError);
    expect(String(erro)).not.toContain(CHAVE);
  }
  expect(avisos.mock.calls.map((c) => c[0]).join("\n")).toContain("RESOURCE_EXHAUSTED");
  expect(avisos.mock.calls.map((c) => c[0]).join("\n")).not.toContain(CHAVE);
});

test("timeout e erro de rede viram IaIndisponivelError", async () => {
  const timeout = geminiQueResponde(() => Promise.reject(new DOMException("The operation timed out.", "TimeoutError")));
  expect(await interpretar(timeout.buscar)).toBeInstanceOf(IaIndisponivelError);
  expect(avisos.mock.calls[0]?.[0]).toContain("sem resposta em 30 s");
  const rede = geminiQueResponde(() => Promise.reject(new TypeError("fetch failed")));
  expect(await interpretar(rede.buscar)).toBeInstanceOf(IaIndisponivelError);
});

test("JSON inválido, fora do schema, confianca 0 ou resposta sem texto viram null", async () => {
  for (const resposta of [
    comTexto({ text: "não sei" }),
    comTexto({ text: JSON.stringify({ ...VALIDA, data: "18/10/2026" }) }),
    comTexto({ text: JSON.stringify({ ...VALIDA, confianca: 0 }) }),
    () => Promise.resolve(Response.json({ promptFeedback: { blockReason: "SAFETY" } })),
  ]) {
    expect(await interpretar(geminiQueResponde(resposta).buscar)).toBeNull();
  }
});

test("sem chave fica indisponível e não chama a API", async () => {
  const { buscar, pedidos } = geminiQueResponde(comTexto({ text: JSON.stringify(VALIDA) }));
  const semChave = new InterpretadorGemini("", "gemini-teste", buscar);
  expect(semChave.disponivel).toBe(false);
  expect(await semChave.interpretar("x", CONTEXTO)).toBeNull();
  expect(pedidos).toHaveLength(0);
});
