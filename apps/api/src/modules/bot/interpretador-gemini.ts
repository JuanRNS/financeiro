import { Logger } from "@nestjs/common";
import { z } from "zod";
import { interpretacaoBotSchema } from "@financeiro/shared";
import type { InterpretacaoBot } from "@financeiro/shared";
import { sanitizarSchema } from "./interpretador-ollama";
import type { Buscar } from "./interpretador-ollama";
import { IaIndisponivelError, InterpreterService } from "./interpreter.service";
import { GEMINI_URL, TIMEOUT_GEMINI_MS } from "./messages";
import { mensagemDoUsuario, promptDoSistema } from "./prompt";
import type { ContextoInterpretacao } from "./tipos";

// O `pattern` gigante da data não é necessário: o Zod valida a saída depois.
const FORMATO = sanitizarSchema(z.toJSONSchema(interpretacaoBotSchema));
const respostaSchema = z.object({
  candidates: z
    .array(z.object({ content: z.object({ parts: z.array(z.object({ text: z.string().optional(), thought: z.boolean().optional() })).optional() }).optional() }))
    .optional(),
});

/** Gemini via REST `generateContent`, com saída JSON restrita pelo schema; a chave vai só no header. */
export class InterpretadorGemini extends InterpreterService {
  private readonly logger = new Logger(InterpretadorGemini.name);

  constructor(
    private readonly chave: string,
    private readonly modelo: string,
    private readonly buscar: Buscar = fetch,
  ) {
    super();
  }

  get disponivel(): boolean {
    return this.chave !== "";
  }

  async interpretar(texto: string, contexto: ContextoInterpretacao): Promise<InterpretacaoBot | null> {
    if (!this.disponivel) return null;
    const conteudo = await this.gerar(texto, contexto);
    if (conteudo === null) {
      this.logger.warn("Gemini respondeu sem texto (bloqueio ou resposta vazia)");
      return null;
    }
    let json: unknown;
    try {
      json = JSON.parse(conteudo);
    } catch {
      this.logger.warn(`Gemini devolveu algo que não é JSON (${conteudo.length} caracteres)`);
      return null;
    }
    const validada = interpretacaoBotSchema.safeParse(json);
    if (!validada.success) {
      this.logger.warn(`saída do Gemini fora do schema: ${validada.error.issues.map((i) => i.path.join(".")).join(", ")}`);
      return null;
    }
    // confianca 0 é o sinal combinado no prompt para "não é um lançamento".
    return validada.data.confianca > 0 ? validada.data : null;
  }

  /** Texto da resposta (sem as partes de raciocínio); rede, timeout, HTTP de erro (auth, cota, 5xx) ou corpo inesperado viram `IaIndisponivelError`. */
  private async gerar(texto: string, contexto: ContextoInterpretacao): Promise<string | null> {
    try {
      const resposta = await this.buscar(`${GEMINI_URL}/${encodeURIComponent(this.modelo)}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": this.chave },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: promptDoSistema(contexto) }] },
          contents: [{ role: "user", parts: [{ text: mensagemDoUsuario(texto, contexto) }] }],
          generationConfig: {
            temperature: 0,
            responseMimeType: "application/json",
            responseJsonSchema: FORMATO,
            thinkingConfig: { thinkingLevel: "minimal" },
          },
        }),
        signal: AbortSignal.timeout(TIMEOUT_GEMINI_MS),
      });
      // A API pode ecoar a chave no corpo do erro ("API key not valid: ..."): ela sai antes de ir ao log.
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status}: ${(await resposta.text()).replaceAll(this.chave, "***").slice(0, 300)}`);
      const partes = respostaSchema.parse(await resposta.json()).candidates?.[0]?.content?.parts ?? [];
      const textos = partes.filter((p) => !p.thought && p.text !== undefined).map((p) => p.text ?? "");
      return textos.length > 0 ? textos.join("") : null;
    } catch (erro: unknown) {
      const motivo =
        erro instanceof Error && erro.name === "TimeoutError" ? `sem resposta em ${TIMEOUT_GEMINI_MS / 1000} s` : erro instanceof Error ? erro.message : String(erro);
      this.logger.warn(`Gemini (${this.modelo}) não respondeu: ${motivo}`);
      throw new IaIndisponivelError(motivo);
    }
  }
}
