import { expect, test } from "bun:test";
import { promptDoSistema } from "./prompt";

const CONTEXTO = { contas: ["Nubank (cartao)"], categorias: ["Transporte (gasto)"], hoje: "2026-10-18" };

test("o prompt traz hoje, o cadastro e as regras de conta, categoria, parcelas e confianca", () => {
  const prompt = promptDoSistema(CONTEXTO);
  expect(prompt).toContain("Hoje é 2026-10-18");
  expect(prompt).toContain("Nubank (cartao)");
  expect(prompt).toContain("Transporte (gasto)");
  expect(prompt).toContain("Se a mensagem não citar a conta, use null em conta e inclua conta em campos_faltando. Nunca escolha uma conta por conta própria.");
  expect(prompt).toContain("Só quando nada no texto sugerir uma categoria da lista, use null em categoria");
  expect(prompt).toContain("Em 'parcela X de N de V', V é o valor de cada parcela: forma = parcelado, parcelas = N, parcelas_pagas = X − 1, valor_total = V × N.");
  expect(prompt).toContain('"já paguei K" → parcelas_pagas = K.');
  expect(prompt).toContain("responda com confianca 0");
});
