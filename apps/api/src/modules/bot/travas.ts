import { reaisParaCentavos } from "@financeiro/shared";
import type { InterpretacaoBot } from "@financeiro/shared";
import { normalizar } from "./rascunho";

/** Palavras que não identificam uma conta sozinhas ("Conta Corrente" é reconhecida por "corrente"). */
const PALAVRAS_GENERICAS = new Set(["conta", "cartao", "de", "do", "da", "dos", "das"]);
const NUMERO = /\d[\d.,]*/g;
/** "parcela 6 de 10 de 200", "parcela 6/10 de 200", "parcela 6 de 10, 200 cada": V é a parcela; só o total V × N vale. */
const PARCELA_X_DE_N_DE_V =
  /parcela\s*\d+\s*(?:de|\/)\s*(\d+)(?:\s*de\s*(?:r\$\s*)?(\d[\d.,]*)|[\s,]*(?:r\$\s*)?(\d[\d.,]*)\s*cada)/g;
/** "10x de 300", "10 vezes de 300", "10 parcelas de 300": vale N × V; o V sozinho, não. */
const N_VEZES_DE_V = /(\d+)\s*(?:x|vezes|parcelas?)\s*de\s*(?:r\$\s*)?(\d[\d.,]*)/g;
const SO_MILHAR = /^\d{1,3}(\.\d{3})+$/;
/** Contagens de parcelas: "10x", "10 vezes", "10 parcelas", "parcela 6 de 10", "parcela 6/10". */
const PARCELAMENTO = [/\d+\s*(?:x|vezes|parcelas?)(?![a-z])/g, /parcela\s*\d+\s*(?:de|\/)\s*\d+/g];
/** "já paguei 5" só é contagem num parcelamento; sem ele, "já paguei 500 de luz" é valor. */
const JA_PAGUEI_K = /ja\s+paguei\s*\d+/g;
/**
 * Só o que nunca é valor: contagens de parcelas, datas ("17/10", "17/10/2026") e horas ("18:30", "18h", "9h30").
 * O resto passa: o resumo é a rede.
 */
const NAO_SAO_VALOR = [
  ...PARCELAMENTO,
  /(?<![\d.,])\d{1,2}\/\d{1,2}(?:\/\d{2,4})?/g,
  /(?<![\d.,])\d{1,2}:\d{2}/g,
  /(?<![\d.,])\d{1,2}h(?:\d{2})?(?![a-z])/g,
];

const palavras = (texto: string): Set<string> => new Set(normalizar(texto).split(/[^a-z0-9]+/).filter(Boolean));
/** " conta corrente " — para casar nomes por palavras inteiras ("internet" não cita "Inter"). */
const emPalavras = (texto: string): string => ` ${normalizar(texto).split(/[^a-z0-9]+/).filter(Boolean).join(" ")} `;

/** Centavos de um número escrito; "1.200" vale como milhar, que o `reaisParaCentavos` recusa por ambiguidade. */
export function centavosDoNumero(token: string | number): number | null {
  try {
    return reaisParaCentavos(typeof token === "string" && SO_MILHAR.test(token) ? token.replace(/\./g, "") : token);
  } catch {
    return null;
  }
}

const centavosDoToken = (token: string | undefined): number | null => centavosDoNumero((token ?? "").replace(/[.,]+$/, ""));

/** Valores em centavos que o texto cita, mais os totais óbvios: "parcela X de N de V" → só V × N; "Nx de V" → N × V. */
function valoresDoTexto(texto: string): Set<number> {
  const normalizado = normalizar(texto);
  const valores = new Set<number>();
  for (const [, n, deV, vCada] of normalizado.matchAll(PARCELA_X_DE_N_DE_V)) {
    const parcela = centavosDoToken(deV ?? vCada);
    if (parcela !== null) valores.add(parcela * Number(n));
  }
  if (valores.size > 0) return valores;
  for (const [, n, v] of normalizado.matchAll(N_VEZES_DE_V)) {
    const parcela = centavosDoToken(v);
    if (parcela !== null) valores.add(parcela * Number(n));
  }
  const parcelado = PARCELAMENTO.some((padrao) => normalizado.search(padrao) >= 0);
  const avulsos = [N_VEZES_DE_V, ...NAO_SAO_VALOR, ...(parcelado ? [JA_PAGUEI_K] : [])].reduce((t, padrao) => t.replace(padrao, " "), normalizado);
  for (const [bruto] of avulsos.matchAll(NUMERO)) {
    const c = centavosDoToken(bruto);
    if (c !== null) valores.add(c);
  }
  return valores;
}

/** Palavras que identificam a conta sozinhas: "Conta Corrente" → ["corrente"]. */
export const palavrasDistintivas = (conta: string): string[] => [...palavras(conta)].filter((p) => !PALAVRAS_GENERICAS.has(p) && p.length >= 3);

/**
 * Conta citada pelo nome inteiro ou por uma palavra distintiva (sempre palavras inteiras) que nenhuma outra conta
 * ativa tem e que não é a descrição nem a categoria ("mercado 120" não cita a conta "Mercado Pago").
 * Pelo nome inteiro, só passa se nenhuma outra conta citada fica de fora dele: "nubank maria" cita "Nubank Maria", não "Nubank".
 */
function contaCitada(texto: string, r: InterpretacaoBot & { conta: string }, contas: { nome: string }[]): boolean {
  const outras = contas.filter((c) => normalizar(c.nome) !== normalizar(r.conta));
  const doTextoEmPalavras = emPalavras(texto);
  const nome = emPalavras(r.conta);
  if (doTextoEmPalavras.includes(nome)) return !outras.some((c) => doTextoEmPalavras.includes(emPalavras(c.nome)) && !nome.includes(emPalavras(c.nome)));
  const doTexto = palavras(texto);
  const doLancamento = new Set([...palavras(r.descricao), ...palavras(r.categoria ?? "")]);
  return palavrasDistintivas(r.conta).some(
    (p) => doTexto.has(p) && !doLancamento.has(p) && !outras.some((c) => palavrasDistintivas(c.nome).includes(p)),
  );
}

const faltando = (campos: string[], campo: string): string[] => (campos.includes(campo) ? campos : [...campos, campo]);

/** Rascunho em refino: a interpretação gravada e o texto de onde ela veio. */
export interface RascunhoAnterior {
  interpretacao: InterpretacaoBot;
  texto: string;
}

/**
 * Travas determinísticas sobre a saída da IA, para qualquer provedor: conta não citada no texto e valor que o texto
 * não contém viram campos faltando (o bot pergunta). Num refino, o campo igual ao do rascunho anterior é checado
 * contra o texto anterior + o novo: "categoria lazer" mantém a conta citada antes, mas nada é herdado sem citação.
 */
export function aplicarTravas(texto: string, r: InterpretacaoBot, contas: { nome: string }[], anterior?: RascunhoAnterior): InterpretacaoBot {
  let resultado = r;
  const { conta, valor_total: valor } = r;
  const textoDe = (igualAoAnterior: boolean): string => (anterior && igualAoAnterior ? `${anterior.texto} ${texto}` : texto);
  if (conta !== null && !contaCitada(textoDe(conta === anterior?.interpretacao.conta), { ...r, conta }, contas)) {
    resultado = { ...resultado, conta: null, campos_faltando: faltando(resultado.campos_faltando, "conta") };
  }
  if (valor !== null) {
    const emCentavos = centavosDoNumero(valor);
    if (emCentavos === null || !valoresDoTexto(textoDe(valor === anterior?.interpretacao.valor_total)).has(emCentavos)) {
      resultado = { ...resultado, valor_total: null, campos_faltando: faltando(resultado.campos_faltando, "valor_total") };
    }
  }
  return resultado;
}
