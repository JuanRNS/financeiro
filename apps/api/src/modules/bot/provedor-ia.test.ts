import { expect, test } from "bun:test";
import { InterpretadorClaude } from "./interpretador-claude";
import { InterpretadorGemini } from "./interpretador-gemini";
import { InterpretadorOllama } from "./interpretador-ollama";
import { criarInterpretador } from "./provedor-ia";

test("sem IA_PROVEDOR usa o Claude", () => {
  expect(criarInterpretador({}, null)).toBeInstanceOf(InterpretadorClaude);
  expect(criarInterpretador({ IA_PROVEDOR: "" }, null)).toBeInstanceOf(InterpretadorClaude);
});

test("anthropic usa o Claude e ollama usa o Ollama", () => {
  expect(criarInterpretador({ IA_PROVEDOR: "anthropic" }, null)).toBeInstanceOf(InterpretadorClaude);
  const ollama = criarInterpretador({ IA_PROVEDOR: "ollama" }, null);
  expect(ollama).toBeInstanceOf(InterpretadorOllama);
  expect(ollama.disponivel).toBe(true);
});

test("ollama usa OLLAMA_URL (sem barra final) e OLLAMA_MODELO", async () => {
  const pedidos: { url: string; model: unknown }[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = Object.assign(
    (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
      pedidos.push({ url: String(url), model: (JSON.parse(String(init?.body)) as { model: unknown }).model });
      return Promise.resolve(Response.json({ message: { content: "{}" } }));
    },
    { preconnect: original.preconnect },
  );
  try {
    await criarInterpretador({ IA_PROVEDOR: "ollama", OLLAMA_URL: "http://outro:1234/", OLLAMA_MODELO: "llama" }, null).interpretar("x", { contas: [], categorias: [], hoje: "2026-10-18" });
  } finally {
    globalThis.fetch = original;
  }
  expect(pedidos).toEqual([{ url: "http://outro:1234/api/chat", model: "llama" }]);
});

test("IA_PROVEDOR desconhecido falha com mensagem clara", () => {
  expect(() => criarInterpretador({ IA_PROVEDOR: "openai" }, null)).toThrow('IA_PROVEDOR inválido: "openai". Use anthropic, ollama, gemini.');
});

test("gemini usa o Gemini; sem GEMINI_API_KEY fica indisponível", () => {
  const gemini = criarInterpretador({ IA_PROVEDOR: "gemini", GEMINI_API_KEY: "chave" }, null);
  expect(gemini).toBeInstanceOf(InterpretadorGemini);
  expect(gemini.disponivel).toBe(true);
  expect(criarInterpretador({ IA_PROVEDOR: "gemini" }, null).disponivel).toBe(false);
});
