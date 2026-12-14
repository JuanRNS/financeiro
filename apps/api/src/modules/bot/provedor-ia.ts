import { InterpretadorClaude } from "./interpretador-claude";
import { InterpretadorGemini } from "./interpretador-gemini";
import { InterpretadorOllama } from "./interpretador-ollama";
import type { InterpreterService } from "./interpreter.service";
import { GEMINI_MODELO_PADRAO, OLLAMA_MODELO_PADRAO, OLLAMA_URL_PADRAO, PROVEDOR_DE_IA_PADRAO, PROVEDORES_DE_IA } from "./messages";
import type { ClienteClaude } from "./tipos";

type Ambiente = Partial<Record<string, string>>;

const ehProvedor = (valor: string): valor is (typeof PROVEDORES_DE_IA)[number] => PROVEDORES_DE_IA.some((p) => p === valor);

/** Escolhe o interpretador por `IA_PROVEDOR`; valor desconhecido derruba a subida com a lista dos aceitos. */
export function criarInterpretador(ambiente: Ambiente, clienteClaude: ClienteClaude | null): InterpreterService {
  const provedor = ambiente.IA_PROVEDOR || PROVEDOR_DE_IA_PADRAO;
  if (!ehProvedor(provedor)) throw new Error(`IA_PROVEDOR inválido: "${provedor}". Use ${PROVEDORES_DE_IA.join(", ")}.`);
  if (provedor === "anthropic") return new InterpretadorClaude(clienteClaude);
  if (provedor === "gemini") return new InterpretadorGemini(ambiente.GEMINI_API_KEY ?? "", ambiente.GEMINI_MODELO || GEMINI_MODELO_PADRAO);
  return new InterpretadorOllama((ambiente.OLLAMA_URL || OLLAMA_URL_PADRAO).replace(/\/+$/, ""), ambiente.OLLAMA_MODELO || OLLAMA_MODELO_PADRAO);
}
