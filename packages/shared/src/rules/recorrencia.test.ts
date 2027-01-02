import { expect, test } from "bun:test";
import { ocorrenciasDevidas, ocorrenciasNoPeriodo } from "./recorrencia";

test("recorrência gera mês atual e próximo", () =>
  expect(ocorrenciasDevidas({ diaDoMes: 31, inicio: "2026-01-01" }, "2026-10-18"))
    .toEqual([{ data: "2026-10-31", mesCompetencia: "2026-10" }, { data: "2026-11-30", mesCompetencia: "2026-11" }]));
test("respeita início e fim", () => {
  expect(ocorrenciasDevidas({ diaDoMes: 5, inicio: "2026-11-01" }, "2026-10-18")).toEqual([{ data: "2026-11-05", mesCompetencia: "2026-11" }]);
  expect(ocorrenciasDevidas({ diaDoMes: 5, inicio: "2026-01-01", fim: "2026-10-31" }, "2026-10-18")).toEqual([{ data: "2026-10-05", mesCompetencia: "2026-10" }]);
});
test("fim nulo equivale a sem fim e virada de ano", () =>
  expect(ocorrenciasDevidas({ diaDoMes: 10, inicio: "2026-01-01", fim: null }, "2026-12-18"))
    .toEqual([{ data: "2026-12-10", mesCompetencia: "2026-12" }, { data: "2027-01-10", mesCompetencia: "2027-01" }]));

test("recorrência a cada dois meses respeita o mês inicial na virada do ano", () => {
  const joias = { diaDoMes: 2, inicio: "2026-12-02", intervaloMeses: 2 };
  expect(ocorrenciasDevidas(joias, "2026-12-13")).toEqual([{ data: "2026-12-02", mesCompetencia: "2026-12" }]);
  expect(ocorrenciasDevidas(joias, "2027-01-10")).toEqual([{ data: "2027-02-02", mesCompetencia: "2027-02" }]);
});

test("projeta período completo e respeita intervalo, início e fim", () => {
  expect(ocorrenciasNoPeriodo({ diaDoMes: 31, inicio: "2026-01-01", fim: "2026-03-31", intervaloMeses: 2 }, "2026-01", "2026-04"))
    .toEqual([{ data: "2026-01-31", mesCompetencia: "2026-01" }, { data: "2026-03-31", mesCompetencia: "2026-03" }]);
});
