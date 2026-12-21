import type { DataISO } from "@financeiro/shared";
import type { Lancamento, MovimentoClassificado } from "./classificar-movimentos";
import type { PluggyConta, PluggyFatura } from "./pluggy.tipos";

const JANELA_MS = 5 * 86_400_000;
// Emissor do cartão (nome da instituição) -> CNPJ que identifica o favorecido de um pagamento antecipado por PIX.
const CNPJ_DO_EMISSOR: Readonly<Record<string, string>> = { Bradesco: "60746948000112", "Mercado Pago": "10573521000191" };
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
 * Pareia o débito bancário de pagamento de fatura com o crédito no cartão (PENDING ou POSTED), ±5 dias.
 * Mesma instituição: exige candidato único dos dois lados e valor igual ao total da fatura ou à soma das
 * compras (esta só com o ciclo dentro da janela lida); sem fatura que bata vai para revisão.
 * Entre instituições (pagamento antecipado): só débitos cujo favorecido é o CNPJ do emissor disputam os
 * créditos; os demais vão para revisão sem competir. Por cartão e valor, se os débitos do emissor são no
 * máximo os créditos, todos são pareados (por id); senão todos ficam ambíguos. Cria só a transferência,
 * e a fatura só é marcada se o valor bater com ela. Nenhum caso com candidato vira gasto.
 */
export function conciliarPagamentosDeFatura(registros: MovimentoClassificado[], origem: ReadonlyMap<string, Origem>, inicio: DataISO) {
  const creditos = registros.filter((r): r is MovimentoClassificado & Credito =>
    r.tipo === "pagamento_cartao" || r.tipo === "evidencia_pagamento_cartao");
  const debitos = registros.filter((r): r is Debito => r.tipo === "gasto" && origem.get(r.contaId)?.conta.type === "BANK");
  const entre = (d: Debito, c: Credito) => origem.get(d.contaId)?.itemId !== origem.get(c.contaId)?.itemId;
  const compete = (d: Debito, c: Credito) => !entre(d, c) ||
    (!!d.favorecido && d.favorecido === CNPJ_DO_EMISSOR[origem.get(c.contaId)?.instituicao ?? ""]);
  const porId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);
  const proximos = (d: Debito) => creditos.filter((c) => d.centavos === c.centavos && Math.abs(Date.parse(d.data) - Date.parse(c.data)) <= JANELA_MS);
  const candidatos = new Map(debitos.map((d) => [d.id, proximos(d).filter((c) => compete(d, c)).sort(porId)]));
  const debitosPorCredito = new Map<string, number>();
  for (const lista of candidatos.values()) for (const { id } of lista) debitosPorCredito.set(id, (debitosPorCredito.get(id) ?? 0) + 1);

  const substitutos = new Map<string, MovimentoClassificado>();
  const pareados = new Set<string>();
  const conciliadas = new Map<string, FaturaConciliada>();
  const faturasQueBatem = (d: Debito, credito: Credito) => {
    const comprasPorFatura = new Map<string, number>();
    for (const r of registros) {
      if (r.tipo === "gasto" && r.contaId === credito.contaId && r.fatura) comprasPorFatura.set(r.fatura, (comprasPorFatura.get(r.fatura) ?? 0) + r.centavos);
    }
    return (origem.get(credito.contaId)?.faturas ?? []).filter((fatura) => !!fatura.id &&
      ((fatura.totalAmountCurrencyCode === "BRL" && fatura.totalAmount != null && Math.round(fatura.totalAmount * 100) === d.centavos) ||
        (cicloDentroDaJanela(fatura, inicio) && comprasPorFatura.get(fatura.id ?? "") === d.centavos)));
  };
  const parear = (debito: Debito, credito: Credito, fatura?: string) => {
    pareados.add(credito.id);
    if (fatura) conciliadas.set(`${credito.contaId}:${fatura}`, { debitoId: debito.id, creditoId: credito.id });
    substitutos.set(debito.id, { ...debito, tipo: "transferencia", contaDestinoId: credito.contaId, idDestino: credito.id, ...(fatura && { fatura }) });
  };

  const grupos = new Map<string, Debito[]>(); // débitos do emissor, por cartão e valor
  const contestados = new Set<string>(); // créditos que também são candidatos de um débito da mesma instituição
  for (const debito of debitos) {
    const lista = candidatos.get(debito.id) ?? [];
    const [credito, ...outros] = lista;
    if (!credito) {
      if (proximos(debito).length) substitutos.set(debito.id, revisao(debito.id, "pagamento_cartao_entre_instituicoes"));
      continue;
    }
    if (lista.every((c) => entre(debito, c))) {
      if (lista.some((c) => c.contaId !== credito.contaId)) { // créditos em cartões diferentes: não há como escolher
        substitutos.set(debito.id, revisao(debito.id, "pagamento_cartao_ambiguo"));
        continue;
      }
      const chave = `${credito.contaId}:${debito.centavos}`;
      grupos.set(chave, [...(grupos.get(chave) ?? []), debito]);
      continue;
    }
    lista.forEach(({ id }) => contestados.add(id));
    if (outros.length || debitosPorCredito.get(credito.id) !== 1) {
      substitutos.set(debito.id, revisao(debito.id, "pagamento_cartao_ambiguo"));
      continue;
    }
    const faturas = faturasQueBatem(debito, credito);
    if (faturas.length !== 1) {
      substitutos.set(debito.id, revisao(debito.id, faturas.length ? "pagamento_cartao_ambiguo" : "pagamento_cartao_valor_divergente"));
      continue;
    }
    parear(debito, credito, faturas[0]?.id ?? undefined);
  }

  for (const lista of grupos.values()) {
    const ds = lista.sort(porId);
    const cs = new Map(ds.flatMap((d) => candidatos.get(d.id) ?? []).map((c) => [c.id, c]));
    const usados = new Set<string>();
    const pares = ds.map((d) => {
      const c = (candidatos.get(d.id) ?? []).find(({ id }) => !usados.has(id));
      if (c) usados.add(c.id);
      return [d, c] as const;
    });
    if (ds.length > cs.size || [...cs.keys()].some((id) => contestados.has(id)) || pares.some(([, c]) => !c)) {
      for (const d of ds) substitutos.set(d.id, revisao(d.id, "pagamento_cartao_ambiguo"));
      continue;
    }
    for (const [d, c] of pares) {
      const faturas = c ? faturasQueBatem(d, c) : [];
      if (!c || faturas.length > 1) substitutos.set(d.id, revisao(d.id, "pagamento_cartao_ambiguo"));
      else parear(d, c, faturas[0]?.id ?? undefined);
    }
  }
  return {
    classificados: registros.filter(({ id }) => !pareados.has(id)).map((r) => substitutos.get(r.id) ?? r),
    conciliadas,
  };
}
