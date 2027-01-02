import { expect, test } from "bun:test";
import { classificarMovimentos } from "./classificar-movimentos";
import type { Movimento } from "./classificar-movimentos";
import type { PluggyTransacao } from "./pluggy.tipos";

const titular = { documentNumber: { value: "111.222.333-44" } };
const terceiro = { documentNumber: { value: "222.333.444-55" } };
const conta = { id: "conta-a", type: "BANK", currencyCode: "BRL" };
const credito: PluggyTransacao = {
  id: "credito", amount: 127.59, date: "2026-11-12", type: "CREDIT", status: "POSTED", currencyCode: "BRL",
  operationType: "PIX", paymentData: { payer: terceiro, receiver: titular },
};

function classificar(entradas: Movimento[]) {
  return classificarMovimentos(entradas, "2026-11-01", "2026-12-20");
}

test("usa a data inicial como limite e espera confirmação antes de reconhecer créditos", () => {
  expect(classificar([
    { conta, transacao: { ...credito, id: "antiga", date: "2026-10-31" } },
    { conta, transacao: { ...credito, id: "pendente", status: "PENDING" } },
    { conta, transacao: credito },
  ])).toEqual([expect.objectContaining({ id: "credito", tipo: "receita", centavos: 12759 })]);
});

test("reúne as duas pontas de uma transferência própria e preserva a incerteza quando só há uma ponta", () => {
  const propria = { ...credito, paymentData: { payer: titular, receiver: titular } };
  const debito = { ...propria, id: "debito", type: "DEBIT", amount: -127.59, date: "2026-11-11" };
  const saida = { conta: { ...conta, id: "conta-b" }, transacao: debito };
  const entrada = { conta, transacao: propria };
  expect(classificar([saida, entrada])).toEqual([
    expect.objectContaining({ id: "debito", tipo: "transferencia", contaDestinoId: "conta-a", idDestino: "credito" }),
  ]);
  expect(classificar([entrada])).toEqual([{ id: "credito", tipo: "revisao", motivo: "transferencia_sem_par_unico" }]);
  expect(classificar([saida, entrada, { ...entrada, transacao: { ...propria, id: "nova-entrada" } }]).every((x) => x.tipo === "revisao")).toBe(true);
});

test("tipos especiais não entram como receita e pagamento de cartão fica ligado à fatura", () => {
  expect(classificar([
    { conta, transacao: { ...credito, id: "emprestimo", operationType: "OPERACAO_CREDITO" } },
    { conta: { ...conta, type: "CREDIT" }, transacao: { ...credito, id: "fatura", operationType: "PAGAMENTO_FATURA", amount: -127.59, creditCardMetadata: { billId: "dezembro" } } },
  ])).toEqual([
    { id: "emprestimo", tipo: "revisao", motivo: "natureza_financeira_especial" },
    expect.objectContaining({ id: "fatura", tipo: "pagamento_cartao", fatura: "dezembro", centavos: 12759 }),
  ]);
});

test("mantém saque de cartão via Pix em revisão quando o banco envia um crédito", () => {
  const paymentData = { payer: titular, receiver: titular, referenceNumber: "referencia-teste" };
  const saque = {
    ...credito, id: "saque-cartao", description: "SAQUE CARTAO TRANSF PIX* - DOCTO: TESTE", operationType: "CARTAO", paymentData,
  };
  const debito = { ...credito, id: "pix-proprio", type: "DEBIT", amount: -127.59, paymentData };
  expect(classificar([{ conta, transacao: saque }, { conta: { ...conta, id: "conta-b" }, transacao: debito }])).toEqual([
    { id: "saque-cartao", tipo: "revisao", motivo: "natureza_nao_confirmada" },
    { id: "pix-proprio", tipo: "revisao", motivo: "transferencia_sem_par_unico" },
  ]);
});
