import { contaCriarSchema, lancamentoCriarSchema } from "@financeiro/shared";
import { expect, test } from "bun:test";
import { errosPorCampo } from "./validacao";

test("errosPorCampo guarda a primeira mensagem por caminho completo", () => {
  const resultado = contaCriarSchema.safeParse({ nome: " ", tipo: "cartao", cartao: { diaFechamento: 40, diaVencimento: 10, limiteCentavos: 1 } });
  if (resultado.success) throw new Error("deveria falhar");
  const erros = errosPorCampo(resultado.error);
  expect(erros.nome).toBe("nome obrigatório");
  expect(Object.keys(erros)).toContain("cartao.diaFechamento");
});

test("erro de refinamento usa o campo indicado pelo schema", () => {
  const resultado = lancamentoCriarSchema.safeParse({ tipo: "transferencia", accountId: "a", contaDestinoId: "a", valorCentavos: 100, descricao: "x", dataCompra: "2026-10-18" });
  if (resultado.success) throw new Error("deveria falhar");
  expect(errosPorCampo(resultado.error)).toEqual({ contaDestinoId: "a conta de destino deve ser diferente da conta de origem" });
});

test("id vazio vira instrução de seleção", () => {
  const resultado = lancamentoCriarSchema.safeParse({ tipo: "gasto", accountId: "", categoryId: "c", valorCentavos: 100, descricao: "x", dataCompra: "2026-10-18" });
  if (resultado.success) throw new Error("deveria falhar");
  expect(errosPorCampo(resultado.error).accountId).toBe("selecione uma opção");
});
