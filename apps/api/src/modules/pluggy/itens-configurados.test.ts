import { expect, test } from "bun:test";
import { identificarInstituicao } from "./itens-configurados";

test("reconhece Banco PAN pelo nome da conta ou do produto", () => {
  expect(identificarInstituicao([{ id: "1", name: "Conta Banco PAN", type: "BANK", subtype: "CHECKING" }])).toBe("Banco PAN");
  expect(identificarInstituicao([{ id: "2", name: "Cartão de crédito", marketingName: "PAN Mastercard", type: "CREDIT", subtype: "CREDIT_CARD" }])).toBe("Banco PAN");
});

test("não confunde PAN com uma parte de outra palavra", () => {
  expect(identificarInstituicao([{ id: "1", name: "Conta poupança", type: "BANK", subtype: "SAVINGS" }])).toBeUndefined();
});
