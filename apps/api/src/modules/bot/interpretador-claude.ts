import { Logger } from "@nestjs/common";
import {
  APIConnectionError,
  AuthenticationError,
  BadRequestError,
  InternalServerError,
  NotFoundError,
  PermissionDeniedError,
  RateLimitError,
} from "@anthropic-ai/sdk";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { interpretacaoBotSchema } from "@financeiro/shared";
import type { InterpretacaoBot } from "@financeiro/shared";
import { IaIndisponivelError, InterpreterService } from "./interpreter.service";
import { MAX_TOKENS_INTERPRETACAO, MODELO_CLAUDE, NOME_DA_TOOL } from "./messages";
import { mensagemDoUsuario, promptDoSistema } from "./prompt";
import type { BlocoDeConteudo, ClienteClaude, ContextoInterpretacao } from "./tipos";

const esquemaJson = z.toJSONSchema(interpretacaoBotSchema);

const TOOL: Anthropic.Tool = {
  name: NOME_DA_TOOL,
  description: "Registra um lançamento financeiro (gasto, receita ou transferência) descrito pelo usuário.",
  input_schema: { type: "object", properties: esquemaJson.properties, required: esquemaJson.required ?? [] },
};

/** Claude via tool obrigatória; sem `ANTHROPIC_API_KEY` o cliente é `null` e fica indisponível. */
export class InterpretadorClaude extends InterpreterService {
  private readonly logger = new Logger(InterpretadorClaude.name);

  constructor(private readonly cliente: ClienteClaude | null) {
    super();
  }

  get disponivel(): boolean {
    return this.cliente !== null;
  }

  async interpretar(texto: string, contexto: ContextoInterpretacao): Promise<InterpretacaoBot | null> {
    if (!this.cliente) return null;
    let resposta: { content: readonly BlocoDeConteudo[] };
    try {
      resposta = await this.cliente.messages.create({
        model: MODELO_CLAUDE,
        max_tokens: MAX_TOKENS_INTERPRETACAO,
        system: promptDoSistema(contexto),
        tools: [TOOL],
        tool_choice: { type: "tool", name: NOME_DA_TOOL },
        messages: [{ role: "user", content: mensagemDoUsuario(texto, contexto) }],
      });
    } catch (erro: unknown) {
      // Rede, timeout (APIConnectionTimeoutError estende APIConnectionError), 5xx, limite de uso (429), falta de crédito,
      // chave inválida (401), sem permissão (403) e modelo inexistente (404) são configuração/serviço; outros 4xx seguem como erro.
      const semCredito = erro instanceof BadRequestError && /credit balance/i.test(erro.message);
      const indisponivel =
        erro instanceof APIConnectionError ||
        erro instanceof InternalServerError ||
        erro instanceof RateLimitError ||
        erro instanceof AuthenticationError ||
        erro instanceof PermissionDeniedError ||
        erro instanceof NotFoundError;
      if (!(indisponivel || semCredito)) throw erro;
      this.logger.warn(`Claude não respondeu: ${erro.message}`);
      throw new IaIndisponivelError(erro.message);
    }
    const chamada = resposta.content.find((bloco) => bloco.type === "tool_use" && bloco.name === NOME_DA_TOOL);
    const validada = interpretacaoBotSchema.safeParse(chamada?.input);
    // confianca 0 é o sinal combinado no prompt para "não é um lançamento".
    return validada.success && validada.data.confianca > 0 ? validada.data : null;
  }
}
