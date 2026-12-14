import type { InterpretacaoBot } from "@financeiro/shared";
import type { ContextoInterpretacao } from "./tipos";

/** Contrato do interpretador usado pelo handler; o `BotModule` escolhe a implementação por `IA_PROVEDOR`. */
export abstract class InterpreterService {
  abstract readonly disponivel: boolean;

  /** Lançamento extraído do texto; `null` quando a saída não é um lançamento válido. Lança `IaIndisponivelError` quando a IA não responde. */
  abstract interpretar(texto: string, contexto: ContextoInterpretacao): Promise<InterpretacaoBot | null>;
}

/** A IA não respondeu (fora do ar, timeout, erro HTTP): diferente de "não entendi". */
export class IaIndisponivelError extends Error {
  override readonly name = "IaIndisponivelError";
}
