import { expect, test } from "bun:test";
import { datasDaFatura, mesCompetencia, mesReferenciaDaCompra } from "./fatura";

const nubank = { diaFechamento: 3, diaVencimento: 10 };
const virada = { diaFechamento: 25, diaVencimento: 5 };

test("datas com fechamento antes do vencimento no mesmo mês", () =>
  expect(datasDaFatura("2026-11", nubank)).toEqual({ dataFechamento: "2026-11-03", dataVencimento: "2026-11-10" }));
test("fechamento no mês anterior", () =>
  expect(datasDaFatura("2027-01", virada)).toEqual({ dataFechamento: "2026-12-25", dataVencimento: "2027-01-05" }));
test("compra no dia do fechamento entra na fatura atual", () =>
  expect(mesReferenciaDaCompra("2026-11-03", nubank)).toBe("2026-11"));
test("compra no dia seguinte vai para a próxima", () =>
  expect(mesReferenciaDaCompra("2026-11-04", nubank)).toBe("2026-12"));
test("dezembro após fechamento vence em fevereiro", () =>
  expect(mesReferenciaDaCompra("2026-12-26", virada)).toBe("2027-02"));
test("fechamento dia 31 em fevereiro", () =>
  expect(datasDaFatura("2027-03", { diaFechamento: 31, diaVencimento: 10 }).dataFechamento).toBe("2027-02-28"));
test("compra logo após o vencimento anterior, com fechamento no mês anterior", () => {
  expect(mesReferenciaDaCompra("2026-12-05", virada)).toBe("2027-01");
  expect(mesReferenciaDaCompra("2026-12-25", virada)).toBe("2027-01");
});
test("competência: cartão usa vencimento; débito usa mês da compra", () => {
  expect(mesCompetencia("cartao", "2026-11-04", nubank)).toBe("2026-12");
  expect(mesCompetencia("corrente", "2026-11-04")).toBe("2026-11");
});
test("cartão sem dias é erro de programação", () =>
  expect(() => mesCompetencia("cartao", "2026-11-04")).toThrow());
