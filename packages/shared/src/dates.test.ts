import { expect, test } from "bun:test";
import { compararDatas, dataNoMes, hojeSP, mesDe, somarMeses } from "./dates";

test("hoje em SP às 22h", () => expect(hojeSP(new Date("2026-10-19T01:00:00Z"))).toBe("2026-10-18"));
test("mesDe", () => expect(mesDe("2026-10-18")).toBe("2026-10"));
test("somar meses vira o ano", () => {
  expect(somarMeses("2026-12", 1)).toBe("2027-01");
  expect(somarMeses("2027-01", -1)).toBe("2026-12");
  expect(somarMeses("2026-03", -15)).toBe("2024-12");
});
test("dia 31 em fevereiro", () => {
  expect(dataNoMes("2027-02", 31)).toBe("2027-02-28");
  expect(dataNoMes("2028-02", 30)).toBe("2028-02-29");
  expect(dataNoMes("2026-11", 31)).toBe("2026-11-30");
});
test("comparar datas", () => {
  expect(compararDatas("2026-10-18", "2026-10-19")).toBeLessThan(0);
  expect(compararDatas("2026-10-18", "2026-10-18")).toBe(0);
  expect(compararDatas("2027-01-01", "2026-12-31")).toBeGreaterThan(0);
});
