import { centavosPluggy } from "./centavos-pluggy";
import { z } from "zod";
import type { SituacaoFaturaPluggy } from "@financeiro/shared";
import type { PluggyFatura } from "./pluggy.tipos";

const dataISO = z.iso.date();
const TIPOS_PAGAMENTO = ["FULL_PAYMENT", "INSTALLMENT_PAYMENT", "OTHER_PAYMENT"];

export function pagamentosCompartilhados(faturas: PluggyFatura[]): Set<string> {
  const primeiraFatura = new Map<string, string>();
  const compartilhados = new Set<string>();
  for (const { id: faturaId, payments } of faturas) {
    if (!faturaId) continue;
    for (const { id } of payments ?? []) {
      if (!id) continue;
      const anterior = primeiraFatura.get(id);
      if (anterior === undefined) primeiraFatura.set(id, faturaId);
      else if (anterior !== faturaId) compartilhados.add(id);
    }
  }
  return compartilhados;
}

type PagamentoImportado = NonNullable<PluggyFatura["payments"]>[number];

/**
 * A Pluggy pode devolver pagamentos de um ciclo anterior em uma fatura posterior.
 * Associa quitação de valor exato ou um conjunto do ciclo imediatamente seguinte
 * que cubra a fatura e tenha datas compatíveis com um único vencimento.
 */
export function pagamentosNosCiclos(faturas: PluggyFatura[], hoje: string): PluggyFatura[] {
  const compartilhados = pagamentosCompartilhados(faturas);
  const ciclos = faturas.map((fatura) => ({
    fatura: { ...fatura, payments: fatura.payments?.slice() ?? fatura.payments },
    fecha: dataISO.safeParse(fatura.billClosingDate?.slice(0, 10)).data,
    vence: dataISO.safeParse(fatura.dueDate?.slice(0, 10)).data,
    total: fatura.totalAmountCurrencyCode === "BRL" && fatura.totalAmount != null
      ? centavosPluggy(fatura.totalAmount) : 0,
  }));
  type Ciclo = (typeof ciclos)[number];
  const candidatos = new Map<Ciclo, { origem: Ciclo; pagamento: PagamentoImportado; centavos: number }[]>();
  for (const origem of ciclos) {
    const { fatura, fecha } = origem;
    if (!fatura.id || !fecha) continue;
    for (const pagamento of fatura.payments ?? []) {
      const { id, amount, valueType, currencyCode } = pagamento;
      const data = dataISO.safeParse(pagamento.paymentDate?.slice(0, 10)).data;
      if (!id || compartilhados.has(id) || !data || data >= fecha || data > hoje ||
          valueType !== "FULL_PAYMENT" || currencyCode !== "BRL" || amount == null || amount <= 0 ||
          fatura.payments?.filter((p) => p.id === id).length !== 1) continue;
      const centavos = centavosPluggy(amount);
      const anteriores = ciclos.filter((c) => c.fatura.id && c.fatura.id !== fatura.id && c.total > 0 &&
        c.fecha && c.vence && c.fecha <= data && data <= c.vence && c.vence < fecha);
      const exatas = anteriores.filter((c) => c.total === centavos);
      const destino = exatas.length === 1 ? exatas[0] : exatas.length === 0 && anteriores.length === 1 ? anteriores[0] : undefined;
      if (!destino) continue;
      if (exatas.length === 0) {
        const fechaDestino = destino.fecha!;
        if (ciclos.some((c) => c !== origem && c.fecha && fechaDestino < c.fecha && c.fecha <= fecha)) continue;
      }
      const atribuiveis = candidatos.get(destino) ?? [];
      atribuiveis.push({ origem, pagamento, centavos });
      candidatos.set(destino, atribuiveis);
    }
  }
  for (const [destino, itens] of candidatos) {
    const { fatura, total } = destino;
    if ((valorPagoDaFatura(fatura, hoje, compartilhados) ?? 0) >= total) continue;
    const exatos = itens.filter((p) => p.centavos === total);
    const soma = itens.reduce((v, item) => v + item.centavos, 0);
    const selecionados = exatos.length === 1 ? exatos : exatos.length === 0 && soma >= total ? itens : [];
    if (!selecionados.length) continue;
    // Usa uma única evidência de quitação, sem voltar a somar pagamentos do mesmo ciclo.
    fatura.payments = selecionados.map(({ pagamento }) => pagamento);
    for (const { origem, pagamento } of selecionados) {
      origem.fatura.payments = origem.fatura.payments?.filter((p) => p.id !== pagamento.id) ?? [];
    }
  }
  return ciclos.map(({ fatura }) => fatura);
}

export function valorPagoDaFatura(
  fatura: PluggyFatura, hoje: string, compartilhados: ReadonlySet<string>,
): number | null | undefined {
  // A ausência do campo pode vir de uma coleta incompleta. Nesse caso, mantém a leitura anterior.
  if (fatura.payments == null) return undefined;
  const fechamento = dataISO.safeParse(fatura.billClosingDate?.slice(0, 10)).data;
  if (!fechamento) return null;
  const valores = new Map<string, number>();
  const divergentes = new Set<string>();
  for (const pagamento of fatura.payments) {
    const { id, amount, currencyCode, valueType } = pagamento;
    const data = dataISO.safeParse(pagamento.paymentDate?.slice(0, 10)).data;
    const centavos = amount == null ? 0 : centavosPluggy(amount);
    if (!id || compartilhados.has(id) || !data || data < fechamento || data > hoje ||
        currencyCode !== "BRL" || !TIPOS_PAGAMENTO.includes(valueType ?? "") ||
        centavos <= 0 || centavos > 2_147_483_647) continue;
    const anterior = valores.get(id);
    if (anterior !== undefined && anterior !== centavos) divergentes.add(id);
    valores.set(id, centavos);
  }
  let pago = 0;
  for (const [id, valor] of valores) {
    if (!divergentes.has(id)) pago += valor;
  }
  return pago > 0 && pago <= 2_147_483_647 ? pago : null;
}

export function situacaoPagamento(totalCentavos: number, pagoCentavos: number | null | undefined): SituacaoFaturaPluggy {
  if (totalCentavos <= 0 || !pagoCentavos) return "sem_confirmacao";
  return pagoCentavos >= totalCentavos ? "paga" : "parcial";
}
