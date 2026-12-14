import { z } from "zod";
import pt from "zod/v4/locales/pt.js";

// Mensagens genéricas do Zod em português. Só importa o locale pt, que é europeu ("Demasiado pequeno"):
// os limites numéricos dos formulários ganham frase em pt-BR aqui. Mensagens próprias dos schemas têm precedência.
const portugues = pt().localeError;

z.config({
  localeError: (problema) => {
    if (problema.code === "too_small" && problema.origin === "number") {
      return problema.inclusive === false ? `deve ser maior que ${problema.minimum}` : `deve ser no mínimo ${problema.minimum}`;
    }
    if (problema.code === "too_big" && problema.origin === "number") {
      return problema.inclusive === false ? `deve ser menor que ${problema.maximum}` : `deve ser no máximo ${problema.maximum}`;
    }
    if (problema.code === "invalid_type" && (problema.expected === "number" || problema.expected === "int")) return "informe um número inteiro";
    return portugues(problema);
  },
});
