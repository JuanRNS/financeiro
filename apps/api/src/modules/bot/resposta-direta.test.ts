import { expect, test } from "bun:test";
import type { InterpretacaoBot } from "@financeiro/shared";
import { completarSemIa } from "./resposta-direta";

const CONTAS = [{ nome: "Conta Corrente" }, { nome: "Nubank" }, { nome: "Dinheiro" }];

const rascunho = (campos: Partial<InterpretacaoBot>): InterpretacaoBot => ({
  tipo: "gasto",
  valor_total: 23.5,
  descricao: "Uber",
  categoria: "Transporte",
  conta: "Nubank",
  forma: "a_vista",
  parcelas: null,
  recorrente: false,
  grupo: null,
  data: "2026-10-17",
  confianca: 0.9,
  campos_faltando: [],
  ...campos,
});

const semValor = rascunho({ valor_total: null, campos_faltando: ["valor_total"] });
const semConta = rascunho({ conta: null, campos_faltando: ["conta"] });

test("valor puro, com R$ ou reais, preenche valor_total e sai de campos_faltando", () => {
  for (const [texto, valor] of [["1200", 1200], [" R$ 55,90 ", 55.9], ["1.200,50 reais", 1200.5], ["19.99", 19.99], ["1.200", 1200]] as const) {
    expect(completarSemIa(texto, semValor, CONTAS)).toEqual(rascunho({ valor_total: valor }));
  }
});

test("texto que não é só o valor, ou valor inválido, devolve null", () => {
  for (const texto of ["foi 1200 no total", "1200 no Nubank", "0", "abc"]) expect(completarSemIa(texto, semValor, CONTAS)).toBeNull();
});

test("nome ou palavra distintiva de uma conta preenche conta", () => {
  expect(completarSemIa("nubank", semConta, CONTAS)).toEqual(rascunho({}));
  expect(completarSemIa("Corrente", semConta, CONTAS)?.conta).toBe("Conta Corrente");
  expect(completarSemIa("conta corrente", semConta, CONTAS)?.conta).toBe("Conta Corrente");
  expect(completarSemIa("no nubank", semConta, CONTAS)).toBeNull();
  expect(completarSemIa("conta", semConta, CONTAS)).toBeNull();
});

test("palavra que casa com mais de uma conta não escolhe nenhuma", () => {
  expect(completarSemIa("corrente", semConta, [{ nome: "Conta Corrente" }, { nome: "Corrente Itaú" }])).toBeNull();
});

test("rascunho sem campo faltando não é completado", () => {
  expect(completarSemIa("1200", rascunho({}), CONTAS)).toBeNull();
  expect(completarSemIa("nubank", rascunho({}), CONTAS)).toBeNull();
});

test("parcelado sem a quantidade de parcelas não usa o atalho do valor", () => {
  const semParcelas = rascunho({ valor_total: null, forma: "parcelado", parcelas: null, campos_faltando: ["valor_total", "parcelas"] });
  expect(completarSemIa("10", semParcelas, CONTAS)).toBeNull();
  const comParcelas = rascunho({ valor_total: null, forma: "parcelado", parcelas: 10, campos_faltando: ["valor_total"] });
  expect(completarSemIa("1200", comParcelas, CONTAS)?.valor_total).toBe(1200);
});
