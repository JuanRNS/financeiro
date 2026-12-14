import { parcelamentoCriarSchema, recorrenciaCriarSchema } from "@financeiro/shared";
import { expect, test } from "bun:test";
import "./zod-pt";
import { errosPorCampo } from "./validacao";

const base = { accountId: "a", categoryId: "c", descricao: "x", valorCentavos: 1000, inicio: "2026-10-01" };

function erros(resultado: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) {
  if (resultado.success || !resultado.error) throw new Error("deveria falhar");
  return errosPorCampo(resultado.error);
}

test("limites numéricos dos formulários em pt-BR", () => {
  expect(erros(recorrenciaCriarSchema.safeParse({ ...base, diaDoMes: 0 })).diaDoMes).toBe("deve ser no mínimo 1");
  expect(erros(recorrenciaCriarSchema.safeParse({ ...base, diaDoMes: 32 })).diaDoMes).toBe("deve ser no máximo 31");
  expect(erros(recorrenciaCriarSchema.safeParse({ ...base, diaDoMes: Number.NaN })).diaDoMes).toBe("informe um número inteiro");
});

test("mensagens próprias do schema continuam valendo", () => {
  const parcelamento = { accountId: "a", categoryId: "c", descricao: "x", totalCentavos: 0, qtdParcelas: 3, dataCompra: "2026-10-18" };
  expect(erros(parcelamentoCriarSchema.safeParse(parcelamento)).totalCentavos).toBe("valor deve ser positivo");
});
