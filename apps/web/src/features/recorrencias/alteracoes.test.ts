import { expect, test } from "bun:test";
import { camposAlterados } from "./alteracoes";

const alvo = { categoryId: "c1", descricao: "Aluguel", valorCentavos: 150000, diaDoMes: 10, fim: null };

test("sem mudanças não envia nada", () => {
  expect(camposAlterados(alvo, { ...alvo })).toEqual({});
});

test("mudar só o valor não envia diaDoMes nem fim", () => {
  expect(camposAlterados(alvo, { ...alvo, valorCentavos: 160000 })).toEqual({ valorCentavos: 160000 });
});

test("definir e limpar o fim são mudanças", () => {
  expect(camposAlterados(alvo, { ...alvo, fim: "2027-01-31" })).toEqual({ fim: "2027-01-31" });
  expect(camposAlterados({ ...alvo, fim: "2027-01-31" }, alvo)).toEqual({ fim: null });
});
