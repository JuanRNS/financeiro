import { expect, test } from "bun:test";
import { centavosParaTexto, formatarData, lerSaldo, lerValor, mesDaUrl, nomeDoMes } from "./formatos";

test("lerValor converte reais digitados em centavos", () => {
  expect(lerValor("120,50")).toEqual({ ok: true, centavos: 12050 });
  expect(lerValor(" R$ 1.234,56 ")).toEqual({ ok: true, centavos: 123456 });
});

test("lerValor devolve o erro do shared ou pede o valor", () => {
  expect(lerValor("12,345")).toEqual({ ok: false, erro: "valor inválido" });
  expect(lerValor("0")).toEqual({ ok: false, erro: "valor inválido" });
  expect(lerValor("   ")).toEqual({ ok: false, erro: "informe o valor" });
});

test("lerSaldo aceita vazio, zero e negativo", () => {
  expect(lerSaldo("")).toEqual({ ok: true, centavos: 0 });
  expect(lerSaldo("0,00")).toEqual({ ok: true, centavos: 0 });
  expect(lerSaldo("-50,25")).toEqual({ ok: true, centavos: -5025 });
  expect(lerSaldo("1.500,00")).toEqual({ ok: true, centavos: 150000 });
  expect(lerSaldo("abc")).toEqual({ ok: false, erro: "valor inválido" });
});

test("centavosParaTexto prepara o campo de edição", () => {
  expect(centavosParaTexto(12050)).toBe("120,50");
  expect(centavosParaTexto(5)).toBe("0,05");
  expect(centavosParaTexto(123456)).toBe("1234,56");
  expect(lerValor(centavosParaTexto(123456))).toEqual({ ok: true, centavos: 123456 });
});

test("formatarData mostra dd/mm/aaaa", () => {
  expect(formatarData("2026-10-08")).toBe("08/10/2026");
});

test("mesDaUrl aceita só AAAA-MM válido e cai no mês de hoje", () => {
  expect(mesDaUrl("2026-12", "2026-10-18")).toBe("2026-12");
  expect(mesDaUrl("2026-13", "2026-10-18")).toBe("2026-10");
  expect(mesDaUrl(null, "2026-10-18")).toBe("2026-10");
});

test("nomeDoMes por extenso em pt-BR", () => {
  expect(nomeDoMes("2026-10")).toBe("Outubro de 2026");
  expect(nomeDoMes("2027-01")).toBe("Janeiro de 2027");
});
