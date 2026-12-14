import { expect, test } from "bun:test";
import { formatarCentavos, reaisParaCentavos } from "./money";

test("reais para centavos", () => {
  expect(reaisParaCentavos(19.99)).toBe(1999);
  expect(reaisParaCentavos("19,99")).toBe(1999);
  expect(reaisParaCentavos("1.234,56")).toBe(123456);
  expect(reaisParaCentavos("R$ 50")).toBe(5000);
  expect(reaisParaCentavos(0.1 + 0.2)).toBe(30);
  expect(() => reaisParaCentavos("abc")).toThrow("valor inválido");
  expect(() => reaisParaCentavos(0)).toThrow("valor inválido");
});

test("rejeita negativos, NaN e texto com lixo", () => {
  expect(() => reaisParaCentavos(-5)).toThrow("valor inválido");
  expect(() => reaisParaCentavos(Number.NaN)).toThrow("valor inválido");
  expect(() => reaisParaCentavos("12abc")).toThrow("valor inválido");
  expect(() => reaisParaCentavos("0,001")).toThrow("valor inválido");
});

test("formatar", () => {
  expect(formatarCentavos(123456)).toBe("R$ 1.234,56");
  expect(formatarCentavos(5)).toBe("R$ 0,05");
});

test("texto: ponto decimal, vírgula e milhar sem ambiguidade", () => {
  expect(reaisParaCentavos("19.99")).toBe(1999);
  expect(reaisParaCentavos("1.5")).toBe(150);
  expect(reaisParaCentavos("1,5")).toBe(150);
  expect(reaisParaCentavos("1.234.567,89")).toBe(123456789);
  for (const ruim of ["1.234", "1,999", "0,001", "1e3"]) {
    expect(() => reaisParaCentavos(ruim)).toThrow("valor inválido");
  }
});
