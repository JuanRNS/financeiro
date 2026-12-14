import { dividirParcelas, formatarCentavos, reaisParaCentavos } from "@financeiro/shared";
import type { DataISO, Forma, InterpretacaoBot, TipoCategoria, TipoConta } from "@financeiro/shared";
import { TEXTOS } from "./messages";

export interface ContaDoBot {
  id: string;
  nome: string;
  tipo: TipoConta;
}

export interface CategoriaDoBot {
  id: string;
  nome: string;
  tipo: TipoCategoria;
}

/** Rascunho com conta e categoria resolvidas para ids e valor em centavos: pronto para virar o input de um serviço. */
export interface RascunhoResolvido {
  tipo: TipoCategoria;
  valorCentavos: number;
  descricao: string;
  conta: ContaDoBot;
  categoria: CategoriaDoBot;
  forma: Forma;
  parcelas: number;
  parcelasPagas: number;
  data: DataISO;
}

export type Resolucao = { completo: true; rascunho: RascunhoResolvido } | { completo: false; pergunta: string };

/** Comparação de nomes sem diferenciar maiúsculas nem acentos. */
export const normalizar = (nome: string): string =>
  nome.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

const opcoes = (itens: { nome: string }[]): string => itens.map((i) => i.nome).join(", ") || "nenhuma cadastrada";

function encontrar<T extends { nome: string }>(itens: T[], nome: string | null): T | undefined {
  if (nome === null) return undefined;
  const alvo = normalizar(nome);
  return itens.find((i) => normalizar(i.nome) === alvo);
}

/** Valor que não vira centavos positivos (ex.: 0,001) é tratado como ausente. */
function valorEmCentavos(valor: number | null): number | null {
  if (valor === null) return null;
  try {
    return reaisParaCentavos(valor);
  } catch {
    return null;
  }
}

/** "2026-10-18" → "18/10/2026" */
export const dataLegivel = (data: DataISO): string => `${data.slice(8, 10)}/${data.slice(5, 7)}/${data.slice(0, 4)}`;

/**
 * Confere a interpretação contra o cadastro: campos faltando, conta ou categoria desconhecidas viram perguntas
 * (com as opções existentes); nada é cadastrado aqui.
 */
export function resolver(
  interpretacao: InterpretacaoBot,
  contas: ContaDoBot[],
  categorias: CategoriaDoBot[],
  hoje: DataISO,
): Resolucao {
  const { tipo } = interpretacao;
  if (tipo === "transferencia") return { completo: false, pergunta: TEXTOS.transferenciaNaoSuportada };
  const categoriasDoTipo = categorias.filter((c) => c.tipo === tipo);
  const faltando = new Set(interpretacao.campos_faltando);
  const perguntas: string[] = [];

  const valor = valorEmCentavos(interpretacao.valor_total);
  if (valor === null || faltando.has("valor_total")) perguntas.push("Qual é o valor?");

  const conta = encontrar(contas, interpretacao.conta);
  if (!conta) {
    const desconhecida = interpretacao.conta === null ? "" : `Não encontrei a conta "${interpretacao.conta}". `;
    perguntas.push(`${desconhecida}Em qual conta? Opções: ${opcoes(contas)}.`);
  }

  const categoria = encontrar(categoriasDoTipo, interpretacao.categoria);
  if (!categoria) {
    const desconhecida = interpretacao.categoria === null ? "" : `Não encontrei a categoria "${interpretacao.categoria}". `;
    perguntas.push(`${desconhecida}Qual categoria? Opções: ${opcoes(categoriasDoTipo)}.`);
  }

  const parcelado = interpretacao.forma === "parcelado";
  if (parcelado && (interpretacao.parcelas === null || faltando.has("parcelas"))) perguntas.push("Em quantas parcelas?");

  const conhecidos = new Set(["valor_total", "conta", "categoria", "parcelas"]);
  const outros = [...faltando].filter((campo) => !conhecidos.has(campo));
  if (outros.length > 0) perguntas.push(`Faltou informar: ${outros.join(", ")}.`);

  if (perguntas.length > 0 || valor === null || !conta || !categoria) return { completo: false, pergunta: perguntas.join("\n") };
  return {
    completo: true,
    rascunho: {
      tipo,
      valorCentavos: valor,
      descricao: interpretacao.descricao,
      conta,
      categoria,
      forma: interpretacao.forma,
      parcelas: parcelado ? (interpretacao.parcelas ?? 1) : 1,
      parcelasPagas: parcelado ? (interpretacao.parcelas_pagas ?? 0) : 0,
      data: interpretacao.data ?? hoje,
    },
  };
}

/** "10x de R$ 12,00", ou "1x R$ 33,34 + 2x R$ 33,33" quando a primeira parcela leva o resto. */
function valorDasParcelas(r: RascunhoResolvido): string {
  const [primeira = 0, segunda = primeira] = dividirParcelas(r.valorCentavos, r.parcelas);
  if (primeira === segunda) return `${r.parcelas}x de ${formatarCentavos(primeira)}`;
  return `1x ${formatarCentavos(primeira)} + ${r.parcelas - 1}x ${formatarCentavos(segunda)}`;
}

function formaLegivel(r: RascunhoResolvido): string {
  if (r.forma === "recorrente") return `recorrente, todo dia ${Number(r.data.slice(8, 10))}`;
  if (r.forma === "a_vista") return "à vista";
  const pagas = r.parcelasPagas > 0 ? ` (já pagas: ${r.parcelasPagas})` : "";
  return `parcelado, ${valorDasParcelas(r)}${pagas}`;
}

/** Texto do resumo mostrado junto com os botões Confirmar / Editar / Cancelar. */
export function resumir(r: RascunhoResolvido): string {
  return [
    `${r.tipo === "gasto" ? "Gasto" : "Receita"}: ${formatarCentavos(r.valorCentavos)}`,
    `Descrição: ${r.descricao}`,
    `Conta: ${r.conta.nome}`,
    `Categoria: ${r.categoria.nome}`,
    `Forma: ${formaLegivel(r)}`,
    `Data: ${dataLegivel(r.data)}`,
  ].join("\n");
}
