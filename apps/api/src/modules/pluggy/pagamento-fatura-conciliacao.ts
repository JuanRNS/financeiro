import type { DataISO } from "@financeiro/shared";
import type { Lancamento, MovimentoClassificado } from "./classificar-movimentos";
import type { PluggyConta, PluggyFatura } from "./pluggy.tipos";

const JANELA_MS = 5 * 86_400_000;
// Emissor do cartão (nome da instituição) -> CNPJ que identifica o favorecido de um pagamento antecipado por PIX.
const CNPJ_DO_EMISSOR: Readonly<Record<string, string>> = { Bradesco: "60746948000112" };
export const MOTIVO_EVIDENCIA = "evidencia_pagamento_cartao";
export const MOTIVO_CONCILIACAO_TRIPLA = "debito_bancario_credito_cartao_valor_fatura";

export type FaturaConciliada = { debitoId: string; creditoId: string };
type Origem = { conta: PluggyConta; itemId: string; instituicao: string; faturas: PluggyFatura[] };
type Debito = Lancamento & { tipo: "gasto"; favorecido?: string };
type Credito = Pick<Lancamento, "id" | "contaId" | "data" | "centavos">;

/** A soma das compras só é confiável quando o ciclo inteiro (fechamento - 31 dias, erra só para o lado seguro) está dentro da janela lida. */
function cicloDentroDaJanela({ billClosingDate }: PluggyFatura, inicio: DataISO): boolean {
  const fechamento = new Date(`${billClosingDate?.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(+fechamento)) return false;
  fechamento.setUTCDate(fechamento.getUTCDate() - 31);
  return fechamento.toISOString().slice(0, 10) >= inicio;
}

const revisao = (id: string, motivo: string): MovimentoClassificado => ({ id, tipo: "revisao", motivo });

/**
 * Pareia o débito bancário de pagamento de fatura com o crédito no cartão (PENDING ou POSTED).
 * Só concilia com candidato único dos dois lados, ±5 dias e valor igual ao total da fatura ou à soma das
 * compras (esta só com o ciclo dentro da janela lida). Entre instituições, exige o CNPJ do emissor como
 * favorecido e, sem fatura que bata, cria só a transferência (pagamento antecipado). Qualquer outro caso
 * com candidato vai para revisão, nunca para gasto.
 */
export function conciliarPagamentosDeFatura(registros: MovimentoClassificado[], origem: ReadonlyMap<string, Origem>, inicio: DataISO) {
  const creditos = registros.filter((r): r is MovimentoClassificado & Credito =>
    r.tipo === "pagamento_cartao" || r.tipo === "evidencia_pagamento_cartao");
  const debitos = registros.filter((r): r is Debito => r.tipo === "gasto" && origem.get(r.contaId)?.conta.type === "BANK");
  const candidatos = new Map(debitos.map((debito) => [debito.id, creditos.filter((credito) =>
    debito.centavos === credito.centavos &&
    Math.abs(Date.parse(debito.data) - Date.parse(credito.data)) <= JANELA_MS)]));
  const debitosPorCredito = new Map<string, number>();
  for (const lista of candidatos.values()) for (const { id } of lista) debitosPorCredito.set(id, (debitosPorCredito.get(id) ?? 0) + 1);

  const substitutos = new Map<string, MovimentoClassificado>();
  const pareados = new Set<string>();
  const conciliadas = new Map<string, FaturaConciliada>();
  for (const debito of debitos) {
    const [credito, ...outros] = candidatos.get(debito.id) ?? [];
    if (!credito) continue;
    if (outros.length || debitosPorCredito.get(credito.id) !== 1) {
      substitutos.set(debito.id, revisao(debito.id, "pagamento_cartao_ambiguo"));
      continue;
    }
    const cartao = origem.get(credito.contaId);
    const entreInstituicoes = origem.get(debito.contaId)?.itemId !== cartao?.itemId;
    // Pagamento antecipado de outra instituição só é aceito com o CNPJ do emissor como favorecido.
    if (entreInstituicoes && (!debito.favorecido || debito.favorecido !== CNPJ_DO_EMISSOR[cartao?.instituicao ?? ""])) {
      substitutos.set(debito.id, revisao(debito.id, "pagamento_cartao_entre_instituicoes"));
      continue;
    }
    const comprasPorFatura = new Map<string, number>();
    for (const r of registros) {
      if (r.tipo === "gasto" && r.contaId === credito.contaId && r.fatura) comprasPorFatura.set(r.fatura, (comprasPorFatura.get(r.fatura) ?? 0) + r.centavos);
    }
    const faturas = (cartao?.faturas ?? []).filter((fatura) => !!fatura.id &&
      ((fatura.totalAmountCurrencyCode === "BRL" && fatura.totalAmount != null && Math.round(fatura.totalAmount * 100) === debito.centavos) ||
        (cicloDentroDaJanela(fatura, inicio) && comprasPorFatura.get(fatura.id ?? "") === debito.centavos)));
    if (faturas.length > 1 || (!faturas.length && !entreInstituicoes)) {
      substitutos.set(debito.id, revisao(debito.id, faturas.length ? "pagamento_cartao_ambiguo" : "pagamento_cartao_valor_divergente"));
      continue;
    }
    const fatura = faturas[0]?.id ?? undefined; // sem fatura: pagamento antecipado, só a transferência
    pareados.add(credito.id);
    if (fatura) conciliadas.set(`${credito.contaId}:${fatura}`, { debitoId: debito.id, creditoId: credito.id });
    substitutos.set(debito.id, { ...debito, tipo: "transferencia", contaDestinoId: credito.contaId, idDestino: credito.id, ...(fatura && { fatura }) });
  }
  return {
    classificados: registros.filter(({ id }) => !pareados.has(id)).map((r) => substitutos.get(r.id) ?? r),
    conciliadas,
  };
}
