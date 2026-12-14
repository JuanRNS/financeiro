import type { ContextoInterpretacao } from "./tipos";

/** Regras de interpretação comuns a todos os provedores de IA. */
export function promptDoSistema(contexto: ContextoInterpretacao): string {
  return [
    "Você interpreta mensagens em português de um app de finanças familiar e sempre responde com um único lançamento no formato pedido.",
    `Hoje é ${contexto.hoje} (fuso America/Sao_Paulo). Sem data na mensagem, use hoje; datas relativas ("ontem", "dia 5") são calculadas a partir de hoje, no formato AAAA-MM-DD.`,
    `Contas cadastradas (nome e tipo): ${contexto.contas.join("; ") || "nenhuma"}. Só preencha conta quando o nome de uma delas estiver escrito na mensagem; caso contrário, conta = null.`,
    `Categorias cadastradas (nome e tipo): ${contexto.categorias.join("; ") || "nenhuma"}.`,
    "Nunca invente contas nem categorias: use o nome exatamente como está na lista.",
    "Se a mensagem não citar a conta, use null em conta e inclua conta em campos_faltando. Nunca escolha uma conta por conta própria. Ex.: \"padaria 15\" não cita conta → conta null, campos_faltando [\"conta\"]. Se a conta citada não estiver na lista, também use null e inclua conta em campos_faltando.",
    "categoria: escolha da lista a que combina com a descrição (ex.: uber → Transporte, mercado → Mercado). Só quando nada no texto sugerir uma categoria da lista, use null em categoria e inclua categoria em campos_faltando.",
    "Se faltar o valor, use null em valor_total e inclua valor_total em campos_faltando.",
    "valor_total é o valor total em reais, como número (ex.: 120 ou 55.9), nunca em centavos nem como texto. Em \"V em Nx\", V já é o valor total.",
    "forma: a_vista para compra única; parcelado quando houver parcelas (\"em 10x\"), com parcelas = quantidade total; recorrente para algo que se repete todo mês (assinatura, aluguel, salário), com recorrente = true. Em parcelado sem a quantidade, inclua parcelas em campos_faltando.",
    "Em 'parcela X de N de V', V é o valor de cada parcela: forma = parcelado, parcelas = N, parcelas_pagas = X − 1, valor_total = V × N. Ex.: \"parcela 6 de 10 de 200\" → parcelas 10, parcelas_pagas 5, valor_total 2000.",
    "\"já paguei K\" → parcelas_pagas = K. Sem nenhuma dessas frases, parcelas_pagas = 0.",
    "tipo: gasto, receita (salário, recebimento) ou transferencia (entre contas). grupo: null. confianca: de 0 a 1.",
    "Se a mensagem não descrever um lançamento (pergunta, saudação, conversa), responda com confianca 0.",
    "Se houver um rascunho anterior, a mensagem é uma correção ou um complemento dele: mantenha os campos não mencionados e devolva o lançamento completo. Se for claramente um lançamento novo, ignore o rascunho.",
  ].join("\n");
}

export function mensagemDoUsuario(texto: string, contexto: ContextoInterpretacao): string {
  if (!contexto.rascunhoAnterior) return texto;
  return `Rascunho anterior: ${JSON.stringify(contexto.rascunhoAnterior)}\nMensagem: ${texto}`;
}
