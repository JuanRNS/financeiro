import type { InterpretacaoBot } from "@financeiro/shared";
import { normalizar } from "./rascunho";
import { centavosDoNumero, palavrasDistintivas } from "./travas";

const SO_VALOR = /^(?:r\$\s*)?(\d[\d.,]*)(?:\s*reais)?$/;

const sem = (campos: string[], campo: string): string[] => campos.filter((c) => c !== campo);

function valorDaResposta(texto: string): number | null {
  const token = SO_VALOR.exec(normalizar(texto))?.[1];
  const centavos = token === undefined ? null : centavosDoNumero(token);
  return centavos === null ? null : centavos / 100;
}

function contaDaResposta(texto: string, contas: { nome: string }[]): string | null {
  const alvo = normalizar(texto);
  const casadas = contas.filter((c) => normalizar(c.nome) === alvo || palavrasDistintivas(c.nome).includes(alvo));
  return casadas.length === 1 && casadas[0] ? casadas[0].nome : null;
}

/**
 * Resposta curta a uma pergunta do bot ("1200", "R$ 55,90", "nubank") completa o rascunho sem chamar a IA,
 * que no refino podia repetir o erro já barrado pelas travas. `null`: o texto não é só o campo que falta.
 */
export function completarSemIa(texto: string, rascunho: InterpretacaoBot, contas: { nome: string }[]): InterpretacaoBot | null {
  const faltando = new Set(rascunho.campos_faltando);
  // Sem a quantidade de parcelas, "10" pode ser parcelas ou valor: fica com a IA.
  const faltamParcelas = rascunho.forma === "parcelado" && (rascunho.parcelas === null || faltando.has("parcelas"));
  if (!faltamParcelas && (rascunho.valor_total === null || faltando.has("valor_total"))) {
    const valor = valorDaResposta(texto);
    if (valor !== null) return { ...rascunho, valor_total: valor, campos_faltando: sem(rascunho.campos_faltando, "valor_total") };
  }
  if (rascunho.conta === null || faltando.has("conta")) {
    const conta = contaDaResposta(texto, contas);
    if (conta !== null) return { ...rascunho, conta, campos_faltando: sem(rascunho.campos_faltando, "conta") };
  }
  return null;
}
