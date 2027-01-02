import { expect, test } from "bun:test";
import type { CaixaMes } from "@financeiro/shared";
import { indicadoresCaixa, PERIODOS, SITUACOES } from "./caixa-modelo";

const caixa = (periodo: CaixaMes["periodo"]): CaixaMes => ({
  periodo,
  saldoInicialCentavos: 12000,
  saldoBancarioAtualCentavos: null,
  saldoBancarioAtualizadoEm: null,
  receitasRecebidasCentavos: 5000,
  receitasPendentesCentavos: 2000,
  despesasPagasCentavos: 3000,
  despesasPendentesCentavos: 4000,
  despesasVencidasCentavos: 1000,
  resultadoRealizadoCentavos: 2000,
  saldoFinalCentavos: 14000,
  saldoTransportadoCentavos: 12000,
  insuficienciaCentavos: 0,
  contas: [],
  limitacoes: [],
});

test("identifica caixa histórico, atual e futuro", () => {
  expect(PERIODOS).toEqual({ historico: "Histórico", atual: "Mês atual", futuro: "Futuro" });
});

test("mantém indicadores de caixa e distingue zero de saldo indisponível nos três períodos", () => {
  for (const periodo of ["historico", "atual", "futuro"] as const) {
    const indicadores = indicadoresCaixa(caixa(periodo));
    expect(indicadores).toContainEqual(["Insuficiência", 0]);
    expect(indicadores).toContainEqual(["Saldo transportado", 12000]);
    expect(indicadores).toContainEqual(["Despesas vencidas", 1000]);
    expect(indicadores).toContainEqual(["Saldo final", 14000]);
  }
  expect(caixa("atual").saldoBancarioAtualCentavos).toBeNull();
});

test("nomeia cada situação de disponibilidade por conta", () => {
  expect(Object.values(SITUACOES).map(({ rotulo }) => rotulo)).toEqual([
    "Disponível", "Saldo desatualizado", "Indisponível", "Desconectada",
  ]);
});
