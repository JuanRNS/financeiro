const ERRO = "valor inválido";
// "1.234" sem vírgula é ambíguo (milhar ou decimal): só vale com 2+ grupos de milhar ou com vírgula.
const MILHAR_BR = /^\d{1,3}(\.\d{3}){2,}(,\d{1,2})?$|^\d{1,3}\.\d{3},\d{1,2}$/;
const DECIMAL_BR = /^\d+(,\d{1,2})?$/;
const DECIMAL_PONTO = /^\d+\.\d{1,2}$/;
const FORMATADOR = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function textoParaCentavos(texto: string): number {
  const limpo = texto.replace(/R\$|\s/g, "");
  let normalizado: string;
  if (MILHAR_BR.test(limpo)) normalizado = limpo.replace(/\./g, "").replace(",", ".");
  else if (DECIMAL_BR.test(limpo)) normalizado = limpo.replace(",", ".");
  else if (DECIMAL_PONTO.test(limpo)) normalizado = limpo;
  else throw new Error(ERRO);
  const [inteiro = "", decimais = ""] = normalizado.split(".");
  return Number(inteiro) * 100 + Number(decimais.padEnd(2, "0"));
}

/** Converte reais (número ou texto pt-BR) em centavos inteiros. */
export function reaisParaCentavos(valor: number | string): number {
  const centavos = typeof valor === "number" ? Math.round(valor * 100) : textoParaCentavos(valor);
  if (!Number.isSafeInteger(centavos) || centavos <= 0) throw new Error(ERRO);
  return centavos;
}

/** Formata centavos como "R$ 1.234,56" (espaço comum, sem NBSP do Intl). */
export function formatarCentavos(centavos: number): string {
  return FORMATADOR.format(centavos / 100).replace(/\u00A0/g, " ");
}
