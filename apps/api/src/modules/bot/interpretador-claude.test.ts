import { expect, spyOn, test } from "bun:test";
import { Logger } from "@nestjs/common";
import {
  APIConnectionError,
  APIConnectionTimeoutError,
  AuthenticationError,
  BadRequestError,
  InternalServerError,
  NotFoundError,
  PermissionDeniedError,
  RateLimitError,
} from "@anthropic-ai/sdk";
import type Anthropic from "@anthropic-ai/sdk";
import type { InterpretacaoBot } from "@financeiro/shared";
import { InterpretadorClaude } from "./interpretador-claude";
import { IaIndisponivelError } from "./interpreter.service";
import { MODELO_CLAUDE, NOME_DA_TOOL } from "./messages";
import type { BlocoDeConteudo, ClienteClaude } from "./tipos";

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

function clienteQueResponde(content: BlocoDeConteudo[]): { cliente: ClienteClaude; params: Anthropic.MessageCreateParamsNonStreaming[] } {
  const params: Anthropic.MessageCreateParamsNonStreaming[] = [];
  const cliente: ClienteClaude = {
    messages: {
      create: (p) => {
        params.push(p);
        return Promise.resolve({ content });
      },
    },
  };
  return { cliente, params };
}

test("saída válida da tool é devolvida e o pedido força a tool com o modelo configurado", async () => {
  const { cliente, params } = clienteQueResponde([{ type: "tool_use", name: NOME_DA_TOOL, input: VALIDA }]);
  const interpretador = new InterpretadorClaude(cliente);
  expect(await interpretador.interpretar("mercado 120 no Nubank", CONTEXTO)).toEqual(VALIDA);
  const [pedido] = params;
  expect(pedido?.model).toBe(MODELO_CLAUDE);
  expect(pedido?.tool_choice).toEqual({ type: "tool", name: NOME_DA_TOOL });
  expect(pedido?.tools?.[0]).toMatchObject({ name: NOME_DA_TOOL, input_schema: { type: "object" } });
});

test("saída fora do schema vira null", async () => {
  const { cliente } = clienteQueResponde([{ type: "tool_use", name: NOME_DA_TOOL, input: { ...VALIDA, confianca: 3 } }]);
  expect(await new InterpretadorClaude(cliente).interpretar("x", CONTEXTO)).toBeNull();
});

test("confianca 0 sinaliza que a mensagem não é um lançamento", async () => {
  const { cliente } = clienteQueResponde([{ type: "tool_use", name: NOME_DA_TOOL, input: { ...VALIDA, confianca: 0 } }]);
  expect(await new InterpretadorClaude(cliente).interpretar("quanto gastei?", CONTEXTO)).toBeNull();
});

test("resposta sem tool_use vira null", async () => {
  const { cliente } = clienteQueResponde([{ type: "text" }]);
  expect(await new InterpretadorClaude(cliente).interpretar("x", CONTEXTO)).toBeNull();
});

test("o rascunho anterior vai junto na mensagem", async () => {
  const { cliente, params } = clienteQueResponde([{ type: "tool_use", name: NOME_DA_TOOL, input: VALIDA }]);
  await new InterpretadorClaude(cliente).interpretar("no Nubank", { ...CONTEXTO, rascunhoAnterior: { ...VALIDA, conta: null } });
  expect(params[0]?.messages[0]?.content).toContain('Rascunho anterior: {"tipo":"gasto"');
});

test("sem cliente o interpretador fica indisponível", () => {
  expect(new InterpretadorClaude(null).disponivel).toBe(false);
});

function clienteQueFalha(erro: Error): ClienteClaude {
  return { messages: { create: () => Promise.reject(erro) } };
}

test("rede, timeout, 5xx, 429 e falta de crédito do Claude viram IaIndisponivelError; outro 4xx segue como erro", async () => {
  const aviso = spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
  const semCredito = new BadRequestError(400, undefined, "Your credit balance is too low to access the Anthropic API.", new Headers());
  for (const erro of [new APIConnectionError({ message: "Connection error." }), new APIConnectionTimeoutError(), new InternalServerError(529, undefined, "overloaded", new Headers()), new RateLimitError(429, undefined, "rate limit", new Headers()), semCredito]) {
    expect(await new InterpretadorClaude(clienteQueFalha(erro)).interpretar("x", CONTEXTO).catch((e: unknown) => e)).toBeInstanceOf(IaIndisponivelError);
  }
  const outro = new BadRequestError(400, undefined, "max_tokens: field required", new Headers());
  expect(await new InterpretadorClaude(clienteQueFalha(outro)).interpretar("x", CONTEXTO).catch((e: unknown) => e)).toBe(outro);
  aviso.mockRestore();
});

test("chave inválida (401), sem permissão (403) e modelo inexistente (404) viram IaIndisponivelError", async () => {
  const aviso = spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
  for (const erro of [
    new AuthenticationError(401, undefined, "invalid x-api-key", new Headers()),
    new PermissionDeniedError(403, undefined, "permission denied", new Headers()),
    new NotFoundError(404, undefined, "model: claude-x", new Headers()),
  ]) {
    expect(await new InterpretadorClaude(clienteQueFalha(erro)).interpretar("x", CONTEXTO).catch((e: unknown) => e)).toBeInstanceOf(IaIndisponivelError);
  }
  aviso.mockRestore();
});
