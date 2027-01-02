import { expect, test } from "bun:test";
import type { PluggyFatura } from "./pluggy.tipos";
import { pagamentosCompartilhados, pagamentosNosCiclos, situacaoPagamento, valorPagoDaFatura } from "./pagamentos-fatura-pluggy";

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

test("atribui um pagamento integral de valor exato ao ciclo anterior com data compatível", () => {
  const anterior = { ...fatura, id: "anterior", billClosingDate: "2026-10-01", dueDate: "2026-10-10" };
  const recebido = { ...pagamento, amount: 100, paymentDate: "2026-10-05" };
  const posterior = { ...fatura, payments: [recebido] };
  const faturas = pagamentosNosCiclos([posterior, anterior], hoje);
  expect(valorPagoDaFatura(faturas[1]!, hoje, new Set())).toBe(10000);
  expect(valorPagoDaFatura(faturas[0]!, hoje, new Set())).toBeNull();
  expect(posterior.payments).toEqual([recebido]);
});

test("não atribui pagamentos antigos que sejam parciais, tenham valor ou ciclo ambíguo", () => {
  const anterior = { ...fatura, id: "anterior", billClosingDate: "2026-10-01", dueDate: "2026-10-10" };
  const recebido = { ...pagamento, amount: 100, paymentDate: "2026-10-05" };
  const posterior = { ...fatura, payments: [recebido] };
  const faturas = pagamentosNosCiclos([posterior, anterior, { ...anterior, id: "duplicada" }], hoje);
  expect(faturas[1]?.payments).toBeUndefined();
  for (const p of [{ ...recebido, amount: 99 }, { ...recebido, valueType: "INSTALLMENT_PAYMENT" }]) {
    expect(pagamentosNosCiclos([{ ...posterior, payments: [p] }, anterior], hoje)[1]?.payments).toBeUndefined();
  }
});

test("confirma o ciclo anterior quando pagamentos distintos da fatura seguinte cobrem o valor", () => {
  const anterior = { ...fatura, id: "anterior", billClosingDate: "2026-11-05", dueDate: "2026-11-17" };
  const partes = [
    { ...pagamento, id: "parte-a", amount: 60, paymentDate: "2026-11-06" },
    { ...pagamento, id: "parte-b", amount: 41, paymentDate: "2026-11-16" },
  ];
  const posterior = { ...fatura, payments: [...partes, pagamento] };
  const ciclos = pagamentosNosCiclos([posterior, anterior], hoje);
  expect(valorPagoDaFatura(ciclos[1]!, hoje, new Set())).toBe(10100);
  expect(valorPagoDaFatura(ciclos[0]!, hoje, new Set())).toBe(6000);
  const antigo = { ...anterior, id: "intermediario", billClosingDate: "2026-11-27", dueDate: "2026-12-05" };
  expect(pagamentosNosCiclos([posterior, anterior, antigo], hoje)[1]?.payments).toBeUndefined();
});
