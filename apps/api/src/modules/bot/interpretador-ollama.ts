import { Logger } from "@nestjs/common";
import { z } from "zod";
import { interpretacaoBotSchema } from "@financeiro/shared";
import type { InterpretacaoBot } from "@financeiro/shared";
import { IaIndisponivelError, InterpreterService } from "./interpreter.service";
import { TIMEOUT_OLLAMA_MS } from "./messages";
import { mensagemDoUsuario, promptDoSistema } from "./prompt";
import type { ContextoInterpretacao } from "./tipos";

/** Parte do `fetch` usada aqui; os testes injetam um dublê. */
export type Buscar = (url: string, init: RequestInit) => Promise<Response>;

// A gramática do Ollama não aceita o `pattern` gigante da data (HTTP 400 "failed to parse grammar"): o Zod valida o resultado depois.
const CHAVES_SEM_SUPORTE = new Set(["pattern", "format", "$schema"]);

/** Remove, em qualquer nível, as chaves que a gramática do Ollama recusa (o schema não tem campos com esses nomes). */
export function sanitizarSchema(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(sanitizarSchema);
  if (typeof valor !== "object" || valor === null) return valor;
  return Object.fromEntries(Object.entries(valor).filter(([chave]) => !CHAVES_SEM_SUPORTE.has(chave)).map(([chave, v]) => [chave, sanitizarSchema(v)]));
}

const esquemaJson = z.toJSONSchema(interpretacaoBotSchema);
// Com a gramática, o modelo nunca emite campo opcional (parcelas_pagas sumia): todos viram obrigatórios; 0 pagas equivale a omitir.
const FORMATO = sanitizarSchema({ ...esquemaJson, required: Object.keys(esquemaJson.properties ?? {}) });
const respostaDoChatSchema = z.object({ message: z.object({ content: z.string() }) });

/** Modelo local no Ollama (`/api/chat` com saída JSON restrita pelo schema). */
export class InterpretadorOllama extends InterpreterService {
  readonly disponivel = true;
  private readonly logger = new Logger(InterpretadorOllama.name);

  constructor(
    private readonly url: string,
    private readonly modelo: string,
    private readonly buscar: Buscar = fetch,
  ) {
    super();
  }

  async interpretar(texto: string, contexto: ContextoInterpretacao): Promise<InterpretacaoBot | null> {
    const conteudo = await this.conversar(texto, contexto);
    let json: unknown;
    try {
      json = JSON.parse(conteudo);
    } catch {
      this.logger.warn(`Ollama devolveu algo que não é JSON (${conteudo.length} caracteres)`);
      return null;
    }
    const validada = interpretacaoBotSchema.safeParse(json);
    if (!validada.success) {
      this.logger.warn(`saída do Ollama fora do schema: ${validada.error.issues.map((i) => i.path.join(".")).join(", ")}`);
      return null;
    }
    // confianca 0 é o sinal combinado no prompt para "não é um lançamento".
    return validada.data.confianca > 0 ? validada.data : null;
  }

  /** Conteúdo da resposta do modelo; falha de rede, timeout, HTTP de erro ou corpo inesperado viram `IaIndisponivelError`. */
  private async conversar(texto: string, contexto: ContextoInterpretacao): Promise<string> {
    try {
      const resposta = await this.buscar(`${this.url}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: this.modelo,
          stream: false,
          think: false,
          format: FORMATO,
          options: { temperature: 0 },
          messages: [
            { role: "system", content: promptDoSistema(contexto) },
            { role: "user", content: mensagemDoUsuario(texto, contexto) },
          ],
        }),
        signal: AbortSignal.timeout(TIMEOUT_OLLAMA_MS),
      });
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status}: ${(await resposta.text()).slice(0, 200)}`);
      return respostaDoChatSchema.parse(await resposta.json()).message.content;
    } catch (erro: unknown) {
      const motivo =
        erro instanceof Error && erro.name === "TimeoutError" ? `sem resposta em ${TIMEOUT_OLLAMA_MS / 1000} s` : erro instanceof Error ? erro.message : String(erro);
      this.logger.warn(`Ollama em ${this.url} não respondeu: ${motivo}`);
      throw new IaIndisponivelError(motivo);
    }
  }
}
