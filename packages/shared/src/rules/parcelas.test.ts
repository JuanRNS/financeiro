import { expect, test } from "bun:test";
import { dividirParcelas, planejarParcelas } from "./parcelas";

const nubank = { diaFechamento: 3, diaVencimento: 10 };

test("10000 em 3x", () => expect(dividirParcelas(10000, 3)).toEqual([3334, 3333, 3333]));
test("10001 em 3x: diferença inteira na primeira", () => expect(dividirParcelas(10001, 3)).toEqual([3335, 3333, 3333]));
test("100 em 7x: diferença inteira na primeira", () => expect(dividirParcelas(100, 7)).toEqual([16, 14, 14, 14, 14, 14, 14]));
test("soma sempre fecha", () => expect(dividirParcelas(9999, 7).reduce((a, b) => a + b)).toBe(9999));
test("compra nova: uma parcela por fatura consecutiva", () =>
  expect(planejarParcelas({ totalCentavos: 36000, qtdParcelas: 3, parcelasPagas: 0, dataCompra: "2026-11-04", hoje: "2026-11-04", dias: nubank }))
    .toEqual([{ numero: 1, valorCentavos: 12000, mesReferencia: "2026-12" }, { numero: 2, valorCentavos: 12000, mesReferencia: "2027-01" }, { numero: 3, valorCentavos: 12000, mesReferencia: "2027-02" }]));
test("em andamento: 5 de 10 pagas começa na fatura aberta", () => {
  const p = planejarParcelas({ totalCentavos: 100000, qtdParcelas: 10, parcelasPagas: 5, dataCompra: "2026-05-01", hoje: "2026-10-18", dias: nubank });
  expect(p.map((x) => x.numero)).toEqual([6, 7, 8, 9, 10]);
  expect(p[0]?.mesReferencia).toBe("2026-11");
  expect(p.every((x) => x.valorCentavos === 10000)).toBe(true);
});
test("em andamento com resto: mantém o valor da parcela original", () => {
  const p = planejarParcelas({ totalCentavos: 10000, qtdParcelas: 3, parcelasPagas: 1, dataCompra: "2026-09-01", hoje: "2026-10-18", dias: nubank });
  expect(p.map((x) => x.valorCentavos)).toEqual([3333, 3333]);
});
test("parcelas pagas inválidas", () =>
  expect(() => planejarParcelas({ totalCentavos: 1000, qtdParcelas: 2, parcelasPagas: 2, dataCompra: "2026-10-01", hoje: "2026-10-18", dias: nubank })).toThrow());
test("quantidade e pagas inválidas", () => {
  const base = { totalCentavos: 1000, dataCompra: "2026-10-01", hoje: "2026-10-18", dias: nubank };
  expect(() => planejarParcelas({ ...base, qtdParcelas: 0, parcelasPagas: 0 })).toThrow();
  expect(() => planejarParcelas({ ...base, qtdParcelas: 2, parcelasPagas: -1 })).toThrow();
});
test("dividir: entradas inválidas", () => {
  expect(() => dividirParcelas(1000, 0)).toThrow();
  expect(() => dividirParcelas(1000, 1.5)).toThrow();
  expect(() => dividirParcelas(0, 2)).toThrow();
  expect(() => dividirParcelas(10.5, 2)).toThrow();
});
