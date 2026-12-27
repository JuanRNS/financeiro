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
