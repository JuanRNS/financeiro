import { expect, test } from "bun:test";
import type { PluggyFatura } from "./pluggy.tipos";
import { pagamentosCompartilhados, situacaoPagamento, valorPagoDaFatura } from "./pagamentos-fatura-pluggy";

const fatura: PluggyFatura = {
  id: "sintetica", billClosingDate: "2026-12-10", dueDate: "2026-12-17",
  totalAmount: 100, totalAmountCurrencyCode: "BRL",
};
const hoje = "2026-12-20";
const pagamento = { id: "p1", amount: 60, currencyCode: "BRL", valueType: "FULL_PAYMENT", paymentDate: "2026-12-15" };

test("confirma somente quando os pagamentos do ciclo cobrem o total", () => {
  const paga = { ...fatura, payments: [pagamento, { ...pagamento, id: "p2", amount: 40 }] };
  expect(situacaoPagamento(10000, valorPagoDaFatura(paga, hoje, new Set()))).toBe("paga");
  const parcial = { ...fatura, payments: [pagamento, pagamento] };
  expect(valorPagoDaFatura(parcial, hoje, new Set())).toBe(6000);
  expect(situacaoPagamento(10000, valorPagoDaFatura(parcial, hoje, new Set()))).toBe("parcial");
  expect(situacaoPagamento(0, 10000)).toBe("sem_confirmacao");
});

test("desconsidera registros antigos, futuros, duplicados em outros ciclos e moedas divergentes", () => {
  const atual = { ...fatura, payments: [
    pagamento,
    { ...pagamento, id: "p2", paymentDate: "2026-10-05" },
    { ...pagamento, id: "p3", paymentDate: "2026-12-21" },
    { ...pagamento, id: "p4", currencyCode: "USD" },
    { ...pagamento, id: "p5", amount: -100 },
  ] };
  const outra = { ...fatura, id: "outra", payments: [pagamento] };
  const compartilhados = pagamentosCompartilhados([atual, outra]);
  expect(compartilhados.has(pagamento.id)).toBe(true);
  expect(valorPagoDaFatura(atual, hoje, compartilhados)).toBeNull();
  expect(situacaoPagamento(10000, null)).toBe("sem_confirmacao");
});

test("distingue ausência do campo e lista vazia de pagamentos", () => {
  expect(valorPagoDaFatura(fatura, hoje, new Set())).toBeUndefined();
  expect(valorPagoDaFatura({ ...fatura, payments: [] }, hoje, new Set())).toBeNull();
});
