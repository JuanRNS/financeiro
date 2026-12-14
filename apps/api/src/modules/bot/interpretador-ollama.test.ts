import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import type { Mock } from "bun:test";
import { Logger } from "@nestjs/common";
import type { InterpretacaoBot } from "@financeiro/shared";
import { InterpretadorOllama, sanitizarSchema } from "./interpretador-ollama";
import type { Buscar } from "./interpretador-ollama";
import { IaIndisponivelError } from "./interpreter.service";

const URL = "http://ollama:11434";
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

function ollamaQueResponde(resposta: () => Promise<Response>): { buscar: Buscar; pedidos: { url: string; corpo: Record<string, unknown> }[] } {
  const pedidos: { url: string; corpo: Record<string, unknown> }[] = [];
  const buscar: Buscar = (url, init) => {
    pedidos.push({ url, corpo: JSON.parse(String(init.body)) as Record<string, unknown> });
    return resposta();
  };
  return { buscar, pedidos };
}

const conteudo = (texto: string): (() => Promise<Response>) => () => Promise.resolve(Response.json({ message: { role: "assistant", content: texto } }));

function chavesDe(valor: unknown): string[] {
  if (Array.isArray(valor)) return valor.flatMap(chavesDe);
  if (typeof valor !== "object" || valor === null) return [];
  return Object.entries(valor).flatMap(([chave, v]) => [chave, ...chavesDe(v)]);
}

test("pedido usa o modelo, sem raciocínio, temperatura 0 e o schema sem pattern/format/$schema", async () => {
  const { buscar, pedidos } = ollamaQueResponde(conteudo(JSON.stringify(VALIDA)));
  expect(await new InterpretadorOllama(URL, "qwen3:8b", buscar).interpretar("mercado 120 no Nubank", CONTEXTO)).toEqual(VALIDA);
  const [pedido] = pedidos;
  expect(pedido?.url).toBe(`${URL}/api/chat`);
  expect(pedido?.corpo).toMatchObject({ model: "qwen3:8b", stream: false, think: false, options: { temperature: 0 } });
  const chaves = chavesDe(pedido?.corpo.format);
  expect(chaves).toContain("properties");
  expect(chaves).not.toContain("pattern");
  expect(chaves).not.toContain("format");
  expect(chaves).not.toContain("$schema");
  const mensagens = pedido?.corpo.messages as { role: string; content: string }[];
  expect(mensagens.map((m) => m.role)).toEqual(["system", "user"]);
  expect(mensagens[0]?.content).toContain("Nubank (cartao)");
  expect(mensagens[1]?.content).toBe("mercado 120 no Nubank");
});

test("o rascunho anterior vai na mensagem do usuário", async () => {
  const { buscar, pedidos } = ollamaQueResponde(conteudo(JSON.stringify(VALIDA)));
  await new InterpretadorOllama(URL, "m", buscar).interpretar("no Nubank", { ...CONTEXTO, rascunhoAnterior: { ...VALIDA, conta: null } });
  const mensagens = pedidos[0]?.corpo.messages as { content: string }[];
  expect(mensagens[1]?.content).toContain('Rascunho anterior: {"tipo":"gasto"');
});

test("HTTP 500 vira IaIndisponivelError e vai ao log", async () => {
  const { buscar } = ollamaQueResponde(() => Promise.resolve(new Response("model not found", { status: 500 })));
  const erro: unknown = await new InterpretadorOllama(URL, "m", buscar).interpretar("x", CONTEXTO).catch((e: unknown) => e);
  expect(erro).toBeInstanceOf(IaIndisponivelError);
  expect(avisos.mock.calls[0]?.[0]).toContain("HTTP 500");
});

test("timeout vira IaIndisponivelError com o motivo", async () => {
  const { buscar } = ollamaQueResponde(() => Promise.reject(new DOMException("The operation timed out.", "TimeoutError")));
  const erro: unknown = await new InterpretadorOllama(URL, "m", buscar).interpretar("x", CONTEXTO).catch((e: unknown) => e);
  expect(erro).toBeInstanceOf(IaIndisponivelError);
  expect(avisos.mock.calls[0]?.[0]).toContain("sem resposta em 90 s");
});

test("erro de rede vira IaIndisponivelError", async () => {
  const { buscar } = ollamaQueResponde(() => Promise.reject(new TypeError("fetch failed")));
  expect(await new InterpretadorOllama(URL, "m", buscar).interpretar("x", CONTEXTO).catch((e: unknown) => e)).toBeInstanceOf(IaIndisponivelError);
});

test("corpo da resposta fora do formato do /api/chat vira IaIndisponivelError", async () => {
  const { buscar } = ollamaQueResponde(() => Promise.resolve(new Response("<html>", { status: 200 })));
  expect(await new InterpretadorOllama(URL, "m", buscar).interpretar("x", CONTEXTO).catch((e: unknown) => e)).toBeInstanceOf(IaIndisponivelError);
});

test("conteúdo que não é JSON vira null (não entendi)", async () => {
  const { buscar } = ollamaQueResponde(conteudo("não sei"));
  expect(await new InterpretadorOllama(URL, "m", buscar).interpretar("x", CONTEXTO)).toBeNull();
  expect(avisos).toHaveBeenCalled();
});

test("JSON fora do schema e confianca 0 viram null", async () => {
  const foraDoSchema = ollamaQueResponde(conteudo(JSON.stringify({ ...VALIDA, data: "18/10/2026" })));
  expect(await new InterpretadorOllama(URL, "m", foraDoSchema.buscar).interpretar("x", CONTEXTO)).toBeNull();
  const naoLancamento = ollamaQueResponde(conteudo(JSON.stringify({ ...VALIDA, confianca: 0 })));
  expect(await new InterpretadorOllama(URL, "m", naoLancamento.buscar).interpretar("quanto gastei?", CONTEXTO)).toBeNull();
});

test("sanitizarSchema remove as chaves em qualquer nível e mantém o resto", () => {
  expect(sanitizarSchema({ $schema: "s", type: "object", properties: { data: { anyOf: [{ type: "string", pattern: "^x$", format: "date" }, { type: "null" }] } } })).toEqual({
    type: "object",
    properties: { data: { anyOf: [{ type: "string" }, { type: "null" }] } },
  });
});
