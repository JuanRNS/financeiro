import { expect, test } from "bun:test";
import { faturaPagavel } from "./ciclo";

// Fecha dia 5: compra de 18/10 cai na fatura que fecha em 05/11 e vence em novembro (mês de referência 2026-11).
const dias = { diaFechamento: 5, diaVencimento: 12 };
const hoje = "2026-10-18";

test("aberta do ciclo atual e fechada anterior são pagáveis", () => {
  expect(faturaPagavel({ status: "aberta", mesReferencia: "2026-11" }, dias, hoje)).toBe(true);
  expect(faturaPagavel({ status: "fechada", mesReferencia: "2026-10" }, dias, hoje)).toBe(true);
});

test("aberta de ciclo futuro e fatura paga não são pagáveis", () => {
  expect(faturaPagavel({ status: "aberta", mesReferencia: "2026-12" }, dias, hoje)).toBe(false);
  expect(faturaPagavel({ status: "paga", mesReferencia: "2026-10" }, dias, hoje)).toBe(false);
});
