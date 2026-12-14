import { expect, test } from "bun:test";
import {
  anteciparSchema,
  contaAtualizarSchema,
  contaCriarSchema,
  faturaPagarSchema,
  interpretacaoBotSchema,
  lancamentoCriarSchema,
  parcelamentoCriarSchema,
  recorrenciaCriarSchema,
} from "../index";

test("transferência para a mesma conta é inválida", () =>
  expect(lancamentoCriarSchema.safeParse({ tipo: "transferencia", accountId: "a", contaDestinoId: "a", valorCentavos: 100, descricao: "x", dataCompra: "2026-10-18" }).success).toBe(false));
test("centavos não aceitam fração", () =>
  expect(recorrenciaCriarSchema.safeParse({ accountId: "a", categoryId: "c", descricao: "x", valorCentavos: 10.5, diaDoMes: 5, inicio: "2026-10-01" }).success).toBe(false));
test("interpretação do exemplo do documento é válida", () =>
  expect(interpretacaoBotSchema.safeParse({ tipo: "gasto", valor_total: 360, descricao: "Mercado", categoria: "Alimentação", conta: "Nubank", forma: "parcelado", parcelas: 3, recorrente: false, grupo: null, data: "2026-10-18", confianca: 0.92, campos_faltando: [] }).success).toBe(true));

test("lançamento: transferência válida, gasto exige categoria", () => {
  expect(lancamentoCriarSchema.safeParse({ tipo: "transferencia", accountId: "a", contaDestinoId: "b", valorCentavos: 100, descricao: "x", dataCompra: "2026-10-18" }).success).toBe(true);
  expect(lancamentoCriarSchema.safeParse({ tipo: "gasto", accountId: "a", valorCentavos: 100, descricao: "x", dataCompra: "2026-10-18" }).success).toBe(false);
  expect(lancamentoCriarSchema.safeParse({ tipo: "gasto", accountId: "a", categoryId: "c", valorCentavos: 100, descricao: "x", dataCompra: "2026-10-18" }).success).toBe(true);
});
test("datas inexistentes são rejeitadas", () =>
  expect(faturaPagarSchema.safeParse({ contaOrigemId: "a", data: "2026-02-30" }).success).toBe(false));
test("parcelamento: limites de parcelas", () => {
  const base = { accountId: "a", categoryId: "c", descricao: "x", totalCentavos: 1000, dataCompra: "2026-10-18" };
  expect(parcelamentoCriarSchema.parse({ ...base, qtdParcelas: 3 }).parcelasPagas).toBe(0);
  expect(parcelamentoCriarSchema.safeParse({ ...base, qtdParcelas: 49 }).success).toBe(false);
  expect(parcelamentoCriarSchema.safeParse({ ...base, qtdParcelas: 3, parcelasPagas: 3 }).success).toBe(false);
  expect(parcelamentoCriarSchema.safeParse({ ...base, qtdParcelas: 3, parcelasPagas: 2 }).success).toBe(true);
});
test("recorrência: dia do mês 1..31", () => {
  const base = { accountId: "a", categoryId: "c", descricao: "x", valorCentavos: 1000, inicio: "2026-10-01" };
  expect(recorrenciaCriarSchema.safeParse({ ...base, diaDoMes: 32 }).success).toBe(false);
  expect(recorrenciaCriarSchema.safeParse({ ...base, diaDoMes: 31, fim: "2027-01-01" }).success).toBe(true);
});
test("cartão exige dias e limite; antecipar exige parcelas", () => {
  expect(contaCriarSchema.safeParse({ nome: "Nubank", tipo: "cartao" }).success).toBe(false);
  expect(contaCriarSchema.safeParse({ nome: "Nubank", tipo: "cartao", cartao: { diaFechamento: 3, diaVencimento: 10, limiteCentavos: 500000 } }).success).toBe(true);
  expect(contaCriarSchema.safeParse({ nome: "Itaú", tipo: "corrente" }).success).toBe(true);
  expect(anteciparSchema.safeParse({ parcelaIds: [] }).success).toBe(false);
});
test("interpretação: campos ausentes e confiança fora do intervalo", () => {
  const ok = { tipo: "gasto", valor_total: null, descricao: "x", categoria: null, conta: null, forma: "a_vista", parcelas: null, recorrente: false, grupo: null, data: null, confianca: 0.5, campos_faltando: ["valor_total"] };
  expect(interpretacaoBotSchema.safeParse(ok).success).toBe(true);
  expect(interpretacaoBotSchema.safeParse({ ...ok, parcelas_pagas: 2 }).success).toBe(true);
  expect(interpretacaoBotSchema.safeParse({ ...ok, confianca: 1.5 }).success).toBe(false);
});
test("lançamento não aceita status do cliente; recorrência rejeita fim antes do início", () => {
  const r = lancamentoCriarSchema.parse({ tipo: "gasto", accountId: "a", categoryId: "c", valorCentavos: 100, descricao: "x", dataCompra: "2026-10-18", status: "confirmada" });
  expect("status" in r).toBe(false);
  const base = { accountId: "a", categoryId: "c", descricao: "x", valorCentavos: 1000, diaDoMes: 5, inicio: "2026-10-01" };
  expect(recorrenciaCriarSchema.safeParse({ ...base, fim: "2026-09-30" }).success).toBe(false);
  expect(recorrenciaCriarSchema.safeParse({ ...base, fim: "2026-10-01" }).success).toBe(true);
});

test("atualizar conta aceita saldo inicial inteiro (inclusive 0 e negativo) e rejeita fracionado", () => {
  expect(contaAtualizarSchema.safeParse({ saldoInicialCentavos: 0 }).success).toBe(true);
  expect(contaAtualizarSchema.safeParse({ saldoInicialCentavos: -1500 }).success).toBe(true);
  expect(contaAtualizarSchema.parse({ saldoInicialCentavos: 2500 }).saldoInicialCentavos).toBe(2500);
  expect(contaAtualizarSchema.safeParse({ saldoInicialCentavos: 10.5 }).success).toBe(false);
});
