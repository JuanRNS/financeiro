import { expect, test } from "bun:test";
import type { ContaDisponibilidade } from "@financeiro/shared";
import { calcularCaixa } from "./motor-caixa";

const conta: ContaDisponibilidade = {
  id: "corrente", nome: "Corrente", saldoCentavos: 100_000, atualizadoEm: "2026-12-20T10:00:00.000Z", situacao: "disponivel",
};

function entrada(overrides: Partial<Parameters<typeof calcularCaixa>[0]> = {}): Parameters<typeof calcularCaixa>[0] {
  return {
    mes: "2026-12",
    hoje: "2026-12-21",
    disponibilidade: { saldoCentavos: 100_000, atualizadoEm: "2026-12-20T10:00:00.000Z", contas: [conta] },
    saldoInicialHistoricoCentavos: 75_000,
    saldoFinalHistoricoCentavos: null,
    movimentos: [],
    pendencias: [],
    limitacoes: [],
    ...overrides,
  };
}

test("mês atual mantém o saldo inicial histórico, usa a referência bancária e soma atrasos uma vez", () => {
  const caixa = calcularCaixa(entrada({
    movimentos: [
      { data: "2026-12-04", tipo: "receita", centavos: 70_000 },
      { data: "2026-12-08", tipo: "gasto", centavos: 15_000 },
      { data: "2026-12-25", tipo: "gasto", centavos: 2_000 },
    ],
    pendencias: [
      { data: "2026-11-28", tipo: "gasto", centavos: 12_000 },
      { data: "2026-12-10", tipo: "gasto", centavos: 8_000 },
      { data: "2026-12-25", tipo: "receita", centavos: 30_000 },
    ],
  }));

  expect(caixa).toMatchObject({
    periodo: "atual", saldoInicialCentavos: 75_000, saldoBancarioAtualCentavos: 100_000,
    receitasRecebidasCentavos: 70_000, despesasPagasCentavos: 15_000,
    receitasPendentesCentavos: 30_000, despesasPendentesCentavos: 20_000,
    despesasVencidasCentavos: 20_000, resultadoRealizadoCentavos: 55_000,
    saldoFinalCentavos: 108_000, saldoTransportadoCentavos: 108_000,
  });
});

test("mês histórico usa os saldos comprovados e omite a conta atual", () => {
  const caixa = calcularCaixa(entrada({
    mes: "2026-11",
    saldoInicialHistoricoCentavos: 80_000,
    saldoFinalHistoricoCentavos: 91_000,
    movimentos: [
      { data: "2026-11-02", tipo: "receita", centavos: 20_000 },
      { data: "2026-11-30", tipo: "gasto", centavos: 9_000 },
      { data: "2026-10-31", tipo: "gasto", centavos: 100_000 },
      { data: "2026-12-01", tipo: "receita", centavos: 100_000 },
    ],
    pendencias: [{ data: "2026-11-12", tipo: "gasto", centavos: 50_000 }],
  }));
  expect(caixa).toMatchObject({
    periodo: "historico", saldoInicialCentavos: 80_000, saldoFinalCentavos: 91_000,
    saldoBancarioAtualCentavos: null, saldoBancarioAtualizadoEm: null, contas: [],
    receitasRecebidasCentavos: 20_000, despesasPagasCentavos: 9_000,
    despesasPendentesCentavos: 0, despesasVencidasCentavos: 0,
    resultadoRealizadoCentavos: 11_000, saldoTransportadoCentavos: 91_000,
  });
});

test("mês futuro transporta o saldo anterior, soma fluxos por data e reporta pendências só do mês", () => {
  const caixa = calcularCaixa(entrada({
    mes: "2027-01",
    movimentos: [
      { data: "2026-12-20", tipo: "receita", centavos: 500_000 },
      { data: "2027-01-04", tipo: "gasto", centavos: 100_000 },
    ],
    pendencias: [
      { data: "2026-12-05", tipo: "gasto", centavos: 130_000 },
      { data: "2027-01-05", tipo: "gasto", centavos: 25_000 },
      { data: "2027-02-01", tipo: "receita", centavos: 900_000 },
    ],
  }));
  expect(caixa).toMatchObject({
    periodo: "futuro", saldoInicialCentavos: -30_000, saldoBancarioAtualCentavos: null,
    saldoBancarioAtualizadoEm: null, contas: [], despesasPagasCentavos: 0,
    despesasPendentesCentavos: 25_000, despesasVencidasCentavos: 0, saldoFinalCentavos: -155_000,
    saldoTransportadoCentavos: -155_000, insuficienciaCentavos: 155_000,
  });
});

test("mês futuro após um histórico conhecido usa o saldo final histórico como base de transporte", () => {
  const historico = calcularCaixa(entrada({
    mes: "2026-11", saldoInicialHistoricoCentavos: 70_000, saldoFinalHistoricoCentavos: 90_000,
  }));
  const seguinte = calcularCaixa(entrada({
    mes: "2026-12", hoje: "2026-11-21", disponibilidade: { saldoCentavos: null, atualizadoEm: null, contas: [] },
    saldoInicialHistoricoCentavos: historico.saldoTransportadoCentavos,
    movimentos: [{ data: "2026-12-10", tipo: "receita", centavos: 15_000 }],
  }));
  expect(historico.saldoTransportadoCentavos).toBe(90_000);
  expect(seguinte.saldoInicialCentavos).toBe(90_000);
  expect(seguinte.saldoFinalCentavos).toBe(105_000);
});

test("mês atual conserva saldo inicial desconhecido sem substituir pelo saldo do banco", () => {
  const caixa = calcularCaixa(entrada({
    saldoInicialHistoricoCentavos: null,
    disponibilidade: { saldoCentavos: 23_456, atualizadoEm: "2026-12-21T12:00:00Z", contas: [conta] },
  }));
  expect(caixa.saldoInicialCentavos).toBeNull();
  expect(caixa.saldoFinalCentavos).toBe(23_456);
});

test("saldo desconhecido permanece nulo, respeita limitações e não mascara fluxos negativos", () => {
  const caixa = calcularCaixa(entrada({
    disponibilidade: { saldoCentavos: null, atualizadoEm: null, contas: [] },
    pendencias: [{ data: "2026-12-24", tipo: "receita", centavos: -5 }],
    limitacoes: ["saldo_incompleto", "sincronizacoes_diferentes"],
  }));
  expect(caixa.saldoFinalCentavos).toBeNull();
  expect(caixa.insuficienciaCentavos).toBeNull();
  expect(caixa.receitasPendentesCentavos).toBe(-5);
  expect(caixa.limitacoes).toEqual(["saldo_incompleto", "sincronizacoes_diferentes"]);
});

test("rejeita valores e somas que não sejam inteiros seguros", () => {
  expect(() => calcularCaixa(entrada({ movimentos: [{ data: "2026-12-01", tipo: "gasto", centavos: 1.5 }] }))).toThrow(RangeError);
  expect(() => calcularCaixa(entrada({
    disponibilidade: { saldoCentavos: Number.MAX_SAFE_INTEGER, atualizadoEm: null, contas: [] },
    pendencias: [{ data: "2026-12-25", tipo: "receita", centavos: 1 }],
  }))).toThrow(RangeError);
});
