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

/**
 * Algumas instituições exibem numa fatura posterior o pagamento de um ciclo anterior.
 * Só reaproveita confirmação integral em BRL, de valor exato e ciclo anterior inequívoco.
 */
export function pagamentosNosCiclos(faturas: PluggyFatura[], hoje: string): PluggyFatura[] {
  const compartilhados = pagamentosCompartilhados(faturas);
  const ciclos = faturas.map((fatura) => ({ ...fatura, payments: fatura.payments?.slice() ?? fatura.payments }));
  for (const [indice, origem] of faturas.entries()) {
    const fechamento = dataISO.safeParse(origem.billClosingDate?.slice(0, 10)).data;
    if (!origem.id || !fechamento) continue;
    for (const pagamento of origem.payments ?? []) {
      const { id, amount, valueType, currencyCode } = pagamento;
      const data = dataISO.safeParse(pagamento.paymentDate?.slice(0, 10)).data;
      if (!id || compartilhados.has(id) || !data || data >= fechamento || data > hoje ||
          valueType !== "FULL_PAYMENT" || currencyCode !== "BRL" || amount == null || amount <= 0) continue;
      // A mesma chave repetida no próprio payload pode ter dados divergentes.
      if (origem.payments?.filter((p) => p.id === id).length !== 1) continue;
      const candidatas = ciclos.filter((ciclo) => {
        const inicial = dataISO.safeParse(ciclo.billClosingDate?.slice(0, 10)).data;
        const final = dataISO.safeParse(ciclo.dueDate?.slice(0, 10)).data;
        return ciclo.id && ciclo.id !== origem.id && inicial && final && inicial <= data && data <= final &&
          final < fechamento && ciclo.totalAmountCurrencyCode === "BRL" && ciclo.totalAmount != null &&
          centavosPluggy(ciclo.totalAmount) === centavosPluggy(amount);
      });
      const [destino] = candidatas;
      const fonte = ciclos[indice];
      if (candidatas.length !== 1 || !destino || !fonte) continue;
      // Uma quitação já atribuída ao destino não deve ser contabilizada novamente.
      if ((valorPagoDaFatura(destino, hoje, compartilhados) ?? 0) >= centavosPluggy(amount)) continue;
      destino.payments = [...(destino.payments ?? []), pagamento];
      fonte.payments = fonte.payments?.filter((p) => p.id !== id) ?? [];
    }
  }
  return ciclos;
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
